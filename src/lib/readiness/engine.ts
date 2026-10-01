// Readiness check engine: conversions, which question applies to whom,
// validation, funds math and scoring. Pure functions, no DOM.
//
// Scoring weights: money 40, academic 25, English 25, background 10. Every
// destination runs the same four areas, but each area only reads what that
// destination actually decides on (see ASKED).
//
// Each area returns `items`: one short, plain sentence per point, with
// s = ok | mid | bad. "ok" items are "what you've got right"; the rest say
// plainly what's wrong — never how to fix it, which is the counsellor's job.
import { RULES, RULES_AU, COUNTRIES, type CountryCode, type Rules, type TestType, type Tier } from "./rules";

export type Answers = {
  country: CountryCode | null;
  ukLocation: string | null;
  applyingFrom: "np";
  lastLevel: string | null;
  bachelorYears: string | null;
  targetLevel: string | null;
  resultScale: string | null;
  resultRaw: string;
  backlogs: string | null;
  docVerified: string | null;
  completedYear: string;
  gapActivity: string | null;
  englishWaiver: string | null;
  testType: string | null;
  testOverall: string;
  testBand: string;
  sponsors: string[];
  incomeSources: string[];
  incomeBand: string | null;
  taxYears: string | null;
  familyIncome: string | null;
  fundsCoverage: string | null;
  savingsBand: string | null;
  fundsType: string[];
  loanStatus: string | null;
  loanHolder: string | null;
  loanBank: string | null;
  fundsAge: string | null;
  refused: string | null;
  refusalCountry: string | null;
  refusalWhen: string | null;
};

export type Status = "ok" | "mid" | "bad";
export type Item = { s: Status; say: string; tag?: string };
export type Area = "academic" | "english" | "financial" | "profile";

// ---------- conversions ----------
export function interp(x: number, pairs: [number, number][], fromSecond = false) {
  const a = fromSecond ? pairs.map((p) => [p[1], p[0]] as [number, number]) : pairs;
  if (x <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) {
    if (x <= a[i][0]) {
      const [x0, y0] = a[i - 1];
      const [x1, y1] = a[i];
      return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
    }
  }
  return a[a.length - 1][1];
}

type Grade = { mode: "gpa" | "cgpa10" | "percent"; gpa: number; pct: number; text: string };

// Explicit scale — never guess (a CGPA 7.5/10 is not 7.5%).
export function parseGrade({ resultScale, resultRaw }: Pick<Answers, "resultScale" | "resultRaw">, rules: Rules = RULES_AU): Grade | null {
  const v = parseFloat(String(resultRaw ?? "").replace(/[^0-9.]/g, ""));
  if (Number.isNaN(v) || v < 0) return null;
  if (resultScale === "gpa4") {
    if (v > 4) return null;
    return { mode: "gpa", gpa: v, pct: interp(v, rules.anchors, true), text: `GPA ${v.toFixed(2)} / 4.0` };
  }
  if (resultScale === "cgpa10") {
    if (v > 10) return null;
    const pct = Math.min(100, v * 9.5);
    return { mode: "cgpa10", gpa: interp(pct, rules.anchors), pct, text: `CGPA ${v} / 10` };
  }
  if (resultScale === "percent") {
    if (v > 100) return null;
    return { mode: "percent", pct: v, gpa: interp(v, rules.anchors), text: `${Math.round(v)}%` };
  }
  return null;
}

const stepDown = (table: [number, number][], v: number) => {
  for (const [k, o] of table) if (v >= k) return o;
  return table[table.length - 1][1];
};

export function ieltsOverall({ testType, testOverall }: Answers, rules: Rules = RULES_AU) {
  const v = parseFloat(testOverall);
  if (Number.isNaN(v)) return null;
  if (testType === "ielts") return v;
  if (testType === "pte") return stepDown(rules.pteToIelts, v);
  if (testType === "toefl") return stepDown(rules.toeflToIelts, v);
  if (testType === "duolingo") return stepDown(rules.duolingoToIelts, v);
  return null;
}

export function ieltsBand({ testType, testBand }: Answers, rules: Rules = RULES_AU) {
  const b = parseFloat(testBand);
  if (Number.isNaN(b)) return null;
  if (testType === "ielts") return b;
  if (testType === "pte") return stepDown(rules.pteToIelts, b);
  return null;
}

// Nepali marksheets are dated in Bikram Sambat, ~56.7 years ahead of A.D.
// A 4-digit year beyond the current A.D. year but within the current B.S.
// year is read as B.S.; −57 matches the Baisakh board-exam season.
export function toAdYear(raw: string, nowYear = new Date().getFullYear()) {
  const s = String(raw ?? "").trim();
  if (!/^\d{4}$/.test(s)) return s;
  const y = Number(s);
  return y > nowYear && y >= 2037 && y <= nowYear + 57 ? String(y - 57) : s;
}

// A study gap is counted to the next January–February intake, not to today.
// From March the next January is the following year.
export function intakeYear(now = new Date()) {
  return now.getFullYear() + (now.getMonth() >= 2 ? 1 : 0);
}

export function gapYears(completedYear: string, refYear = intakeYear()) {
  const y = parseInt(completedYear, 10);
  if (Number.isNaN(y)) return null;
  return refYear - y;
}

// ---------- which question, for whom ----------
export const tierOf = (p: Answers): Tier | null => (p.country ? RULES[p.country]?.levels?.[p.targetLevel]?.tier ?? null : null);
const has = (arr: string[] | undefined, v: string) => Array.isArray(arr) && arr.includes(v);
const isPg = (p: Answers) => tierOf(p) === "pg";
const isLanguageCourse = (p: Answers) => p.country === "KR" && tierOf(p) === "sub";
const hasDegree = (p: Answers) => p.lastLevel === "bachelor" || p.lastLevel === "master";
const INCOME_COUNTRIES = ["AU", "NZ"]; // sponsors + income sources are assessed there
const REFUSAL_COUNTRIES = ["AU"]; // elsewhere the counsellor raises it

export const ENUMS: Record<string, string[]> = {
  ukLocation: ["london", "outside"],
  lastLevel: ["plus2", "diploma", "bachelor", "master"],
  bachelorYears: ["3", "4"],
  resultScale: ["gpa4", "cgpa10", "percent"],
  backlogs: ["0", "1-5", "6-10", "11-15", "16+"],
  docVerified: ["yes", "embassy", "notyet"],
  gapActivity: ["work_docs", "work_cash", "study", "business", "none"],
  englishWaiver: ["yes", "no"],
  sponsors: ["parents", "siblings", "grandparents", "inlaws", "uncle", "spouse", "self"],
  incomeSources: ["salary", "business", "rent", "lease", "pension", "foreign", "agri"],
  incomeBand: ["below20", "20to25", "25to30", "above30", "unsure"],
  taxYears: ["0", "1", "2", "3plus"],
  familyIncome: ["below20", "20to30", "30to50", "above50", "unsure"],
  fundsCoverage: ["all", "half", "none", "unsure"],
  savingsBand: ["above", "below", "unsure"],
  fundsType: ["savings", "loan", "sponsor", "scholarship"],
  loanStatus: ["sanctioned", "applied", "planning"],
  loanHolder: ["student", "parent", "other"],
  loanBank: ["aclass", "other", "unsure"],
  fundsAge: ["lt1", "1to3", "3to6", "6plus", "1yplus", "unsure"],
  refused: ["yes", "no"],
  refusalCountry: ["AU", "NZ", "UK", "USA", "CA", "KR", "other"],
  refusalWhen: ["lt1", "1to3", "3plus"],
};

// What a student can apply for follows what they have finished: +2 leads to a
// Bachelor's (or a diploma/foundation pathway), a Bachelor's to postgraduate
// study. Going back down a level is greyed out.
const DONE: Record<string, string> = { plus2: "+2", diploma: "Diploma", bachelor: "a Bachelor's", master: "a Master's" };

export function levelChoices(p: Answers) {
  const rules = p.country ? RULES[p.country] : null;
  const levels: Record<string, { tier: Tier; label: string }> = rules?.levels ?? {};
  const afterMaster: string[] | undefined = rules?.levelsAfterMaster;
  return Object.entries(levels).map(([value, lv]) => {
    let why = "";
    if (!p.lastLevel) why = "Pick what you've finished first";
    else if (lv.tier === "pg" && !hasDegree(p)) why = "Needs a Bachelor's first";
    else if (lv.tier !== "pg" && hasDegree(p)) why = `You already have ${DONE[p.lastLevel]}`;
    else if (p.lastLevel === "master" && afterMaster && !afterMaster.includes(value)) why = "After a Master's, only a Master's";
    return { value, label: lv.label, tier: lv.tier, ok: !why, why };
  });
}

// The natural next step: a Bachelor's after +2 or a diploma; otherwise the only open option.
export function defaultLevel(p: Answers) {
  const open = levelChoices(p).filter((c) => c.ok);
  if (!hasDegree(p) && open.some((c) => c.value === "bachelor")) return "bachelor";
  return open.length === 1 ? open[0].value : null;
}
export const levelAllowed = (p: Answers) => levelChoices(p).some((c) => c.value === p.targetLevel && c.ok);

// The UK counts only the student's/parent's balance, a loan in the student's name, or an official sponsor.
export const fundsTypesFor = (p: Answers) => (p.country === "UK" ? ["savings", "loan", "scholarship"] : ENUMS.fundsType);
// Australia only accepts savings older than a year, New Zealand nothing under six months.
export const fundsAgesFor = (p: Answers) =>
  p.country === "AU" ? ["1yplus", "unsure"] : p.country === "NZ" ? ["6plus", "unsure"] : ENUMS.fundsAge;
// New Zealand: parents, a sibling or a grandparent only.
export const sponsorsFor = (p: Answers) => (p.country === "NZ" ? ["parents", "siblings", "grandparents"] : ENUMS.sponsors);
// New Zealand wants the whole amount, so the only other honest answer is "not sure".
export const fundsCoverageFor = (p: Answers) => (p.country === "NZ" ? ["all", "unsure"] : ["all", "half", "none"]);

export const ASKED: Record<string, (p: Answers) => boolean> = {
  country: () => true,
  ukLocation: (p) => p.country === "UK",
  lastLevel: () => true,
  bachelorYears: (p) => p.lastLevel === "bachelor" && isPg(p) && ["AU", "NZ", "UK", "CA"].includes(p.country),
  targetLevel: (p) => !!p.lastLevel,
  resultScale: () => true,
  resultRaw: (p) => !!p.resultScale,
  backlogs: (p) => p.country === "AU" && hasDegree(p),
  docVerified: (p) => p.country === "KR",
  completedYear: () => true,
  gapActivity: (p) => {
    const g = gapYears(p.completedYear);
    if (g === null || g < 1 || g >= 60 || p.country === "UK") return false;
    // Australia only asks once the gap passes what its universities accept.
    if (p.country === "AU") return g > RULES.AU.gapRule[tierOf(p) === "pg" ? "pg" : "ug"].ok;
    return true;
  },
  englishWaiver: (p) => p.country === "UK",
  testType: (p) => !(p.country === "UK" && p.englishWaiver === "yes"),
  testOverall: (p) => asked("testType", p) && !!p.testType && p.testType !== "none",
  testBand: (p) => asked("testType", p) && (p.testType === "ielts" || p.testType === "pte"),
  sponsors: (p) => INCOME_COUNTRIES.includes(p.country),
  incomeSources: (p) => INCOME_COUNTRIES.includes(p.country),
  incomeBand: (p) => INCOME_COUNTRIES.includes(p.country),
  taxYears: (p) => p.country === "AU",
  familyIncome: (p) => p.country === "USA" || isLanguageCourse(p),
  fundsCoverage: () => true,
  fundsType: () => true,
  savingsBand: (p) => p.country === "NZ" && has(p.fundsType, "savings"),
  // Where a loan is only a bonus (USA), its status isn't chased.
  loanStatus: (p) => !["CA", "USA"].includes(p.country) && has(p.fundsType, "loan"),
  loanHolder: (p) => p.country === "UK" && has(p.fundsType, "loan"),
  loanBank: (p) => p.country === "AU" && has(p.fundsType, "loan"),
  // Korea checks the balance's age only for a language course.
  fundsAge: (p) => has(p.fundsType, "savings") && (["AU", "NZ", "UK"].includes(p.country) || isLanguageCourse(p)),
  refused: (p) => REFUSAL_COUNTRIES.includes(p.country),
  refusalCountry: (p) => p.refused === "yes" && REFUSAL_COUNTRIES.includes(p.country),
  refusalWhen: (p) => p.refused === "yes" && REFUSAL_COUNTRIES.includes(p.country),
};

export function asked(key: string, p: Answers) {
  return !!ASKED[key]?.(p);
}
// Optional where asked: the lowest section score, and gap activity outside AU/NZ.
export const isOptional = (key: string, p: Answers) =>
  key === "testBand" || (key === "gapActivity" && !["AU", "NZ"].includes(p.country));

// ---------- validation ----------
const MISSING: Record<string, string> = {
  ukLocation: "London or outside London? The money needed is different.",
  lastLevel: "Pick what you have completed.",
  bachelorYears: "Was your Bachelor's 3 or 4 years?",
  targetLevel: "Pick what you want to study.",
  backlogs: "Pick how many backlogs you had.",
  docVerified: "Pick where your document verification stands.",
  gapActivity: "Tell us what you did during the gap.",
  englishWaiver: "Does your university accept your English without a test?",
  testType: "Pick your test, or “Not taken yet”.",
  sponsors: "Pick who will sponsor you.",
  incomeSources: "Tick at least one income source.",
  incomeBand: "Pick an income range.",
  taxYears: "Pick how many years of tax clearance there is.",
  familyIncome: "Pick your family's yearly income.",
  fundsCoverage: "Pick how much of it you can show.",
  savingsBand: "Pick how much is in savings.",
  fundsType: "Tick where the funds will come from.",
  loanStatus: "Pick where the loan stands.",
  loanHolder: "Pick whose name the loan is in.",
  loanBank: "Pick the bank type.",
  fundsAge: "Pick how long the funds have been in the bank.",
  refused: "Answer this.",
  refusalCountry: "Which country refused it?",
  refusalWhen: "When was it refused?",
};
const RESULT_MSG: Record<string, string> = {
  gpa4: "Enter a GPA between 0 and 4.",
  cgpa10: "Enter a CGPA between 0 and 10.",
  percent: "Enter a percentage between 0 and 100.",
};
const SCORE_RANGE: Record<string, [number, number, string]> = {
  ielts: [0, 9, "IELTS is 0 to 9."], pte: [10, 90, "PTE is 10 to 90."],
  toefl: [0, 120, "TOEFL is 0 to 120."], duolingo: [10, 160, "Duolingo is 10 to 160."],
};
const BAND_RANGE: Record<string, [number, number, string]> = {
  ielts: [0, 9, "IELTS sections are 0 to 9."], pte: [10, 90, "PTE sections are 10 to 90."],
};

export function validateProfile(p: Answers, nowYear = new Date().getFullYear()) {
  const errors: Record<string, string> = {};
  if (!p.country || !RULES[p.country]) errors.country = "Pick a country.";
  const rules = p.country ? RULES[p.country] : null;
  const blank = (v: unknown) => v == null || v === "" || (Array.isArray(v) && !v.length);
  const invalid = (k: string) => {
    const v = p[k as keyof Answers];
    return ENUMS[k] && (Array.isArray(v) ? v.some((x) => !ENUMS[k].includes(x)) : !ENUMS[k].includes(v as string));
  };
  for (const [k, msg] of Object.entries(MISSING)) {
    if (asked(k, p) && !isOptional(k, p) && (blank(p[k as keyof Answers]) || invalid(k))) errors[k] = msg;
  }
  if (rules) {
    const choice = levelChoices(p).find((c) => c.value === p.targetLevel);
    if (p.targetLevel && !choice) errors.targetLevel = "Pick what you want to study.";
    else if (choice && !choice.ok && p.lastLevel) errors.targetLevel = `${choice.why} — pick one of the open options.`;
    if (p.testType && asked("testType", p) && !rules.tests.includes(p.testType as TestType)) errors.testType = MISSING.testType;
    if (p.fundsType.some((t) => !fundsTypesFor(p).includes(t))) errors.fundsType = MISSING.fundsType;
    if (p.sponsors.some((x) => !sponsorsFor(p).includes(x))) errors.sponsors = MISSING.sponsors;
    if (p.fundsAge && !fundsAgesFor(p).includes(p.fundsAge)) errors.fundsAge = MISSING.fundsAge;
    if (p.fundsCoverage && !fundsCoverageFor(p).includes(p.fundsCoverage)) errors.fundsCoverage = MISSING.fundsCoverage;
  }

  if (!p.resultScale) errors.result = "Pick how your result is written.";
  else if (!parseGrade(p)) errors.result = RESULT_MSG[p.resultScale] ?? "Enter your result — GPA, CGPA or %.";

  const y = parseInt(p.completedYear, 10);
  if (Number.isNaN(y)) errors.completedYear = "Enter the year you finished.";
  else if (y < 1980 || y > nowYear) errors.completedYear = `Enter a real year, e.g. ${nowYear - 1} A.D. or ${nowYear + 56} B.S.`;

  if (!asked("testType", p)) return { ok: Object.keys(errors).length === 0, errors };
  if (p.testType === "topik") {
    const lv = parseInt(p.testOverall, 10);
    if (Number.isNaN(lv)) errors.testOverall = "Enter your TOPIK level.";
    else if (lv < 1 || lv > 6) errors.testOverall = "TOPIK level is 1 to 6.";
  } else if (SCORE_RANGE[p.testType]) {
    const [lo, hi, msg] = SCORE_RANGE[p.testType];
    const o = parseFloat(p.testOverall);
    if (Number.isNaN(o)) errors.testOverall = "Enter your overall score.";
    else if (o < lo || o > hi) errors.testOverall = msg;
    // Lowest section is optional, but when given it must be on the same scale.
    if (BAND_RANGE[p.testType] && String(p.testBand ?? "").trim() !== "") {
      const [blo, bhi, bmsg] = BAND_RANGE[p.testType];
      const b = parseFloat(p.testBand);
      if (Number.isNaN(b)) errors.testBand = "Enter a number, or leave it empty.";
      else if (b < blo || b > bhi) errors.testBand = bmsg;
      else if (!Number.isNaN(o) && b > o) errors.testBand = "Your lowest section can't be above your overall.";
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

export type Contact = { name: string; phone: string; email: string; contactPref: "whatsapp" | "viber" | "call" };

export function validateLead({ name, phone, email, contactPref }: Contact) {
  const errors: Record<string, string> = {};
  const n = String(name ?? "").trim();
  if (n.length < 3) errors.name = "Enter your full name.";
  else if (n.length > 80) errors.name = "Name is too long.";
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^977(?=9\d{9}$)/, "");
  if (!/^9[678]\d{8}$/.test(digits)) errors.phone = "Enter a valid mobile number, like 98XXXXXXXX.";
  const em = String(email ?? "").trim().toLowerCase();
  if (em.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) errors.email = "Enter a valid email address.";
  const pref = ["whatsapp", "viber", "call"].includes(contactPref) ? contactPref : "call";
  return { ok: Object.keys(errors).length === 0, errors, contact: { name: n, phone: digits, email: em, contactPref: pref } as Contact };
}

// ---------- funds ----------
// `showAmount` is what the student must be able to show: the built-up first-year
// total, or a flat bank-balance figure where that is what the embassy checks (Korea).
export function fundsRequirement({ targetLevel, ukLocation }: Partial<Answers>, rules: Rules) {
  const tuition = rules.tuition[targetLevel ?? "bachelor"] ?? rules.tuition.bachelor ?? Object.values(rules.tuition)[0];
  const living = typeof rules.living === "object" ? rules.living[ukLocation ?? "outside"] ?? rules.living.outside : rules.living;
  const total = tuition + living + rules.travel + rules.visaFee + rules.health;
  const tier = rules.levels?.[targetLevel]?.tier;
  const statement = tier && rules.statement ? rules.statement[tier] ?? 0 : 0;
  return {
    tuition, living, total, currency: rules.currency,
    showAmount: rules.statementOnly && statement ? statement : Math.max(total, statement),
  };
}

// ---------- scoring helpers ----------
const ADJ: Record<string, string> = { AU: "Australian", NZ: "New Zealand", CA: "Canadian", UK: "UK", USA: "US", KR: "Korean" };
const NAME: Record<string, string> = { AU: "Australia", NZ: "New Zealand", CA: "Canada", UK: "the UK", USA: "the USA", KR: "Korea", other: "another country" };
const TEST_NAME: Record<string, string> = { ielts: "IELTS", pte: "PTE", toefl: "TOEFL", duolingo: "Duolingo" };
const SEVERITY: Record<Status, number> = { ok: 0, mid: 1, bad: 2 };
const worst = (a: Status, b: Status): Status => (SEVERITY[a] >= SEVERITY[b] ? a : b);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const levelOf = (p: Answers, rules: Rules) => rules.levels?.[p.targetLevel] ?? null;
const tierFor = (p: Answers, rules: Rules): Tier => levelOf(p, rules)?.tier ?? "ug";
const years = (n: number) => `${n} year${n === 1 ? "" : "s"}`;
const perTier = <T,>(v: T | Partial<Record<Tier, T>> | null | undefined, tier: Tier): T | undefined =>
  v && typeof v === "object" ? (v as Partial<Record<Tier, T>>)[tier] : (v as T);
const item = (s: Status, say: string, tag?: string): Item => ({ s, say, tag });
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type AreaResult = { pts: number; max: number; status: Status; items: Item[]; cap?: number | null };

// ---------- academic (25) ----------
// Korea: a GPA 2.8 / 70% floor for both visas, 3.2 / 80% strong for a degree.
function koreaGrade(g: Grade, tier: Tier, rules: Rules) {
  const { min, strong } = rules.gradeBar;
  const meets = (bar: { gpa: number; pct: number }) => (g.mode === "gpa" ? g.gpa >= bar.gpa : g.pct >= bar.pct);
  const bars = (bar: { gpa: number; pct: number }) => `GPA ${bar.gpa.toFixed(1)} / ${bar.pct}%`;
  if (meets(strong)) return { pts: 25, status: "ok" as Status, say: "Your marks are strong for Korea.", cap: null };
  if (meets(min)) return { pts: tier === "sub" ? 22 : 19, status: "ok" as Status, say: `Your marks meet Korea's minimum (${bars(min)}).`, cap: null };
  return { pts: 3, status: "bad" as Status, cap: 55, say: `Your marks are below Korea's minimum (${bars(min)}) — a high visa risk.` };
}

const VERIFY: Record<string, [Status, string]> = {
  yes: ["ok", "Your documents are verified by MOFA and the Korean Embassy."],
  embassy: ["mid", "Your document verification is still in progress."],
  notyet: ["bad", "Your documents need verifying — by MOFA, then the Korean Embassy."],
};

function scAcademic(p: Answers, rules: Rules): AreaResult {
  const tier = tierFor(p, rules);
  const g = parseGrade(p, rules);
  if (!g) return { pts: 0, max: 25, status: "bad", items: [item("bad", "Your result is missing.", "Marks")], cap: null };
  let pts: number, status: Status, say: string, cap: number | null = null;
  if (rules.gradeBar) ({ pts, status, say, cap } = koreaGrade(g, tier, rules));
  else {
    const need = rules.entryGpa[tier] ?? 2.8;
    if (g.gpa >= need + 0.6) { pts = 25; status = "ok"; say = "Your marks are strong — you may even get a scholarship."; }
    else if (g.gpa >= need + 0.2) { pts = 22; status = "ok"; say = "Your marks meet the entry requirement."; }
    else if (g.gpa >= need) { pts = 19; status = "ok"; say = "Your marks just meet the entry requirement."; }
    else if (g.gpa >= need - 0.3) { pts = 12; status = "mid"; say = "Your marks are a little below what most universities ask."; }
    else if (g.gpa >= need - 0.8) { pts = 6; status = "bad"; say = "Your marks are below the entry requirement — a pathway course is the way in."; }
    else { pts = 2; status = "bad"; say = "Your marks are too low for direct entry."; }
  }
  const I = [item(status, say, "Marks")];
  const flag = (s: Status, short: string, tag: string) => { status = worst(status, s); I.push(item(s, short, tag)); };

  if (rules.country === "AU" && tier === "ug" && p.lastLevel === "diploma" && g.pct < 65) {
    pts = Math.min(pts, 12);
    flag("mid", "Only a few universities accept PCL/Diploma with your marks.", "PCL / Diploma entry");
  }
  if (tier === "pg" && p.bachelorYears === "3") {
    if (rules.country === "AU") {
      pts = Math.min(pts, 13);
      flag("mid", "Many universities don't accept a 3-year Bachelor's for a Master's.", "3-year Bachelor's");
    } else if (rules.country === "CA" && p.targetLevel === "master") {
      pts = Math.min(pts, 13);
      flag("mid", "Your 3-year Bachelor's limits you to college PG certificates in Canada.", "3-year Bachelor's");
    } else if (rules.country === "UK") {
      pts = Math.min(pts, 16);
      flag("mid", "Your 3-year Bachelor's rules out some UK universities.", "3-year Bachelor's");
    }
  }
  if (rules.country === "AU" && asked("backlogs", p) && p.backlogs) {
    if (p.backlogs === "16+") { pts = Math.min(pts, 6); flag("bad", "Too many backlogs for most universities.", "Backlogs"); }
    else if (p.backlogs === "11-15") { pts = Math.min(pts, 13); flag("mid", "Your backlogs limit your university choices.", "Backlogs"); }
  }
  if (asked("docVerified", p) && VERIFY[p.docVerified]) {
    // A verification still to do is a to-do, not a weak result: the area stays "mid".
    const [s, short] = VERIFY[p.docVerified];
    if (s === "bad") pts = Math.max(0, pts - 3);
    if (s !== "ok") status = worst(status, "mid");
    I.push(item(s, short, "Document verification"));
  }
  return { pts, max: 25, status, items: I, cap };
}

// ---------- English / language (25) ----------
// Score steps of about half an IELTS band in each test's own scale.
const HALF_BAND: Record<string, number> = { ielts: 0.5, pte: 5, duolingo: 10, toefl: 8 };

function gradeDistance(d: number) {
  if (d >= 1) return { pts: 25, status: "ok" as Status };
  if (d >= 0) return { pts: 22, status: "ok" as Status };
  if (d >= -1) return { pts: 13, status: "mid" as Status };
  if (d >= -2) return { pts: 7, status: "bad" as Status };
  return { pts: 3, status: "bad" as Status };
}

function scEnglish(p: Answers, rules: Rules): AreaResult {
  const lv = levelOf(p, rules), tier = tierFor(p, rules);
  const req = rules.entryEnglish[p.targetLevel] ?? rules.entryEnglish[tier] ?? rules.entryEnglish.ug;
  const topikNeed = rules.language?.topikReq?.[tier] ?? 0;
  const one = (pts: number, status: Status, say: string, tag = "English score"): AreaResult => ({ pts, max: 25, status, items: [item(status, say, tag)] });
  if (!asked("testType", p)) return one(22, "ok", "Your English is accepted without a test.");
  if (lv?.noLanguageTest && (!p.testType || p.testType === "none")) return one(22, "ok", "No language test needed to start your course.");
  const needShort = rules.testMin
    ? Object.entries(rules.testMin).map(([t, v]) => `${TEST_NAME[t]} ${v}`).join(" / ")
    : rules.language?.topikReq ? `TOPIK ${topikNeed || 3} or IELTS ${req.overall.toFixed(1)}`
      : req.pte ? `IELTS ${req.overall.toFixed(1)} or PTE ${req.pte.overall}` : `IELTS ${req.overall.toFixed(1)} or equal`;
  if (!p.testType || p.testType === "none") {
    return one(8, "mid", `No English test yet — you'll need ${needShort}.`, rules.language?.topikReq ? "Language test" : "English test");
  }
  if (p.testType === "topik") {
    const lvl = parseInt(p.testOverall, 10);
    const t = "TOPIK level";
    if (Number.isNaN(lvl) || lvl < 1 || lvl > 6) return one(0, "bad", "Your TOPIK level is missing.", t);
    if (!topikNeed) return one(25, "ok", "Your TOPIK gives you a head start.", t);
    if (lvl >= topikNeed + 1) return one(25, "ok", "Your TOPIK level is above the requirement.", t);
    if (lvl >= topikNeed) return one(22, "ok", "Your TOPIK level meets the requirement.", t);
    if (lvl >= topikNeed - 1) return one(13, "mid", `Your TOPIK is one level short — you need TOPIK ${topikNeed}.`, t);
    return one(5, "bad", `Your TOPIK level is too low — you need TOPIK ${topikNeed}.`, t);
  }
  const eq = ieltsOverall(p, rules);
  if (eq === null) return one(0, "bad", "Your English score is missing.");
  let pts: number, status: Status;
  // A level can set its own pair for a test (New Zealand's NZQA table), judged
  // in that test's own scale rather than through an IELTS equivalent.
  const perTest = req[p.testType];
  const min = rules.testMin?.[p.testType];
  if (perTest) ({ pts, status } = gradeDistance((parseFloat(p.testOverall) - perTest.overall) / HALF_BAND[p.testType]));
  else if (min != null) ({ pts, status } = gradeDistance((parseFloat(p.testOverall) - min) / HALF_BAND[p.testType]));
  else ({ pts, status } = gradeDistance((eq - req.overall) / 0.5));
  const needThis = perTest ? `${TEST_NAME[p.testType]} ${perTest.overall}` : min != null ? `${TEST_NAME[p.testType]} ${min}` : `IELTS ${req.overall.toFixed(1)} or equal`;
  const I = [item(status, status === "ok" ? "Your English score meets the requirement." : status === "mid" ? `Your English score is a little short — you need ${needThis}.` : `Your English score is too low — you need ${needThis}.`, "English score")];
  // Visa floor can differ by level (UK: B1 below degree, B2 for degrees).
  const visaMin = perTier(rules.visaEnglishMin, tier);
  if (visaMin && eq < visaMin) I.push(item("mid", "You may need an English course before your degree.", "English score"));
  // Lowest section: in the test's own scale where the level sets one.
  const rawBand = parseFloat(p.testBand);
  const bandNeed = perTest ? perTest.band : req.band;
  const b = perTest ? (Number.isNaN(rawBand) ? null : rawBand) : p.testType === "ielts" || p.testType === "pte" ? ieltsBand(p, rules) : null;
  if (bandNeed && b !== null && b < bandNeed) {
    pts = Math.min(pts, 13);
    status = worst(status, "mid");
    if (I[0].s === "ok") I[0] = item("ok", "Your overall English score is good.", "English score");
    I.push(item("mid", `One of your English sections is below ${perTest ? bandNeed : bandNeed.toFixed(1)}.`, "Section scores"));
  }
  return { pts, max: 25, status, items: I };
}

// ---------- money (40) ----------
const COVER: Record<string, number> = { all: 20, half: 10, none: 2, unsure: 9 };
const COVER_LINE: Record<string, [Status, string]> = {
  all: ["ok", "You can show the full amount of funds needed."],
  half: ["mid", "You can show about half of the funds needed."],
  none: ["bad", "The funds for your first year aren't ready yet."],
  unsure: ["mid", "You're not sure yet whether the full amount can be shown."],
};
const SAVINGS_BAND: Record<string, [Status, number, (n: number) => string]> = {
  above: ["ok", 2, (n) => `Your savings meet the Rs ${n} lakh New Zealand asks for.`],
  below: ["bad", -4, (n) => `Your savings are below the Rs ${n} lakh New Zealand asks for.`],
  unsure: ["mid", -1, (n) => `You're not sure whether savings reach Rs ${n} lakh.`],
};
const LOAN: Record<string, [Status, string]> = {
  sanctioned: ["ok", "Your education loan is approved."],
  applied: ["mid", "Your education loan is still waiting for approval."],
  planning: ["mid", "Your education loan isn't applied for yet."],
};
const MONTHS: Record<string, number> = { lt1: 0, "1to3": 1, "3to6": 3, "6plus": 6, "1yplus": 12 };
const TAX_YEARS: Record<string, number> = { "0": 0, "1": 1, "2": 2, "3plus": 3 };
const INCOME_MID: Record<string, number> = { below20: 15, "20to25": 22.5, "25to30": 27.5, above30: 35 };
const FAMILY_MID: Record<string, number> = { below20: 15, "20to30": 25, "30to50": 40, above50: 60 };

type Add = (s: Status, say: string, tag: string) => void;

// Sponsors' income against the bar (Australia, New Zealand).
function sponsorIncome(p: Answers, rules: Rules, add: Add) {
  const bar = rules.incomeBarLakh?.single ?? 25;
  const mid = INCOME_MID[p.incomeBand];
  const T = "Family income";
  let i: number;
  if (p.incomeBand === "unsure" || mid == null) { i = 3; add("mid", "Your family income isn't confirmed yet.", T); }
  else if (mid >= bar + 3) { i = 10; add("ok", "Your family income is above what universities ask.", T); }
  else if (mid >= bar) { i = 8; add("ok", "Your family income meets what universities ask.", T); }
  // Where the bar is a floor (New Zealand), anything under it is refused.
  else if (rules.incomeIsFloor) { i = 1; add("bad", `Your family income is below the Rs ${bar} lakh a year needed.`, T); }
  else if (mid >= bar - 5) { i = 5; add("mid", "Your family income is a little below what universities ask.", T); }
  else { i = 1; add("bad", "Your family income is below what universities ask.", T); }
  const sources = p.incomeSources ?? [];
  if (sources.length && sources.every((s) => s === "agri")) { i -= 3; add("mid", "Farming or vehicle income alone isn't accepted.", "Income sources"); }
  if (asked("taxYears", p)) {
    // Salary needs 1 year of tax clearance; business, rent, lease or farm income needs 3.
    const salaried = sources.some((s) => s === "salary" || s === "pension");
    const need = (salaried ? rules.taxClearance?.salary : rules.taxClearance?.business) ?? 3;
    const haveYears = TAX_YEARS[p.taxYears] ?? 0;
    const SOURCE_NAME: Record<string, string> = { business: "Business", rent: "House rent", lease: "Land lease", agri: "Farm or vehicle", foreign: "Money from abroad" };
    const kind = salaried ? "Salary" : SOURCE_NAME[sources.find((x) => SOURCE_NAME[x])] ?? "Business";
    if (haveYears >= need) add("ok", `Your tax clearance covers the ${years(need)} needed.`, "Tax clearance");
    else {
      i -= haveYears === 0 ? 4 : 2;
      add(haveYears === 0 ? "bad" : "mid", `${kind} income needs ${years(need)} of tax clearance — you have ${haveYears ? years(haveYears) : "none"}.`, "Tax clearance");
    }
  }
  const sponsors = p.sponsors ?? [];
  if (sponsors.length > (rules.maxSponsors ?? 3)) { i -= 2; add("mid", "You have more sponsors than most universities accept (up to 3).", "Sponsors"); }
  if (sponsors.length && !sponsors.some((s) => ["parents", "self", "spouse", "siblings", "grandparents"].includes(s))) {
    i -= 3; add("mid", "Your parents aren't the main sponsors — universities want them to carry most of it.", "Sponsors");
  }
  return clamp(i, 0, 10);
}

// Whole-family income where the embassy asks about it (USA, Korea D-4).
function familyIncome(p: Answers, rules: Rules, add: Add) {
  const bar = rules.familyIncomeBarLakh ?? 30;
  const mid = FAMILY_MID[p.familyIncome];
  const T = "Family income";
  if (mid == null) { add("mid", "Your family income isn't confirmed yet.", T); return 3; }
  if (mid >= bar + 10) { add("ok", "Your family income is well above what the embassy looks for.", T); return 10; }
  if (mid >= bar) { add("ok", "Your family income meets what the embassy looks for.", T); return 8; }
  if (mid >= bar - 10) { add("mid", "Your family income is a little below what the embassy looks for.", T); return 4; }
  add("bad", "Your family income is low for this visa.", T);
  return 1;
}

function scFinancial(p: Answers, rules: Rules): AreaResult {
  const I: Item[] = [];
  const add: Add = (s, say, tag) => { I.push(item(s, say, tag)); };
  const types = p.fundsType ?? [];
  const tier = tierFor(p, rules);

  // 1. How much of the need can be shown (0–20).
  const c = COVER[p.fundsCoverage] ?? COVER.none;
  add(...(COVER_LINE[p.fundsCoverage] ?? COVER_LINE.none), "Proof of funds");

  // 2. Quality of the evidence (0–10).
  let e = 5;
  if (types.includes("loan")) {
    if (asked("loanStatus", p) && LOAN[p.loanStatus]) {
      e += { sanctioned: 3, applied: 1, planning: 0 }[p.loanStatus];
      add(...LOAN[p.loanStatus], "Education loan");
    } else if (rules.loanIsBonus) {
      // Nothing fixed to meet: a loan is extra strength, never a requirement.
      e += 2;
      add("ok", "Your education loan adds strength to the funds you show.", "Education loan");
    }
    if (asked("loanBank", p) && p.loanBank !== "aclass") { e -= 2; add("mid", "Your loan isn't from an A-class bank.", "Loan bank"); }
    if (asked("loanHolder", p) && p.loanHolder !== "student" && rules.loanNote) { e -= 3; add("bad", "Your loan isn't in your own name — the UK needs that.", "Loan in your name"); }
  }
  const history = perTier(rules.historyMonths, tier);
  if (types.includes("savings") && asked("fundsAge", p) && history) {
    const short = { UK: "Your funds haven't sat in the bank for 28 days in a row.", AU: "Your savings need to be more than a year old.", NZ: "Your savings need at least six months in the bank." }[rules.country]
      ?? `Your savings haven't been in the bank for ${history} months.`;
    if (p.fundsAge === "unsure" || MONTHS[p.fundsAge] < history) { e -= 2; add("mid", short, "Savings history"); }
    else { e += 2; add("ok", "Your savings have been in the bank long enough.", "Savings history"); }
  }
  const floor = perTier(rules.savingsFloorLakh, tier);
  if (types.includes("savings") && asked("savingsBand", p) && floor) {
    const [s2, delta, text] = SAVINGS_BAND[p.savingsBand] ?? SAVINGS_BAND.unsure;
    e += delta;
    add(s2, text(floor), "Savings amount");
  }
  if (types.includes("sponsor")) { e -= 1; add("mid", "Your sponsor is outside the family — that needs strong papers.", "Sponsor papers"); }
  if (types.includes("scholarship")) { e += 1; add("ok", "A scholarship lowers what you must show.", "Scholarship"); }
  e = clamp(e, 0, 10);

  // 3. Income (0–10) — only where the destination assesses it.
  let i: number | null = null;
  if (asked("incomeBand", p)) i = sponsorIncome(p, rules, add);
  else if (asked("familyIncome", p)) i = familyIncome(p, rules, add);

  const pts = i === null ? Math.round(((c + e) / 30) * 40) : c + e + i;
  const status: Status = pts >= 32 ? "ok" : pts >= 20 ? "mid" : "bad";
  // Missed floors (New Zealand): the case is refused whatever else is strong.
  let cap: number | null = null;
  const floorCap = rules.caps?.floorMissedMax ?? null;
  const incomeMid = INCOME_MID[p.incomeBand];
  if (floorCap && rules.incomeIsFloor && asked("incomeBand", p) && incomeMid != null && incomeMid < (rules.incomeBarLakh?.single ?? 25)) cap = floorCap;
  if (floorCap && floor && asked("savingsBand", p) && p.savingsBand === "below") cap = floorCap;
  return { pts, max: 40, status, items: I, cap };
}

// ---------- background (10) ----------
// Penalty by gap length and what the student did (blank = not told us).
const GAP_PENALTY: Record<number, Record<string, number>> = {
  1: { work_docs: 0, business: 1, study: 1, work_cash: 3, none: 4, blank: 1 },
  2: { work_docs: 2, business: 3, study: 3, work_cash: 6, none: 7, blank: 3 },
  5: { work_docs: 5, business: 6, study: 6, work_cash: 8, none: 9, blank: 5 },
};
const GAP_TEXT: Record<string, (g: number) => [Status, string]> = {
  work_docs: () => ["ok", "Your study gap is covered by a job with bank salary."],
  business: () => ["ok", "Your study gap is covered by business work."],
  study: () => ["ok", "Your study gap is covered by a course or training."],
  work_cash: () => ["mid", "A cash-paid job can't prove your study gap."],
  none: (g) => [g >= 2 ? "bad" : "mid", "Your study gap has nothing to show for it."],
  blank: () => ["mid", "Your study gap needs proof of what you did."],
};

function gapImpact(p: Answers, rules: Rules, g: number, tier: Tier, add: Add) {
  const T = "Study gap";
  let penalty = 0, cap: number | null = null;
  const okYears = rules.gapRule?.[tier]?.ok ?? rules.gapRule?.ug?.ok ?? 1;
  if (asked("gapActivity", p)) {
    const act = GAP_PENALTY[1][p.gapActivity] !== undefined ? p.gapActivity : "blank";
    penalty += GAP_PENALTY[g >= 5 ? 5 : g >= 2 ? 2 : 1][act];
    if (rules.country !== "AU" || g > okYears) add(...GAP_TEXT[act](g), T);
  }
  const rule = rules.gapRule?.[tier] ?? rules.gapRule?.ug;
  if (!rule) return { penalty, cap };
  if (g > rule.max) {
    penalty += 4;
    if (rule.strict) {
      cap = 57;
      add("bad", `Your ${g}-year gap is over ${NAME[rules.country]}'s ${years(rule.max)} limit.`, T);
    } else add("bad", `Your ${g}-year gap is longer than most universities accept.`, T);
  } else if (g > rule.ok) {
    penalty += 2;
    add("mid", `Your ${g}-year gap is on the edge — most accept ${years(rule.ok)}.`, T);
  } else if (!asked("gapActivity", p)) add("ok", "Your study gap is within the limit.", T);
  return { penalty, cap };
}

function refusalImpact(p: Answers, rules: Rules): { penalty: number; cap?: number; s: Status; say: string } | null {
  if (p.refused !== "yes") return null;
  const rc = p.refusalCountry, recent = p.refusalWhen === "lt1", dest = rules.country;
  const where = NAME[rc] ?? "another country";
  if (dest === "AU" || dest === "NZ") {
    if (rc === "AU" || rc === "NZ") return { penalty: 8, cap: 57, s: "bad", say: `A ${where} refusal rules out most universities — it needs careful handling.` };
    if (rc === "USA") return { penalty: 1, s: "mid", say: "Your past US refusal has to be declared — most universities still accept it." };
    if (recent) return { penalty: 6, cap: 74, s: "bad", say: "A refusal in the last 12 months limits your choices." };
    return { penalty: 3, s: "mid", say: "Your past visa refusal needs a careful explanation." };
  }
  if (rc === dest) {
    if (dest === "USA") return recent
      ? { penalty: 7, cap: 60, s: "bad", say: "A recent US refusal — reapply only when your situation has changed." }
      : { penalty: 4, s: "mid", say: "Your past US refusal needs a clear answer on what has changed." };
    return recent
      ? { penalty: 6, cap: 70, s: "bad", say: "A recent refusal must be fixed before you apply again." }
      : { penalty: 3, s: "mid", say: "Your past visa refusal needs a careful explanation." };
  }
  return { penalty: recent ? 3 : 2, s: "mid", say: "Your past visa refusal has to be declared on the application." };
}

function scProfile(p: Answers, rules: Rules, nowYear: number): AreaResult {
  const g = p.completedYear ? gapYears(p.completedYear, nowYear) : null;
  const tier = tierFor(p, rules);
  const I: Item[] = [];
  const add: Add = (s, say, tag) => { I.push(item(s, say, tag)); };
  let pts = 10, cap: number | null = null;
  const capAt = (v?: number | null) => { if (v != null) cap = cap === null ? v : Math.min(cap, v); };

  if (g === null) { pts -= 5; add("bad", "The year you finished is missing.", "Study gap"); }
  else if (g < 1) add("ok", "No study gap.", "Study gap");
  else {
    const gi = gapImpact(p, rules, g, tier, add);
    pts -= gi.penalty; capAt(gi.cap);
  }
  const ref = refusalImpact(p, rules);
  if (ref) { pts -= ref.penalty; add(ref.s, ref.say, "Past refusal"); capAt(ref.cap); }
  else if (asked("refused", p) && p.refused === "no") add("ok", "No past visa refusal.", "Past refusal");

  pts = clamp(Math.round(pts), 0, 10);
  const base: Status = pts >= 8 ? "ok" : pts >= 5 ? "mid" : "bad";
  return { pts, max: 10, status: cap !== null ? worst(base, "mid") : base, items: I, cap };
}

// ---------- verdict ----------
// "Eligible" only when every checkpoint looks good. Nothing here promises a visa.
const VERDICT: Record<string, [string, (c: string, adj: string) => string]> = {
  eligible: ["You're eligible", (_c, adj) => `Your profile matches what ${adj} universities and the visa ask for.`],
  likely: ["Likely eligible", (c) => `Your profile is strong for ${c} — just a few things to prepare.`],
  prep: ["Eligible with preparation", (c) => `${cap1(c)} is within reach with the right preparation.`],
  plan: ["Possible with a plan", (c) => `${cap1(c)} needs some groundwork first — students in your position get there with the right plan.`],
};

// A blocked result carries `reason` + `message` and no score; a scored one the rest.
// (One flat type: the repo's non-strict TS config can't narrow a union on `blocked`.)
export type Assessment = {
  blocked: boolean;
  country: CountryCode;
  reason?: "refusal" | "gap-policy";
  message?: string;
  score?: number;
  tier?: { min: number; key: string; name: string };
  verdict?: { key: string; title: string; line: string };
  ready?: { area: Area; say: string }[];
  notReady?: { area: Area; s: Status; say: string; tag?: string }[];
};

// Hard stops (never scored): a refusal from the same destination (or AU ↔ NZ)
// in the last 12 months, and Australia's +2 → Bachelor's policy on study gaps.
export function assess(profile: Answers, nowYear = intakeYear()): Assessment {
  const rules = RULES[profile.country] ?? RULES_AU;
  const dest = rules.country;
  if (profile.refused === "yes") {
    const rc = profile.refusalCountry;
    const sameDest = !rc || rc === dest || (["AU", "NZ"].includes(dest) && ["AU", "NZ"].includes(rc));
    const older = profile.refusalWhen === "1to3" || profile.refusalWhen === "3plus";
    if (sameDest && !older) {
      return {
        blocked: true, reason: "refusal", country: dest,
        message: `A visa refusal from ${NAME[rc] ?? NAME[dest]} in the last 12 months has to be dealt with before you apply to ${NAME[dest]}.`,
      };
    }
  }
  const gy = profile.completedYear ? gapYears(profile.completedYear, nowYear) : null;
  const maxGap = rules.plus2BachelorMaxGap;
  if (profile.lastLevel === "plus2" && profile.targetLevel === "bachelor" && maxGap != null && gy !== null && gy > maxGap) {
    return {
      blocked: true, reason: "gap-policy", country: dest,
      message: `By the ${nowYear} intake your gap after +2 is ${gy} years, and ${COUNTRIES[dest].name} doesn't take that for a Bachelor's.`,
    };
  }

  const m = scFinancial(profile, rules);
  const a = scAcademic(profile, rules);
  const e = scEnglish(profile, rules);
  const pr = scProfile(profile, rules, nowYear);

  const raw = m.pts + a.pts + e.pts + pr.pts;
  // Caps keep one strong area from hiding a fatal weakness. The lowest cap wins.
  const ratio = m.pts / m.max;
  const ratioCap = ratio < 0.6 ? rules.caps.moneyRatioBelow60Max : ratio < 0.75 ? rules.caps.moneyRatioBelow75Max : null;
  const caps = [ratioCap, m.cap, a.cap, pr.cap].filter((v): v is number => v != null);
  const lowest = caps.length ? Math.min(...caps) : null;
  const score = Math.round(lowest !== null && lowest < raw ? lowest : raw);

  const areas: [Area, AreaResult][] = [["academic", a], ["english", e], ["financial", m], ["profile", pr]];
  const all = areas.flatMap(([area, r]) => r.items.map((it) => ({ area, ...it })));
  const notReady = all.filter((x) => x.s !== "ok").sort((x, y) => SEVERITY[y.s] - SEVERITY[x.s]);
  const key = !notReady.length ? "eligible"
    : score >= 78 && !notReady.some((x) => x.s === "bad") ? "likely"
      : score >= 58 ? "prep" : "plan";
  const [title, line] = VERDICT[key];
  return {
    blocked: false, country: dest, score,
    tier: rules.tiers.find((t) => score >= t.min),
    verdict: { key, title, line: line(NAME[dest], ADJ[dest]) },
    ready: all.filter((x) => x.s === "ok").map(({ area, say }) => ({ area, say })),
    notReady,
  };
}
