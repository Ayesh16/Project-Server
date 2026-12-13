// Closing an account (FR-036, India's Digital Personal Data Protection Act 2023).
//
// What closing does, in short: the account stops working at once, personal
// details are erased, and only records EstateHub must keep remain, without
// anything that names the person. The full list is in docs/DATA_MODEL.md
// ("Closing an account") and in services/accountClosure.service.js.

// Optional "why are you leaving?" answer. Stored only as one of these codes, never
// as free text, so the answer itself contains no personal data.
export const CLOSURE_REASONS = [
  'found_property', // buyer: found what I was looking for
  'sold_property', // owner/agent: sold, or no longer selling
  'not_useful',
  'too_many_messages',
  'privacy',
  'other',
];

// What a closed account is called wherever its old records still appear (an
// enquiry in a lister's inbox, a listing in the admin app, the audit log).
export const CLOSED_ACCOUNT_NAME = 'Closed account';

// Replaces the text of every enquiry the person sent: their own words may contain
// their phone number, address or other personal details.
export const REMOVED_MESSAGE = '[Message removed: the buyer closed their EstateHub account.]';

// The email of a closed account becomes this placeholder. The real address is
// gone, the unique index stays satisfied, and the person can sign up again with
// their old address. ".invalid" is a domain reserved never to exist (RFC 2606),
// so nothing can ever be emailed there.
export const closedEmail = (userId) => `closed-${userId}@closed.invalid`;

export const CLOSURE_RULES = Object.freeze({
  // If erasing someone's data is interrupted (the server restarts halfway), the
  // housekeeping job finishes it. It waits this long first, so it never runs at
  // the same time as a closure that is still in progress.
  retryAfterMinutes: 5,
});
