// Listing options and rules (BRD 7.3, 7.5). Kept in config so the frontend can
// mirror them and an admin screen can manage them later (FR-067).

export const CATEGORIES = ['apartment', 'independent_house', 'villa', 'plot', 'commercial'];

export const FACING = ['north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west'];

export const FURNISHING = ['unfurnished', 'semi_furnished', 'furnished'];

export const AMENITIES = [
  'lift', 'power_backup', 'car_parking', 'security', 'cctv', 'gated_community',
  'swimming_pool', 'gym', 'clubhouse', 'children_play_area', 'garden',
  'rainwater_harvesting', 'borewell', 'corporation_water',
];

// Which specifications must be filled in before a listing can be submitted.
// A plot has no bedrooms; an apartment has no plot area of its own.
export const REQUIRED_SPECS = {
  apartment: ['bedrooms', 'bathrooms', 'builtUpArea'],
  independent_house: ['bedrooms', 'bathrooms', 'builtUpArea', 'plotArea'],
  villa: ['bedrooms', 'bathrooms', 'builtUpArea', 'plotArea'],
  plot: ['plotArea'],
  commercial: ['builtUpArea'],
};

// How long an approved listing stays public before it expires (BRD open decision 9).
export const LISTING_VALIDITY_DAYS = 90;

// FR-047 statuses, plus `removed` for admin takedowns.
export const PROPERTY_STATUS = Object.freeze({
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'under_review',
  CHANGES_REQUESTED: 'changes_requested',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  PAUSED: 'paused',
  EXPIRED: 'expired',
  SOLD: 'sold',
  REMOVED: 'removed',
});
