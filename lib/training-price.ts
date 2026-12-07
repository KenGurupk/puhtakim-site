import {
  calculateDubnovProratedPrice,
  dubnovKidsConfig as group,
} from "./dubnov-kids";
import { quickPaymentQuote, normalizeQuickPhone } from "./dubnov-quick-payment";
import type { CheckoutIntent } from "./checkout-intents";

export const trainingProducts = {
  single: "אימון חד־פעמי",
  trial70: "אימון ניסיון",
  intro120: "סדנת היכרות ואימון ניסיון",
  prorated: "הצטרפות באמצע החודש",
};
export type TrainingProduct = keyof typeof trainingProducts;
export function sameChild(
  row: CheckoutIntent,
  name: string,
  birth: string | undefined,
  phone: string,
) {
  const normalize = (value: string) =>
    value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return (
    row.ticketType === "dubnov-kids" &&
    normalize(row.fullName) === normalize(name) &&
    row.dateOfBirth === birth &&
    normalizeQuickPhone(row.compliance?.guardianPhone || row.phone) ===
      normalizeQuickPhone(phone)
  );
}
// Legacy inventory counts settled sales. A new training order must not consume
// a second group place for the same registration, or a place in another month.
export function occupiedTrainingPlaces(
  records: CheckoutIntent[],
  month: string,
) {
  const legacy = records.filter(
    (r) =>
      r.ticketType === "dubnov-kids" &&
      !r.trainingProduct &&
      r.status === "paid",
  );
  const extra = new Set<string>();
  for (const row of records) {
    if (!row.trainingProduct || row.classMonth !== month || !row.registrationId)
      continue;
    if (
      row.status !== "paid" &&
      !(row.status === "pending_payment" && row.trainingProduct !== "single")
    )
      continue;
    if (
      !legacy.some(
        (r) =>
          r.checkoutReference === row.registrationId ||
          sameChild(r, row.fullName, row.dateOfBirth, row.phone),
      )
    )
      extra.add(row.registrationId);
  }
  return legacy.length + extra.size;
}

export function trainingQuote(
  product: TrainingProduct,
  month: string,
  count: number,
  original: CheckoutIntent,
  records: CheckoutIntent[],
  today: string,
  schedule: readonly string[],
) {
  const same = records.filter(
    (r) =>
      r.registrationId === original.checkoutReference ||
      sameChild(
        r,
        original.fullName,
        original.dateOfBirth,
        original.compliance?.guardianPhone || original.phone,
      ),
  );
  if (product === "single")
    return quickPaymentQuote(original.fullName, month, count);
  if (product === "trial70" || product === "intro120") {
    if (
      count !== 1 ||
      same.some(
        (r) =>
          r.status === "paid" ||
          (r.status === "pending_payment" &&
            (r.classPlan === "trial" ||
              r.trainingProduct === "trial70" ||
              r.trainingProduct === "intro120")),
      )
    )
      throw Error(
        "אימון היכרות זמין פעם אחת למצטרפים חדשים. בדקו גם אם קיים תשלום ממתין.",
      );
    const occupied = occupiedTrainingPlaces(records, month);
    if (group.capacity - occupied <= 1)
      throw Error("המקום האחרון בקבוצה שמור למנוי.");
    const price = product === "trial70" ? 70 : group.plans.trial.price;
    return {
      sessions: 1,
      total: price,
      unitPrice: price,
      description: trainingProducts[product] + " · " + month,
    };
  }
  if (count !== 1) throw Error("החיוב היחסי הוא עבור חבילת מפגשים אחת.");
  if (
    month !== today.slice(0, 7) ||
    !schedule.some((d) => d.startsWith(month) && d < today)
  )
    throw Error("אין לוח אימונים מאומת להצטרפות באמצע החודש שנבחר.");
  const remaining = schedule.filter(
    (d) => d.startsWith(month) && d >= today,
  ).length;
  if (
    !remaining ||
    same.some(
      (r) =>
        r.classMonth === month &&
        ((r.classPlan === "monthly" && r.status === "paid") ||
          (r.trainingProduct === "prorated" &&
            ["paid", "pending_payment"].includes(r.status))),
    )
  )
    throw Error("אין יתרת מחזור זמינה לתשלום.");
  const trialAlreadyPaid = same.some(
    (r) =>
      r.classMonth === month &&
      r.classPlan === "trial" &&
      r.status === "paid" &&
      r.price === 120,
  );
  const total = calculateDubnovProratedPrice({
    remainingSessions: remaining,
    trialAlreadyPaid,
  });
  if (!total) throw Error("לא נותר סכום לתשלום.");
  return {
    sessions: remaining,
    unitPrice: total,
    total,
    description:
      trainingProducts.prorated + " · " + month + " · " + remaining + " מפגשים",
  };
}

export function classSchedule(): string[] {
  const defaults = group.sessionDates.map(
    (d) => group.month + "-" + d.split(".")[0].padStart(2, "0"),
  );
  const dates =
    process.env.DUBNOV_SESSION_DATES?.split(",").map((s) => s.trim()) ??
    defaults;
  if (
    dates.some(
      (d) =>
        !/^\d{4}-\d\d-\d\d$/.test(d) ||
        !Number.isFinite(Date.parse(d)) ||
        !new Date(d).toISOString().startsWith(d),
    )
  )
    return [];
  return [...new Set(dates)];
}
