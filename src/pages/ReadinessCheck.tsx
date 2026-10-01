import { useCallback, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Check, Info, Mail, MessageCircle, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { RULES, COUNTRIES, type CountryCode } from "@/lib/readiness/rules";
import { assess, intakeYear, toAdYear, validateProfile, type Answers, type Assessment, type Contact } from "@/lib/readiness/engine";
import { STEPS, NOW, blankAnswers, visibleFields, activeSteps, stepErrors, tidy, type Step } from "@/lib/readiness/questions";
import QuestionField from "@/components/readiness/QuestionField";
import ContactGate from "@/components/readiness/ContactGate";
import ResultView, { type EmailStatus } from "@/components/readiness/ResultView";
import { resultSummary } from "@/components/readiness/summary";
import { BRAND, waLink } from "@/components/readiness/config";

type Screen = "landing" | "quiz" | "result";
type State = {
  screen: Screen;
  step: number;
  answers: Answers;
  yearRaw: string; // what the student typed for the year (may be B.S.)
  memo: Record<string, unknown>; // answers set aside when a question stops applying
  done: Record<string, string>; // countries checked this session → short outcome
  carried: boolean; // checking another country with earlier answers
  errors: Record<string, string>;
  contact: Contact | null;
  draft: Partial<Contact> | null;
  pending: Assessment | null; // result waiting behind the contact gate
  result: Assessment | null;
  emailStatus: EmailStatus | null; // the result is only ever shown by email
};

// sessionStorage: survives a reload or a round-trip to WhatsApp, and is gone
// when the tab closes — the right trade-off on shared computers.
const KEY = "moves.readiness.v1";
const fresh = (): State => ({
  screen: "landing", step: 0, answers: blankAnswers(), yearRaw: "", memo: {}, done: {}, carried: false,
  errors: {}, contact: null, draft: null, pending: null, result: null, emailStatus: null,
});
function load(): State {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (s?.answers) {
      const state: State = { ...fresh(), ...s, answers: { ...blankAnswers(), ...s.answers }, errors: {}, pending: null };
      tidy(state.answers, "country", state.answers.country, state.memo);
      if (state.screen === "result" && !state.result) state.screen = "landing";
      return state;
    }
  } catch { /* private mode or corrupt value */ }
  return fresh();
}

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"}`;
const LANDING_COUNTRIES: [CountryCode, string][] = [["AU", "Australia"], ["NZ", "New Zealand"], ["CA", "Canada"], ["UK", "UK"], ["USA", "USA"], ["KR", "South Korea"]];

// A readable copy of the answers for the counsellor, built from the same
// question wording the student saw.
function leadMessage(a: Answers, r: Assessment, c: Contact) {
  const lines: string[] = [];
  for (const step of STEPS) {
    for (const f of visibleFields(step, a)) {
      const v = a[f.key];
      if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
      const label = (f.label && f.label(a)) || step.title(a);
      const optLabel = (x: string) => f.options?.(a).find((o) => o.value === x)?.label ?? x;
      const shown = Array.isArray(v) ? v.map(optLabel).join(", ") : f.options ? optLabel(v as string) : String(v);
      lines.push(`- ${label}: ${shown}`);
    }
  }
  const outcome = r.blocked
    ? `BLOCKED (${r.reason}) — ${r.message}`
    : `${r.verdict.title} · score ${r.score}/100 (${r.tier.name})\n\nTo fix:\n${r.notReady.map((x) => `- [${x.s}] ${x.say}`).join("\n") || "- nothing"}`;
  return `Study abroad readiness check — ${COUNTRIES[r.country].name}\nPreferred contact: ${c.contactPref}\n\nResult: ${outcome}\n\nAnswers:\n${lines.join("\n")}`;
}

export default function ReadinessCheck() {
  const [S, setS] = useState<State>(load);
  const [gate, setGate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gateError, setGateError] = useState("");
  const [flash, setFlash] = useState("");
  const SRef = useRef(S);
  SRef.current = S;
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ ...S, errors: {}, pending: null })); } catch { /* storage blocked */ }
  }, [S]);

  const patch = useCallback((p: Partial<State>) => setS((s) => ({ ...s, ...p })), []);

  // ---------- history ----------
  // Every forward move pushes a history entry, so the phone's back button steps
  // back through questions instead of leaving the page.
  const push = () => { try { window.history.pushState({ ...window.history.state, rc: Date.now() }, ""); } catch { /* sandboxed */ } };
  const scrollTop = () => window.scrollTo({ top: 0, behavior: "auto" });
  const focusTitle = () => setTimeout(() => titleRef.current?.focus({ preventScroll: true }), 0);

  const handleBack = useCallback(() => {
    const s = SRef.current;
    if (gateRef.current) { setGate(false); return; }
    if (s.screen === "quiz") {
      const prev = activeSteps(s.answers).filter((i) => i < s.step).pop();
      if (prev !== undefined) setS({ ...s, step: prev, errors: {} });
      else setS({ ...s, screen: "landing", errors: {} });
      scrollTop();
    } else if (s.screen === "result") {
      setS({ ...s, screen: "quiz", step: activeSteps(s.answers).pop() });
      scrollTop();
    } else if (window.history.state?.rc) {
      window.history.back(); // stale entries left by "Start over": skip them
    }
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", handleBack);
    return () => window.removeEventListener("popstate", handleBack);
  }, [handleBack]);

  const uiBack = () => { if (window.history.state?.rc) window.history.back(); else handleBack(); };

  // ---------- landing ----------
  const startQuiz = (step: number, answers = S.answers) => {
    setS({ ...S, answers, screen: "quiz", step, errors: {} });
    setFlash("");
    push(); scrollTop(); focusTitle();
  };
  const pickCountry = (c: CountryCode) => {
    const a = { ...S.answers, country: c };
    tidy(a, "country", S.answers.country, S.memo);
    startQuiz(c === "UK" ? 0 : 1, a); // the UK has a follow-up on the first screen
  };
  const startOver = () => {
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    setS(fresh()); setGate(false); setFlash(""); scrollTop();
  };

  // ---------- quiz ----------
  const active = activeSteps(S.answers);
  const stepIndex = active.includes(S.step) ? S.step : active.find((i) => i > S.step) ?? active[active.length - 1];
  const step: Step = STEPS[stepIndex];
  const n = active.indexOf(stepIndex) + 1, total = active.length;

  const change = (key: keyof Answers, value: string, checked?: boolean) => {
    setS((s) => {
      const a = { ...s.answers };
      const memo = { ...s.memo };
      const prev = a[key];
      if (Array.isArray(prev)) {
        const set = new Set(prev);
        if (checked) set.add(value); else set.delete(value);
        (a as Record<string, unknown>)[key] = [...set];
      } else (a as Record<string, unknown>)[key] = value;
      tidy(a, key, prev, memo);
      const errors = { ...s.errors };
      delete errors[key];
      return { ...s, answers: a, memo, errors };
    });
  };
  const type = (key: keyof Answers, raw: string) => {
    setS((s) => {
      const a = { ...s.answers };
      const memo = { ...s.memo };
      const v = raw.trim();
      (a as Record<string, unknown>)[key] = key === "completedYear" ? toAdYear(v, NOW) : v;
      tidy(a, key, undefined, memo);
      const errors = { ...s.errors };
      delete errors[key];
      return { ...s, answers: a, memo, errors, yearRaw: key === "completedYear" ? raw : s.yearRaw };
    });
  };

  const goStep = (i: number) => {
    setS((s) => ({ ...s, step: i, errors: {} }));
    setFlash("");
    push(); scrollTop(); focusTitle();
  };

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const a = S.answers;
    const engineErrors = validateProfile(a).errors;
    const errs = stepErrors(step, a, engineErrors);
    if (Object.keys(errs).length) {
      patch({ errors: errs });
      setTimeout(() => {
        const el = bodyRef.current?.querySelector("[aria-invalid], [role=alert]");
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        bodyRef.current?.querySelector<HTMLElement>("[aria-invalid], fieldset[aria-describedby] input:not([disabled])")?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    const following = active.find((i) => i > stepIndex);
    // Checking another country: skip screens already answered, straight to the
    // next one with something new (Back still shows every screen).
    if (following !== undefined && S.carried) {
      const open = active.find((i) => i > stepIndex && Object.keys(stepErrors(STEPS[i], a, engineErrors)).length);
      return goStep(open ?? active[active.length - 1]);
    }
    if (following !== undefined) return goStep(following);
    // Last screen: assess, then the contact gate (skipped if already given).
    const result = assess(a);
    if (S.contact) return void sendLead(S.contact, "", result);
    patch({ pending: result });
    setGateError("");
    setGate(true);
    push();
  };

  // ---------- lead ----------
  async function sendLead(contact: Contact, honeypot: string, result = S.pending) {
    if (!result) return;
    setBusy(true);
    setGateError("");
    // A filled honeypot is a bot: show the result, store nothing.
    if (!honeypot) {
      const { error } = await supabase.from("contact_submissions").insert([{
        name: contact.name,
        email: contact.email,
        phone: `+977${contact.phone}`,
        subject: `Readiness check — ${COUNTRIES[result.country].name}`,
        message: leadMessage(S.answers, result, contact),
      }]);
      if (error) {
        setBusy(false);
        const msg = `Something went wrong on our side. Please try again, or call us on ${BRAND.phones[0].label}.`;
        if (gateRef.current) setGateError(msg); else setFlash(msg);
        return;
      }
    }
    setBusy(false);
    // A bot never gets an email; a person gets the result only by email.
    if (honeypot) patch({ emailStatus: "sent" });
    else void emailResult(contact, result);
    const toFix = result.blocked ? 0 : result.notReady.length;
    const outcome = result.blocked ? "talk to a counsellor" : toFix ? `${things(toFix)} to fix` : "you're eligible";
    setS((s) => ({
      ...s, contact, draft: contact, result, pending: null, carried: false, screen: "result",
      done: { ...s.done, [result.country]: outcome },
    }));
    setGate(false);
    push(); scrollTop();
    setTimeout(() => document.getElementById("result-title")?.focus({ preventScroll: true }), 50);
  }

  async function emailResult(contact: Contact, result: Assessment) {
    patch({ emailStatus: "sending" });
    const a = SRef.current.answers;
    const how = { whatsapp: "message you on WhatsApp at", viber: "message you on Viber at", call: "call you on" }[contact.contactPref];
    const { data, error } = await supabase.functions.invoke("send-readiness-result", {
      body: {
        ...resultSummary(result),
        name: contact.name,
        email: contact.email,
        blocked: result.blocked,
        levelLabel: RULES[result.country]?.levels?.[a.targetLevel]?.label ?? "",
        callback: `${how} +977 ${contact.phone}`,
      },
    });
    patch({ emailStatus: error || !data?.success ? "failed" : "sent" });
  }

  // ---------- gap hint ----------
  const gapHint = () => {
    const a = S.answers, y = parseInt(a.completedYear, 10);
    if (String(a.completedYear).length !== 4 || Number.isNaN(y) || y < 1980 || y > NOW) return null;
    const intake = intakeYear();
    const gap = intake - y;
    const raw = S.yearRaw.trim();
    const bs = raw && raw !== String(a.completedYear) ? `${raw} B.S. is about ${y} A.D. ` : "";
    const max = RULES[a.country]?.plus2BachelorMaxGap;
    if (max != null && a.lastLevel === "plus2" && a.targetLevel === "bachelor" && gap > max) {
      return (
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{bs}By the {intake} intake that's a {gap}-year gap after +2, which {COUNTRIES[a.country].name} doesn't take for a Bachelor's. Your result will show what's still open.</span>
        </p>
      );
    }
    return (
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {bs}{gap < 1 ? "No study gap by the next intake." : `Study gap by the Jan–Feb ${intake} intake: ${gap} year${gap === 1 ? "" : "s"}.`}
      </p>
    );
  };

  // ---------- result actions ----------
  const levelLabel = S.answers.country ? RULES[S.answers.country]?.levels?.[S.answers.targetLevel]?.label ?? "" : "";
  const otherCountry = () => {
    const a = { ...S.answers };
    const memo = { ...S.memo };
    const prev = a.country;
    a.country = null;
    tidy(a, "country", prev, memo);
    setS({ ...S, answers: a, memo, carried: true, errors: {}, step: 0, screen: "quiz" });
    push(); scrollTop(); focusTitle();
  };

  const btn = "inline-flex h-12 items-center justify-center rounded-lg px-6 font-semibold transition disabled:opacity-60";

  return (
    <>
      <Helmet>
        <title>Study Abroad Readiness Check | {BRAND.name}</title>
        <meta name="description" content="Free 2-minute check for Nepali students: find out if you're eligible to study in Australia, New Zealand, Canada, the UK, the USA or South Korea — then get a free plan from our counsellors." />
      </Helmet>

      <div className="bg-gradient-to-b from-primary/5 to-background">
        <div className="container mx-auto grid max-w-6xl gap-8 px-4 py-10 md:py-16 lg:grid-cols-[minmax(0,1fr)_320px]">
          <main className="min-w-0">
            {S.screen === "landing" && (
              <section aria-labelledby="landing-title" className="space-y-6">
                <p className="inline-block rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">Free · 2 minutes · For students &amp; parents</p>
                <h1 id="landing-title" className="text-4xl font-extrabold leading-tight text-primary dark:text-foreground md:text-5xl">
                  How ready are you to <span className="text-accent">study abroad?</span>
                </h1>
                <p className="max-w-2xl text-lg text-muted-foreground">
                  Answer <strong className="text-foreground">a few quick questions</strong> — only the ones your country actually checks. Find out if you're eligible, then get a free plan from our counsellors.
                </p>
                <div>
                  <p id="dest-label" className="mb-3 font-semibold">Where do you want to go?</p>
                  <div role="group" aria-labelledby="dest-label" className="flex flex-wrap gap-2">
                    {LANDING_COUNTRIES.map(([code, label]) => (
                      <button key={code} type="button" onClick={() => pickCountry(code)}
                        className="rounded-full border-2 border-border bg-card px-4 py-2 text-sm font-medium transition hover:border-accent hover:text-accent">
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" onClick={() => startQuiz(0)} className={cn(btn, "h-14 bg-accent px-8 text-lg text-accent-foreground hover:bg-accent/90")}>
                  Start my free check
                </button>
                <ul className="space-y-2 text-sm">
                  {["Built on current embassy funding rules for each country", "A clear answer: are you eligible?", `Free call from a counsellor within ${BRAND.callbackHours} hours`].map((t) => (
                    <li key={t} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-emerald-600" />{t}</li>
                  ))}
                </ul>
                <p className="max-w-2xl rounded-lg border bg-card p-3 text-sm text-muted-foreground">
                  <strong className="text-foreground">Please note:</strong> this is a quick guidance check, not a visa decision. It does not guarantee admission or a visa.
                </p>
              </section>
            )}

            {S.screen === "quiz" && (
              <section aria-labelledby="q-title" className="space-y-6">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">Question {n} of {total}</p>
                  <div role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={total} aria-valuenow={n} className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(n / total) * 100}%` }} />
                  </div>
                </div>
                <div>
                  <h2 id="q-title" ref={titleRef} tabIndex={-1} className="text-2xl font-bold text-primary outline-none dark:text-foreground md:text-3xl">{step.title(S.answers)}</h2>
                  <p className="mt-1 text-muted-foreground">{step.sub(S.answers)}</p>
                </div>
                <form onSubmit={next} noValidate className="space-y-6">
                  <div ref={bodyRef} className="space-y-6 rounded-2xl border bg-card p-5 shadow-sm md:p-6">
                    {S.carried && (
                      <p className="flex gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <Check className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{stepIndex === 0 ? "Pick your next country. We've kept your answers, so you'll only see what's new." : "We've filled in your earlier answers. Check them and answer anything new."}</span>
                      </p>
                    )}
                    {visibleFields(step, S.answers).map((f) => (
                      <QuestionField key={f.key} field={f} answers={S.answers} done={S.done} error={S.errors[f.key]}
                        onChoose={change} onType={type}
                        value={f.key === "completedYear" && toAdYear(S.yearRaw.trim(), NOW) === S.answers.completedYear ? S.yearRaw : undefined}>
                        {f.key === "completedYear" && gapHint()}
                      </QuestionField>
                    ))}
                  </div>
                  {flash && <p role="alert" className="text-sm font-medium text-destructive">{flash}</p>}
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={uiBack} className={cn(btn, "border-2 border-border bg-card hover:border-primary", n === 1 && "invisible")}>
                      Back
                    </button>
                    <button type="submit" disabled={busy} className={cn(btn, "bg-accent text-accent-foreground hover:bg-accent/90")}>
                      {busy ? "Checking…" : n === total ? "See my result" : "Next"}
                    </button>
                  </div>
                </form>
                <button type="button" onClick={startOver} className="text-sm text-muted-foreground underline-offset-4 hover:underline">Start over</button>
              </section>
            )}

            {S.screen === "result" && S.result && S.contact && (
              <section aria-labelledby="result-title">
                {flash && <p role="alert" className="mb-4 text-sm font-medium text-destructive">{flash}</p>}
                <ResultView
                  result={S.result}
                  contact={S.contact}
                  levelLabel={levelLabel}
                  emailStatus={S.emailStatus ?? "sent"}
                  onResend={() => emailResult(S.contact, S.result)}
                  onEditContact={() => { patch({ pending: S.result }); setGateError(""); setGate(true); push(); }}
                  onOtherCountry={otherCountry}
                  onEditAnswers={() => { patch({ screen: "quiz", step: 0, errors: {} }); push(); scrollTop(); focusTitle(); }}
                  onRestart={startOver}
                />
              </section>
            )}
          </main>

          <aside aria-label={`About ${BRAND.name}`} className={cn("space-y-4", S.screen !== "landing" && "hidden lg:block")}>
            <div className="rounded-2xl border bg-card p-6 shadow-sm lg:sticky lg:top-28">
              <h2 className="text-lg font-bold text-primary dark:text-foreground">Why check with us?</h2>
              <ul className="mt-4 space-y-3 text-sm">
                <li><strong>Free 1:1 counselling</strong> — course, university and intake matching.</li>
                <li><strong>Finance guidance</strong> — education loans, income papers and genuine savings.</li>
                <li><strong>Test preparation</strong> — IELTS and PTE guidance for your target score.</li>
                <li><strong>Visa filing</strong> — documents, Genuine Student statement and interview prep.</li>
              </ul>
              <div className="mt-5 space-y-2 border-t pt-4 text-sm">
                <a href={`mailto:${BRAND.email}`} className="flex items-center gap-2 hover:text-accent"><Mail className="h-4 w-4" />{BRAND.email}</a>
                {BRAND.phones.map((p) => (
                  <a key={p.tel} href={`tel:${p.tel}`} className="flex items-center gap-2 hover:text-accent"><Phone className="h-4 w-4" />{p.label}</a>
                ))}
              </div>
              <p className="mt-4 text-xs text-muted-foreground">Quick guidance only — not an official eligibility decision.</p>
            </div>
          </aside>
        </div>
      </div>

      {S.screen === "landing" && !gate && (
        <a href={waLink(`Hi ${BRAND.name}, I'd like free study-abroad counselling.`)} target="_blank" rel="noopener noreferrer"
          aria-label={`Chat with ${BRAND.name} on WhatsApp`}
          className="fixed bottom-5 left-5 z-40 flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 font-semibold text-white shadow-lg transition hover:brightness-95">
          <MessageCircle className="h-5 w-5" /><span>WhatsApp us</span>
        </a>
      )}

      {gate && (
        <ContactGate
          initial={S.contact ?? S.draft ?? {}}
          busy={busy}
          error={gateError}
          backLabel={S.screen === "result" ? "Cancel" : "← Back to my answers"}
          onSubmit={(c, hp) => { patch({ draft: c }); sendLead(c, hp); }}
          onBack={uiBack}
        />
      )}
    </>
  );
}
