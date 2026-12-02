/**
 * Outgoing email behind a small port.
 *  - `console`: development/test adapter. Prints a one-line summary and stores the message in
 *    `dev_mailbox` so links can be followed without an email service. Never used in production.
 *  - `smtp`: production adapter (any SMTP provider). Also works with the local Mailpit container.
 *
 * Email bodies never carry private details (MSG-03): they say that something happened and link
 * back into the authenticated app.
 */
import { loadConfig } from "./config";
import { exec } from "./db";

export interface MailMessage {
  to: string;
  subject: string;
  /** Plain-text body. A minimal HTML alternative is derived from it. */
  text: string;
  template: string;
}

function toHtml(text: string): string {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const linked = escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#6845DB">$1</a>');
  const paragraphs = linked
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#FFFDF7;font-family:Arial,Helvetica,sans-serif;color:#25213D;font-size:16px;line-height:1.5"><div style="max-width:560px;margin:0 auto;padding:32px 24px"><p style="font-size:22px;font-weight:700;color:#6845DB;margin:0 0 24px">afterclass.</p>${paragraphs}<p style="font-size:13px;color:#625D74;margin:32px 0 0">Student life is better together.</p></div></body></html>`;
}

type Transport = { sendMail(options: Record<string, unknown>): Promise<unknown> };
let smtpTransport: Transport | null = null;

async function getSmtpTransport(): Promise<Transport> {
  if (!smtpTransport) {
    const nodemailer = await import("nodemailer");
    smtpTransport = nodemailer.createTransport(loadConfig().mail.smtpUrl!) as unknown as Transport;
  }
  return smtpTransport;
}

export async function sendMail(message: MailMessage): Promise<void> {
  const config = loadConfig();
  if (config.mail.devMailbox) {
    await exec("INSERT INTO dev_mailbox (to_email, subject, body, template) VALUES ($1, $2, $3, $4)", [
      message.to,
      message.subject,
      message.text,
      message.template,
    ]);
  }
  if (config.mail.adapter === "smtp") {
    const transport = await getSmtpTransport();
    await transport.sendMail({
      from: config.mail.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: toHtml(message.text),
    });
    return;
  }
  if (config.env === "development") {
    console.log(`[mail:console] to=${message.to} subject="${message.subject}" (open /dev/mailbox to read it)`);
  }
}

export function appLink(path: string): string {
  return `${loadConfig().appUrl}${path.startsWith("/") ? path : `/${path}`}`;
}
