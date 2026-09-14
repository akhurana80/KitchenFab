import { config } from "../config";

export type EmailAttachment = { filename: string; content: string /* base64 */; contentType?: string };

/**
 * Send a transactional email via Resend. When RESEND_API_KEY is not set, runs in
 * DEV mode: logs the email and reports { sent:false, dev:true } instead of
 * failing — so OTP/invoice flows work end-to-end during internal testing.
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
  /** Address a reply should go to — e.g. the customer who raised a ticket. */
  replyTo?: string;
}): Promise<{ sent: boolean; dev?: boolean; id?: string }> {
  if (!config.email.resendApiKey) {
    console.log(
      `[DEV EMAIL] to=${opts.to}${opts.replyTo ? ` replyTo=${opts.replyTo}` : ""} ` +
      `subject="${opts.subject}" (not sent — RESEND_API_KEY unset)`
    );
    return { sent: false, dev: true };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.email.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.email.from,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        ...(opts.replyTo ? { reply_to: [opts.replyTo] } : {}),
        attachments: opts.attachments?.map(a => ({
          filename: a.filename,
          content: a.content, // base64
          ...(a.contentType ? { content_type: a.contentType } : {}),
        })),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[EMAIL] Resend failed ${res.status}: ${body.slice(0, 200)}`);
      return { sent: false };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (e) {
    console.warn(`[EMAIL] send error: ${e instanceof Error ? e.message : e}`);
    return { sent: false };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (v: string) => EMAIL_RE.test(v.trim());
