import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import {
  january,
  movement,
  validCycle,
  type Cycle,
  type Offer,
} from "./course-catalog";
import {
  getCentralStorageStatus,
  redisCommand,
  serializeRecord,
  type SalesRecord,
} from "./sales-db";
import { healthQuestions } from "./registration-form";
import {
  getQuickPaymentPrivate,
  quickPaymentPrivateKey,
  quickPaymentFingerprint,
  saveQuickPaymentPrivate,
} from "./dubnov-quick-payment-store";
import {
  createGrowQuickPayment,
  getCourseGrowConfig,
} from "./grow-quick-payment";

const root = "pushtakim:classes:" + movement.id;
const catalog = root + ":cycles";
const activeKey = root + ":active";
const seats = (id: string) => root + ":" + id + ":seats";
const waiting = (id: string) => root + ":" + id + ":waiting";
export const storageReady = () =>
  process.env.COURSE_STORAGE_ENABLED === "true" &&
  getCentralStorageStatus().configured;
function sandboxEnabled() {
  return !!getCourseGrowConfig();
}
export async function activeCycle() {
  const id =
    (await redisCommand<string | null>(["GET", activeKey])) || january.id;
  const raw = await redisCommand<string | null>(["HGET", catalog, id]);
  if (!raw && id !== january.id) throw Error("unknown cycle");
  return { cycle: raw ? (JSON.parse(raw) as Cycle) : january, raw: raw || "" };
}
export async function courseOffer(): Promise<Offer> {
  let cycle = january;
  try {
    if (storageReady()) {
      cycle = (await activeCycle()).cycle;
      const [used, early] = await redisCommand<number[]>([
        "EVAL",
        "return {redis.call('HLEN',KEYS[1]), redis.call('SCARD',KEYS[2])}",
        2,
        seats(cycle.id),
        seats(cycle.id) + ":early",
      ]);
      const tier =
        cycle.earlyEnabled &&
        Date.now() < Date.parse(cycle.earlyUntil) &&
        early < cycle.earlyLimit
          ? "early"
          : "regular";
      return {
        cycle,
        revision: quickPaymentFingerprint(cycle),
        free: Math.max(0, cycle.capacity - used),
        tier,
        enabled: sandboxEnabled(),
        closed: Date.now() >= Date.parse(cycle.enrollmentUntil),
      };
    }
  } catch {
    /* Availability is unknown during a storage outage. */
  }
  return {
    cycle,
    revision: quickPaymentFingerprint(cycle),
    free: null,
    tier: null,
    enabled: false,
    closed: Date.now() >= Date.parse(cycle.enrollmentUntil),
  };
}

export async function courseAdminData() {
  const { cycle } = await activeCycle();
  const saved = await redisCommand<string[]>(["HVALS", catalog]);
  const cycles = new Map<string, Cycle>([[january.id, january]]);
  for (const raw of saved) {
    const item: Cycle = JSON.parse(raw);
    cycles.set(item.id, item);
  }
  return {
    active: cycle.id,
    cycles: await Promise.all(
      [...cycles.values()].map(async (item) => ({
        ...item,
        verifiedPayments: Number(
          (await redisCommand([
            "HGET",
            root + ":" + item.id + ":metrics",
            "verified_payments",
          ])) || 0,
        ),
        occupied: await redisCommand<number>(["HLEN", seats(item.id)]),
        waiting: (
          await redisCommand<string[]>(["HVALS", waiting(item.id)])
        ).map((s) => JSON.parse(s) as WaitEntry),
      })),
    ),
  };
}
export type WaitEntry = {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  createdAt: string;
};
export async function updateCycle(c: Cycle, activate: boolean) {
  if (!storageReady() || !validCycle(c)) return false;
  const clean = Object.fromEntries(
    Object.keys(january).map((key) => [key, c[key as keyof Cycle]]),
  );
  const ok = await redisCommand<number>([
    "EVAL",
    `
    if redis.call('HLEN',KEYS[3]) > tonumber(ARGV[3]) or redis.call('SCARD',KEYS[4]) > tonumber(ARGV[4]) then return 0 end
    redis.call('HSET',KEYS[1],ARGV[1],ARGV[2])
    if ARGV[5]=='yes' then redis.call('SET',KEYS[2],ARGV[1]) end
    return 1`,
    4,
    catalog,
    activeKey,
    seats(c.id),
    seats(c.id) + ":early",
    c.id,
    JSON.stringify(clean),
    c.capacity,
    c.earlyLimit,
    activate ? "yes" : "no",
  ]);
  return ok === 1;
}
export async function removeWaiting(id: string, entry: string) {
  return redisCommand(["HDEL", waiting(id), entry]);
}

export class EnrollmentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function enroll(data: Record<string, unknown>) {
  if (!storageReady()) throw new EnrollmentError(503, "ההרשמה עדיין לא פתוחה.");
  const { cycle, raw } = await activeCycle();
  if (
    cycle.id !== data.cycleId ||
    quickPaymentFingerprint(cycle) !== data.revision ||
    Date.now() >= Date.parse(cycle.enrollmentUntil)
  )
    throw new EnrollmentError(409, "המחזור השתנה או שההרשמה הסתיימה.");
  const fullName = String(data.fullName || "").trim(),
    email = String(data.email || "")
      .trim()
      .toLowerCase();
  const phone = String(data.phone || "")
    .replace(/[ -]/g, "")
    .replace(/^\+972/, "0");
  if (
    !/^0\d{8,9}$/.test(phone) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    fullName.length < 2 ||
    fullName.length > 100
  )
    throw new EnrollmentError(400, "בדקו את השם, הטלפון והאימייל.");
  const identity = quickPaymentFingerprint([movement.id, cycle.id, phone]);
  const now = new Date().toISOString();
  const sharedKeys = [
    catalog,
    activeKey,
    seats(cycle.id),
    seats(cycle.id) + ":early",
    waiting(cycle.id),
  ];
  const guard = `
    if (redis.call('GET',KEYS[2]) or ARGV[1])~=ARGV[2] or (redis.call('HGET',KEYS[1],ARGV[2]) or '')~=ARGV[3] then return 'changed' end
    local used=redis.call('HLEN',KEYS[3])
  `;
  const args = [january.id, cycle.id, raw, cycle.capacity, identity];
  if (data.waitlist === true) {
    const entry: WaitEntry = {
      id: identity,
      fullName,
      email,
      phone,
      createdAt: now,
    };
    const result = await redisCommand([
      "EVAL",
      guard +
        `
      if used<tonumber(ARGV[4]) then return 'open' end
      if not redis.call('HGET',KEYS[3],ARGV[5]) then redis.call('HSETNX',KEYS[5],ARGV[5],ARGV[6]) end
      return 'ok'`,
      5,
      ...sharedKeys,
      ...args,
      JSON.stringify(entry),
    ]);
    if (result !== "ok")
      throw new EnrollmentError(409, "הזמינות השתנתה. רעננו את העמוד.");
    return { waitlisted: true };
  }
  if (!sandboxEnabled())
    throw new EnrollmentError(503, "התשלום עדיין לא פתוח.");
  const answers = data.answers;
  if (
    !Array.isArray(answers) ||
    answers.length !== healthQuestions.length ||
    !answers.every((a) => a === "yes" || a === "no") ||
    data.health !== true ||
    data.terms !== true ||
    data.cycleTerms !== true ||
    !/^[a-f0-9-]{36}$/.test(String(data.attempt))
  )
    throw new EnrollmentError(400, "יש להשלים את ההצהרה ואת האישורים.");
  const early = data.tier === "early";
  const price = early ? cycle.early : cycle.regular;
  if (data.amount !== price)
    throw new EnrollmentError(409, "המחיר השתנה. רעננו ובדקו את ההצעה.");
  const checkoutReference = "PT-DUBNOV-" + randomBytes(16).toString("hex");
  const statusAccessToken = randomBytes(24).toString("hex");
  const callbackKey = randomBytes(24).toString("hex");
  const registrationId = randomUUID();
  const marked = answers.includes("yes");
  const utm: Record<string, string> = {};
  if (data.utm && typeof data.utm === "object")
    for (const [k, v] of Object.entries(data.utm))
      if (
        /^utm_(source|medium|campaign|term|content)$/.test(k) &&
        typeof v === "string" &&
        /^[\p{L}\p{N}_-]{1,80}$/u.test(v)
      )
        utm[k] = v;
  const record: SalesRecord = {
    checkoutReference,
    statusAccessToken,
    registrationId,
    fullName,
    email,
    phone,
    createdAt: now,
    updatedAt: now,
    ticketType: "course",
    ticketName: movement.title,
    price,
    selectedEventIds: [],
    selectedEvents: [],
    status: "pending_payment",
    paymentProvider: "grow",
    productType: "activity_course",
    purchaseKind: "course_cycle",
    classMonth: cycle.dates[0].slice(0, 7),
    sessionCount: cycle.dates.length,
    sourcePage: "/classes/" + movement.id,
    utm,
    course: {
      activityId: movement.id,
      cycleId: cycle.id,
      tier: early ? "early" : "regular",
      amount: price,
      termsAcceptedAt: now,
      dates: cycle.dates,
      start: cycle.start,
      end: cycle.end,
      venue: cycle.venue,
    },
    compliance: {
      healthDeclarationCompleted: true,
      healthAnswers: Object.fromEntries(
        answers.map((a, i) => ["q" + (i + 1), a]),
      ),
      healthDeclarationAcceptedAt: now,
      healthDeclarationVersion: "adult-v1",
      requiresMedicalApproval: marked,
      healthDeclarationStatus: marked ? "medical-review-required" : "completed",
      approverRole: "participant",
      participantName: fullName,
      isMinor: false,
      termsAccepted: true,
      termsVersion: "adult-v1",
      termsAcceptedAt: now,
    },
  };
  const fingerprint = quickPaymentFingerprint([identity, data.attempt]);
  const privateData = {
    registrationId,
    callbackKey,
    fingerprint,
    state: "creating" as const,
  };
  const fields = Object.entries(serializeRecord(record)).flat();
  const result = await redisCommand<string>([
    "EVAL",
    guard +
      `
    local existing=redis.call('HGET',KEYS[3],ARGV[5])
    if existing then return existing end
    if used>=tonumber(ARGV[4]) then return 'full' end
    local early=ARGV[8]=='yes' and tonumber(redis.call('TIME')[1]) < tonumber(ARGV[9]) and redis.call('SCARD',KEYS[4])<tonumber(ARGV[10])
    if early~=(ARGV[7]=='early') then return 'changed' end
    if tonumber(redis.call('TIME')[1]) >= tonumber(ARGV[12]) then return 'closed' end
    redis.call('HSET',KEYS[6],unpack(ARGV,13))
    redis.call('SET',KEYS[8],ARGV[11])
    redis.call('LPUSH',KEYS[7],ARGV[6])
    redis.call('HSET',KEYS[3],ARGV[5],ARGV[6])
    if early then redis.call('SADD',KEYS[4],ARGV[6]) end
    redis.call('HDEL',KEYS[5],ARGV[5])
    return 'reserved'`,
    8,
    ...sharedKeys,
    "pushtakim:checkout:" + checkoutReference,
    "pushtakim:checkout:refs",
    quickPaymentPrivateKey(checkoutReference),
    ...args,
    checkoutReference,
    early ? "early" : "regular",
    cycle.earlyEnabled ? "yes" : "no",
    Date.parse(cycle.earlyUntil) / 1000,
    cycle.earlyLimit,
    JSON.stringify(privateData),
    Date.parse(cycle.enrollmentUntil) / 1000,
    ...fields,
  ]);
  if (result !== "reserved") {
    if (result.startsWith("PT-DUBNOV-")) {
      const previous = await getQuickPaymentPrivate(result);
      if (
        previous?.fingerprint === fingerprint &&
        previous.state === "ready" &&
        previous.paymentUrl &&
        Date.parse(previous.paymentUrlExpiresAt || "") > Date.now()
      ) {
        const [token, status] = await redisCommand<string[]>([
          "HMGET",
          "pushtakim:checkout:" + result,
          "statusAccessToken",
          "status",
        ]);
        if (status !== "pending_payment")
          throw new EnrollmentError(
            409,
            "בקשה זו כבר טופלה. פנו לצוות לבירור.",
          );
        return {
          paymentUrl: previous.paymentUrl,
          checkoutReference: result,
          statusAccessToken: token,
        };
      }
    }
    throw new EnrollmentError(
      409,
      result === "full"
        ? "הקבוצה מלאה. רעננו כדי להצטרף לרשימת ההמתנה."
        : "בדקו זמינות מחדש. אם כבר התחלתם בתשלום, פנו לצוות.",
    );
  }
  const payment = await createGrowQuickPayment(record, fullName, callbackKey);
  await saveQuickPaymentPrivate(checkoutReference, {
    ...privateData,
    state: "ready",
    paymentUrl: payment.url,
    processId: payment.processId,
    processToken: payment.processToken,
    paymentUrlExpiresAt: new Date(Date.now() + 9 * 60000).toISOString(),
  });
  return { paymentUrl: payment.url, checkoutReference, statusAccessToken };
}
