// The emails EstateHub sends. Each function returns { subject, text, html },
// ready for sendEmail({ to, ...template }).
//
// Every email has a plain-text version as well as HTML: some people read mail
// as text only, and spam filters trust messages that have both.

// Names come from users, so they are escaped before going into HTML (otherwise
// a "name" like <a href=...> would become a real link in the email).
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const layout = (body) => `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f5f7fa;font-family:Arial,sans-serif;color:#1d2939">
<div style="max-width:520px;margin:auto;background:#fff;border-radius:8px;padding:28px">
<p style="margin:0 0 20px;font-size:20px;font-weight:bold;color:#142b4a">EstateHub</p>
${body}
<p style="margin:28px 0 0;font-size:12px;color:#667085">You received this email because of an action on your EstateHub account.</p>
</div></body></html>`;

export function passwordResetEmail({ name, link, minutes }) {
  return {
    subject: 'Reset your EstateHub password',
    text: [
      `Hello ${name},`,
      '',
      'We received a request to reset the password for your EstateHub account.',
      `Open this link to choose a new password (it works once, for ${minutes} minutes):`,
      link,
      '',
      'If you did not ask for this, you can ignore this email: your password stays the same.',
    ].join('\n'),
    html: layout(`
<p>Hello ${escapeHtml(name)},</p>
<p>We received a request to reset the password for your EstateHub account.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#142b4a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">Choose a new password</a></p>
<p style="font-size:14px;color:#475467">The link works once, for ${minutes} minutes. If the button doesn't work, copy this address into your browser:<br><span style="word-break:break-all">${escapeHtml(link)}</span></p>
<p>If you did not ask for this, you can ignore this email: your password stays the same.</p>`),
  };
}

// Any in-app notification, as an email (services/notification.service.js).
// `body` may contain line breaks; they become <br> in the HTML version.
export function notificationEmail({ name, title, body, link, linkLabel = 'Open EstateHub', settingsLink }) {
  return {
    subject: title,
    text: [
      `Hello ${name},`,
      '',
      body,
      '',
      ...(link ? [`${linkLabel}: ${link}`, ''] : []),
      `Don't want these emails? Turn them off in your profile: ${settingsLink}`,
    ].join('\n'),
    html: layout(`
<p>Hello ${escapeHtml(name)},</p>
<p style="font-size:17px;font-weight:bold;margin:0 0 12px">${escapeHtml(title)}</p>
<p>${escapeHtml(body).replace(/\n/g, '<br>')}</p>
${link ? `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#142b4a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(linkLabel)}</a></p>` : ''}
<p style="font-size:12px;color:#667085">Don't want these emails? <a href="${escapeHtml(settingsLink)}">Turn them off in your profile</a>. You'll still see notifications on the website.</p>`),
  };
}

// The last email EstateHub sends to this address: the confirmation that the
// account is closed, and what that means. If someone else closed it (using a
// computer left logged in), this is how the real owner finds out.
export function accountClosedEmail({ name, signUpLink }) {
  return {
    subject: 'Your EstateHub account is closed',
    text: [
      `Hello ${name},`,
      '',
      'Your EstateHub account has been closed, as you asked. You have been logged out everywhere.',
      '',
      'We have erased your name, email address, phone number and password, your saved properties and notifications,',
      'and the messages you sent to owners and agents. Your listings are no longer shown and their photos are deleted.',
      'A few records that the law or open complaints require us to keep remain, without your name or contact details.',
      '',
      `This was the last email to this address. You are welcome back any time: ${signUpLink}`,
      '',
      'If you did not close your account, contact EstateHub support straight away.',
    ].join('\n'),
    html: layout(`
<p>Hello ${escapeHtml(name)},</p>
<p>Your EstateHub account has been closed, as you asked. You have been logged out everywhere.</p>
<p>We have erased your name, email address, phone number and password, your saved properties and notifications, and the messages you sent to owners and agents. Your listings are no longer shown and their photos are deleted. A few records that the law or open complaints require us to keep remain, without your name or contact details.</p>
<p>This was the last email to this address. You are welcome back any time: <a href="${escapeHtml(signUpLink)}">create a new account</a>.</p>
<p><strong>If you did not close your account</strong>, contact EstateHub support straight away.</p>`),
  };
}

// Sent after a successful reset, so the real owner finds out if it wasn't them.
export function passwordChangedEmail({ name, loginLink }) {
  return {
    subject: 'Your EstateHub password was changed',
    text: [
      `Hello ${name},`,
      '',
      'The password for your EstateHub account was just changed, and you were logged out on all devices.',
      `You can log in with your new password here: ${loginLink}`,
      '',
      'If you did not do this, reset your password straight away from the login page and contact EstateHub support.',
    ].join('\n'),
    html: layout(`
<p>Hello ${escapeHtml(name)},</p>
<p>The password for your EstateHub account was just changed, and you were logged out on all devices.</p>
<p><a href="${escapeHtml(loginLink)}">Log in with your new password</a></p>
<p><strong>If you did not do this</strong>, reset your password straight away from the login page and contact EstateHub support.</p>`),
  };
}
