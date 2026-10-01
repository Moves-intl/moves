import { useState } from "react";
import { AlertCircle, Loader2, Mail, MailCheck, MessageCircle, Phone, Plane, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { COUNTRIES } from "@/lib/readiness/rules";
import type { Assessment, Contact } from "@/lib/readiness/engine";
import { BRAND, waLink } from "./config";

export type EmailStatus = "sending" | "sent" | "failed";

type Props = {
  result: Assessment;
  contact: Contact;
  levelLabel: string;
  emailStatus: EmailStatus;
  onResend: () => void;
  onEditContact: () => void;
  onOtherCountry: () => void;
  onEditAnswers: () => void;
  onRestart: () => void;
};

// The full result (what's right, what to fix) goes to the student's inbox
// only. This screen confirms where it went and offers the counsellor straight away.
export default function ResultView({ result: r, contact, levelLabel, emailStatus, onResend, onEditContact, onOtherCountry, onEditAnswers, onRestart }: Props) {
  const [shareMsg, setShareMsg] = useState("");
  const country = COUNTRIES[r.country];
  const first = contact.name.trim().split(/\s+/)[0] || "";
  const levelIn = levelLabel ? `${levelLabel} in ` : "";
  const waMessage = `Hi ${BRAND.name}, I'm ${contact.name}. I checked my eligibility for ${levelIn}${country.name} and would like my free plan.`;
  const how = { whatsapp: "message you on WhatsApp at", viber: "message you on Viber at", call: "call you on" }[contact.contactPref];
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "";
  const failed = emailStatus === "failed";

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setShareMsg("Link copied — send it to a friend."); }
    catch { setShareMsg(shareUrl); }
  };

  return (
    <div className="space-y-6">
      <article className="overflow-hidden rounded-2xl border bg-card shadow-lg">
        <div className="flex items-center justify-between bg-primary px-6 py-4 text-primary-foreground">
          <span className="flex flex-col text-lg font-bold leading-tight"><small className="text-[10px] font-medium uppercase tracking-widest opacity-80">From</small>Nepal</span>
          <span aria-hidden="true" className="flex flex-1 items-center gap-2 px-4 opacity-80">
            <span className="h-px flex-1 border-t-2 border-dashed border-white/60" />
            <Plane className="h-5 w-5" />
            <span className="h-px flex-1 border-t-2 border-dashed border-white/60" />
          </span>
          <span className="flex flex-col text-right text-lg font-bold leading-tight"><small className="text-[10px] font-medium uppercase tracking-widest opacity-80">To</small>{country.name}</span>
        </div>

        <div className="space-y-4 p-6 text-center sm:p-8">
          <span className={cn("mx-auto flex h-16 w-16 items-center justify-center rounded-full", failed ? "bg-destructive/10 text-destructive" : "bg-accent/10 text-accent")}>
            {emailStatus === "sending" ? <Loader2 className="h-8 w-8 animate-spin" /> : failed ? <AlertCircle className="h-8 w-8" /> : <MailCheck className="h-8 w-8" />}
          </span>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {first ? `${first}'s eligibility` : "Your eligibility"}{levelLabel ? ` · ${levelLabel}` : ""}
          </p>
          <h2 id="result-title" tabIndex={-1} className="text-2xl font-bold text-primary outline-none dark:text-foreground sm:text-3xl">
            {emailStatus === "sending" ? "Sending your result…" : failed ? "We couldn't send your email" : "Check your inbox"}
          </h2>
          <p className="mx-auto max-w-md text-muted-foreground">
            {failed
              ? "Something went wrong sending your result. Try again, or chat with a counsellor now — they have your answers."
              : <>We've sent your {country.name} eligibility result — what you've got right and what to fix — to <strong className="break-all text-foreground">{contact.email}</strong>.</>}
          </p>
          {!failed && emailStatus === "sent" && (
            <p className="text-xs text-muted-foreground">Can't see it? Check your Spam or Promotions folder.</p>
          )}
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 pt-1 text-sm font-medium">
            <button type="button" onClick={onResend} disabled={emailStatus === "sending"}
              className="inline-flex items-center gap-1.5 text-accent underline-offset-4 hover:underline disabled:opacity-50">
              <RefreshCw className="h-4 w-4" />{failed ? "Try again" : "Resend email"}
            </button>
            <button type="button" onClick={onEditContact} className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline dark:text-foreground">
              <Mail className="h-4 w-4" />Wrong email? Update it
            </button>
          </div>
        </div>
      </article>

      <section className="rounded-2xl bg-primary p-6 text-primary-foreground shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Free counselling · Complete visa support</p>
        <h3 className="mt-2 text-xl font-bold">Go through your result with a counsellor</h3>
        <p className="mt-2 text-sm opacity-90">
          Free counselling. We sort out each point with you, then handle your university offer, documents and visa — start to finish.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <a href={waLink(waMessage)} target="_blank" rel="noopener noreferrer"
            className="flex h-11 items-center justify-center gap-2 rounded-lg bg-[#25D366] px-5 font-semibold text-white transition hover:brightness-95">
            <MessageCircle className="h-5 w-5" />Chat on WhatsApp
          </a>
          <a href={`tel:${BRAND.phones[0].tel}`}
            className="flex h-11 items-center justify-center gap-2 rounded-lg bg-white px-5 font-semibold text-primary transition hover:bg-white/90">
            <Phone className="h-5 w-5" />Call {BRAND.phones[0].label}
          </a>
        </div>
        <p className="mt-4 text-sm opacity-90">
          Or wait for us — we'll {how} <strong className="whitespace-nowrap">+977 {contact.phone}</strong> within {BRAND.callbackHours} hours.
        </p>
      </section>

      <section className="rounded-xl border bg-card p-5 text-center">
        <p className="text-sm">Know someone planning to study abroad? Let them check theirs — it's free.</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <a href={`https://wa.me/?text=${encodeURIComponent(`Planning to study abroad? Check if you're eligible in 2 minutes — free: ${shareUrl}`)}`}
            target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-full border-2 border-border px-4 py-2 text-sm font-medium hover:border-accent">
            <MessageCircle className="h-4 w-4" />Share on WhatsApp
          </a>
          <button type="button" onClick={copyLink} className="rounded-full border-2 border-border px-4 py-2 text-sm font-medium hover:border-accent">
            Copy link
          </button>
        </div>
        <p role="status" aria-live="polite" className="mt-2 text-xs text-muted-foreground">{shareMsg}</p>
      </section>

      <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium text-primary dark:text-foreground">
        <button type="button" onClick={onOtherCountry} className="underline-offset-4 hover:underline">Check another country</button>
        <button type="button" onClick={onEditAnswers} className="underline-offset-4 hover:underline">Edit my answers</button>
        <button type="button" onClick={onRestart} className="underline-offset-4 hover:underline">Start over</button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Guidance from {BRAND.name}, not a visa decision — only the {country.authority} can grant a visa.
      </p>
    </div>
  );
}
