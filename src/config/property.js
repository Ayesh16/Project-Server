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

// Image rules (FR-044, NFR "restrict file types and sizes").
export const IMAGE_RULES = Object.freeze({
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  maxFileBytes: 5 * 1024 * 1024, // 5 MB per file
  maxFilesPerRequest: 10,
  maxImagesPerProperty: 20,
  minImagesToSubmit: 1,
  minWidth: 400, // reject thumbnails/icons that would look bad on a listing
  minHeight: 300,
  mainMaxSize: 1600, // longest side of the stored image, in px
  thumbnailWidth: 480, // for search result cards
});

// How long an approved listing stays public before it expires (BRD open decision 9).
export const LISTING_VALIDITY_DAYS = 90;

// An owner may renew a listing from this many days before it expires (and at
// any time after). Renewing adds LISTING_VALIDITY_DAYS to the current expiry
// date, so renewing early never loses the days that were left.
export const RENEWAL_WINDOW_DAYS = 7;

// FR-047 statuses, plus `removed` for admin takedowns and `withdrawn` for the
// listings of a lister who closed their account (both final).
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
  WITHDRAWN: 'withdrawn',
});
