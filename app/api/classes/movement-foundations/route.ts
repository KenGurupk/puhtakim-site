import { NextResponse } from "next/server";
import {
  courseOffer,
  enroll,
  EnrollmentError,
  storageReady,
} from "@/lib/course-enrollment";
import { quickPaymentRateLimit } from "@/lib/dubnov-quick-payment-store";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  return NextResponse.json(await courseOffer(), { headers });
}
export async function POST(request: Request) {
  try {
    if (!storageReady())
      throw new EnrollmentError(503, "ההרשמה עדיין לא פתוחה.");
    if (!request.headers.get("content-type")?.includes("application/json"))
      throw new EnrollmentError(415, "בקשה לא תקינה.");
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host"))
      throw new EnrollmentError(403, "בקשה לא מורשית.");
    if (
      !(await quickPaymentRateLimit(
        "course:" +
          (request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown"),
      ))
    )
      throw new EnrollmentError(429, "נסו שוב בעוד דקה.");
    const data = await request.json().catch(() => null);
    if (!data || typeof data !== "object")
      throw new EnrollmentError(400, "בדקו את פרטי ההרשמה.");
    return NextResponse.json(await enroll(data), { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof EnrollmentError
            ? e.message
            : "מצב ההרשמה אינו זמין. אם התחלתם לשלם, פנו לצוות לפני ניסיון נוסף.",
      },
      { headers, status: e instanceof EnrollmentError ? e.status : 503 },
    );
  }
}
