/**
 * Email via Resend (https://resend.com), sending from the verified cedarurbandev.com domain.
 * Needs RESEND_API_KEY. EMAIL_FROM is optional and defaults to WordRush <noreply@cedarurbandev.com>.
 * Without a key, emails are skipped and logged (handy for local development).
 */
const FROM = process.env.EMAIL_FROM || "WordRush <noreply@cedarurbandev.com>";

export const emailEnabled = () => !!process.env.RESEND_API_KEY;

export function appUrl(req?: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (req) return new URL(req.url).origin;
  return "http://localhost:3000";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Simple branded layout. `lines` are plain text paragraphs; `button` is an optional call to action. */
export function layout(opts: { heading: string; lines: string[]; button?: { label: string; url: string }; footer?: string }) {
  const p = opts.lines.map((l) => `<p style="margin:0 0 14px;line-height:1.5">${esc(l)}</p>`).join("");
  const btn = opts.button
    ? `<p style="margin:22px 0"><a href="${esc(opts.button.url)}" style="background:#7c5cff;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;display:inline-block">${esc(opts.button.label)}</a></p>
       <p style="font-size:12px;color:#6b7590;margin:0 0 14px">Or paste this link into your browser: ${esc(opts.button.url)}</p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1b2033">
  <div style="max-width:520px;margin:0 auto;padding:28px 18px">
    <div style="font-weight:800;font-size:20px;margin-bottom:16px"><span style="background:#3fa45b;color:#fff;padding:2px 7px;border-radius:4px">W</span><span style="background:#c9a227;color:#fff;padding:2px 7px;border-radius:4px;margin-left:2px">O</span><span style="background:#3a4256;color:#fff;padding:2px 7px;border-radius:4px;margin-left:2px">R</span><span style="background:#3a4256;color:#fff;padding:2px 7px;border-radius:4px;margin-left:2px">D</span> <span style="color:#7c5cff">rush</span></div>
    <div style="background:#fff;border-radius:12px;padding:24px">
      <h2 style="margin:0 0 14px;font-size:20px">${esc(opts.heading)}</h2>${p}${btn}
    </div>
    <p style="font-size:12px;color:#6b7590;margin-top:14px">${esc(opts.footer ?? "You’re getting this because you have a WordRush account.")}</p>
  </div></body></html>`;
  const text = [opts.heading, "", ...opts.lines, opts.button ? `\n${opts.button.label}: ${opts.button.url}` : ""].join("\n");
  return { html, text };
}

export async function sendEmail(to: string | string[], subject: string, content: { html: string; text: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email skipped: no RESEND_API_KEY] to=${to} subject="${subject}"\n${content.text}`);
    return { ok: false, skipped: true };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: Array.isArray(to) ? to : [to], subject, html: content.html, text: content.text }),
    });
    if (!res.ok) console.error("[email] Resend error", res.status, await res.text());
    return { ok: res.ok, skipped: false };
  } catch (e) {
    console.error("[email] send failed", e);
    return { ok: false, skipped: false };
  }
}
