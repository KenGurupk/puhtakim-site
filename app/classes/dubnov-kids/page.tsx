import type { Metadata } from "next";
import Link from "next/link";

import { DubnovKidsRegistration } from "@/components/classes/dubnov-kids-registration";
import { dubnovKidsConfig } from "@/lib/dubnov-kids";

export const metadata: Metadata = {
  title: dubnovKidsConfig.name,
  description: "אימון שבועי בקבוצה קטנה, עם תהליך מקצועי, בטוח ויחס אישי בגינת דובנוב, תל אביב."
};

export default function DubnovKidsPage() {
  const { monthly, single } = dubnovKidsConfig.plans;
  return (
    <>
      <nav aria-label="תשלומים למשפחות שכבר נרשמו בדובנוב" className="mx-auto max-w-4xl px-5 pt-8 text-white">
        <p className="font-bold">כבר מילאתם את טופס ההרשמה לחוג בדובנוב?</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Link href="/classes/dubnov-kids/quick-payment" className="rounded-2xl border border-blood px-5 py-3 font-black">
            תשלום על אימונים בודדים
            <span className="mt-1 block text-sm font-medium text-zinc-300">{single.price} ₪ לכל אימון שתבחרו</span>
          </Link>
          <Link href="/dubnov" prefetch={false} className="rounded-2xl border border-white/30 px-5 py-3 font-black">
            חידוש מנוי חודשי
            <span className="mt-1 block text-sm font-medium text-zinc-300">{monthly.price} ₪ לחודש</span>
          </Link>
        </div>
        <Link href="#first-registration" className="mt-4 inline-block font-bold underline">כאן בפעם הראשונה? להרשמה לחוג</Link>
      </nav>
      <DubnovKidsRegistration />
    </>
  );
}
