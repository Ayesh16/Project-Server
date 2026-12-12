import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Property from '../src/models/Property.js';
import AuditLog from '../src/models/AuditLog.js';
import { registeredAgent, staffAgent, uploadImages } from './helpers.js';

// Fictional test data (BRD section 14 prototype sample), never real listings.
const completeListing = {
  title: 'Spacious 3 BHK apartment near IT corridor',
  description: 'Well-ventilated 3 BHK apartment on the 4th floor with covered parking and power backup.',
  category: 'apartment',
  price: 8500000,
  location: {
    addressLine: '12, Lake View Road',
    locality: 'Saravanampatti',
    city: 'Coimbatore',
    district: 'Coimbatore',
    pincode: '641035',
  },
  specs: { bedrooms: 3, bathrooms: 2, builtUpArea: 1450, floor: 4, totalFloors: 8, facing: 'east' },
  amenities: ['lift', 'car_parking', 'lift'],
};

const owner = (n = 1) => registeredAgent({ email: `owner${n}@example.com`, name: `Owner ${n}`, role: 'owner' });

// Creates a draft with one photo (a listing needs at least one to be submitted).
async function createDraft(agent, body = completeListing, { images = 1 } = {}) {
  const res = await agent.post('/api/v1/properties').send(body).expect(201);
  const property = res.body.data.property;
  if (images === 0) return property;
  const up = await uploadImages(agent, property.id, images).expect(201);
  return up.body.data.property;
}

// Draft → submitted → approved, the happy path most tests start from.
async function approvedListing(ownerAgent, moderator, body = completeListing) {
  const p = await createDraft(ownerAgent, body);
  await ownerAgent.post(`/api/v1/properties/${p.id}/submit`).expect(200);
  await moderator.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'approve' }).expect(200);
  return p;
}

describe('creating and editing drafts', () => {
  it('an owner creates a draft with a sequential reference', async () => {
    const agent = await owner();
    const first = await createDraft(agent);
    const second = await createDraft(agent);
    expect(first).toMatchObject({ status: 'draft', reference: 'EH000001', listerRole: 'owner' });
    expect(second.reference).toBe('EH000002');
    expect(first.amenities).toEqual(['lift', 'car_parking']); // duplicates removed
    expect(first.location.state).toBe('Tamil Nadu');
  });

  it('a draft can be saved half-finished', async () => {
    const agent = await owner();
    const p = await createDraft(agent, { title: 'Plot near the bypass road', category: 'plot' });
    expect(p.status).toBe('draft');
  });

  it('buyers cannot create listings', async () => {
    const buyer = await registeredAgent();
    await buyer.post('/api/v1/properties').send(completeListing).expect(403);
  });

  it('validates field types and ranges', async () => {
    const agent = await owner();
    const res = await agent
      .post('/api/v1/properties')
      .send({ ...completeListing, price: 12.5, location: { pincode: '560001' }, status: 'approved' })
      .expect(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['price', 'location.pincode']));
  });

  it('ignores a client-supplied status', async () => {
    const agent = await owner();
    const p = await createDraft(agent, { ...completeListing, status: 'approved' });
    expect(p.status).toBe('draft');
  });

  it('PATCH merges nested fields instead of replacing them', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent.patch(`/api/v1/properties/${p.id}`).send({ specs: { bedrooms: 4 } }).expect(200);
    expect(res.body.data.property.specs).toMatchObject({ bedrooms: 4, bathrooms: 2, builtUpArea: 1450 });
  });

  it("another owner's listing looks like it does not exist (404)", async () => {
    const a = await owner(1);
    const b = await owner(2);
    const p = await createDraft(a);
    await b.patch(`/api/v1/properties/${p.id}`).send({ title: 'Hijacked listing title' }).expect(404);
    await b.delete(`/api/v1/properties/${p.id}`).expect(404);
    await b.get(`/api/v1/properties/${p.id}`).expect(404);
  });

  it('only drafts can be deleted', async () => {
    const agent = await owner();
    const draft = await createDraft(agent);
    await agent.delete(`/api/v1/properties/${draft.id}`).expect(204);

    const submitted = await createDraft(agent);
    await agent.post(`/api/v1/properties/${submitted.id}/submit`).expect(200);
    await agent.delete(`/api/v1/properties/${submitted.id}`).expect(409);
  });

  it('returns 400 for a malformed id', async () => {
    const agent = await owner();
    const res = await agent.patch('/api/v1/properties/not-an-id').send({ title: 'Valid title here' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_ID');
  });
});

describe('submitting for moderation', () => {
  it('lists what is missing before a draft can be submitted', async () => {
    const agent = await owner();
    const p = await createDraft(agent, { title: 'Plot near the bypass road', category: 'plot' }, { images: 0 });
    const res = await agent.post(`/api/v1/properties/${p.id}/submit`).expect(400);
    expect(res.body.error.code).toBe('INCOMPLETE_LISTING');
    expect(res.body.error.details.map((d) => d.field)).toEqual([
      'description', 'price', 'location.locality', 'location.city', 'location.pincode', 'specs.plotArea', 'images',
    ]);
  });

  it('a submitted listing is locked for editing and not public', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);
    expect(res.body.data.property.status).toBe('submitted');

    await agent.patch(`/api/v1/properties/${p.id}`).send({ price: 9000000 }).expect(409);
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404);
    const search = await request(app).get('/api/v1/properties').expect(200);
    expect(search.body.meta.total).toBe(0);
  });
});

describe('moderation', () => {
  it('approval makes the listing public, with a 90-day expiry, and is audit-logged', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);

    const queue = await mod.get('/api/v1/admin/moderation').expect(200);
    expect(queue.body.data.properties.map((x) => x.id)).toEqual([p.id]);

    const res = await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'approve' }).expect(200);
    const approved = res.body.data.property;
    expect(approved.status).toBe('approved');
    const days = (new Date(approved.expiresAt) - new Date(approved.publishedAt)) / 86_400_000;
    expect(Math.round(days)).toBe(90);

    const log = await AuditLog.findOne({ targetId: p.id });
    expect(log).toMatchObject({ action: 'property.approve', actorRole: 'moderator', targetType: 'Property' });
    expect(log.metadata).toMatchObject({ fromStatus: 'submitted', toStatus: 'approved' });
  });

  it('rejecting requires a reason, the owner sees it, and a rejected listing is final', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);

    await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'reject' }).expect(400);
    await mod
      .post(`/api/v1/admin/properties/${p.id}/decision`)
      .send({ action: 'reject', reason: 'Duplicate of an existing listing' })
      .expect(200);

    const mine = await agent.get(`/api/v1/properties/${p.id}`).expect(200);
    expect(mine.body.data.property.moderation).toMatchObject({ lastAction: 'reject', reason: 'Duplicate of an existing listing' });

    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(409);
    await agent.patch(`/api/v1/properties/${p.id}`).send({ price: 9000000 }).expect(409);
  });

  it('request changes → owner edits → resubmits → approved', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);
    await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'start_review' }).expect(200);
    await mod
      .post(`/api/v1/admin/properties/${p.id}/decision`)
      .send({ action: 'request_changes', reason: 'Please add the floor plan details' })
      .expect(200);

    await agent.patch(`/api/v1/properties/${p.id}`).send({ description: `${completeListing.description} Floor plan: 3 rooms.` }).expect(200);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);
    const res = await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'approve' }).expect(200);
    expect(res.body.data.property.status).toBe('approved');
  });

  it('cannot approve a draft', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    const res = await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'approve' }).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATUS');
  });

  it('only moderators can moderate', async () => {
    const agent = await owner();
    const support = await staffAgent('support');
    const p = await createDraft(agent);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);
    await agent.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'approve' }).expect(403);
    await support.get('/api/v1/admin/moderation').expect(403);
  });

  it('moderators can see any listing in full', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    const res = await mod.get(`/api/v1/properties/${p.id}`).expect(200);
    expect(res.body.data.property.location.addressLine).toBe('12, Lake View Road');
  });
});

describe('live listings', () => {
  it('the public view hides the address line and internal fields', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await approvedListing(agent, mod);

    const res = await request(app).get(`/api/v1/properties/${p.id}`).expect(200);
    const pub = res.body.data.property;
    expect(pub).toMatchObject({ reference: 'EH000001', status: 'approved', listedBy: { name: 'Owner 1', role: 'owner' } });
    expect(pub.location).toEqual({ locality: 'Saravanampatti', city: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '641035' });
    expect(pub.moderation).toBeUndefined();
    expect(pub.listedBy.email).toBeUndefined();
  });

  it('editing a live listing sends it back to review and hides it', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await approvedListing(agent, mod);

    const res = await agent.patch(`/api/v1/properties/${p.id}`).send({ price: 8000000 }).expect(200);
    expect(res.body.data.property.status).toBe('submitted');
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404);
  });

  it('owner pause/resume; an admin pause cannot be resumed by the owner', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await approvedListing(agent, mod);

    await agent.post(`/api/v1/properties/${p.id}/pause`).expect(200);
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404);
    await agent.post(`/api/v1/properties/${p.id}/resume`).expect(200);
    await request(app).get(`/api/v1/properties/${p.id}`).expect(200);

    await mod.post(`/api/v1/admin/properties/${p.id}/decision`).send({ action: 'pause', reason: 'Reported as misleading' }).expect(200);
    const res = await agent.post(`/api/v1/properties/${p.id}/resume`).expect(403);
    expect(res.body.error.code).toBe('PAUSED_BY_ADMIN');
  });

  it('mark sold takes it off the market for good', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await approvedListing(agent, mod);
    await agent.post(`/api/v1/properties/${p.id}/mark-sold`).expect(200);
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404);
    await agent.post(`/api/v1/properties/${p.id}/resume`).expect(409);
  });

  it('expired listings disappear from public view', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await approvedListing(agent, mod);
    await Property.updateOne({ _id: p.id }, { expiresAt: new Date(Date.now() - 1000) });
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404);
    const search = await request(app).get('/api/v1/properties').expect(200);
    expect(search.body.meta.total).toBe(0);
  });

  it('owners list their own listings in every status', async () => {
    const a = await owner(1);
    const b = await owner(2);
    await createDraft(a);
    const p = await createDraft(a);
    await a.post(`/api/v1/properties/${p.id}/submit`).expect(200);
    await createDraft(b);

    const all = await a.get('/api/v1/owner/properties').expect(200);
    expect(all.body.meta.total).toBe(2);
    const submitted = await a.get('/api/v1/owner/properties?status=submitted').expect(200);
    expect(submitted.body.data.properties.map((x) => x.id)).toEqual([p.id]);
  });
});

describe('public search', () => {
  async function seed() {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const make = (overrides) =>
      approvedListing(agent, mod, {
        ...completeListing,
        ...overrides,
        location: { ...completeListing.location, ...overrides.location },
        specs: { ...completeListing.specs, ...overrides.specs },
      });
    await make({ title: 'Premium 3 BHK apartment in Coimbatore', price: 8500000 });
    await make({ title: 'Independent 4 BHK villa in Anna Nagar', category: 'villa', price: 24000000, location: { locality: 'Anna Nagar', city: 'Chennai', district: 'Chennai', pincode: '600040' }, specs: { bedrooms: 4, builtUpArea: 2400, plotArea: 2400 } });
    await make({ title: 'Residential plot near Madurai bypass', category: 'plot', price: 4200000, location: { locality: 'Thiruparankundram', city: 'Madurai', district: 'Madurai', pincode: '625005' }, specs: { bedrooms: null, bathrooms: null, builtUpArea: null, plotArea: 1200 } });
    await createDraft(agent); // a draft must never appear in search
  }

  const titles = (res) => res.body.data.properties.map((p) => p.title);

  it('returns only approved listings, newest first', async () => {
    await seed();
    const res = await request(app).get('/api/v1/properties').expect(200);
    expect(res.body.meta.total).toBe(3);
    expect(titles(res)[0]).toBe('Residential plot near Madurai bypass');
  });

  it('filters by city regardless of case and spacing', async () => {
    await seed();
    const res = await request(app).get('/api/v1/properties?city=%20CHENNAI%20').expect(200);
    expect(titles(res)).toEqual(['Independent 4 BHK villa in Anna Nagar']);
  });

  it('filters by price range and bedrooms, and sorts by price', async () => {
    await seed();
    const range = await request(app).get('/api/v1/properties?minPrice=4000000&maxPrice=9000000&sort=price_asc').expect(200);
    expect(titles(range)).toEqual(['Residential plot near Madurai bypass', 'Premium 3 BHK apartment in Coimbatore']);
    const beds = await request(app).get('/api/v1/properties?minBedrooms=4').expect(200);
    expect(titles(beds)).toEqual(['Independent 4 BHK villa in Anna Nagar']);
  });

  it('uses plot area when filtering plots by area', async () => {
    await seed();
    const res = await request(app).get('/api/v1/properties?category=plot&minArea=1000&maxArea=1500').expect(200);
    expect(titles(res)).toEqual(['Residential plot near Madurai bypass']);
  });

  it('paginates', async () => {
    await seed();
    const res = await request(app).get('/api/v1/properties?limit=2&page=2&sort=price_desc').expect(200);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    expect(titles(res)).toEqual(['Residential plot near Madurai bypass']);
  });

  it('returns an empty list, not an error, when nothing matches', async () => {
    await seed();
    const res = await request(app).get('/api/v1/properties?city=Salem').expect(200);
    expect(res.body.data.properties).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('rejects an invalid price range', async () => {
    await request(app).get('/api/v1/properties?minPrice=900&maxPrice=100').expect(400);
  });
});
