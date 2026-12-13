import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Notification from '../src/models/Notification.js';
import Property from '../src/models/Property.js';
import User from '../src/models/User.js';
import { outbox } from '../src/services/email.service.js';
import { expireListings, runExpiryJob, sendExpiryReminders } from '../src/services/expiryJob.js';
import { istDate } from '../src/validators/enquiry.validators.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent, uploadImages } from './helpers.js';

const N = '/api/v1/notifications';
const DAY = 24 * 60 * 60 * 1000;
const OWNER_EMAIL = 'owner1@example.com';

const setExpiry = (id, daysFromNow) => Property.updateOne({ _id: id }, { expiresAt: new Date(Date.now() + daysFromNow * DAY) });
const notificationsOf = async (email) => {
  const user = await User.findOne({ email });
  return Notification.find({ user: user._id }).sort({ createdAt: 1, _id: 1 });
};
// Emails go out in the background, after the response: wait for them.
const waitForEmails = (count) => vi.waitFor(() => expect(outbox.length).toBe(count));
const pause = (ms = 50) => new Promise((r) => setTimeout(r, ms));

// A submitted (not yet decided) listing.
async function submittedListing(owner) {
  const created = await owner.post('/api/v1/properties').send(sampleListing).expect(201);
  const id = created.body.data.property.id;
  await uploadImages(owner, id).expect(201);
  await owner.post(`/api/v1/properties/${id}/submit`).expect(200);
  return id;
}

describe('moderation notifications (FR-065)', () => {
  it('tells the owner their listing is live, in-app and by email', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const listing = await publishedListing(owner, mod);

    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n).toMatchObject({ type: 'listing.approved', title: 'Your listing is live', link: `/portal/listings/${listing.id}` });
    expect(n.body).toContain(listing.reference);

    await waitForEmails(1);
    expect(outbox[0]).toMatchObject({ to: OWNER_EMAIL, subject: 'Your listing is live' });
    expect(outbox[0].text).toContain(`http://localhost:5173/portal/listings/${listing.id}`);
    expect(outbox[0].text).toContain('Turn them off in your profile');
  });

  it('includes the moderator reason for a rejection or change request', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const id = await submittedListing(owner);
    await mod
      .post(`/api/v1/admin/properties/${id}/decision`)
      .send({ action: 'request_changes', reason: 'Please add a photo of the kitchen.' })
      .expect(200);

    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n.type).toBe('listing.changes_requested');
    expect(n.body).toContain('Please add a photo of the kitchen.');
  });

  it('says nothing when a moderator merely starts reviewing', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const id = await submittedListing(owner);
    await mod.post(`/api/v1/admin/properties/${id}/decision`).send({ action: 'start_review' }).expect(200);
    expect(await notificationsOf(OWNER_EMAIL)).toHaveLength(0);
  });

  it('escapes user text in the HTML email', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    await User.updateOne({ email: OWNER_EMAIL }, { name: '<b>Bold</b>' });
    await publishedListing(owner, mod);
    await waitForEmails(1);
    expect(outbox[0].html).toContain('&lt;b&gt;Bold&lt;/b&gt;');
    expect(outbox[0].html).not.toContain('<b>Bold</b>');
  });
});

describe('enquiry notifications (FR-072)', () => {
  it('tells the lister about a new enquiry, and nobody else', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const listing = await publishedListing(owner, mod);
    await Notification.deleteMany({}); // forget the "approved" one
    const buyer = await registeredAgent();

    await buyer
      .post('/api/v1/enquiries')
      .send({ propertyId: listing.id, message: 'Is parking included?', shareContact: true })
      .expect(201);

    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n).toMatchObject({ type: 'enquiry.received', title: `New enquiry for ${listing.reference}`, link: '/portal/enquiries' });
    expect(n.body).toContain('Priya Raman');
    expect(n.body).toContain('Is parking included?');
    expect(await notificationsOf('priya@example.com')).toHaveLength(0);
  });

  it('calls a visit request a visit request, with the preferred date', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const listing = await publishedListing(owner, mod);
    await Notification.deleteMany({});
    const buyer = await registeredAgent();
    const preferredDate = istDate(3);

    await buyer
      .post('/api/v1/enquiries')
      .send({
        propertyId: listing.id,
        type: 'visit_request',
        message: 'Can I see the flat this weekend?',
        visit: { preferredDate, timeSlot: 'morning' },
        shareContact: true,
      })
      .expect(201);

    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n.title).toBe(`New visit request for ${listing.reference}`);
    expect(n.body).toContain(`Preferred visit: ${preferredDate}, morning.`);
  });
});

describe('email preference', () => {
  it('keeps in-app notifications but sends no email when turned off', async () => {
    const owner = await ownerAgent();
    const res = await owner.patch('/api/v1/users/me').send({ emailNotifications: false }).expect(200);
    expect(res.body.data.user.emailNotifications).toBe(false);

    const mod = await staffAgent('moderator');
    await publishedListing(owner, mod);
    expect(await notificationsOf(OWNER_EMAIL)).toHaveLength(1);
    await pause();
    expect(outbox).toHaveLength(0);
  });

  it('is on for new accounts', async () => {
    const agent = await registeredAgent();
    const res = await agent.get('/api/v1/auth/me').expect(200);
    expect(res.body.data.user.emailNotifications).toBe(true);
  });
});

describe('expiry notifications', () => {
  async function liveListing() {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const listing = await publishedListing(owner, mod);
    await Notification.deleteMany({});
    return { owner, mod, id: listing.id };
  }

  it('warns once when a listing enters its last 7 days', async () => {
    const { id } = await liveListing();
    await setExpiry(id, 5);

    expect(await sendExpiryReminders()).toEqual({ reminded: 1 });
    expect(await sendExpiryReminders()).toEqual({ reminded: 0 }); // not twice

    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n).toMatchObject({ type: 'listing.expiring', title: 'Your listing expires in 5 days', link: '/portal' });
  });

  it('does not warn about listings with more time left', async () => {
    const { id } = await liveListing();
    await setExpiry(id, 20);
    expect(await sendExpiryReminders()).toEqual({ reminded: 0 });
  });

  it('warns again for the new date after a renewal', async () => {
    const { owner, id } = await liveListing();
    await setExpiry(id, 3);
    await sendExpiryReminders();
    await owner.post(`/api/v1/properties/${id}/renew`).expect(200); // now 93 days left
    expect(await sendExpiryReminders()).toEqual({ reminded: 0 });

    await setExpiry(id, 2); // ...time passes
    expect(await sendExpiryReminders()).toEqual({ reminded: 1 });
  });

  it('sends one reminder even when two runs overlap', async () => {
    const { id } = await liveListing();
    await setExpiry(id, 4);
    const [a, b] = await Promise.all([sendExpiryReminders(), sendExpiryReminders()]);
    expect(a.reminded + b.reminded).toBe(1);
    expect(await notificationsOf(OWNER_EMAIL)).toHaveLength(1);
  });

  it('skips listings a moderator paused', async () => {
    const { mod, id } = await liveListing();
    await mod.post(`/api/v1/admin/properties/${id}/decision`).send({ action: 'pause', reason: 'Checking documents' }).expect(200);
    await Notification.deleteMany({});
    await setExpiry(id, 3);
    expect(await sendExpiryReminders()).toEqual({ reminded: 0 });
  });

  it('tells the owner when the listing has expired', async () => {
    const { id } = await liveListing();
    await setExpiry(id, -1);
    await expireListings();
    const [n] = await notificationsOf(OWNER_EMAIL);
    expect(n).toMatchObject({ type: 'listing.expired', title: 'Your listing has expired' });
  });

  it('runExpiryJob does both', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const a = await publishedListing(owner, mod);
    const b = await publishedListing(owner, mod, { title: 'Second listing with a long enough title' });
    await setExpiry(a.id, -1);
    await setExpiry(b.id, 6);
    expect(await runExpiryJob()).toEqual({ expired: 1, skipped: 0, reminded: 1 });
  });
});

describe('notifications API', () => {
  // An owner with three notifications: approved, then two enquiries.
  async function ownerWithNotifications() {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const listing = await publishedListing(owner, mod);
    for (const n of [1, 2]) {
      const buyer = await registeredAgent({ email: `buyer${n}@example.com` });
      await buyer.post('/api/v1/enquiries').send({ propertyId: listing.id, message: `Question ${n}`, shareContact: true }).expect(201);
    }
    return owner;
  }

  it('lists my notifications newest first, with the unread count', async () => {
    const owner = await ownerWithNotifications();
    const res = await owner.get(N).expect(200);
    expect(res.body.data.notifications.map((n) => n.type)).toEqual(['enquiry.received', 'enquiry.received', 'listing.approved']);
    expect(res.body.meta).toMatchObject({ total: 3, unreadCount: 3, page: 1 });
    expect(res.body.data.notifications[0].user).toBeUndefined();

    const count = await owner.get(`${N}/unread-count`).expect(200);
    expect(count.body.data.count).toBe(3);
  });

  it('marks one as read, keeping the first read time', async () => {
    const owner = await ownerWithNotifications();
    const [first] = (await owner.get(N)).body.data.notifications;

    const r1 = await owner.post(`${N}/${first.id}/read`).expect(200);
    expect(r1.body.data.notification.readAt).toBeTruthy();
    await pause(20);
    const r2 = await owner.post(`${N}/${first.id}/read`).expect(200);
    expect(r2.body.data.notification.readAt).toBe(r1.body.data.notification.readAt);

    const unread = await owner.get(`${N}?unread=true`).expect(200);
    expect(unread.body.data.notifications).toHaveLength(2);
    expect(unread.body.meta.unreadCount).toBe(2);
  });

  it('marks all as read', async () => {
    const owner = await ownerWithNotifications();
    const res = await owner.post(`${N}/read-all`).expect(200);
    expect(res.body.data.updated).toBe(3);
    expect((await owner.get(`${N}/unread-count`)).body.data.count).toBe(0);
  });

  it("never shows or changes someone else's notifications", async () => {
    const owner = await ownerWithNotifications();
    const [first] = (await owner.get(N)).body.data.notifications;
    const stranger = await registeredAgent({ email: 'stranger@example.com' });

    expect((await stranger.get(N).expect(200)).body.data.notifications).toHaveLength(0);
    await stranger.post(`${N}/${first.id}/read`).expect(404);
    await stranger.post(`${N}/read-all`).expect(200);
    expect((await owner.get(`${N}/unread-count`)).body.data.count).toBe(3);
  });

  it('needs a login', async () => {
    await request(app).get(N).expect(401);
  });
});
