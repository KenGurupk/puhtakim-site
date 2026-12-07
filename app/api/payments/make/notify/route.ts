import { NextResponse } from "next/server";
import { makeSandbox } from "@/lib/make-checkout";
import { getQuickPaymentPrivate } from "@/lib/dubnov-quick-payment-store";
import { redisCommand, verifySecret } from "@/lib/sales-db";

const reply = (status: number, result: string) =>
  NextResponse.json(
    { result },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
export async function POST(request: Request) {
  if (!makeSandbox() || process.env.MAKE_NOTIFY_VERIFIED !== "true")
    return reply(503, "verification_disabled");
  if (
    !verifySecret(
      request.headers.get("authorization"),
      "Bearer " + process.env.MAKE_NOTIFY_SECRET,
    )
  )
    return reply(401, "unauthorized");
  const data = await request.json().catch(() => null);
  if (
    !data ||
    !/^PT-DUBNOV-[a-f0-9]{32}$/.test(data.orderId) ||
    typeof data.transactionId !== "string" ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(data.transactionId) ||
    data.currency !== "ILS" ||
    !["paid","failed","cancelled"].includes(data.status) ||
    !Number.isSafeInteger(data.amountAgorot) ||
    data.amountAgorot <= 0
  )
    return reply(422, "invalid_evidence");
  const receipt = data.receiptNumber ?? "";
  if (
    (receipt && data.status!=="paid") || typeof receipt !== "string" ||
    (receipt && !/^[a-zA-Z0-9/-]{1,80}$/.test(receipt))
  )
    return reply(422, "invalid_receipt");
  try {
    const process = await getQuickPaymentPrivate(data.orderId);
    if (!process?.makeLinkId || process.makeLinkId !== data.linkId)
      return reply(409, "link_unconfirmed");
    // The Make scenario must independently authenticate the Grow evidence before forwarding it.
    // The paid sales row is the entitlement. Replay may acknowledge it but never adds units.
    const result = await redisCommand<string>([
      "EVAL",
      `
      if redis.call('HGET',KEYS[1],'purchaseKind')~='existing_single' then return 'order_mismatch' end
      local price=tonumber(redis.call('HGET',KEYS[1],'price'))
      if not price or price*100~=tonumber(ARGV[1]) then
        if redis.call('HGET',KEYS[1],'status')=='pending_payment' then redis.call('HSET',KEYS[1],'growPaymentStatus','MAKE_AMOUNT_REVIEW') end
        return 'amount_mismatch'
      end
      local owner=redis.call('GET',KEYS[2])
      if owner and owner~=ARGV[2] then return 'transaction_conflict' end
      local status=redis.call('HGET',KEYS[1],'status')
      if ARGV[6]~='paid' then
        if status=='pending_payment' then redis.call('HSET',KEYS[1],'growPaymentStatus','MAKE_'..string.upper(ARGV[6]),'updatedAt',ARGV[4]) end
        return 'recorded'
      end
      if status=='paid' and redis.call('HGET',KEYS[1],'growTransactionId')==ARGV[3] then
        local prev=redis.call('HGET',KEYS[1],'growReceiptNumber')
        if ARGV[5]~='' and prev and prev~='' and prev~=ARGV[5] then return 'receipt_conflict' end
        if ARGV[5]~='' then redis.call('HSET',KEYS[1],'growReceiptNumber',ARGV[5]) end
        return 'recorded'
      end
      if status~='pending_payment' then return 'review_required' end
      redis.call('SET',KEYS[2],ARGV[2])
      redis.call('HSET',KEYS[1],'status','paid','growTransactionId',ARGV[3],'growPaymentAmount',price,'growPaymentStatus','שולם','growReceiptNumber',ARGV[5],'paymentMatchMethod','grow-make','paymentVerifiedAt',ARGV[4],'updatedAt',ARGV[4])
      return 'recorded'`,
      2,
      "pushtakim:checkout:" + data.orderId,
      "pushtakim:grow:transaction:" + data.transactionId,
      data.amountAgorot,
      data.orderId,
      data.transactionId,
      new Date().toISOString(),
      receipt,
      data.status,
    ]);
    return reply(result === "recorded" ? 200 : 409, result);
  } catch {
    return reply(503, "retry_later");
  }
}
