// Question wording and option lists. WHICH questions appear — and which study
// levels are open — is decided by the engine (ASKED in engine.ts), so Korea
// never sees Australia's sponsor questions and a Bachelor's holder is never
// offered another Bachelor's. Screens with no applicable questions are skipped.
import { RULES, COUNTRIES, type Rules, type TestType } from "./rules";
import {
  asked, ASKED, levelChoices, defaultLevel, levelAllowed, fundsTypesFor, fundsAgesFor,
  sponsorsFor, fundsCoverageFor, tierOf, fundsRequirement, type Answers,
} from "./engine";

export const NOW = new Date().getFullYear();

export function blankAnswers(): Answers {
  return {
    country: null, ukLocation: null, applyingFrom: "np",
    lastLevel: null, bachelorYears: null, targetLevel: null,
    resultScale: null, resultRaw: "", backlogs: null, docVerified: null, completedYear: "", gapActivity: null,
    englishWaiver: null, testType: null, testOverall: "", testBand: "",
    sponsors: [], incomeSources: [], incomeBand: null, taxYears: null, familyIncome: null,
    fundsCoverage: null, savingsBand: null, fundsType: [], loanStatus: null, loanHolder: null, loanBank: null, fundsAge: null,
    refused: null, refusalCountry: null, refusalWhen: null,
  };
}

export const TEST_META: Record<string, { label: string; hint: string; overall?: string; range?: string; ph?: string; band?: string }> = {
  ielts: { label: "IELTS", hint: "Academic", overall: "Overall band", range: "0–9", ph: "e.g. 6.5", band: "e.g. 6.0" },
  pte: { label: "PTE Academic", hint: "Scored out of 90", overall: "Overall score", range: "10–90", ph: "e.g. 58", band: "e.g. 50" },
  toefl: { label: "TOEFL iBT", hint: "Scored out of 120", overall: "Total score", range: "0–120", ph: "e.g. 80" },
  duolingo: { label: "Duolingo", hint: "Scored out of 160", overall: "Overall score", range: "10–160", ph: "e.g. 115" },
  topik: { label: "TOPIK", hint: "Korean, level 1–6", overall: "TOPIK level", range: "1–6", ph: "e.g. 3" },
  none: { label: "Not taken yet", hint: "We'll show what you need" },
};

export type Option = { value: string; label: string; hint?: string; disabled?: boolean };
export type Field = {
  key: keyof Answers;
  type: "radio" | "check" | "decimal" | "year";
  cols?: 1 | 2 | 3;
  label?: (a: Answers) => string;
  legend?: string;
  note?: string | ((a: Answers) => string);
  optional?: boolean | ((a: Answers) => boolean);
  options?: (a: Answers, done?: Record<string, string>) => Option[];
  placeholder?: (a: Answers) => string;
  suffix?: (a: Answers) => string;
  errKey?: (a: Answers) => string | null;
};
export type Step = { id: string; title: (a: Answers) => string; sub: (a: Answers) => string; fields: Field[] };

const LEVEL_DONE: Record<string, string> = { plus2: "+2", diploma: "PCL / Diploma", bachelor: "Bachelor's", master: "Master's" };
const FUNDS_AGE_LABEL: Record<string, string> = {
  lt1: "Less than 1 month", "1to3": "1–3 months", "3to6": "3–6 months",
  "6plus": "More than 6 months", "1yplus": "More than a year", unsure: "Not sure",
};
const COVER_LABEL: Record<string, string> = { all: "All of it", half: "About half of it", none: "None of it yet", unsure: "Not sure" };
const opts = (pairs: [string, string, string?][]): Option[] => pairs.map(([value, label, hint]) => ({ value, label, hint }));

const rulesOf = (a: Answers): Rules | undefined => (a.country ? RULES[a.country] : undefined);
const name = (a: Answers) => (a.country ? COUNTRIES[a.country].name : "your country");
// "in Australia", but "in the United Kingdom".
const nameThe = (a: Answers) => { const n = name(a); return /^(United States|United Kingdom)$/.test(n) ? `the ${n}` : n; };
const isKrLanguage = (a: Answers) => a.country === "KR" && rulesOf(a)?.levels[a.targetLevel]?.tier === "sub";

const savingsFloor = (a: Answers) => {
  const floor = rulesOf(a)?.savingsFloorLakh;
  if (!floor) return null;
  return typeof floor === "object" ? floor[tierOf(a) === "pg" ? "pg" : "ug"] : floor;
};

// The size of the first year, in lakh — a family can only answer "how much can
// you show" if they know the figure. The result page never shows amounts.
function firstYearLakh(a: Answers) {
  const rules = rulesOf(a);
  if (!rules || !a.targetLevel) return null;
  const { showAmount, currency } = fundsRequirement(a, rules);
  const n = (showAmount * currency.toNpr) / 100000;
  return n >= 10 ? Math.round(n) : Math.round(n * 2) / 2;
}

export const STEPS: Step[] = [
  {
    id: "destination",
    title: () => "Where do you want to study?",
    sub: () => "Choose one country. The questions that follow are the ones that country actually checks.",
    fields: [
      {
        key: "country", type: "radio", cols: 2,
        options: (_a, done = {}) => Object.entries(COUNTRIES).map(([value, c]) => ({
          value, label: c.name, hint: value in done ? `Checked — ${done[value]}` : c.visa,
        })),
      },
      {
        key: "ukLocation", type: "radio", cols: 2, label: () => "Where in the UK?",
        note: "The UK asks for higher living costs in London than in the rest of the country.",
        options: () => opts([["london", "London"], ["outside", "Outside London"]]),
      },
    ],
  },
  {
    id: "plan",
    title: (a) => `Your study plan for ${nameThe(a)}`,
    sub: () => "What you've finished, and what you want to study next.",
    fields: [
      {
        key: "lastLevel", type: "radio", cols: 2, label: () => "Highest level you've completed",
        options: () => opts([["plus2", "+2 / A-Level", "NEB or equivalent"], ["diploma", "PCL / Diploma", "3-year diploma after SEE"],
          ["bachelor", "Bachelor's"], ["master", "Master's"]]),
      },
      {
        key: "bachelorYears", type: "radio", cols: 2, label: () => "How long was your Bachelor's?",
        note: (a) => (a.country === "UK" ? "UK universities use this to decide whether your Bachelor's is equivalent to a UK degree." : "Some universities don't accept a 3-year Bachelor's for postgraduate study."),
        options: () => opts([["3", "3 years", "e.g. older BBS, BA"], ["4", "4 years", "e.g. BBA, BIT, BE, BSc CSIT"]]),
      },
      {
        key: "targetLevel", type: "radio", cols: 2, label: (a) => `What do you want to study in ${nameThe(a)}?`,
        note: (a) => (defaultLevel(a) && a.targetLevel === defaultLevel(a) ? "We've picked the usual next step — change it if you plan something else." : ""),
        options: (a) => levelChoices(a).map((c) => ({ value: c.value, label: c.label, hint: c.why, disabled: !c.ok })),
      },
    ],
  },
  {
    id: "marks",
    title: () => "Your academic result",
    sub: (a) => `From your ${LEVEL_DONE[a.lastLevel] ?? "latest"} marksheet or transcript. A close estimate is fine.`,
    fields: [
      {
        key: "resultScale", type: "radio", cols: 3, label: () => "How is your result written?",
        errKey: (a) => (a.resultScale ? null : "result"),
        options: () => opts([["gpa4", "GPA", "Out of 4.0"], ["cgpa10", "CGPA", "Out of 10"], ["percent", "Percentage", "Out of 100"]]),
      },
      {
        key: "resultRaw", type: "decimal", errKey: () => "result",
        label: (a) => ({ gpa4: "Your GPA", cgpa10: "Your CGPA", percent: "Your percentage" })[a.resultScale],
        placeholder: (a) => ({ gpa4: "e.g. 3.2", cgpa10: "e.g. 7.5", percent: "e.g. 68" })[a.resultScale],
        suffix: (a) => ({ gpa4: "/ 4.0", cgpa10: "/ 10", percent: "%" })[a.resultScale],
      },
      {
        key: "backlogs", type: "radio", cols: 3, label: () => "How many backlogs (re-sit papers) did you have?",
        note: "Australian universities cap backlogs — most at 8–15.",
        options: () => opts([["0", "None"], ["1-5", "1–5"], ["6-10", "6–10"], ["11-15", "11–15"], ["16+", "16 or more"]]),
      },
      {
        key: "completedYear", type: "year", label: () => "Year you finished",
        note: `A.D. or B.S. — both work, e.g. ${NOW - 1} or ${NOW + 56}.`, placeholder: () => `e.g. ${NOW - 1}`,
      },
      {
        key: "gapActivity", type: "radio", cols: 2, optional: (a) => !["AU", "NZ"].includes(a.country),
        label: () => "What have you mostly done since you finished?",
        note: "A gap is fine when you can show what you did.",
        options: () => opts([["work_docs", "Job — salary into a bank", "With tax papers"], ["work_cash", "Job — paid in cash"],
          ["business", "Family or own business"], ["study", "A course or training"], ["none", "Nothing much / preparing"]]),
      },
      {
        key: "docVerified", type: "radio", cols: 1, label: () => "Are your academic documents verified?",
        note: "Korea needs them verified by Nepal's Ministry of Foreign Affairs (MOFA) and then by the Korean Embassy. The visa process doesn't start without it.",
        options: () => opts([["yes", "Yes — by MOFA and the Korean Embassy"], ["embassy", "Embassy token taken / in process"], ["notyet", "Not yet"]]),
      },
    ],
  },
  {
    id: "language",
    title: (a) => (a.country === "KR" ? "Your language test" : "Your English test"),
    sub: (a) => (a.country === "KR"
      ? "TOPIK for Korean-taught courses, or IELTS / TOEFL for English-taught ones. A language course needs no test."
      : "Enter your best result. Haven't taken one yet? That's fine."),
    fields: [
      {
        key: "englishWaiver", type: "radio", cols: 1, label: () => "Will your university accept your English without a test?",
        note: "Many UK universities accept 60%+ in +2 English, or a degree taught in English (MOI letter), instead of IELTS.",
        options: () => opts([["yes", "Yes — I have a waiver or MOI letter"], ["no", "No — I'll use a test score"]]),
      },
      {
        key: "testType", type: "radio", cols: 2, label: (a) => (a.country === "UK" ? "Which test?" : ""),
        options: (a) => (rulesOf(a)?.tests ?? ["ielts", "none"]).map((k) => ({ value: k, label: TEST_META[k].label, hint: TEST_META[k].hint })),
      },
      {
        key: "testOverall", type: "decimal",
        label: (a) => `${TEST_META[a.testType].overall} (${TEST_META[a.testType].range})`,
        placeholder: (a) => TEST_META[a.testType].ph,
      },
      {
        key: "testBand", type: "decimal", optional: true, label: () => "Lowest section score",
        note: "Your lowest of listening, reading, writing or speaking. Colleges check every section.",
        placeholder: (a) => TEST_META[a.testType].band,
      },
    ],
  },
  {
    id: "income",
    title: () => "Your family's income",
    sub: (a) => `${name(a)} checks who sponsors you, what they earn and the papers behind it.`,
    fields: [
      {
        key: "sponsors", type: "check", cols: 2, label: () => "Who will sponsor your studies?", legend: "Tick all that apply",
        note: (a) => (a.country === "NZ"
          ? "New Zealand accepts parents first, then a brother, sister or grandparent — not uncles, aunts or in-laws."
          : "Parents usually carry 60–80%. Most universities accept up to 3 sponsors."),
        options: (a) => {
          const label: Record<string, string> = { parents: "Parents", siblings: "Brother / sister", grandparents: "Grandparents",
            inlaws: "In-laws", uncle: "Uncle / aunt", spouse: "Spouse", self: "Myself" };
          return sponsorsFor(a).map((v) => ({ value: v, label: label[v] }));
        },
      },
      {
        key: "incomeSources", type: "check", cols: 2, label: () => "Where does the income come from?", legend: "Tick all that apply",
        options: () => opts([["salary", "Job / salary"], ["business", "Business"], ["rent", "House rent"], ["lease", "Land lease"],
          ["pension", "Pension"], ["foreign", "Money from abroad"], ["agri", "Vehicle / farming"]]),
      },
      {
        key: "incomeBand", type: "radio", cols: 2, label: () => "Total yearly income of all sponsors",
        note: (a) => (a.country === "NZ" ? "New Zealand asks for at least Rs 25 lakh a year, documented." : ""),
        options: () => opts([["below20", "Below Rs 20 lakh"], ["20to25", "Rs 20–25 lakh"], ["25to30", "Rs 25–30 lakh"], ["above30", "Above Rs 30 lakh"], ["unsure", "Not sure"]]),
      },
      {
        key: "taxYears", type: "radio", cols: 2, label: () => "How many years of tax clearance can they show?",
        note: "A salary needs 1 year. Business, rent, lease or farm income needs 3 years.",
        options: () => opts([["0", "None yet"], ["1", "1 year"], ["2", "2 years"], ["3plus", "3 years or more"]]),
      },
    ],
  },
  {
    id: "funding",
    title: () => "Paying for your studies",
    sub: (a) => ({
      UK: "The UK looks only at funds held in the bank for 28 days, or an education loan in your name — not at family income.",
      USA: "The US looks at the funds you can show for the first year on your I-20, and at your family's income.",
      KR: isKrLanguage(a) ? "For a language course, Korea looks at a 3-month-old bank balance and your family's income." : "For a degree, Korea looks at your bank balance certificate.",
      CA: "Canada wants proof of funds for your first year: tuition, living costs and travel.",
      NZ: "New Zealand wants the whole first year covered, from savings that have been in the bank for six months, a loan or a sponsor.",
    })[a.country] ?? "Most Nepali families combine an education loan with savings. Pick what's true today.",
    fields: [
      {
        key: "familyIncome", type: "radio", cols: 2, label: () => "Your family's total yearly income",
        note: (a) => (a.country === "USA"
          ? "The US Embassy has started asking about family income."
          : "For a Korean language course (D-4) the embassy checks your family's income."),
        options: () => opts([["below20", "Below Rs 20 lakh"], ["20to30", "Rs 20–30 lakh"], ["30to50", "Rs 30–50 lakh"], ["above50", "Above Rs 50 lakh"], ["unsure", "Not sure"]]),
      },
      {
        key: "fundsCoverage", type: "radio", cols: 2,
        label: (a) => (a.country === "KR"
          ? "How much of the bank balance Korea asks for can your family show?"
          : `How much of the funds for your first year in ${nameThe(a)} can your family show?`),
        note: (a) => {
          const n = firstYearLakh(a);
          const size = n ? `About Rs ${n} lakh${a.country === "KR" ? "" : " for the first year"}` : null;
          const what = {
            CA: "tuition, living costs and travel together — from savings, a loan or a sponsor.",
            UK: "funds that can stay in the account untouched for 28 days.",
            NZ: "tuition, living costs and travel — savings, an education loan or a sponsor all count.",
          }[a.country] ?? (a.country === "KR"
            ? (isKrLanguage(a) ? "a balance that has been in the bank for at least 3 months." : "a balance held on a single day is enough for a degree visa.")
            : "tuition, living costs and travel — savings, fixed deposits, an education loan or a sponsor all count.");
          return size ? `${size}: ${what}` : `Count ${what}`;
        },
        options: (a) => fundsCoverageFor(a).map((v) => ({ value: v, label: COVER_LABEL[v] })),
      },
      {
        key: "fundsType", type: "check", cols: 2, label: () => "Where will the funds come from?", legend: "Tick all that apply",
        options: (a) => {
          const label: Record<string, string> = {
            savings: a.country === "UK" ? "Bank balance — yours or a parent's" : a.country === "USA" ? "Savings from regular banking" : "Family savings / fixed deposit",
            loan: a.country === "UK" ? "Education loan in your name" : "Education loan",
            sponsor: a.country === "NZ" ? "Parent, sibling or grandparent abroad" : "Relative or sponsor abroad",
            scholarship: a.country === "UK" ? "Scholarship / official sponsor" : "Scholarship",
          };
          const hint: Record<string, string> = {
            savings: a.country === "USA" ? "Salary, business or rent deposits" : "",
            loan: a.country === "USA" ? "Not required — but it makes your funds stronger" : "",
          };
          return fundsTypesFor(a).map((v) => ({ value: v, label: label[v], hint: hint[v] }));
        },
      },
      {
        key: "savingsBand", type: "radio", cols: 2, label: () => "How much is in savings or fixed deposit?",
        note: (a) => `New Zealand looks for at least Rs ${savingsFloor(a)} lakh at this level, on top of your sponsors' income.`,
        options: (a) => {
          const n = savingsFloor(a);
          return opts([["above", `Rs ${n} lakh or more`], ["below", `Less than Rs ${n} lakh`], ["unsure", "Not sure"]]);
        },
      },
      {
        key: "loanStatus", type: "radio", cols: 3, label: () => "Where does the loan stand?",
        options: () => opts([["sanctioned", "Already approved"], ["applied", "Applied, waiting"], ["planning", "Planning to apply"]]),
      },
      {
        key: "loanHolder", type: "radio", cols: 3, label: () => "Whose name is the loan in?",
        note: "The UK only accepts a loan in the student's own name.",
        options: () => opts([["student", "Mine (the student)"], ["parent", "A parent's"], ["other", "Someone else / not sure"]]),
      },
      {
        key: "loanBank", type: "radio", cols: 3, label: () => "Which bank is the loan from?",
        note: "Australian universities accept loans from A-class commercial banks.",
        options: () => opts([["aclass", "A-class commercial bank"], ["other", "Development / finance company"], ["unsure", "Not sure"]]),
      },
      {
        key: "fundsAge", type: "radio", cols: 2, label: () => "How long have the funds been in the bank?",
        note: (a) => ({
          UK: "The UK needs it to sit untouched for 28 days in a row.",
          AU: "Australia only accepts savings more than a year old — anything newer is refused.",
          NZ: "New Zealand wants at least six months in the bank, with papers for where it came from.",
        })[a.country] ?? "Embassies check how long the funds have been there, not just the amount.",
        options: (a) => fundsAgesFor(a).map((v) => ({ value: v, label: FUNDS_AGE_LABEL[v] })),
      },
    ],
  },
  {
    id: "about",
    title: () => "Last few questions",
    sub: () => "Almost done — these help us give you an honest answer.",
    fields: [
      {
        key: "refused", type: "radio", cols: 2, label: () => "Has any country ever refused your visa?",
        options: () => opts([["no", "No"], ["yes", "Yes", "We'll look at it carefully"]]),
      },
      {
        key: "refusalCountry", type: "radio", cols: 3, label: () => "Which country refused it?",
        note: "If more than one, pick the most recent.",
        options: () => opts([["AU", "Australia"], ["NZ", "New Zealand"], ["UK", "UK"], ["USA", "USA"], ["CA", "Canada"], ["KR", "Korea"], ["other", "Other"]]),
      },
      {
        key: "refusalWhen", type: "radio", cols: 3, label: () => "When was it refused?",
        options: () => opts([["lt1", "Less than a year ago"], ["1to3", "1–3 years ago"], ["3plus", "More than 3 years ago"]]),
      },
    ],
  },
];

export const visibleFields = (step: Step, a: Answers) => step.fields.filter((f) => asked(f.key, a));
export const activeSteps = (a: Answers) => STEPS.map((_, i) => i).filter((i) => visibleFields(STEPS[i], a).length > 0);

// Engine errors (keyed by profile field) → errors for the fields on screen.
export function stepErrors(step: Step, a: Answers, engineErrors: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of visibleFields(step, a)) {
    const k = f.errKey ? f.errKey(a) : f.key;
    if (k && engineErrors[k]) out[f.key] = engineErrors[k];
  }
  return out;
}

// Keep answers consistent after any change, without ever losing one:
// - an answer to a question that no longer applies is set aside in `memo`;
// - when the question comes back, the set-aside answer is filled in again —
//   so checking another country only asks what's new;
// - the study level stays on the ladder, and the natural next level is picked.
// Test scores are remembered per test, so IELTS 6.5 never lands in a PTE box.
const isBlank = (v: unknown) => v == null || v === "" || (Array.isArray(v) && !v.length);
const SCORE_KEYS = ["testOverall", "testBand"];

export function tidy(a: Answers, changedKey: string, prev: unknown, memo: Record<string, unknown> = {}) {
  const A = a as Record<string, unknown>;
  let lastTest = changedKey === "testType" ? prev : a.testType;
  const slot = (k: string, t = a.testType ?? lastTest) => (SCORE_KEYS.includes(k) ? `${k}:${t}` : k);
  const setAside = (k: string) => { if (!isBlank(A[k])) memo[slot(k)] = A[k]; };

  if (changedKey === "resultScale" && prev !== a.resultScale) a.resultRaw = "";
  if (changedKey === "testType" && prev !== a.testType) {
    for (const k of SCORE_KEYS) { if (!isBlank(A[k])) memo[`${k}:${prev}`] = A[k]; A[k] = memo[`${k}:${a.testType}`] ?? ""; }
    lastTest = a.testType;
  }
  // The amount to show differs by country, so "how much can you show" is asked again.
  if (changedKey === "country" && prev !== a.country) { a.fundsCoverage = null; delete memo.fundsCoverage; }

  const blank = blankAnswers() as Record<string, unknown>;
  for (let pass = 0; pass < 3; pass++) {
    for (const key of Object.keys(ASKED)) {
      if (!(key in blank)) continue;
      if (!asked(key, a)) { setAside(key); A[key] = blank[key]; }
      else if (isBlank(A[key]) && memo[slot(key)] !== undefined) A[key] = memo[slot(key)];
    }
    const rules = rulesOf(a);
    if (!rules) continue;
    if (a.targetLevel && !levelAllowed(a)) { setAside("targetLevel"); a.targetLevel = null; }
    if (!a.targetLevel && a.lastLevel) a.targetLevel = defaultLevel(a);
    if (a.testType && !rules.tests.includes(a.testType as TestType)) {
      for (const k of SCORE_KEYS) { if (!isBlank(A[k])) memo[`${k}:${a.testType}`] = A[k]; A[k] = ""; }
      memo.testType = a.testType; lastTest = a.testType; a.testType = null;
    }
    if (a.fundsType.length) {
      const open = a.fundsType.filter((t) => fundsTypesFor(a).includes(t));
      if (open.length !== a.fundsType.length) { memo.fundsType = a.fundsType; a.fundsType = open; }
    }
    if (a.fundsAge && !fundsAgesFor(a).includes(a.fundsAge)) { memo.fundsAge = a.fundsAge; a.fundsAge = null; }
  }
  pruneUnavailable(a, memo);
  return a;
}

// An answer the form can no longer offer must never sit in state as "answered"
// while the screen shows nothing ticked. Set it aside and ask again.
function pruneUnavailable(a: Answers, memo: Record<string, unknown>) {
  const A = a as Record<string, unknown>;
  const blank = blankAnswers() as Record<string, unknown>;
  for (const step of STEPS) {
    for (const f of visibleFields(step, a)) {
      if (!(f.key in blank) || !f.options) continue;
      let values: string[];
      try { values = f.options(a).map((o) => o.value); } catch { continue; }
      const cur = A[f.key];
      if (Array.isArray(cur)) {
        const open = cur.filter((v) => values.includes(v));
        if (open.length !== cur.length) { memo[f.key] = cur; A[f.key] = open; }
      } else if (!isBlank(cur) && !values.includes(cur as string)) {
        memo[f.key] = cur; A[f.key] = blank[f.key];
      }
    }
  }
}
