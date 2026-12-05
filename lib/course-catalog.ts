import { dubnovKidsConfig } from "./dubnov-kids";

export const movement = {
  id: "movement-foundations",
  title: "קורס תנועה לבוגרים",
  subtitle: "קורס יסודות התנועה – בוגרים",
  english: "Movement Foundations",
  coach: "צוות פושטקים",
  coachBio:
    "בכל מפגש נפרק תנועה לצעדים קטנים, נתרגל יחד ונציע התאמה לקצב האישי.",
  video: "",
  poster: "/images/photo-community.jpg",
};

export type Cycle = typeof january;
export const january = {
  id: "2027-01",
  venue: "גינת דובנוב, תל אביב",
  start: "19:00",
  end: "20:15",
  dates: ["2027-01-06", "2027-01-13", "2027-01-20", "2027-01-27"],
  capacity: 10,
  regular: dubnovKidsConfig.plans.monthly.price as number,
  early: 300,
  earlyEnabled: true,
  earlyLimit: 10,
  earlyUntil: "2027-01-06T16:59:59Z",
  enrollmentUntil: "2027-01-06T17:00:00Z",
  continuation: 320,
};

export function validCycle(c: Cycle) {
  const amount = (n: number) => Number.isInteger(n) && n > 0 && n <= 10000;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const date = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d);
  return (
    c &&
    /^[a-z0-9-]{1,48}$/.test(c.id) &&
    typeof c.venue === "string" &&
    !!c.venue.trim() &&
    c.venue.length <= 160 &&
    time.test(c.start) &&
    time.test(c.end) &&
    c.start < c.end &&
    Array.isArray(c.dates) &&
    c.dates.length > 0 &&
    c.dates.length <= 52 &&
    c.dates.every((d, i) => date(d) && (!i || d > c.dates[i - 1])) &&
    amount(c.capacity) &&
    c.capacity <= 200 &&
    amount(c.regular) &&
    amount(c.early) &&
    c.early <= c.regular &&
    amount(c.continuation) &&
    typeof c.earlyEnabled === "boolean" &&
    Number.isInteger(c.earlyLimit) &&
    c.earlyLimit >= 0 &&
    c.earlyLimit <= c.capacity &&
    Number.isFinite(Date.parse(c.earlyUntil)) &&
    Number.isFinite(Date.parse(c.enrollmentUntil))
  );
}

export type Offer = {
  cycle: Cycle;
  revision: string;
  free: number | null;
  tier: "early" | "regular" | null;
  enabled: boolean;
  closed: boolean;
};
