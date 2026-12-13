// Reports and complaints (BR-14, FR-066).
//
// Anyone with an account can tell EstateHub that something is wrong:
//   - a live listing (fraud, wrong details, already sold...), from its page;
//   - a buyer who sent an enquiry (spam, abuse), by the lister who received it.
// Moderators review the reports and record an outcome.
//
// The reported thing is called the TARGET: a Property or a User. The names
// match the model names, as in the audit log.

export const REPORT_TARGET = Object.freeze({ PROPERTY: 'Property', USER: 'User' });

// The reasons a person can choose, per target. The website shows its own
// wording for each; these are the values stored.
export const REPORT_REASONS = Object.freeze({
  Property: ['fraud', 'wrong_details', 'not_available', 'duplicate', 'wrong_photos', 'offensive', 'other'],
  User: ['spam', 'abusive', 'fraud', 'other'],
});

// open ──▶ actioned   (a moderator did something about it)
//   └────▶ dismissed  (reviewed; nothing breaks the rules)
export const REPORT_STATUS = Object.freeze({
  OPEN: 'open',
  ACTIONED: 'actioned',
  DISMISSED: 'dismissed',
});
export const REPORT_OUTCOMES = [REPORT_STATUS.ACTIONED, REPORT_STATUS.DISMISSED];

export const REPORT_RULES = Object.freeze({
  detailsMax: 1000,
  detailsMinForOther: 10, // "Something else" needs an explanation
  dailyLimitPerUser: 10, // abuse control, counted in the database
  noteMin: 5, // the moderator's internal note
  noteMax: 1000,
  reportsPerTargetShown: 100, // on the moderator's detail page
});
