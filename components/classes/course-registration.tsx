"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { type Offer } from "@/lib/course-catalog";
import { healthQuestions } from "@/lib/registration-form";
import { getUtmParams, trackCheckoutEvent } from "@/lib/checkout-intents";

const inputClass =
  "mt-1 block w-full rounded-xl border border-white/30 bg-black px-4 py-3 text-white";
export function CourseRegistration({ initial }: { initial: Offer }) {
  const [offer, setOffer] = useState(initial),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const started = useRef(false),
    attempt = useRef(""),
    seen = useRef(false);
  const c = offer.cycle,
    full = offer.free === 0,
    price = offer.tier === "early" ? c.early : c.regular;
  const open = !offer.closed && offer.free !== null && (full || offer.enabled);
  async function refresh() {
    try {
      const res = await fetch("/api/classes/movement-foundations", {
        cache: "no-store",
      });
      if (res.ok) setOffer(await res.json());
    } catch {
      /* Checkout rechecks every quote. */
    }
  }
  useEffect(() => {
    if (!seen.current) {
      seen.current = true;
      trackCheckoutEvent("course_view", {
        ticket_type: "movement-foundations",
      });
    }
    const link = document.getElementById("course-enrollment-link");
    const click = () =>
      trackCheckoutEvent("course_registration_click", {
        ticket_type: "movement-foundations",
      });
    link?.addEventListener("click", click);
    const timer = setInterval(refresh, 60000);
    return () => {
      link?.removeEventListener("click", click);
      clearInterval(timer);
    };
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !open) return;
    setBusy(true);
    setMessage("");
    const f = new FormData(e.currentTarget);
    if (!attempt.current) attempt.current = crypto.randomUUID();
    try {
      const res = await fetch("/api/classes/movement-foundations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId: c.id,
          revision: offer.revision,
          tier: offer.tier,
          amount: price,
          attempt: attempt.current,
          waitlist: full,
          fullName: f.get("fullName"),
          phone: f.get("phone"),
          email: f.get("email"),
          utm: getUtmParams(),
          answers: healthQuestions.map((_, i) => f.get("q" + i)),
          health: f.has("health"),
          terms: f.has("terms"),
          cycleTerms: f.has("cycleTerms"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error);
        await refresh();
        return;
      }
      if (data.waitlisted) {
        setMessage(
          "בקשת ההצטרפות לרשימת ההמתנה התקבלה. הצוות ייצור קשר כשיתפנה מקום.",
        );
        return;
      }
      sessionStorage.setItem(
        "pushtakim:quick-payment:" + data.checkoutReference,
        data.statusAccessToken,
      );
      window.location.assign(data.paymentUrl);
    } catch {
      setMessage("לא ניתן לבדוק את מצב הבקשה. אם התחלתם לשלם, פנו לצוות.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="registration"
      className="mt-12 scroll-mt-24 rounded-3xl border border-white/20 bg-zinc-950 p-5 md:p-9"
    >
      <h2 className="text-3xl font-black">
        {full ? "רשימת המתנה" : "הרשמה למחזור"}
      </h2>
      <p className="mt-4">
        מחיר רגיל <strong>{c.regular} ₪</strong> למחזור של {c.dates.length}{" "}
        מפגשים.
      </p>
      {c.earlyEnabled &&
        (offer.tier === "early" ||
          (offer.tier === null && Date.now() < Date.parse(c.earlyUntil))) && (
          <p className="my-2">
            Early Bird / Founding Members · <strong>{c.early} ₪</strong> עד{" "}
            {new Date(c.earlyUntil).toLocaleDateString("he-IL", {
              timeZone: "Asia/Jerusalem",
            })}{" "}
            או עד גמר המכסה.
          </p>
        )}
      <p>
        {offer.free === null
          ? "מספר המקומות הפנויים אינו זמין כרגע."
          : `מקומות פנויים: ${offer.free} מתוך ${c.capacity}`}
      </p>
      {!open && (
        <p className="mt-3 font-bold text-amber-200">
          {offer.closed
            ? "ההרשמה למחזור הסתיימה."
            : "ההרשמה והתשלום עדיין לא פתוחים."}
        </p>
      )}
      <form
        onSubmit={submit}
        onChange={() => {
          if (!started.current) {
            started.current = true;
            trackCheckoutEvent("course_registration_start", {
              ticket_type: "movement-foundations",
            });
          }
        }}
      >
        <fieldset
          key={offer.revision + offer.tier}
          disabled={!open || busy}
          className="mt-6 grid gap-5"
        >
          <legend className="mb-3 font-bold">פרטי המתאמן או המתאמנת</legend>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["fullName", "שם מלא", "text", "name"],
              ["phone", "טלפון", "tel", "tel"],
              ["email", "אימייל", "email", "email"],
            ].map(([name, label, type, auto]) => (
              <label key={name}>
                {label}
                <input
                  className={inputClass}
                  name={name}
                  type={type}
                  autoComplete={auto}
                  maxLength={name === "email" ? 254 : 100}
                  required
                />
              </label>
            ))}
          </div>
          {!full && (
            <>
              <fieldset className="grid gap-4">
                <legend className="mb-3 text-xl font-bold">הצהרת בריאות</legend>
                {healthQuestions.map((q, i) => (
                  <fieldset key={q}>
                    <legend>{q}</legend>
                    {["no", "yes"].map((a) => (
                      <label
                        key={a}
                        className="ml-5 inline-flex items-center gap-2 py-2"
                      >
                        <input type="radio" name={"q" + i} required value={a} />
                        {a === "yes" ? "כן" : "לא"}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </fieldset>
              <label>
                <input name="health" type="checkbox" required /> אני מצהיר/ה
                שהמידע שמסרתי נכון ואעדכן את הצוות בשינוי רפואי.
              </label>
              <p>
                במהלך המפגש פועלים לפי הנחיות המאמן, בוחרים תרגול מתאים ועוצרים
                במקרה של כאב או אי־נוחות.
              </p>
              <label>
                <input name="terms" type="checkbox" required /> אני בגיר/ה
                ומאשר/ת את תנאי ההשתתפות.
              </label>
              <label>
                <input name="cycleTerms" type="checkbox" required /> אני מסכים/ה
                לתשלום חד־פעמי עבור המפגשים המפורטים. המקום יאושר לאחר אימות
                התשלום.
              </label>
            </>
          )}
          <button
            className="w-fit rounded-full bg-white px-7 py-3 font-black text-black disabled:opacity-50"
            disabled={!open || busy}
          >
            {full
              ? "הצטרפות לרשימת ההמתנה"
              : offer.tier
                ? `המשך לתשלום · ${price} ₪`
                : "המשך לתשלום"}
          </button>
        </fieldset>
        <p role="status" className="mt-4">
          {message}
        </p>
      </form>
    </section>
  );
}
