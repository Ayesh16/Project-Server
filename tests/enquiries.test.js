import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Enquiry from '../src/models/Enquiry.js';
import { istDate } from '../src/validators/enquiry.validators.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent } from './helpers.js';

const ENQUIRIES = '/api/v1/enquiries';
const INBOX = '/api/v1/owner/enquiries';

const enquiryFor = (propertyId, extra = {}) => ({
  propertyId,
  message: 'Is the price negotiable? I would like to know about parking.',
  shareContact: true,
  ...extra,
});

// Most tests need: an owner with one live listing, and a buyer.
let owner;
let buyer;
let listing;
beforeEach(async () => {
  owner = await ownerAgent();
  const mod = await staffAgent('moderator');
  listing = await publishedListing(owner, mod);
  buyer = await registeredAgent({ phone: '98765 43210' });
});

describe('sending an enquiry', () => {
  it('creates an enquiry with a reference, a contact snapshot and the consent given', async () => {
    const res = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const e = res.body.data.enquiry;

    expect(e).toMatchObject({
      reference: 'EQ000001',
      type: 'enquiry',
      status: 'new',
      propertyReference: listing.reference,
      contact: { name: 'Priya Raman', email: 'priya@example.com', phone: '9876543210' }, // from the profile
      consent: { version: '2026-12-01' },
      lister: { name: 'Owner 1', role: 'owner' },
    });
    // The buyer sees a property summary: never the private address line.
    expect(e.property).toMatchObject({ id: listing.id, title: sampleListing.title, available: true });
    expect(JSON.stringify(e)).not.toContain('Lake View Road');
    expect(e).not.toHaveProperty('recipient');
  });

  it('uses a phone number given with the enquiry instead of the profile one', async () => {
    const res = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id, { phone: '+91 91234 56789' })).expect(201);
    expect(res.body.data.enquiry.contact.phone).toBe('9123456789');
  });

  it('requires consent to share contact details and a real message', async () => {
    const res = await buyer
      .post(ENQUIRIES)
      .send(enquiryFor(listing.id, { shareContact: false, message: 'Hi' }))
      .expect(400);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['message', 'shareContact']);
  });

  it('only live listings accept enquiries', async () => {
    const draft = await owner.post('/api/v1/properties').send(sampleListing).expect(201);
    await buyer.post(ENQUIRIES).send(enquiryFor(draft.body.data.property.id)).expect(404);
    await buyer.post(ENQUIRIES).send(enquiryFor(new mongoose.Types.ObjectId().toString())).expect(404);

    await owner.post(`/api/v1/properties/${listing.id}/mark-sold`).expect(200);
    await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(404);
  });

  it('needs a buyer account', async () => {
    await request(app).post(ENQUIRIES).send(enquiryFor(listing.id)).expect(401);
    await owner.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(403);
  });
});

describe('visit requests', () => {
  const visitFor = (visit) => enquiryFor(listing.id, { type: 'visit_request', visit });

  it('accepts a date from tomorrow (India time) with a time slot', async () => {
    const res = await buyer.post(ENQUIRIES).send(visitFor({ preferredDate: istDate(1), timeSlot: 'morning' })).expect(201);
    expect(res.body.data.enquiry).toMatchObject({ type: 'visit_request', visit: { preferredDate: istDate(1), timeSlot: 'morning' } });
  });

  it('rejects a missing, past, same-day or far-future date', async () => {
    await buyer.post(ENQUIRIES).send(visitFor(undefined)).expect(400);
    await buyer.post(ENQUIRIES).send(visitFor({ preferredDate: istDate(0), timeSlot: 'evening' })).expect(400);
    await buyer.post(ENQUIRIES).send(visitFor({ preferredDate: istDate(-3), timeSlot: 'evening' })).expect(400);
    await buyer.post(ENQUIRIES).send(visitFor({ preferredDate: istDate(61), timeSlot: 'evening' })).expect(400);
    await buyer.post(ENQUIRIES).send(visitFor({ preferredDate: '20-12-2026', timeSlot: 'evening' })).expect(400);
  });

  it('a plain enquiry cannot carry a visit date', async () => {
    await buyer
      .post(ENQUIRIES)
      .send(enquiryFor(listing.id, { visit: { preferredDate: istDate(2), timeSlot: 'morning' } }))
      .expect(400);
  });
});

describe('spam and duplicate protection', () => {
  it('one open enquiry per buyer per property; a new one is allowed once it is closed', async () => {
    const first = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const dup = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE_ENQUIRY');
    expect(dup.body.error.message).toContain('EQ000001');

    await owner.patch(`${INBOX}/${first.body.data.enquiry.id}`).send({ status: 'closed' }).expect(200);
    await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
  });

  it('two identical requests at the same moment create only one enquiry', async () => {
    const results = await Promise.all([
      buyer.post(ENQUIRIES).send(enquiryFor(listing.id)),
      buyer.post(ENQUIRIES).send(enquiryFor(listing.id)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await Enquiry.countDocuments()).toBe(1);

    // The guarantee comes from the database, not from timing luck:
    const indexes = await Enquiry.listIndexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { buyer: 1, property: 1 },
        unique: true,
        partialFilterExpression: { status: { $in: ['new', 'contacted'] } },
      }),
    );
  });

  it('limits a buyer to 20 enquiries a day', async () => {
    const me = await buyer.get('/api/v1/auth/me').expect(200);
    // Insert 20 earlier (closed) enquiries directly, instead of publishing 20 listings.
    await Enquiry.insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        reference: `EQTEST${i}`,
        property: new mongoose.Types.ObjectId(),
        propertyReference: 'EH999999',
        buyer: me.body.data.user.id,
        recipient: new mongoose.Types.ObjectId(),
        message: 'An earlier enquiry message',
        contact: { name: 'Priya Raman', email: 'priya@example.com' },
        consent: { version: '2026-12-01', at: new Date() },
        status: 'closed',
      })),
    );

    const res = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(429);
    expect(res.body.error.code).toBe('ENQUIRY_LIMIT');
  });
});

describe('who can see an enquiry (FR-074)', () => {
  it('the buyer sees their own history; other buyers see nothing', async () => {
    const sent = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const id = sent.body.data.enquiry.id;

    const mine = await buyer.get(`${ENQUIRIES}/mine`).expect(200);
    expect(mine.body.data.enquiries.map((e) => e.id)).toEqual([id]);
    expect(mine.body.meta.total).toBe(1);
    await buyer.get(`${ENQUIRIES}/${id}`).expect(200);

    const other = await registeredAgent({ email: 'arun@example.com', name: 'Arun Kumar' });
    expect((await other.get(`${ENQUIRIES}/mine`).expect(200)).body.data.enquiries).toEqual([]);
    await other.get(`${ENQUIRIES}/${id}`).expect(404);
  });

  it("the lister sees the buyer's contact details; another owner gets 404", async () => {
    const sent = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const id = sent.body.data.enquiry.id;

    const res = await owner.get(`${ENQUIRIES}/${id}`).expect(200);
    expect(res.body.data.enquiry.contact).toEqual({ name: 'Priya Raman', email: 'priya@example.com', phone: '9876543210' });

    const stranger = await ownerAgent(2);
    await stranger.get(`${ENQUIRIES}/${id}`).expect(404);
    await stranger.patch(`${INBOX}/${id}`).send({ status: 'contacted' }).expect(404);
    expect((await stranger.get(INBOX).expect(200)).body.data.enquiries).toEqual([]);
  });

  it('buyers cannot open the owner inbox', async () => {
    await buyer.get(INBOX).expect(403);
  });
});

describe('the owner inbox', () => {
  it('lists enquiries for the owner\'s listings, filterable by listing and status', async () => {
    const other = await registeredAgent({ email: 'arun@example.com', name: 'Arun Kumar' });
    await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const second = await other.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);

    const all = await owner.get(INBOX).expect(200);
    expect(all.body.data.enquiries).toHaveLength(2);
    expect(all.body.data.enquiries[0].id).toBe(second.body.data.enquiry.id); // newest first
    expect(all.body.data.enquiries[0].property).toMatchObject({ id: listing.id, reference: listing.reference });

    await owner.patch(`${INBOX}/${second.body.data.enquiry.id}`).send({ status: 'contacted' }).expect(200);
    const fresh = await owner.get(`${INBOX}?status=new`).expect(200);
    expect(fresh.body.data.enquiries).toHaveLength(1);

    const byListing = await owner.get(`${INBOX}?propertyId=${new mongoose.Types.ObjectId()}`).expect(200);
    expect(byListing.body.data.enquiries).toEqual([]);
  });

  it('moves status forward only: new → contacted → closed', async () => {
    const sent = await buyer.post(ENQUIRIES).send(enquiryFor(listing.id)).expect(201);
    const url = `${INBOX}/${sent.body.data.enquiry.id}`;

    const contacted = await owner.patch(url).send({ status: 'contacted' }).expect(200);
    expect(contacted.body.data.enquiry).toMatchObject({ status: 'contacted' });
    expect(contacted.body.data.enquiry.statusChangedAt).toBeTruthy();

    await owner.patch(url).send({ status: 'contacted' }).expect(200); // repeat: harmless
    await owner.patch(url).send({ status: 'new' }).expect(400); // never back to new
    await owner.patch(url).send({ status: 'closed' }).expect(200);
    const res = await owner.patch(url).send({ status: 'contacted' }).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATUS');

    // The buyer sees the status change in their history (FR-035).
    const mine = await buyer.get(`${ENQUIRIES}/mine`).expect(200);
    expect(mine.body.data.enquiries[0].status).toBe('closed');
  });
});
