import { cn } from "@/lib/utils";
import type { Answers } from "@/lib/readiness/engine";
import type { Field } from "@/lib/readiness/questions";

type Props = {
  field: Field;
  answers: Answers;
  done: Record<string, string>;
  error?: string;
  onChoose: (key: keyof Answers, value: string, checked?: boolean) => void;
  onType: (key: keyof Answers, value: string) => void;
  value?: string; // text shown in a text input when it differs from the stored answer (B.S. year)
  children?: React.ReactNode; // extra content under a text input (e.g. the gap hint)
};

const COLS = { 1: "grid-cols-1", 2: "grid-cols-1 sm:grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3" };

export default function QuestionField({ field: f, answers: a, done, error, onChoose, onType, value, children }: Props) {
  const id = `f-${f.key}`;
  const label = f.label ? f.label(a) : "";
  const note = typeof f.note === "function" ? f.note(a) : f.note;
  const optional = typeof f.optional === "function" ? f.optional(a) : f.optional;
  const extra = optional ? "optional" : f.legend;
  const errId = `${id}-err`;

  const head = (
    <>
      {label && (
        <span className="block font-semibold text-foreground">
          {label}
          {extra && <span className="ml-2 text-xs font-normal text-muted-foreground">{extra}</span>}
        </span>
      )}
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
    </>
  );
  const msg = error && (
    <p id={errId} role="alert" className="mt-2 text-sm font-medium text-destructive">
      {error}
    </p>
  );

  if (f.type === "radio" || f.type === "check") {
    const multi = f.type === "check";
    const cur = a[f.key] as string | string[] | null;
    return (
      <fieldset className="space-y-3" aria-describedby={error ? errId : undefined}>
        <legend className={cn("w-full", !label && "sr-only")}>{head}</legend>
        <div className={cn("grid gap-2", COLS[f.cols ?? 1])}>
          {f.options(a, done).map((o, i) => {
            const on = multi ? ((cur as string[]) || []).includes(o.value) : cur === o.value;
            const oid = `${id}-${i}`;
            return (
              <label
                key={o.value}
                htmlFor={oid}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border-2 bg-card p-3 transition-colors",
                  on ? "border-accent bg-accent/5" : "border-border hover:border-accent/50",
                  error && !on && "border-destructive/40",
                  o.disabled && "cursor-not-allowed opacity-50 hover:border-border",
                )}
              >
                <input
                  id={oid}
                  type={multi ? "checkbox" : "radio"}
                  name={f.key}
                  value={o.value}
                  checked={on}
                  disabled={o.disabled}
                  onChange={(e) => onChoose(f.key, o.value, e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[hsl(var(--accent))]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">{o.label}</span>
                  {o.hint && <small className="block text-xs text-muted-foreground">{o.hint}</small>}
                </span>
              </label>
            );
          })}
        </div>
        {msg}
      </fieldset>
    );
  }

  const suffix = f.suffix ? f.suffix(a) : "";
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block">
        {head}
      </label>
      <div className="relative max-w-xs">
        <input
          id={id}
          type="text"
          inputMode={f.type === "year" ? "numeric" : "decimal"}
          autoComplete="off"
          maxLength={f.type === "year" ? 4 : 6}
          value={value ?? (a[f.key] as string) ?? ""}
          placeholder={f.placeholder ? f.placeholder(a) : ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => onType(f.key, e.target.value)}
          className={cn(
            "h-11 w-full rounded-lg border-2 bg-background px-3 text-base outline-none focus:border-accent",
            error ? "border-destructive" : "border-border",
            suffix && "pr-16",
          )}
        />
        {suffix && (
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
      {children}
      {msg}
    </div>
  );
}
