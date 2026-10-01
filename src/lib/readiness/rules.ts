// Study-abroad readiness check: per-destination rules. Pure data, no logic.
// Figures follow each government's published student-visa requirements
// (checked Sep 2026). Exchange rates are defaults — update them monthly.
//
// `levels` are what a student can apply for in that country; each maps to a
// tier (sub = below degree, ug = Bachelor's, pg = postgraduate) that the
// shared scoring uses. `tests` are the language tests that country's form offers.
// `gapRule[tier]` = { ok, max, strict }: a gap up to `ok` years is normal, up to
// `max` is on the edge, beyond `max` most universities say no (`strict`: the
// visa is very unlikely, so the score is capped).

export type CountryCode = "AU" | "NZ" | "CA" | "UK" | "USA" | "KR";
export type Tier = "sub" | "ug" | "pg";
export type TestType = "ielts" | "pte" | "toefl" | "duolingo" | "topik" | "none";

const SHARED_GRADES = {
  // Percent <-> GPA anchors for Nepali marksheets.
  anchors: [
    [0, 0], [45, 2.0], [50, 2.3], [55, 2.6], [60, 2.9],
    [65, 3.2], [70, 3.4], [75, 3.6], [80, 3.8], [100, 4.0],
  ] as [number, number][],
  // Overall-score equivalence only.
  pteToIelts: [[79, 8.0], [73, 7.5], [65, 7.0], [58, 6.5], [50, 6.0], [42, 5.5], [36, 5.0], [0, 4.5]] as [number, number][],
  toeflToIelts: [[102, 7.5], [94, 7.0], [79, 6.5], [60, 6.0], [46, 5.5], [35, 5.0], [0, 4.5]] as [number, number][],
  duolingoToIelts: [[155, 8.0], [140, 7.5], [130, 7.0], [120, 6.5], [105, 6.0], [95, 5.5], [80, 5.0], [0, 4.5]] as [number, number][],
  // Money caps: weak money can never read "ready" even with perfect grades.
  caps: { moneyRatioBelow60Max: 74, moneyRatioBelow75Max: 77, floorMissedMax: 74 },
  tiers: [
    { min: 88, key: "ok", name: "Ready" },
    { min: 78, key: "ok", name: "Almost ready" },
    { min: 58, key: "mid", name: "Not yet" },
    { min: 38, key: "bad", name: "Big gaps" },
    { min: 0, key: "bad", name: "Too early" },
  ],
};

export const RULES_AU = {
  country: "AU" as CountryCode,
  levels: {
    bachelor: { tier: "ug" as Tier, label: "Bachelor's" },
    master: { tier: "pg" as Tier, label: "Master's" },
  },
  tests: ["ielts", "pte", "none"] as TestType[],
  currency: { code: "AUD", symbol: "A$", toNpr: 109 },
  living: 29710 as number | Record<string, number>,
  visaFee: 2500,
  travel: 2500,
  health: 750,
  tuition: { bachelor: 33000, master: 38000 } as Record<string, number>,
  historyMonths: 12 as number | Record<Tier, number>,
  historyNote: "Australia wants savings and fixed deposits to be more than a year old. Anything newer is not accepted, whatever the amount.",
  // Salary income needs 1 year of tax clearance; business, rent, lease or farm income needs 3.
  taxClearance: { salary: 1, business: 3 },
  entryGpa: { sub: 2.0, ug: 2.8, pg: 2.6 } as Record<Tier, number>,
  entryEnglish: {
    sub: { overall: 5.5, band: 5.0 },
    ug: { overall: 6.0, band: 6.0 },
    pg: { overall: 6.5, band: 6.0 },
  } as Record<string, EnglishReq>,
  visaEnglishMin: 6.0 as number | Record<Tier, number> | null,
  gapRule: { ug: { ok: 1, max: 1 }, pg: { ok: 5, max: 8 } } as GapRules,
  incomeBarLakh: { single: 25, married: 28 },
  maxSponsors: 3,
  ...SHARED_GRADES,
  // +2 graduates applying for a Bachelor's with MORE than a 1-year gap are not accepted.
  plus2BachelorMaxGap: 1 as number | null,
};

export type EnglishReq = { overall: number; band: number; pte?: { overall: number; band: number } };
export type GapRules = Partial<Record<Tier, { ok: number; max: number; strict?: boolean }>>;

export const RULES_NZ = {
  ...RULES_AU,
  country: "NZ" as CountryCode,
  levels: {
    bachelor: { tier: "ug" as Tier, label: "Bachelor's (Level 7)" },
    graddip: { tier: "pg" as Tier, label: "Graduate Diploma (Level 7)" },
    pgdip: { tier: "pg" as Tier, label: "Postgraduate Diploma (Level 8)" },
    master: { tier: "pg" as Tier, label: "Master's (Level 9)" },
  },
  tests: ["ielts", "pte", "none"] as TestType[],
  currency: { code: "NZD", symbol: "NZ$", toNpr: 89 },
  living: 20000,
  visaFee: 850,
  travel: 1500,
  health: 700,
  tuition: { bachelor: 24000, graddip: 20000, pgdip: 28000, master: 40000 },
  historyMonths: 6,
  historyNote: "New Zealand wants the funds to have been in the bank for at least six months, with papers showing where they came from.",
  taxClearance: undefined,
  entryGpa: { sub: 2.0, ug: 2.6, pg: 2.5 },
  // NZQA table: each level has its own IELTS and PTE pair (overall, lowest section).
  entryEnglish: {
    bachelor: { overall: 6.0, band: 5.5, pte: { overall: 50, band: 42 } },
    graddip: { overall: 6.0, band: 5.5, pte: { overall: 50, band: 42 } },
    pgdip: { overall: 6.5, band: 6.0, pte: { overall: 58, band: 50 } },
    master: { overall: 6.5, band: 6.0, pte: { overall: 58, band: 50 } },
    ug: { overall: 6.0, band: 5.5 },
  },
  visaEnglishMin: null,
  incomeIsFloor: true, // below Rs 25 lakh a year is not accepted, whatever else is strong
  savingsFloorLakh: { ug: 15, pg: 10 },
  levelsAfterMaster: ["master"],
  plus2BachelorMaxGap: null,
  gapRule: { ug: { ok: 2, max: 5 }, pg: { ok: 5, max: 8 } },
};

export const RULES_CA = {
  ...RULES_AU,
  country: "CA" as CountryCode,
  levels: {
    diploma: { tier: "sub" as Tier, label: "College diploma" },
    pgcert: { tier: "pg" as Tier, label: "Post-graduate certificate (college)" },
    bachelor: { tier: "ug" as Tier, label: "Bachelor's" },
    master: { tier: "pg" as Tier, label: "Master's" },
  },
  tests: ["ielts", "pte", "none"] as TestType[],
  currency: { code: "CAD", symbol: "C$", toNpr: 101 },
  living: 23448,
  visaFee: 150,
  travel: 2000,
  health: 800,
  tuition: { diploma: 17000, pgcert: 17000, bachelor: 26000, master: 28000 },
  historyMonths: 6,
  historyNote: "Canada looks at the past six months of bank statements. Any large deposit needs a paper trail showing where it came from.",
  taxClearance: undefined,
  entryGpa: { sub: 2.0, ug: 2.6, pg: 2.7 },
  entryEnglish: {
    sub: { overall: 6.0, band: 5.5 },
    ug: { overall: 6.5, band: 6.0 },
    pg: { overall: 6.5, band: 6.0 },
  },
  visaEnglishMin: null,
  plus2BachelorMaxGap: null,
  gapRule: { ug: { ok: 5, max: 8 }, pg: { ok: 5, max: 8 } },
};

export const RULES_USA = {
  ...RULES_AU,
  country: "USA" as CountryCode,
  levels: {
    associate: { tier: "sub" as Tier, label: "Community college (Associate)" },
    bachelor: { tier: "ug" as Tier, label: "Bachelor's" },
    master: { tier: "pg" as Tier, label: "Master's" },
  },
  tests: ["ielts", "pte", "duolingo", "none"] as TestType[],
  currency: { code: "USD", symbol: "$", toNpr: 140 },
  living: 16000,
  visaFee: 535, // SEVIS 350 + MRV 185
  travel: 2000,
  health: 2000,
  tuition: { associate: 12000, bachelor: 28000, master: 32000 },
  historyMonths: undefined,
  taxClearance: undefined,
  familyIncomeBarLakh: 30,
  familyIncomeNote: "The US Embassy has started asking about family income",
  // The I-20 amount can be met from savings alone; a loan only makes the evidence stronger.
  loanIsBonus: true,
  entryGpa: { sub: 2.8, ug: 2.8, pg: 2.8 },
  // Minimums compared in each test's own scale.
  testMin: { ielts: 5.5, pte: 55, duolingo: 100 } as Partial<Record<TestType, number>>,
  entryEnglish: {
    sub: { overall: 5.5, band: 5.0 },
    ug: { overall: 5.5, band: 5.0 },
    pg: { overall: 5.5, band: 5.0 },
  },
  visaEnglishMin: null,
  plus2BachelorMaxGap: null,
  gapRule: { ug: { ok: 1, max: 2 }, pg: { ok: 1, max: 2 } },
};

export const RULES_UK = {
  ...RULES_AU,
  country: "UK" as CountryCode,
  levels: {
    foundation: { tier: "sub" as Tier, label: "Foundation / pathway year" },
    bachelor: { tier: "ug" as Tier, label: "Bachelor's" },
    master: { tier: "pg" as Tier, label: "Master's" },
  },
  tests: ["ielts", "pte", "duolingo", "none"] as TestType[],
  currency: { code: "GBP", symbol: "£", toNpr: 185 },
  living: { london: 13761, outside: 10539 },
  visaFee: 558,
  travel: 1200,
  health: 776,
  tuition: { foundation: 12000, bachelor: 17000, master: 18000 },
  loanNote: "UK: an education loan counts only if it is in your own name, from a regulated bank or official education-loan scheme. A parent's loan doesn't count.",
  historyMonths: 1, // 28 consecutive days
  historyNote: "UK: the money must have sat untouched for 28 days in a row before you apply. Plan when you apply around it.",
  taxClearance: undefined,
  entryGpa: { sub: 2.0, ug: 2.6, pg: 2.6 },
  entryEnglish: {
    sub: { overall: 5.5, band: 5.0 },
    ug: { overall: 6.0, band: 5.5 },
    pg: { overall: 6.5, band: 6.0 },
  },
  // UKVI floor: B2 (≈ IELTS 5.5) for degrees, B1 (≈ 4.0) below degree.
  visaEnglishMin: { sub: 4.0, ug: 5.5, pg: 5.5 },
  plus2BachelorMaxGap: null,
  gapRule: { ug: { ok: 5, max: 5 }, pg: { ok: 10, max: 10 } },
};

export const RULES_KR = {
  ...RULES_AU,
  country: "KR" as CountryCode,
  levels: {
    bachelor: { tier: "ug" as Tier, label: "Bachelor's (D-2)" },
    master: { tier: "pg" as Tier, label: "Master's (D-2)" },
    language: { tier: "sub" as Tier, label: "Korean language course (D-4)", noLanguageTest: true },
  },
  tests: ["topik", "ielts", "toefl", "none"] as TestType[],
  currency: { code: "KRW", symbol: "₩", toNpr: 0.1 },
  living: 12000000,
  visaFee: 80000,
  travel: 1500000,
  health: 600000,
  tuition: { language: 6000000, bachelor: 9000000, master: 11000000 },
  // The embassy looks at a bank balance, not a built-up total: ~Rs 18 lakh (D-4), ~Rs 35 lakh (D-2).
  statement: { sub: 18000000, ug: 35000000, pg: 35000000 },
  statementOnly: true,
  historyMonths: { sub: 3, ug: 0, pg: 0 }, // D-4 only: a 3-month-old balance
  historyNote: "For a Korean language course (D-4) the balance must have been in the bank for at least 3 months, with a clear source.",
  taxClearance: undefined,
  familyIncomeBarLakh: 30, // D-4 only
  familyIncomeNote: "For a Korean language course (D-4) the embassy looks at family income",
  language: { topikReq: { sub: 0, ug: 3, pg: 3 } },
  gradeBar: { min: { gpa: 2.8, pct: 70 }, strong: { gpa: 3.2, pct: 80 } },
  gapRule: { sub: { ok: 3, max: 3, strict: true }, ug: { ok: 3, max: 3, strict: true }, pg: { ok: 5, max: 5, strict: true } },
  entryGpa: { sub: 2.8, ug: 2.8, pg: 2.8 },
  entryEnglish: {
    sub: { overall: 5.5, band: 5.0 },
    ug: { overall: 6.0, band: 5.5 },
    pg: { overall: 6.0, band: 5.5 },
  },
  visaEnglishMin: null,
  plus2BachelorMaxGap: null,
};

// Loosely typed on purpose: every destination shares the AU shape plus a few
// country-only keys (testMin, gradeBar, statement, …).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rules = typeof RULES_AU & Record<string, any>;

export const RULES: Record<CountryCode, Rules> = {
  AU: RULES_AU, NZ: RULES_NZ as Rules, CA: RULES_CA as Rules,
  UK: RULES_UK as Rules, USA: RULES_USA as Rules, KR: RULES_KR as Rules,
};

// Display order = object order. `authority` is who actually decides the visa.
export const COUNTRIES: Record<CountryCode, { name: string; visa: string; authority: string }> = {
  AU: { name: "Australia", visa: "Student visa · subclass 500", authority: "Australian Department of Home Affairs" },
  NZ: { name: "New Zealand", visa: "Fee Paying Student visa", authority: "Immigration New Zealand" },
  CA: { name: "Canada", visa: "Study permit", authority: "IRCC (Immigration, Refugees and Citizenship Canada)" },
  UK: { name: "United Kingdom", visa: "Student visa", authority: "UK Home Office" },
  USA: { name: "United States", visa: "F-1 student visa", authority: "U.S. Embassy" },
  KR: { name: "South Korea", visa: "D-2 student visa", authority: "Embassy of the Republic of Korea" },
};
