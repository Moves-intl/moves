import { COUNTRIES } from "@/lib/readiness/rules";
import type { Assessment } from "@/lib/readiness/engine";

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"}`;
// "on your way to the United States", but "on your way to Australia".
const toCountry = (name: string) => (/^(United States|United Kingdom)$/.test(name) ? `the ${name}` : name);

const BLOCKED = {
  refusal: "Because of a recent visa refusal, a counsellor should look at your case before you apply. Many students in this spot still get there — we'll tell you honestly what's possible.",
  "gap-policy": "With your study gap after +2, this country doesn't take a Bachelor's application. Other countries and pathways are still open — a counsellor will go through them with you.",
};

// The words a student reads about their result: one encouraging headline, a
// line under it, what's right and what to fix. No numbers. Used for the email.
export function resultSummary(r: Assessment) {
  const name = COUNTRIES[r.country].name;
  const ready = r.blocked ? [] : r.ready ?? [];
  const notReady = r.blocked ? [] : r.notReady ?? [];
  let headline: string, line: string;
  if (r.blocked) {
    headline = "Let's talk first";
    line = BLOCKED[r.reason ?? "refusal"];
  } else if (!notReady.length) {
    headline = "You're eligible";
    line = `You've got everything right for ${toCountry(name)}. Let's start your application.`;
  } else {
    headline = ready.length ? `You've got ${things(ready.length)} right` : `Let's get you ready for ${toCountry(name)}`;
    line = notReady.some((x) => x.s === "bad")
      ? `Fix ${notReady.length === 1 ? "the point" : `the ${notReady.length} points`} below and your chances for ${toCountry(name)} get much stronger. We'll help you with each one — free.`
      : `Fix ${things(notReady.length)} and you're on your way to ${toCountry(name)}. We'll help you — free.`;
  }
  return { headline, line, ready, notReady, country: name, authority: COUNTRIES[r.country].authority };
}
