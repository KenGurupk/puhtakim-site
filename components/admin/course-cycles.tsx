"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { CheckoutIntent } from "@/lib/checkout-intents";
import { january, type Cycle } from "@/lib/course-catalog";
import type { WaitEntry } from "@/lib/course-enrollment";

type Inventory = Cycle & {
  occupied: number;
  verifiedPayments: number;
  waiting: WaitEntry[];
};
type Catalog = { active: string; cycles: Inventory[] };
const field = "rounded-lg border border-white/30 bg-black p-2";
const labels: Record<keyof Cycle, string> = {
  id: "מזהה מחזור",
  venue: "מיקום",
  start: "שעת התחלה",
  end: "שעת סיום",
  dates: "תאריכים בסדר עולה, מופרדים בפסיק",
  capacity: "קיבולת כוללת",
  regular: "מחיר רגיל",
  early: "מחיר מוקדם",
  earlyEnabled: "הפעלת Early Bird",
  earlyLimit: "מכסה מוקדמת",
  earlyUntil: "סיום ההטבה (ISO עם אזור זמן)",
  enrollmentUntil: "סיום ההרשמה (ISO עם אזור זמן)",
  continuation: "מחיר חודש המשך",
};
export function CourseCycles({
  purchases,
  onView,
}: {
  purchases: CheckoutIntent[];
  onView: (ref: string) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [message, setMessage] = useState("");
  const [group, setGroup] = useState("adult"),
    [id, setId] = useState(""),
    [pay, setPay] = useState(""),
    [state, setState] = useState("");
  const [edit, setEdit] = useState<Cycle | null>(null);
  async function request(body?: unknown) {
    try {
      const res = await fetch(
        "/api/admin/course-cycles",
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : { cache: "no-store" },
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      setCatalog(data);
      setMessage(body ? "השינויים נשמרו." : "");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "הנתונים אינם זמינים.");
    }
  }
  useEffect(() => {
    void request();
  }, []);
  const adult = group === "adult";
  const cycles = catalog?.cycles || [];
  const filtered = purchases.filter(
    (p) =>
      (adult
        ? p.productType === "activity_course"
        : p.productType === "dubnov_kids_class") &&
      (!id || (adult ? p.course?.cycleId : p.classMonth) === id),
  );
  const rows = filtered.filter(
    (p) =>
      (!pay || p.status === pay) &&
      (!state || (p.status === "paid" ? "confirmed" : "pending") === state),
  );
  const chosen = cycles.filter((c) => !id || c.id === id);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const c = { ...january };
    for (const k of Object.keys(january) as (keyof Cycle)[]) {
      const value = String(f.get(k) ?? "").trim();
      Object.assign(c, {
        [k]:
          k === "dates"
            ? value.split(",").map((s) => s.trim())
            : k === "earlyEnabled"
              ? f.has(k)
              : typeof january[k] === "number"
                ? Number(value)
                : value,
      });
    }
    await request({ action: "save", cycle: c, activate: f.has("activate") });
  }
  return (
    <section className="mt-8 grid gap-4 rounded-3xl border border-white/20 bg-zinc-950 p-5">
      <h2 className="text-3xl font-black">ניהול חוגים ומחזורים</h2>
      <div className="flex flex-wrap gap-3">
        <label>
          קבוצה{" "}
          <select
            className={field}
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setId("");
              setState("");
            }}
          >
            <option value="adult">תנועה לבוגרים</option>
            <option value="kids">דובנוב ילדים</option>
          </select>
        </label>
        <label>
          מחזור{" "}
          <select
            className={field}
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            <option value="">כל המחזורים</option>
            {(adult
              ? cycles.map((c) => c.id)
              : [
                  ...new Set(
                    purchases
                      .filter((p) => p.productType === "dubnov_kids_class")
                      .map((p) => p.classMonth)
                      .filter(Boolean),
                  ),
                ]
            ).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          תשלום{" "}
          <select
            className={field}
            value={pay}
            onChange={(e) => setPay(e.target.value)}
          >
            <option value="">הכול</option>
            <option value="paid">שולם</option>
            <option value="pending_payment">ממתין</option>
            <option value="failed">נכשל</option>
            <option value="cancelled">בוטל</option>
          </select>
        </label>
        <label>
          הרשמה{" "}
          <select
            className={field}
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="">הכול</option>
            <option value="confirmed">מאושרת</option>
            <option value="pending">טרם אושרה</option>
            {adult && <option value="wait">רשימת המתנה</option>}
          </select>
        </label>
      </div>
      <p>
        הכנסה מתשלומים מאומתים במחזורים שנבחרו ·{" "}
        {filtered
          .filter((p) => p.status === "paid" && p.paymentVerifiedAt)
          .reduce((sum, p) => sum + p.price, 0)}{" "}
        ₪
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-right">
          <thead>
            <tr>
              {[
                "מתאמן",
                "מחזור",
                "מסלול",
                "סכום",
                "תשלום",
                "מקור הקמפיין",
                "טופס",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.checkoutReference}>
                <td>{p.fullName}</td>
                <td>{p.course?.cycleId || p.classMonth}</td>
                <td>
                  {p.course
                    ? p.course.tier === "early"
                      ? "Early Bird"
                      : "רגיל"
                    : p.ticketName}
                </td>
                <td>{p.price} ₪</td>
                <td>
                  {
                    {
                      paid: "שולם",
                      pending_payment: "ממתין",
                      pending_cash: "ממתין",
                      failed: "נכשל",
                      cancelled: "בוטל",
                    }[p.status]
                  }
                </td>
                <td>{p.utm.utm_campaign || p.utm.utm_source || "—"}</td>
                <td>
                  <button
                    type="button"
                    className="underline"
                    onClick={() => onView(p.checkoutReference)}
                  >
                    הצגת הרשמה
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adult &&
        chosen.map((c) => (
          <div key={c.id} className="border-t border-white/15 pt-3">
            <p>
              {c.id} · {c.capacity - c.occupied} מקומות פנויים מתוך {c.capacity}{" "}
              · {c.waiting.length} בהמתנה · {c.verifiedPayments} תשלומים מאומתים
            </p>
            {(!state || state === "wait") && (
              <ul>
                {c.waiting.map((w) => (
                  <li key={w.id}>
                    {w.fullName} · {w.phone} · {w.email}{" "}
                    <button
                      className="underline"
                      onClick={() => {
                        if (confirm("להסיר את הפנייה מרשימת ההמתנה?"))
                          void request({
                            action: "remove",
                            cycleId: c.id,
                            id: w.id,
                          });
                      }}
                    >
                      הסרה מהרשימה
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button className="underline" onClick={() => setEdit(c)}>
              עריכת מחזור
            </button>
          </div>
        ))}
      {adult && catalog && (
        <button
          className="justify-self-start underline"
          onClick={() =>
            setEdit({ ...january, id: "", dates: [], earlyEnabled: false })
          }
        >
          מחזור חדש
        </button>
      )}
      {adult && edit && (
        <form
          key={edit.id}
          onSubmit={save}
          className="grid gap-3 sm:grid-cols-2"
        >
          {(Object.keys(january) as (keyof Cycle)[]).map((k) => (
            <label key={k} className="grid gap-1">
              {labels[k]}
              {k === "earlyEnabled" ? (
                <input type="checkbox" name={k} defaultChecked={edit[k]} />
              ) : (
                <input
                  required
                  className={field}
                  type={
                    typeof january[k] === "number"
                      ? "number"
                      : k === "start" || k === "end"
                        ? "time"
                        : "text"
                  }
                  name={k}
                  readOnly={k === "id" && !!edit.id}
                  defaultValue={String(edit[k])}
                />
              )}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              name="activate"
              defaultChecked={edit.id === catalog?.active}
            />{" "}
            הצגת המחזור בעמוד ההרשמה
          </label>
          <button className={field}>שמירת מחזור</button>
        </form>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
