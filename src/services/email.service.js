import nodemailer from 'nodemailer';
import env from '../config/env.js';

// Sending email, behind one function: sendEmail({ to, subject, text, html }).
//
// Where the email actually goes depends on the environment, and nothing else
// in the code needs to know which:
//
//   tests        → an in-memory list (`outbox` below) that tests can read
//   SMTP_HOST set → a real mail server (Brevo, SES, Mailtrap...: any SMTP provider)
//   development  → Ethereal, a free fake mail service: emails are accepted but
//                  never delivered. The console prints a link to view each one.
//                  If Ethereal can't be reached (offline), the email is printed
//                  to the console instead.
//
// Production without SMTP settings is refused at startup (see config/env.js),
// because "forgot password" emails that silently go nowhere are worse than an
// error you notice on deploy day.

// Emails "sent" during tests, newest last. Tests read and clear it.
export const outbox = [];

let transportPromise; // created once, on first use, then reused

async function createTransport() {
  if (env.isTest) return { kind: 'test' };

  if (env.smtp.host) {
    const transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465, // 465 = TLS from the start; 587 upgrades with STARTTLS
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    });
    return { kind: 'smtp', transporter };
  }

  try {
    // Asks Ethereal for a throw-away mailbox (a network call, about 1 s).
    const account = await nodemailer.createTestAccount();
    const transporter = nodemailer.createTransport({
      host: account.smtp.host,
      port: account.smtp.port,
      secure: account.smtp.secure,
      auth: { user: account.user, pass: account.pass },
    });
    console.log(`Email: using Ethereal test mailbox ${account.user} (nothing is really delivered)`);
    return { kind: 'ethereal', transporter };
  } catch (err) {
    console.warn(`Email: Ethereal unreachable (${err.message}); emails will be printed here instead.`);
    // jsonTransport "sends" by turning the email into JSON: nothing leaves the machine.
    return { kind: 'console', transporter: nodemailer.createTransport({ jsonTransport: true }) };
  }
}

export async function sendEmail({ to, subject, text, html }) {
  transportPromise ??= createTransport();
  const transport = await transportPromise;
  const message = { from: env.emailFrom, to, subject, text, html };

  if (transport.kind === 'test') {
    outbox.push(message);
    return;
  }

  const info = await transport.transporter.sendMail(message);

  if (transport.kind === 'ethereal') {
    console.log(`Email to ${to}: "${subject}"\n  View it: ${nodemailer.getTestMessageUrl(info)}`);
  } else if (transport.kind === 'console') {
    console.log(`Email to ${to}: "${subject}"\n${text}\n`);
  }
}

// For work the HTTP response must not wait for (see forgotPassword): a failure
// is logged, never thrown, because nobody is left to receive the error.
export function sendEmailInBackground(message) {
  sendEmail(message).catch((err) => console.error(`Email to ${message.to} failed: ${err.message}`));
}
