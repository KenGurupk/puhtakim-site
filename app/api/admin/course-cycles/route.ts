import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import {
  courseAdminData,
  removeWaiting,
  storageReady,
  updateCycle,
} from "@/lib/course-enrollment";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
async function handle(req: NextRequest) {
  if (!(await hasAdminSession(req)))
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  if (!storageReady())
    return NextResponse.json(
      { error: "מסד החוגים אינו מחובר." },
      { status: 503, headers },
    );
  try {
    if (req.method === "POST") {
      const origin = req.headers.get("origin");
      if (
        !req.headers.get("content-type")?.includes("application/json") ||
        (origin && new URL(origin).host !== req.headers.get("host"))
      )
        return NextResponse.json(
          { error: "בקשה לא מורשית." },
          { headers, status: 403 },
        );
      const body = await req.json();
      if (
        body.action === "remove" &&
        /^[a-z0-9-]{1,48}$/.test(body.cycleId) &&
        /^[a-f0-9]{64}$/.test(body.id)
      )
        await removeWaiting(body.cycleId, body.id);
      else if (
        body.action !== "save" ||
        !(await updateCycle(body.cycle, body.activate === true))
      )
        return NextResponse.json(
          {
            error:
              "בדקו את התאריכים, המחירים והקיבולת ביחס למקומות שכבר נשמרו.",
          },
          { status: 400, headers },
        );
    }
    return NextResponse.json(await courseAdminData(), { headers });
  } catch {
    return NextResponse.json(
      { error: "לא הצלחנו לגשת לנתוני המחזורים." },
      { headers, status: 503 },
    );
  }
}
export const GET = handle;
export const POST = handle;
