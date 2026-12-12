import { z } from 'zod';
import { AMENITIES, CATEGORIES, FACING, FURNISHING, IMAGE_RULES, PROPERTY_STATUS } from '../config/property.js';
import { MODERATOR_ACTIONS, REASON_REQUIRED } from '../services/listingWorkflow.js';

// Drafts can be saved half-finished (FR-042), so these schemas check the TYPE and
// RANGE of whatever is sent, not completeness. Completeness is checked on submit
// by Property.missingFieldsForSubmit().

const text = (max) => z.string().trim().max(max);
const count = z.number().int().min(0).max(20);
const area = z.number().positive().max(10_000_000);

const location = z.object({
  addressLine: text(200).optional(),
  locality: text(100).min(2).optional(),
  city: text(100).min(2).optional(),
  district: text(100).optional(),
  // Tamil Nadu PIN codes are 600000–643xxx.
  pincode: z.string().trim().regex(/^6[0-4]\d{4}$/, 'Enter a valid Tamil Nadu PIN code').optional(),
});

// .nullable(): sending null clears a value, e.g. bedrooms when switching to a plot.
const specs = z.object({
  bedrooms: count.nullable().optional(),
  bathrooms: count.nullable().optional(),
  builtUpArea: area.nullable().optional(),
  plotArea: area.nullable().optional(),
  floor: z.number().int().min(-2).max(200).nullable().optional(),
  totalFloors: z.number().int().min(1).max(200).nullable().optional(),
  facing: z.enum(FACING).nullable().optional(),
  furnishing: z.enum(FURNISHING).nullable().optional(),
  ageYears: z.number().int().min(0).max(200).nullable().optional(),
});

const editable = {
  title: text(120).min(10, 'Title must be at least 10 characters'),
  description: text(5000),
  category: z.enum(CATEGORIES),
  // Whole rupees, from ₹10,000 up to ₹1,000 crore.
  price: z.number().int('Price must be a whole number of rupees').min(10_000).max(10_000_000_000),
  location,
  specs,
  amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length).transform((a) => [...new Set(a)]),
};

// Creating a draft needs at least a title and category.
export const createPropertySchema = z.object({
  title: editable.title,
  category: editable.category,
  description: editable.description.optional(),
  price: editable.price.optional(),
  location: editable.location.optional(),
  specs: editable.specs.optional(),
  amenities: editable.amenities.optional(),
});

export const updatePropertySchema = createPropertySchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

// Public search (FR-010 to FR-014). Query values arrive as strings, so numbers are coerced.
export const searchQuery = z
  .object({
    city: text(100).optional(),
    locality: text(100).optional(),
    category: z.enum(CATEGORIES).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    minBedrooms: z.coerce.number().int().min(0).max(20).optional(),
    minArea: z.coerce.number().min(0).optional(),
    maxArea: z.coerce.number().min(0).optional(),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .refine((q) => q.minPrice == null || q.maxPrice == null || q.minPrice <= q.maxPrice, {
    message: 'minPrice cannot be more than maxPrice',
    path: ['minPrice'],
  });

export const ownerListQuery = z.object({
  status: z.enum(Object.values(PROPERTY_STATUS)).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const moderationQueueQuery = z.object({
  status: z.enum([PROPERTY_STATUS.SUBMITTED, PROPERTY_STATUS.UNDER_REVIEW]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const decisionSchema = z
  .object({
    action: z.enum(MODERATOR_ACTIONS),
    reason: text(1000).optional(),
  })
  .refine((d) => !REASON_REQUIRED.includes(d.action) || (d.reason && d.reason.length >= 5), {
    message: 'A reason (at least 5 characters) is required for this action',
    path: ['reason'],
  });

// PUT /properties/:id/images/order. The controller also checks the ids are
// exactly this listing's images; here we only check the shape.
export const reorderImagesSchema = z.object({
  imageIds: z
    .array(z.string().regex(/^[a-f\d]{24}$/i, { error: 'Not a valid image id' }))
    .min(1)
    .max(IMAGE_RULES.maxImagesPerProperty)
    .refine((ids) => new Set(ids).size === ids.length, { error: 'Each image id may appear only once' }),
});
