// Password reset rules.

// How long a "forgot password" link works. Short, because anyone who gets into
// the mailbox later (or sees the email over someone's shoulder) could use it.
export const RESET_TOKEN_TTL_MINUTES = 30;

// One reset email per account per minute at most, so a stranger can't flood
// someone's inbox by pressing "send" repeatedly. Extra requests are silently
// ignored: the response looks the same either way.
export const RESET_REQUEST_COOLDOWN_SECONDS = 60;
