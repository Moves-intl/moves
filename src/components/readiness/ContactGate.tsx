import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { validateLead, type Contact } from "@/lib/readiness/engine";
import { BRAND } from "./config";

type Props = {
  initial: Partial<Contact>;
  busy: boolean;
  error: string;
  backLabel: string;
  onSubmit: (contact: Contact, honeypot: string) => void;
  onBack: () => void;
};

const PREFS: [Contact["contactPref"], string][] = [["whatsapp", "WhatsApp"], ["viber", "Viber"], ["call", "Phone call"]];
const FIELDS = ["name", "phone", "email"] as const;

// Required before the result — no close button, no skip. "Back" only returns
// to the answers; it never reveals the result.
export default function ContactGate({ initial, busy, error, backLabel, onSubmit, onBack }: Props) {
  const [c, setC] = useState<Contact>({
    name: initial.name ?? "", phone: initial.phone ?? "", email: initial.email ?? "",
    contactPref: initial.contactPref ?? "whatsapp",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hp, setHp] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => nameRef.current?.focus(), 30);
    return () => { clearTimeout(t); document.body.style.overflow = ""; prevFocus?.focus?.({ preventScroll: true }); };
  }, []);

  const set = (k: keyof Contact, v: string) => {
    setC((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateLead(c);
    setErrors(v.errors);
    if (!v.ok) {
      const first = FIELDS.find((k) => v.errors[k]);
      formRef.current?.querySelector<HTMLInputElement>(`#g-${first}`)?.focus();
      return;
    }
    onSubmit(v.contact, hp);
  };

  // Focus trap + Esc = back to answers.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onBack(); return; }
    if (e.key !== "Tab" || !formRef.current) return;
    const f = [...formRef.current.querySelectorAll<HTMLElement>("input:not([tabindex='-1']):not([type=radio]), input[type=radio]:checked, button, a[href]")]
      .filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null);
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const input = "h-11 w-full rounded-lg border-2 bg-background px-3 text-base outline-none focus:border-accent";

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto bg-black/60 p-0 sm:items-center sm:p-4" onKeyDown={onKeyDown}>
      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="gate-title"
        aria-describedby="gate-sub"
        className="w-full max-w-md space-y-4 rounded-t-2xl bg-card p-6 shadow-2xl sm:rounded-2xl"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Almost there</p>
          <h2 id="gate-title" className="mt-1 text-2xl font-bold text-primary dark:text-foreground">Your result is ready</h2>
          <p id="gate-sub" className="mt-1 text-sm text-muted-foreground">
            Where should we send it? Your result goes to your email, and a counsellor will go through it with you — free.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="g-name" className="text-sm font-semibold">Full name</label>
          <input ref={nameRef} id="g-name" type="text" autoComplete="name" maxLength={80} placeholder="e.g. Aashish Sharma"
            value={c.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name || undefined}
            className={cn(input, errors.name ? "border-destructive" : "border-border")} />
          {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="g-phone" className="text-sm font-semibold">Mobile number</label>
          <div className="flex">
            <span aria-hidden="true" className="flex items-center rounded-l-lg border-2 border-r-0 border-border bg-muted px-3 text-sm font-medium">+977</span>
            <input id="g-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={16} placeholder="98XXXXXXXX"
              value={c.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone || undefined}
              // "+977" is already shown; tidy a pasted "+977 98-…" to 98XXXXXXXX.
              onBlur={(e) => { const d = e.target.value.replace(/\D/g, "").replace(/^977(?=9\d{9}$)/, ""); if (/^9[678]\d{8}$/.test(d)) set("phone", d); }}
              className={cn(input, "rounded-l-none", errors.phone ? "border-destructive" : "border-border")} />
          </div>
          {errors.phone && <p className="text-sm text-destructive">{errors.phone}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="g-email" className="text-sm font-semibold">Email <span className="font-normal text-muted-foreground">— your result is sent here</span></label>
          <input id="g-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com"
            value={c.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email || undefined}
            className={cn(input, errors.email ? "border-destructive" : "border-border")} />
          {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Best way to reach you</legend>
          <div className="grid grid-cols-3 gap-2">
            {PREFS.map(([v, l]) => (
              <label key={v} className={cn("flex cursor-pointer items-center justify-center rounded-full border-2 px-2 py-2 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                c.contactPref === v ? "border-accent bg-accent text-accent-foreground" : "border-border hover:border-accent/50")}>
                <input type="radio" name="contactPref" value={v} checked={c.contactPref === v} onChange={() => set("contactPref", v)} className="sr-only" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>

        {/* Honeypot: real people never see or fill this. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="g-hp">Leave this empty</label>
          <input id="g-hp" type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
        </div>

        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}

        <button type="submit" disabled={busy}
          className="h-12 w-full rounded-lg bg-accent font-semibold text-accent-foreground transition hover:bg-accent/90 disabled:opacity-60">
          {busy ? "Sending your result…" : "Email my result"}
        </button>
        <p className="text-xs text-muted-foreground">
          By continuing you agree that {BRAND.name} may call, WhatsApp, Viber or email you about your study plans. We never sell your details.{" "}
          <Link to="/privacy-policy" target="_blank" className="underline">Privacy policy</Link>
        </p>
        <button type="button" onClick={onBack} className="text-sm font-medium text-primary underline-offset-4 hover:underline dark:text-foreground">
          {backLabel}
        </button>
      </form>
    </div>
  );
}
