import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Report from '../src/models/Report.js';
import Notification from '../src/models/Notification.js';
import User from '../src/models/User.js';
import { outbox } from '../src/services/email.service.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent } from './helpers.js';

const REPORTS = '/api/v1/reports';
const QUEUE = '/api/v1/admin/reports';

// An owner with one live listing, a moderator and a buyer.
let owner;
let mod;
let buyer;
let listing;
beforeEach(async () => {
  owner = await ownerAgent();
  mod = await staffAgent('moderator');
  listing = await publishedListing(owner, mod);
  buyer = await registeredAgent();
});

const secondBuyer = () => registeredAgent({ email: 'arun@example.com', name: 'Arun Kumar' });
const notificationsOf = async (email) => {
  const user = await User.findOne({ email });
  return Notification.find({ user: user._id, type: 'report.resolved' });
};

// A buyer sends an enquiry; returns its id (for reports about the buyer).
async function enquiryFrom(agent) {
  const res = await agent
    .post('/api/v1/enquiries')
    .send({ propertyId: listing.id, message: 'Please call me about this flat, I am interested.', shareContact: true })
    .expect(201);
  return res.body.data.enquiry.id;
}

describe('reporting a listing', () => {
  it('creates an open report with a reference; the reporter sees only their own report', async () => {
    const res = await buyer
      .post(REPORTS)
      .send({ propertyId: listing.id, reason: 'fraud', details: 'Asked me to pay a token advance before any visit.' })
      .expect(201);

    const r = res.body.data.report;
    expect(r).toMatchObject({
      reference: 'RP000001',
      targetType: 'Property',
      propertyReference: listing.reference,
      reason: 'fraud',
      status: 'open',
    });
    expect(r).not.toHaveProperty('reporter');
    expect(r).not.toHaveProperty('resolution');
  });

  it('checks the reason, and asks for details when the reason is "other"', async () => {
    let res = await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'spam' }).expect(400); // a reason for users, not listings
    expect(res.body.error.details[0].field).toBe('reason');

    res = await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'other', details: 'bad' }).expect(400);
    expect(res.body.error.details[0].field).toBe('details');

    res = await buyer.post(REPORTS).send({ reason: 'fraud' }).expect(400); // neither a listing nor an enquiry
    expect(res.body.error.details[0].field).toBe('propertyId');
  });

  it('only live listings can be reported, and not your own', async () => {
    const draft = await owner.post('/api/v1/properties').send(sampleListing).expect(201);
    await buyer.post(REPORTS).send({ propertyId: draft.body.data.property.id, reason: 'fraud' }).expect(404);
    await buyer.post(REPORTS).send({ propertyId: new mongoose.Types.ObjectId().toString(), reason: 'fraud' }).expect(404);

    const res = await owner.post(REPORTS).send({ propertyId: listing.id, reason: 'duplicate' }).expect(400);
    expect(res.body.error.code).toBe('OWN_LISTING');
  });

  it('needs an account, and staff do not report through this form', async () => {
    await request(app).post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(401);
    await mod.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(403);
  });
});

describe('spam and duplicate protection', () => {
  it('one open report per person per listing; allowed again once it is resolved', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'not_available' }).expect(201);
    const res = await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(409);
    expect(res.body.error).toMatchObject({ code: 'DUPLICATE_REPORT' });
    expect(res.body.error.message).toContain('RP000001');

    await mod.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'dismissed', note: 'Owner confirmed it is available.' }).expect(200);
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'not_available' }).expect(201);
  });

  it('two identical reports at the same moment store only one', async () => {
    const send = () => buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' });
    const statuses = (await Promise.all([send(), send()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await Report.countDocuments()).toBe(1);
  });

  it('limits each person to 10 reports a day', async () => {
    const me = await User.findOne({ email: 'priya@example.com' });
    await Report.insertMany(
      Array.from({ length: 10 }, (_, i) => ({
        reference: `RP9000${i}`,
        reporter: me._id,
        reporterRole: 'buyer',
        targetType: 'Property',
        targetId: new mongoose.Types.ObjectId(),
        reason: 'duplicate',
      })),
    );
    const res = await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(429);
    expect(res.body.error.code).toBe('REPORT_LIMIT');
  });
});

describe('reporting a buyer from an enquiry', () => {
  it('the lister reports the buyer; the enquiry message is kept as evidence', async () => {
    const enquiryId = await enquiryFrom(buyer);
    const res = await owner.post(REPORTS).send({ enquiryId, reason: 'abusive' }).expect(201);
    expect(res.body.data.report).toMatchObject({ targetType: 'User', enquiryReference: 'EQ000001', reason: 'abusive' });

    const stored = await Report.findOne();
    const priya = await User.findOne({ email: 'priya@example.com' });
    expect(stored.targetId.equals(priya._id)).toBe(true);
    expect(stored.enquiryMessage).toBe('Please call me about this flat, I am interested.');
  });

  it("only the enquiry's recipient can report its sender", async () => {
    const enquiryId = await enquiryFrom(buyer);
    await buyer.post(REPORTS).send({ enquiryId, reason: 'spam' }).expect(404); // the sender themselves
    const otherOwner = await ownerAgent(2);
    await otherOwner.post(REPORTS).send({ enquiryId, reason: 'spam' }).expect(404);
    await owner.post(REPORTS).send({ enquiryId, reason: 'wrong_photos' }).expect(400); // a listing reason
  });
});

describe('the moderators’ queue (FR-066)', () => {
  it('groups reports by target, fraud first, and shows each target briefly', async () => {
    const other = await publishedListing(owner, mod, { title: 'Affordable 2 BHK apartment close to bus stand' });
    await buyer.post(REPORTS).send({ propertyId: other.id, reason: 'wrong_details' }).expect(201); // oldest
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'duplicate' }).expect(201);
    const arun = await secondBuyer();
    await arun.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);

    const res = await mod.get(QUEUE).expect(200);
    const { cases } = res.body.data;
    expect(res.body.meta.total).toBe(2);
    expect(cases[0]).toMatchObject({
      targetType: 'Property',
      targetId: listing.id,
      count: 2,
      reasons: ['duplicate', 'fraud'],
      urgent: true,
      target: { reference: listing.reference, status: 'approved', listedBy: { name: 'Owner 1', role: 'owner' } },
    });
    expect(cases[1]).toMatchObject({ targetId: other.id, count: 1, urgent: false });
    expect(JSON.stringify(cases)).not.toContain('Lake View Road'); // no private address

    const users = await mod.get(`${QUEUE}?targetType=User`).expect(200);
    expect(users.body.data.cases).toHaveLength(0);
  });

  it('shows every report about one target, with who reported it', async () => {
    const enquiryId = await enquiryFrom(buyer);
    await owner.post(REPORTS).send({ enquiryId, reason: 'spam', details: 'Sends the same message to every listing.' }).expect(201);
    const priya = await User.findOne({ email: 'priya@example.com' });

    const res = await mod.get(`${QUEUE}/user/${priya.id}`).expect(200);
    const data = res.body.data;
    expect(data).toMatchObject({ targetType: 'User', openCount: 1, target: { name: 'Priya Raman', role: 'buyer', status: 'active' } });
    expect(data.target).not.toHaveProperty('email'); // moderators judge behaviour, not contact details
    expect(data.reports[0]).toMatchObject({
      reason: 'spam',
      enquiryReference: 'EQ000001',
      enquiryMessage: 'Please call me about this flat, I am interested.',
      reporter: { name: 'Owner 1', role: 'owner' },
    });

    await mod.get(`${QUEUE}/user/${new mongoose.Types.ObjectId()}`).expect(404);
    await mod.get(`${QUEUE}/listing/${priya.id}`).expect(400);
  });

  it('is only for staff with report:review', async () => {
    await buyer.get(QUEUE).expect(403);
    for (const role of ['support', 'ops_admin']) {
      const staff = await staffAgent(role);
      await staff.get(QUEUE).expect(403);
    }
    await (await staffAgent('super_admin')).get(QUEUE).expect(200);
  });

  it('the dashboard counts open reports for moderators', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);
    await (await secondBuyer()).post(REPORTS).send({ propertyId: listing.id, reason: 'duplicate' }).expect(201);
    const stats = (await mod.get('/api/v1/admin/stats').expect(200)).body.data;
    expect(stats.reports).toMatchObject({ open: 2, openCases: 1 });
    expect(stats.reports.oldestOpenSince).toBeTruthy();
  });
});

describe('resolving reports', () => {
  it('resolves every open report on the target at once, records it, and tells each reporter', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);
    await (await secondBuyer()).post(REPORTS).send({ propertyId: listing.id, reason: 'wrong_photos' }).expect(201);

    const note = 'Paused the listing; photos were copied from another site.';
    const res = await mod.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'actioned', note }).expect(200);
    expect(res.body.data).toEqual({ resolved: 2, outcome: 'actioned' });
    expect(await Report.countDocuments({ status: 'actioned' })).toBe(2);

    // In the listing's history, next to its moderation decisions.
    const history = (await mod.get(`/api/v1/admin/properties/${listing.id}/history`).expect(200)).body.data.entries;
    expect(history[0]).toMatchObject({ action: 'report.actioned', reason: note, metadata: { count: 2, reports: ['RP000001', 'RP000002'] } });

    // Both reporters hear back, without the internal note.
    const [n] = await notificationsOf('priya@example.com');
    expect(n.title).toBe('Update on your report');
    expect(n.body).toContain('RP000001');
    expect(n.body).toContain('took action');
    expect(n.body).not.toContain('copied from another site');
    expect(await notificationsOf('arun@example.com')).toHaveLength(1);
    await vi.waitFor(() => expect(outbox.filter((m) => m.subject === 'Update on your report')).toHaveLength(2));

    // Nothing is left to resolve; the case moves to the "actioned" list.
    const again = await mod.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'dismissed', note: 'Second try' }).expect(409);
    expect(again.body.error.code).toBe('NOTHING_TO_RESOLVE');
    const done = await mod.get(`${QUEUE}?status=actioned`).expect(200);
    expect(done.body.data.cases[0]).toMatchObject({ targetId: listing.id, count: 2 });
    expect(done.body.data.cases[0].resolvedAt).toBeTruthy();
  });

  it('a dismissal tells the reporter nothing broke the rules', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'wrong_details' }).expect(201);
    await mod.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'dismissed', note: 'Price matches the documents.' }).expect(200);
    const [n] = await notificationsOf('priya@example.com');
    expect(n.body).toContain('does not break');

    const detail = await mod.get(`${QUEUE}/property/${listing.id}`).expect(200);
    expect(detail.body.data.reports[0]).toMatchObject({
      status: 'dismissed',
      resolution: { note: 'Price matches the documents.', by: { name: 'Test moderator', role: 'moderator' } },
    });
  });

  it('two moderators resolving at once: one succeeds, and each reporter is told once', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);
    await (await secondBuyer()).post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);
    const mod2 = await staffAgent('super_admin');
    const resolve = (agent) => agent.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'actioned', note: 'Fake listing.' });

    const results = await Promise.all([resolve(mod), resolve(mod2)]);
    const resolvedCount = results.filter((r) => r.status === 200).reduce((sum, r) => sum + r.body.data.resolved, 0);
    expect(resolvedCount).toBe(2);
    expect(await Notification.countDocuments({ type: 'report.resolved' })).toBe(2);
  });

  it('needs an outcome and a note', async () => {
    await buyer.post(REPORTS).send({ propertyId: listing.id, reason: 'fraud' }).expect(201);
    const res = await mod.post(`${QUEUE}/property/${listing.id}/resolve`).send({ outcome: 'ignored', note: '' }).expect(400);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['note', 'outcome']);
  });
});
