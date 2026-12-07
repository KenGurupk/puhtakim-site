import "server-only";
import { validateGrowHostedPaymentUrl } from "./grow-quick-payment-config";

export function makeSandbox() {
  if (
    process.env.MAKE_CHECKOUT_ENABLED !== "true" ||
    process.env.GROW_PAYMENT_MODE !== "sandbox" ||
    process.env.VERCEL_ENV === "production"
  )
    return null;
  try {
    const hook = new URL(process.env.MAKE_CREATE_WEBHOOK_URL || "");
    const site = new URL(process.env.MAKE_RETURN_ORIGIN || "");
    const key = process.env.MAKE_CREATE_API_KEY;
    if (
      hook.protocol !== "https:" ||
      !/^hook\.[a-z0-9-]+\.make\.com$/.test(hook.hostname) ||
      hook.username ||
      hook.password ||
      hook.port ||
      hook.pathname.length < 2 ||
      hook.search ||
      hook.hash
    )
      return null;
    if (
      site.origin !== process.env.MAKE_RETURN_ORIGIN ||
      site.protocol !== "https:" ||
      /(^|\.)pushtakim\.co\.il$/.test(site.hostname) ||
      !key ||
      !process.env.MAKE_NOTIFY_SECRET ||
      process.env.MAKE_NOTIFY_SECRET.length < 32 ||
      key === process.env.MAKE_NOTIFY_SECRET
    )
      return null;
    return { hook: hook.href, site: site.origin, key };
  } catch {
    return null;
  }
}

export type MakeOrder = {
  reference: string;
  groupId: string;
  product: string;
  title: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  fullName: string;
  phone: string;
  returnPath: string;
};
export async function createMakePayment(order: MakeOrder) {
  const config = makeSandbox();
  if (
    !config ||
    !Number.isInteger(order.quantity) ||
    order.quantity < 1 ||
    order.quantity * order.unitPrice !== order.amount ||
    order.amount <= 0
  )
    throw Error("MAKE_CONFIGURATION");
  const response = await fetch(config.hook, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
    headers: {
      "Content-Type": "application/json",
      "x-make-apikey": config.key,
    },
    body: JSON.stringify({
      orderId: order.reference,
      groupId: order.groupId,
      product: order.product,
      title: order.title,
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      total: order.amount,
      currency: "ILS",
      payer: { fullName: order.fullName, phone: order.phone },
      successUrl:
        config.site + order.returnPath + "?reference=" + order.reference,
    }),
  });
  if (!response.ok)
    throw Error(
      response.status === 429 || response.status === 402
        ? "MAKE_LIMIT"
        : "MAKE_UNAVAILABLE",
    );
  const result = await response.json();
  if (
    result.orderId !== order.reference ||
    !validateGrowHostedPaymentUrl(result.paymentUrl, "sandbox") ||
    typeof result.linkId !== "string" ||
    !/^[A-Za-z0-9_-]{1,150}$/.test(result.linkId)
  )
    throw Error("MAKE_MAPPING");
  return { url: String(result.paymentUrl), linkId: String(result.linkId) };
}
