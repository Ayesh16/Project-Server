// Enquiries and visit requests (BRD 7.7) and favourites (FR-034).

export const ENQUIRY_TYPES = ['enquiry', 'visit_request'];

// new ──▶ contacted ──▶ closed
//   └──────────────────▶ closed
// The lister moves an enquiry forward; it never goes back. Once closed, the
// buyer may send a fresh enquiry about the same property.
export const ENQUIRY_STATUS = Object.freeze({
  NEW: 'new',
  CONTACTED: 'contacted',
  CLOSED: 'closed',
});
export const OPEN_ENQUIRY_STATUSES = [ENQUIRY_STATUS.NEW, ENQUIRY_STATUS.CONTACTED];
export const ENQUIRY_TRANSITIONS = {
  new: ['contacted', 'closed'],
  contacted: ['closed'],
  closed: [],
};

export const VISIT_TIME_SLOTS = ['morning', 'afternoon', 'evening'];

export const ENQUIRY_RULES = Object.freeze({
  messageMin: 10,
  messageMax: 1000,
  dailyLimitPerBuyer: 20, // spam control (FR-075), counted in the database
  visitMaxDaysAhead: 60,
});

export const FAVOURITE_RULES = Object.freeze({
  maxPerUser: 200,
});
