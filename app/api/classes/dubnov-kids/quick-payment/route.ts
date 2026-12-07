import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  parseQuickPaymentInput,
  findQuickPaymentRegistration,
} from "@/lib/dubnov-quick-payment";
import { makeSandbox, createMakePayment } from "@/lib/make-checkout";
import {
  trainingProducts,
  trainingQuote,
  classSchedule,
  type TrainingProduct,
} from "@/lib/training-price";
import {
  getCentralStorageStatus,
  getSalesRecord,
  listSalesRecords,
  redisCommand,
  saveSalesRecord,
  type SalesRecord,
} from "@/lib/sales-db";
import {
  getQuickPaymentPrivate,
  quickPaymentFingerprint,
  quickPaymentIdempotencyKey,
  quickPaymentRateLimit,
  saveQuickPaymentPrivate,
  withQuickPaymentLock,
  type QuickPaymentPrivate,
} from "@/lib/dubnov-quick-payment-store";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};

export async function POST(request: Request) {
  if (!getCentralStorageStatus().configured || !makeSandbox())
    return NextResponse.json(
      { error: "התשלום המהיר עדיין אינו זמין. פנו לקן־גורו." },
      { status: 503, headers },
    );
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      // Next may use an internal HTTP origin behind a proxy; compare against the actual HTTP Host.
      if (
        new URL(origin).host !==
        (request.headers.get("host") || new URL(request.url).host)
      )
        return NextResponse.json(
          { error: "בקשה לא מורשית." },
          { status: 403, headers },
        );
    } catch {
      return NextResponse.json(
        { error: "בקשה לא מורשית." },
        { status: 403, headers },
      );
    }
  }
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    if (!(await quickPaymentRateLimit("checkout:" + clientIp)))
      return NextResponse.json(
        { error: "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות." },
        { status: 429, headers },
      );
    const body = await request.json().catch(() => null);
    const product: TrainingProduct =
      body?.product === undefined ? "single" : body.product;
    if (!Object.hasOwn(trainingProducts, product))
      return NextResponse.json(
        { error: "סוג רכישה לא תקין." },
        { status: 400, headers },
      );
    const input = parseQuickPaymentInput(body);
    if (!input)
      return NextResponse.json(
        { error: "בדקו את פרטי הזיהוי, החודש, מספר האימונים ואישור הבריאות." },
        { status: 400, headers },
      );
    const records = await listSalesRecords();
    const original = findQuickPaymentRegistration(records, input);
    if (!original) {
      return NextResponse.json(
        {
          code: "registration_required",
          error: "לא נמצאה הרשמה מלאה התואמת לפרטים. יש להשלים הרשמה ראשונה.",
        },
        { status: 400, headers },
      );
    }
    const registrationId = original.checkoutReference;
    const identityKey = quickPaymentIdempotencyKey(
      registrationId,
      input.idempotencyKey,
    );
    const fingerprint = quickPaymentFingerprint({
      registrationId,
      product,
      month: input.month,
      sessions: input.sessions,
      healthStatus: input.healthStatus,
      healthUpdate: input.healthUpdate,
    });
    // Serialize eligibility and capacity decisions across all dynamic purchases for this group.
    const prepared = await withQuickPaymentLock(
      "make:dubnov-kids:reserve",
      async () => {
        const existingReference = await redisCommand<string | null>([
          "GET",
          identityKey,
        ]);
        if (existingReference && body.operation !== "quote") {
          const privateData = await getQuickPaymentPrivate(existingReference);
          const existing = await getSalesRecord(existingReference);
          if (
            !privateData ||
            !existing ||
            privateData.fingerprint !== fingerprint
          )
            return NextResponse.json(
              { error: "פרטי התשלום השתנו. פתחו את הטופס מחדש." },
              { status: 409, headers },
            );
          if (existing.status === "paid")
            return NextResponse.json(
              { error: "התשלום הזה כבר אושר. אין צורך לשלם שוב." },
              { status: 409, headers },
            );
          if (
            !privateData.makeLinkId ||
            privateData.state !== "ready" ||
            !privateData.paymentUrl ||
            Date.parse(privateData.paymentUrlExpiresAt || "") <= Date.now()
          )
            return NextResponse.json(
              {
                error:
                  "קישור התשלום אינו זמין או שפג תוקפו. פתחו את הטופס מחדש.",
              },
              { status: 409, headers },
            );
          return NextResponse.json(
            {
              checkoutReference: existingReference,
              statusAccessToken: existing.statusAccessToken,
              paymentUrl: privateData.paymentUrl,
              amount: existing.price,
            },
            { headers },
          );
        }
        const current = await listSalesRecords();
        const today = new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Asia/Jerusalem",
        }).format(new Date());
        let quote;
        try {
          quote = trainingQuote(
            product,
            input.month,
            input.sessions,
            original,
            current,
            today,
            classSchedule(),
          );
        } catch (e) {
          return NextResponse.json(
            { error: e instanceof Error ? e.message : "אין הצעה זמינה." },
            { status: 409, headers },
          );
        }
        if (body.operation === "quote")
          return NextResponse.json(
            {
              amount: quote.total,
              unitPrice: quote.unitPrice,
              sessions: quote.sessions,
            },
            { headers },
          );
        if (product !== "single" && body.expectedTotal !== quote.total)
          return NextResponse.json(
            { error: "ההצעה השתנתה. בדקו את הסכום מחדש." },
            { status: 409, headers },
          );
        if (
          current.some(
            (r) =>
              r.registrationId === registrationId &&
              r.classMonth === input.month &&
              r.trainingProduct === product &&
              r.sessionCount === quote.sessions &&
              r.status === "pending_payment",
          )
        )
          return NextResponse.json(
            {
              error:
                "כבר קיימת הזמנה ממתינה לפרטים האלה. אם שילמתם, המתינו לאישור או פנו לצוות.",
            },
            { status: 409, headers },
          );
        const now = new Date().toISOString();
        const checkoutReference =
          "PT-DUBNOV-" + randomBytes(16).toString("hex");
        const statusAccessToken = randomBytes(24).toString("hex");
        const privateData: QuickPaymentPrivate = {
          registrationId,
          healthStatus: input.healthStatus,
          healthUpdate: input.healthUpdate,
          healthConfirmedAt: now,
          fingerprint,
          state: "creating",
          callbackKey: randomBytes(24).toString("hex"),
        };
        const record: SalesRecord = {
          checkoutReference,
          registrationId,
          createdAt: now,
          updatedAt: now,
          fullName: original.fullName,
          phone: input.guardianPhone,
          email: original.email,
          dateOfBirth: original.dateOfBirth,
          ticketType: "dubnov-kids",
          ticketName: quote.description,
          price: quote.total,
          selectedEventIds: [],
          selectedEvents: [],
          status: "pending_payment",
          paymentProvider: "grow",
          productType: "dubnov_kids_class",
          classPlan:
            product === "intro120" || product === "trial70"
              ? "trial"
              : product === "prorated"
                ? "monthly"
                : "single",
          classMonth: input.month,
          groupId: "dubnov-kids",
          trainingProduct: product,
          purchaseKind: "existing_single",
          sessionCount: quote.sessions,
          unitPrice: quote.unitPrice,
          statusAccessToken,
          registrationSource: "Website Purchase",
          sourcePage: "/classes/dubnov-kids/quick-payment",
          ctaId: "dubnov-kids-quick-payment",
          utm: {},
        };
        // Keep the original declaration untouched; save the new confirmation/update before opening Grow.
        await saveQuickPaymentPrivate(checkoutReference, privateData);
        await saveSalesRecord(record);
        await redisCommand(["SET", identityKey, checkoutReference]);
        return {
          checkoutReference,
          privateData,
          record,
          quote,
          statusAccessToken,
        };
      },
    );
    if (prepared instanceof NextResponse) return prepared;
    const { checkoutReference, privateData, record, quote, statusAccessToken } =
      prepared;
    try {
      const payment = await createMakePayment({
        reference: checkoutReference,
        groupId: "dubnov-kids",
        product,
        title: quote.description,
        quantity: product === "prorated" ? 1 : quote.sessions,
        unitPrice: quote.unitPrice,
        amount: quote.total,
        fullName: original.compliance?.guardianName || "",
        phone: record.phone,
        returnPath: "/classes/dubnov-kids/quick-payment/complete",
      });
      await saveQuickPaymentPrivate(checkoutReference, {
        ...privateData,
        state: "ready",
        paymentUrl: payment.url,
        makeLinkId: payment.linkId,
        paymentUrlExpiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
      });
      return NextResponse.json(
        {
          checkoutReference,
          statusAccessToken,
          paymentUrl: payment.url,
          amount: quote.total,
        },
        { headers },
      );
    } catch (error) {
      const code =
        error instanceof Error &&
        [
          "MAKE_CONFIGURATION",
          "MAKE_LIMIT",
          "MAKE_UNAVAILABLE",
          "MAKE_MAPPING",
        ].includes(error.message)
          ? error.message
          : "MAKE_UNAVAILABLE";
      // A network timeout may occur after Grow has created a process. Do not retry creating it silently.
      await saveQuickPaymentPrivate(checkoutReference, {
        ...privateData,
        state: "unknown",
      });
      await redisCommand([
        "HSET",
        "pushtakim:checkout:" + checkoutReference,
        "growPaymentStatus",
        code,
      ]);
      return NextResponse.json(
        {
          error:
            "לא הצלחנו לפתוח את התשלום. לא התקבל אישור תשלום. נסו שוב מאוחר יותר או פנו לקן־גורו.",
          code,
        },
        { status: 502, headers },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "לא הצלחנו לפתוח את התשלום. נסו שוב בעוד כמה דקות." },
      { status: 503, headers },
    );
  }
}
