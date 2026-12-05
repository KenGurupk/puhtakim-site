import type { Metadata } from "next";
import Image from "next/image";
import { movement } from "@/lib/course-catalog";
import { courseOffer } from "@/lib/course-enrollment";
import { CourseRegistration } from "@/components/classes/course-registration";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: movement.title,
  description:
    "קורס יסודות התנועה בגינת דובנוב בתל אביב, גם למי שמתחילים בפעם הראשונה.",
};

export default async function MovementPage() {
  const offer = await courseOffer(),
    c = offer.cycle;
  const date = (d: string) =>
    new Intl.DateTimeFormat("he-IL", {
      timeZone: "Asia/Jerusalem",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(d + "T12:00:00Z"));
  const minutes = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return (
    <article
      dir="rtl"
      className="mx-auto max-w-6xl px-5 pb-24 pt-12 text-white md:pt-20"
    >
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div>
          <p
            lang="en"
            className="text-sm font-bold tracking-widest text-red-400"
          >
            {movement.english}
          </p>
          <h1 className="my-4 text-5xl font-black leading-tight md:text-7xl">
            {movement.title}
          </h1>
          <h2 className="text-2xl font-bold">{movement.subtitle}</h2>
          <p className="my-5 text-xl leading-9 text-zinc-300">
            יום שלם מול המחשב? נפגשים בגינה כדי להזיז את הגוף, להתחזק ולמצוא עוד
            דרכים ללכת, להתכופף ולקום בקלות. מתחילים בדיוק מהיכולת שיש היום.
          </p>
          <p>
            {c.venue} · {minutes(c.end) - minutes(c.start)} דקות למפגש
          </p>
          <a
            id="course-enrollment-link"
            href="#registration"
            className="mt-6 inline-block rounded-full bg-white px-7 py-3 font-black text-black"
          >
            {offer.free === 0 ? "לרשימת ההמתנה" : "להרשמה ולמחירים"}
          </a>
        </div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-3xl">
          {movement.video ? (
            <video
              className="h-full w-full object-cover"
              controls
              playsInline
              preload="none"
              poster={movement.poster}
              src={movement.video}
              aria-label="היכרות עם הקורס"
            />
          ) : (
            <Image
              src={movement.poster}
              alt="מתוך פעילות קהילת פושטקים"
              fill
              sizes="(min-width:768px) 50vw, 100vw"
              className="object-cover"
              priority
            />
          )}
        </div>
      </section>
      <div className="my-12 grid gap-8 border-y border-white/20 py-9 md:grid-cols-2">
        <section>
          <h2 className="mb-3 text-3xl font-black">מה נתרגל?</h2>
          <p className="leading-8 text-zinc-300">
            נעביר משקל בין כפות הרגליים, נתרגל שיווי משקל ונעבור מהקרקע לעמידה.
            דרך משחקי תנועה ועבודה בזוגות נחבר בין כוח, גמישות וקואורדינציה.
          </p>
          <h3 className="mb-2 mt-5 text-xl font-bold">למי זה מתאים?</h3>
          <p>
            לבוגרות ולבוגרים שרוצים להרגיש נוח יותר בתנועה. אין צורך בניסיון
            ספורטיבי קודם.
          </p>
        </section>
        <section>
          <h2 className="mb-3 text-3xl font-black">המפגשים בגינה</h2>
          <p>
            {c.venue} ·{" "}
            <bdi>
              {c.start}–{c.end}
            </bdi>
          </p>
          <ul className="mt-3 grid gap-2">
            {c.dates.map((d) => (
              <li key={d}>
                <time dateTime={d}>{date(d)}</time>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section>
        <h2 className="text-2xl font-black">מי ילווה את הקבוצה?</h2>
        <p className="my-2 font-bold">{movement.coach}</p>
        <p>{movement.coachBio}</p>
      </section>
      <CourseRegistration initial={offer} />
      <section className="mt-12">
        <h2 className="mb-4 text-3xl font-black">שאלות נפוצות</h2>
        {[
          ["מה להביא?", "בגדים שנוח לזוז בהם, נעליים נוחות ובקבוק מים."],
          [
            "איך נראה האימון הראשון?",
            "נכיר את הקבוצה, נתחמם וננסה יחד תנועות בסיסיות. לכל תרגיל אפשר לבחור דרגת קושי.",
          ],
          [
            "איך ממשיכים אחרי המחזור?",
            `אפשר להירשם לחודש נוסף ב־${c.continuation} ₪. כל מחזור משולם בנפרד.`,
          ],
        ].map(([q, a]) => (
          <details className="border-b border-white/20 py-4" key={q}>
            <summary className="cursor-pointer font-bold">{q}</summary>
            <p className="mt-2">{a}</p>
          </details>
        ))}
      </section>
    </article>
  );
}
