import request from 'supertest';
import sharp from 'sharp';
import app from '../src/app.js';
import User from '../src/models/User.js';

export const validBuyer = {
  name: 'Priya Raman',
  email: 'priya@example.com',
  password: 'secret123',
  acceptTerms: true,
  acceptPrivacy: true,
};

// supertest's agent keeps cookies between requests, like a browser.
export async function registeredAgent(overrides = {}) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ ...validBuyer, ...overrides });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

// Generates a real image in memory, so tests need no image files in the repo.
export function makeImage(width = 800, height = 600, format = 'jpeg') {
  return sharp({ create: { width, height, channels: 3, background: { r: 40, g: 120, b: 90 } } })
    .toFormat(format)
    .toBuffer();
}

// Generated once when this module loads (ES modules allow top-level await).
const SAMPLE_JPEG = await makeImage();

// Uploads `count` sample images to a listing. Not async on purpose: it returns
// the supertest request itself, so callers can chain .expect(201).
export function uploadImages(agent, propertyId, count = 1) {
  const req = agent.post(`/api/v1/properties/${propertyId}/images`);
  for (let i = 0; i < count; i++) {
    req.attach('images', SAMPLE_JPEG, { filename: `photo-${i}.jpg`, contentType: 'image/jpeg' });
  }
  return req;
}

// Fictional listing (BRD section 14 prototype sample).
export const sampleListing = {
  title: 'Spacious 3 BHK apartment near IT corridor',
  description: 'Well-ventilated 3 BHK apartment on the 4th floor with covered parking and power backup.',
  category: 'apartment',
  price: 8500000,
  location: { addressLine: '12, Lake View Road', locality: 'Saravanampatti', city: 'Coimbatore', pincode: '641035' },
  specs: { bedrooms: 3, bathrooms: 2, builtUpArea: 1450 },
};

export const ownerAgent = (n = 1) =>
  registeredAgent({ email: `owner${n}@example.com`, name: `Owner ${n}`, role: 'owner' });

// Creates a listing with a photo, submits it and has the moderator approve it.
// Returns the approved property (owner's full view).
export async function publishedListing(owner, moderator, overrides = {}) {
  const created = await owner.post('/api/v1/properties').send({ ...sampleListing, ...overrides }).expect(201);
  const id = created.body.data.property.id;
  await uploadImages(owner, id).expect(201);
  await owner.post(`/api/v1/properties/${id}/submit`).expect(200);
  const res = await moderator.post(`/api/v1/admin/properties/${id}/decision`).send({ action: 'approve' }).expect(200);
  return res.body.data.property;
}

// Staff accounts cannot self-register, so tests create them directly in the DB.
export async function staffAgent(role) {
  const user = new User({ name: `Test ${role}`, email: `${role}@estatehub.test`, role });
  await user.setPassword('staff-password-1');
  await user.save();
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/login').send({ email: user.email, password: 'staff-password-1' }).expect(200);
  return agent;
}
