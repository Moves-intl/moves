// Emails a student their study-abroad readiness result.
// The page never shows the full result — it only arrives in the inbox.
//
// Abuse guard: this endpoint is public, so it only sends to an address that
// submitted a readiness-check lead in the last 15 minutes, takes structured
// data only (no HTML), escapes every string and caps every length.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "npm:resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
// Resend's onboarding@resend.dev sender only delivers to the Resend account
// owner. Set READINESS_FROM_EMAIL to an address on a verified domain.
const FROM = Deno.env.get("READINESS_FROM_EMAIL") ?? "Moves International <onboarding@resend.dev>";

const BRAND = {
  name: "MOVES International",
  phone: "+977-9768991102",
  tel: "+9779768991102",
  whatsapp: "9779768991102",
  email: "info@movesinternational.com.np",
  primary: "#003647", // --primary: hsl(195 100% 14%)
  accent: "#FA6800", // --accent: hsl(25 100% 49%)
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Item = { s?: string; say: string };
type Payload = {
  name: string;
  email: string;
  country: string; // display name, e.g. "Australia"
  authority: string;
  levelLabel?: string;
  blocked: boolean;
  headline: string;
  line: string;
  ready: Item[];
  notReady: Item[];
  callback: string; // "message you on WhatsApp at +977 98XXXXXXXX"
};

const esc = (s: unknown, max = 300) =>
  String(s ?? "").slice(0, max).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20) : []) as Item[];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...corsHeaders } });

function render(p: Payload) {
  const first = esc(p.name, 80).trim().split(/\s+/)[0] || "there";
  const ready = list(p.ready);
  const fix = list(p.notReady);
  const level = p.levelLabel ? ` · ${esc(p.levelLabel, 60)}` : "";
  const wa = (text: string) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`;
  const fixText = `Hi ${BRAND.name}, I'm ${String(p.name).slice(0, 80)}. I checked my eligibility for ${String(p.country).slice(0, 40)}.\n\nI need help with:\n${fix.map((x, i) => `${i + 1}. ${String(x.say).slice(0, 200)}`).join("\n")}\n\nCan you help me sort these out?`;
  const chatText = `Hi ${BRAND.name}, I'm ${String(p.name).slice(0, 80)}. I got my ${String(p.country).slice(0, 40)} eligibility result by email and would like my free plan.`;
  const band = p.blocked ? "#D97706" : fix.length ? BRAND.primary : "#059669";
  const li = (x: Item, ok: boolean) => `
    <tr><td style="padding:6px 0;vertical-align:top;width:24px;font-size:15px;color:${ok ? "#059669" : x.s === "bad" ? "#DC2626" : "#D97706"}">${ok ? "&#10003;" : "&#9888;"}</td>
    <td style="padding:6px 0;font-size:15px;line-height:1.5;color:#1f2937">${esc(x.say, 200)}</td></tr>`;
  const section = (title: string, color: string, items: Item[], ok: boolean) => items.length ? `
    <h3 style="margin:24px 0 8px;font-size:16px;color:${color}">${title}</h3>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items.map((x) => li(x, ok)).join("")}</table>` : "";

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3f6f8;font-family:Montserrat,Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
  <tr><td style="background:${band};padding:18px 24px;color:#ffffff">
    <table role="presentation" width="100%"><tr>
      <td style="font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:.8;color:#ffffff">From<br><span style="font-size:18px;font-weight:700;letter-spacing:0;text-transform:none">Nepal</span></td>
      <td align="center" style="font-size:20px;color:#ffffff">&#9992;</td>
      <td align="right" style="font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:.8;color:#ffffff">To<br><span style="font-size:18px;font-weight:700;letter-spacing:0;text-transform:none">${esc(p.country, 40)}</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:28px 24px 8px">
    <p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:#6b7280">${first}'s eligibility${level}</p>
    <h1 style="margin:0 0 10px;font-size:26px;line-height:1.25;color:${BRAND.primary}">${esc(p.headline, 120)}</h1>
    <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563">${esc(p.line, 400)}</p>
    ${section("What you've got right", "#047857", ready, true)}
    ${section("What to fix", "#B45309", fix, false)}
    ${fix.length ? `<p style="margin:20px 0 0"><a href="${wa(fixText)}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:8px">Fix ${fix.length === 1 ? "this" : "these"} with ${BRAND.name} &rarr;</a></p>
    <p style="margin:8px 0 0;font-size:12px;color:#6b7280">Free — we'll tell you exactly how, then handle your papers with you.</p>` : ""}
  </td></tr>
  <tr><td style="padding:24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.primary};border-radius:12px"><tr><td style="padding:22px;color:#ffffff">
      <p style="margin:0;font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;opacity:.8">Free counselling · Complete visa support</p>
      <p style="margin:8px 0 14px;font-size:15px;line-height:1.6">Our counsellor will ${esc(p.callback, 120)} within 12 hours to go through this with you. Can't wait? Reach us now:</p>
      <a href="${wa(chatText)}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px;margin:0 8px 8px 0">Chat on WhatsApp</a>
      <a href="tel:${BRAND.tel}" style="display:inline-block;background:#ffffff;color:${BRAND.primary};text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px;margin:0 0 8px">Call ${BRAND.phone}</a>
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:0 24px 28px;font-size:12px;line-height:1.6;color:#6b7280">
    Guidance from ${BRAND.name}, not a visa decision — only the ${esc(p.authority, 120)} can grant a visa.<br>
    ${BRAND.name} · D&amp;C Building (Next to Himalayan Java), New Baneshwor, Kathmandu · <a href="mailto:${BRAND.email}" style="color:${BRAND.primary}">${BRAND.email}</a>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const p: Payload = await req.json();
    const email = String(p?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return json({ success: false, error: "Invalid email" }, 400);

    // Only send to an address that just submitted a readiness-check lead.
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count, error } = await admin
      .from("contact_submissions")
      .select("id", { count: "exact", head: true })
      .ilike("email", email)
      .like("subject", "Readiness check%")
      .gte("created_at", since);
    if (error) throw error;
    if (!count) return json({ success: false, error: "No matching submission" }, 403);
    if (count > 5) return json({ success: false, error: "Too many attempts" }, 429);

    const { data, error: sendError } = await resend.emails.send({
      from: FROM,
      to: [email],
      subject: `Your ${String(p.country).slice(0, 40)} study eligibility result`,
      html: render(p),
    });
    if (sendError) throw sendError;
    return json({ success: true, id: data?.id });
  } catch (error) {
    console.error("send-readiness-result failed:", error);
    return json({ success: false, error: (error as Error).message ?? "Failed" }, 500);
  }
});
