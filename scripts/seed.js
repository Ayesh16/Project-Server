import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import User from '../src/models/User.js';
import Property from '../src/models/Property.js';
import Report from '../src/models/Report.js';
import { LEGAL_VERSIONS } from '../src/config/legal.js';
import { LISTING_VALIDITY_DAYS, PROPERTY_STATUS } from '../src/config/property.js';
import { processImage } from '../src/services/image.service.js';
import * as storage from '../src/services/storage.service.js';

// FICTIONAL sample data for local development (BRD section 14 prototype content).
// Never run against production: the accounts below have published passwords.

export const SAMPLE_ACCOUNTS = [
  { role: 'buyer', name: 'Priya Raman', email: 'priya@example.com', password: 'password123', phone: '9876543210' },
  { role: 'owner', name: 'Karthik Subramanian', email: 'owner@example.com', password: 'password123', phone: '9123456780' },
  { role: 'agent', name: 'Meena Realty', email: 'agent@example.com', password: 'password123', phone: '9001234567' },
  { role: 'moderator', name: 'Test Moderator', email: 'moderator@example.com', password: 'moderator-pass-1' },
  { role: 'ops_admin', name: 'Test Ops Admin', email: 'ops@example.com', password: 'ops-admin-pass-1' },
];

const day = 24 * 60 * 60 * 1000;

const LISTINGS = [
  {
    by: 'owner',
    title: 'Spacious 3 BHK apartment near IT corridor',
    category: 'apartment',
    price: 8_500_000,
    location: { addressLine: '12, Lake View Road', locality: 'Saravanampatti', city: 'Coimbatore', district: 'Coimbatore', pincode: '641035' },
    specs: { bedrooms: 3, bathrooms: 2, builtUpArea: 1450, floor: 4, totalFloors: 8, facing: 'east', furnishing: 'semi_furnished', ageYears: 3 },
    amenities: ['lift', 'car_parking', 'power_backup', 'security', 'gym'],
    colour: '#0e9f9a',
  },
  {
    by: 'agent',
    title: 'Sea-facing 2 BHK flat in Thiruvanmiyur',
    category: 'apartment',
    price: 12_500_000,
    location: { addressLine: '7, Beach Cross Street', locality: 'Thiruvanmiyur', city: 'Chennai', district: 'Chennai', pincode: '600041' },
    specs: { bedrooms: 2, bathrooms: 2, builtUpArea: 1100, floor: 6, totalFloors: 10, facing: 'east', furnishing: 'furnished', ageYears: 6 },
    amenities: ['lift', 'car_parking', 'cctv', 'swimming_pool', 'clubhouse'],
    colour: '#142b4a',
  },
  {
    by: 'owner',
    title: 'Independent house with garden in Vadavalli',
    category: 'independent_house',
    price: 9_500_000,
    location: { addressLine: '4, Temple Street', locality: 'Vadavalli', city: 'Coimbatore', district: 'Coimbatore', pincode: '641041' },
    specs: { bedrooms: 3, bathrooms: 3, builtUpArea: 1800, plotArea: 2400, facing: 'north', furnishing: 'unfurnished', ageYears: 8 },
    amenities: ['garden', 'borewell', 'car_parking', 'rainwater_harvesting'],
    colour: '#d7a84b',
  },
  {
    by: 'agent',
    title: 'Premium 4 BHK villa in a gated community',
    category: 'villa',
    price: 32_000_000,
    location: { addressLine: '21, Palm Avenue', locality: 'Sholinganallur', city: 'Chennai', district: 'Chennai', pincode: '600119' },
    specs: { bedrooms: 4, bathrooms: 4, builtUpArea: 3200, plotArea: 4000, facing: 'north_east', furnishing: 'semi_furnished', ageYears: 1 },
    amenities: ['gated_community', 'swimming_pool', 'clubhouse', 'security', 'power_backup', 'children_play_area'],
    colour: '#6b4fa0',
  },
  {
    by: 'owner',
    // Its 90 days ended two days ago: the expiry job marks it expired as soon
    // as the API starts, so the owner portal can show "Renew".
    expiresInDays: -2,
    title: 'DTCP approved residential plot near ring road',
    category: 'plot',
    price: 3_600_000,
    location: { addressLine: 'Survey No. 145/2', locality: 'Thiruparankundram', city: 'Madurai', district: 'Madurai', pincode: '625005' },
    specs: { plotArea: 1800, facing: 'west' },
    amenities: ['corporation_water'],
    colour: '#5b8c3a',
  },
  {
    by: 'agent',
    title: 'Ground floor commercial space on main road',
    category: 'commercial',
    price: 18_000_000,
    location: { addressLine: '88, Salai Road', locality: 'Thillai Nagar', city: 'Tiruchirappalli', district: 'Tiruchirappalli', pincode: '620018' },
    specs: { builtUpArea: 2200, floor: 0, totalFloors: 3, facing: 'south', ageYears: 10 },
    amenities: ['car_parking', 'power_backup', 'cctv'],
    colour: '#b4532a',
  },
  {
    by: 'owner',
    expiresInDays: 5, // inside the renewal window: still live, and renewable
    title: 'Affordable 2 BHK apartment close to bus stand',
    category: 'apartment',
    price: 4_200_000,
    location: { addressLine: '3/14, Gandhi Road', locality: 'Hasthampatti', city: 'Salem', district: 'Salem', pincode: '636007' },
    specs: { bedrooms: 2, bathrooms: 1, builtUpArea: 950, floor: 2, totalFloors: 4, facing: 'south_east', furnishing: 'unfurnished', ageYears: 12 },
    amenities: ['car_parking', 'corporation_water'],
    colour: '#2f7fb5',
  },
  {
    by: 'agent',
    title: 'Corner plot in a fast-growing layout',
    category: 'plot',
    price: 2_750_000,
    location: { addressLine: 'Plot 32, Green Meadows Layout', locality: 'Kovaipudur', city: 'Coimbatore', district: 'Coimbatore', pincode: '641042' },
    specs: { plotArea: 1500, facing: 'north_east' },
    amenities: ['gated_community'],
    colour: '#7a9a2e',
  },
  // Waiting for review, so the admin app's moderation queue has work in it.
  {
    by: 'owner',
    status: PROPERTY_STATUS.SUBMITTED,
    waitingHours: 30,
    title: 'Newly built 3 BHK duplex house in Saibaba Colony',
    category: 'independent_house',
    price: 14_800_000,
    location: { addressLine: '9, Bharathi Park Road', locality: 'Saibaba Colony', city: 'Coimbatore', district: 'Coimbatore', pincode: '641011' },
    specs: { bedrooms: 3, bathrooms: 3, builtUpArea: 2100, plotArea: 1800, totalFloors: 2, facing: 'east', furnishing: 'unfurnished', ageYears: 0 },
    amenities: ['car_parking', 'borewell', 'rainwater_harvesting'],
    colour: '#a0522d',
  },
  {
    by: 'agent',
    status: PROPERTY_STATUS.SUBMITTED,
    waitingHours: 4,
    title: '1 BHK apartment near Anna Nagar metro',
    category: 'apartment',
    price: 5_400_000,
    location: { addressLine: 'Flat 2B, 15th Main Road', locality: 'Anna Nagar', city: 'Chennai', district: 'Chennai', pincode: '600040' },
    specs: { bedrooms: 1, bathrooms: 1, builtUpArea: 620, floor: 2, totalFloors: 5, facing: 'north', furnishing: 'semi_furnished', ageYears: 9 },
    amenities: ['lift', 'security'],
    colour: '#3d6b8c',
  },
];

// Fictional reports about two of the agent's live listings.
const SAMPLE_REPORTS = [
  {
    listing: 'Sea-facing 2 BHK flat in Thiruvanmiyur',
    by: 'buyer',
    reason: 'fraud',
    details: 'On the phone they asked for a ₹25,000 token advance before showing the flat.',
    hoursAgo: 3,
  },
  {
    listing: 'Sea-facing 2 BHK flat in Thiruvanmiyur',
    by: 'owner',
    reason: 'wrong_photos',
    details: 'These photos look like a different building on the same street.',
    hoursAgo: 2,
  },
  {
    listing: 'Ground floor commercial space on main road',
    by: 'buyer',
    reason: 'not_available',
    details: 'I called and was told it was sold last month.',
    hoursAgo: 30,
  },
];

const description = (l) =>
  `${l.title} in ${l.location.locality}, ${l.location.city}. Sample listing for local development only. ` +
  'Well connected to schools, hospitals and public transport, with clear documents ready for verification.';

// A simple illustrated "photo": sky, ground and a building shape, generated as
// SVG and turned into a JPEG by sharp, then processed exactly like an upload.
function illustration(colour, variant) {
  const sky = ['#cfe8f5', '#f5e3cf', '#dfe9d7'][variant % 3];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <rect width="1200" height="800" fill="${sky}"/>
    <circle cx="${980 - variant * 300}" cy="160" r="70" fill="#fff6d5"/>
    <rect y="600" width="1200" height="200" fill="#8fb27a"/>
    <rect x="${380 + variant * 40}" y="330" width="440" height="290" fill="${colour}"/>
    <polygon points="${350 + variant * 40},340 ${600 + variant * 40},180 ${850 + variant * 40},340" fill="#3a3a3a"/>
    <rect x="${560 + variant * 40}" y="480" width="80" height="140" fill="#f7f9fc"/>
    <rect x="${430 + variant * 40}" y="400" width="80" height="70" fill="#f7f9fc"/>
    <rect x="${690 + variant * 40}" y="400" width="80" height="70" fill="#f7f9fc"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

async function makeImages(propertyId, colour) {
  const images = [];
  for (let i = 0; i < 3; i++) {
    const processed = await processImage(await illustration(colour, i), `sample-${i}.jpg`);
    const id = randomUUID();
    const key = `properties/${propertyId}/${id}.webp`;
    const thumbnailKey = `properties/${propertyId}/${id}_thumb.webp`;
    await storage.save(key, processed.main);
    await storage.save(thumbnailKey, processed.thumbnail);
    images.push({ key, thumbnailKey, width: processed.width, height: processed.height, order: i });
  }
  return images;
}

export async function seedSampleData() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed sample data in production.');
  if (await User.exists({ email: SAMPLE_ACCOUNTS[0].email })) {
    console.log('Sample data already present, skipping seed.');
    return;
  }

  const users = {};
  for (const a of SAMPLE_ACCOUNTS) {
    const user = new User({ name: a.name, email: a.email, phone: a.phone, role: a.role });
    user.consents = ['terms', 'privacy'].map((type) => ({ type, version: LEGAL_VERSIONS[type], accepted: true, at: new Date() }));
    await user.setPassword(a.password);
    users[a.role] = await user.save();
  }

  const now = Date.now();
  const properties = {}; // by title, for the sample reports
  for (const [i, l] of LISTINGS.entries()) {
    const { by, colour, status = PROPERTY_STATUS.APPROVED, waitingHours, expiresInDays, ...fields } = l;
    const live = status === PROPERTY_STATUS.APPROVED;
    // Published i days ago, or for listings near expiry, 90 days before the expiry date.
    const publishedAt = expiresInDays == null ? now - i * day : now + (expiresInDays - LISTING_VALIDITY_DAYS) * day;
    const property = new Property({
      ...fields,
      description: description(l),
      listedBy: users[by]._id,
      listerRole: by,
      status,
      ...(live
        ? {
            publishedAt: new Date(publishedAt), // spread over the last week, for "newest" sorting
            expiresAt: new Date(publishedAt + LISTING_VALIDITY_DAYS * day),
            moderation: { submittedAt: new Date(publishedAt - day), lastAction: 'approve', decidedAt: new Date(publishedAt) },
          }
        : { moderation: { submittedAt: new Date(now - waitingHours * 3600_000) } }),
    });
    property.images = await makeImages(property._id, colour);
    properties[l.title] = await property.save();
  }

  // Sample reports for the admin app's Reports screen (FR-066).
  for (const r of SAMPLE_REPORTS) {
    const property = properties[r.listing];
    const reporter = users[r.by];
    // timestamps: false keeps our createdAt ("3 hours ago") instead of "now".
    await new Report({
      reporter: reporter._id,
      reporterRole: reporter.role,
      targetType: 'Property',
      targetId: property._id,
      property: property._id,
      propertyReference: property.reference,
      propertyTitle: property.title,
      reason: r.reason,
      details: r.details,
      createdAt: new Date(now - r.hoursAgo * 3600_000),
      updatedAt: new Date(now - r.hoursAgo * 3600_000),
    }).save({ timestamps: false });
  }

  const waiting = LISTINGS.filter((l) => l.status === PROPERTY_STATUS.SUBMITTED).length;
  console.log(
    `Seeded ${SAMPLE_ACCOUNTS.length} accounts, ${LISTINGS.length} listings (${waiting} waiting for review) ` +
      `and ${SAMPLE_REPORTS.length} open reports.`,
  );
}
