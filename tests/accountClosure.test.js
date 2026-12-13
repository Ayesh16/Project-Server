import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Property from '../src/models/Property.js';
import Enquiry from '../src/models/Enquiry.js';
import Favourite from '../src/models/Favourite.js';
import Notification from '../src/models/Notification.js';
import AuditLog from '../src/models/AuditLog.js';
import { outbox } from '../src/services/email.service.js';
import { UPLOAD_ROOT } from '../src/services/storage.service.js';
import { notify } from '../src/services/notification.service.js';
import { closeAccount, finishPendingClosures } from '../src/services/accountClosure.service.js';
import { REMOVED_MESSAGE } from '../src/config/account.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent, uploadImages, validBuyer } from './helpers.js';

const CLOSE = '/api/v1/users/me/close';
const SUMMARY = '/api/v1/users/me/closure';
const yes = { password: validBuyer.password, confirm: true };

// An owner with one live listing; a buyer who saved it and sent an enquiry.
let owner;
let mod;
let buyer;
let listing;
beforeEach(async () => {
  owner = await ownerAgent();
  mod = await staffAgent('moderator');
  listing = await publishedListing(owner, mod);
  buyer = await registeredAgent({ phone: '9876543210' });
  await buyer.put(`/api/v1/properties/${listing.id}/favourite`).expect(201);
  await buyer
    .post('/api/v1/enquiries')
    .send({ propertyId: listing.id, message: 'Please call me on 9876543210 about this flat.', shareContact: true })
    .expect(201);
  outbox.length = 0; // only count emails sent by the test itself
});

const fileOf = (key) => path.join(UPLOAD_ROOT, key);

describe('a buyer closes their account', () => {
  it('shows what will be affected before confirming', async () => {
    const res = await buyer.get(SUMMARY).expect(200);
    expect(res.body.data.summary).toEqual({
      listings: 0,
      drafts: 0,
      openEnquiriesSent: 1,
      openEnquiriesReceived: 0,
      favourites: 1,
    });
  });

  it('needs the password and a deliberate confirmation', async () => {
    let res = await buyer.post(CLOSE).send({ password: 'not-my-password', confirm: true }).expect(400);
    expect(res.body.error.code).toBe('WRONG_PASSWORD');
    expect(res.body.error.details[0].field).toBe('password');

    res = await buyer.post(CLOSE).send({ password: validBuyer.password }).expect(400);
    expect(res.body.error.details[0].field).toBe('confirm');

    res = await buyer.post(CLOSE).send({ ...yes, reason: 'because' }).expect(400);
    expect(res.body.error.details[0].field).toBe('reason');

    await buyer.get('/api/v1/users/me').expect(200); // still open
  });

  it('closes the account: logged out everywhere, details erased, related records cleaned up', async () => {
    const before = await User.findOne({ email: validBuyer.email });
    const res = await buyer.post(CLOSE).send({ ...yes, reason: 'found_property' }).expect(200);
    expect(res.headers['set-cookie'][0]).toMatch(/^eh_token=;/); // this browser's cookie cleared

    // Every session stops working, and the old password no longer logs in.
    await buyer.get('/api/v1/users/me').expect(401);
    await request(app).post('/api/v1/auth/login').send({ email: validBuyer.email, password: validBuyer.password }).expect(401);

    const after = await User.findById(before._id).select('+passwordHash +passwordReset').lean();
    expect(after).toMatchObject({ status: 'closed', name: 'Closed account', email: `closed-${before._id}@closed.invalid` });
    expect(after.phone).toBeUndefined();
    expect(after.lastLoginAt).toBeUndefined();
    expect(after.passwordHash).not.toBe(before.passwordHash);
    expect(after.closure).toMatchObject({ reason: 'found_property' });
    expect(after.closure.dataErasedAt).toBeInstanceOf(Date);
    expect(after.consents).toHaveLength(3); // proof of what was agreed to is kept

    expect(await Favourite.countDocuments({ user: before._id })).toBe(0);
    expect(await Notification.countDocuments({ user: before._id })).toBe(0);

    // The lister keeps that an enquiry came in, but not who sent it or what it said.
    const enquiry = await Enquiry.findOne({ buyer: before._id }).lean();
    expect(enquiry.status).toBe('closed');
    expect(enquiry.message).toBe(REMOVED_MESSAGE);
    expect(enquiry.contact).toEqual({ name: 'Closed account' });

    // One goodbye email, to the real address, then nothing more.
    await vi.waitFor(() => expect(outbox).toHaveLength(1));
    expect(outbox[0]).toMatchObject({ to: validBuyer.email, subject: 'Your EstateHub account is closed' });
    expect(outbox[0].text).toContain('Hello Priya Raman');

    // The audit entry records the closure without the person's details.
    const entry = await AuditLog.findOne({ action: 'user.close' }).lean();
    expect(entry).toMatchObject({ actorRole: 'buyer', targetType: 'User', metadata: { reason: 'found_property' } });
    expect(JSON.stringify(entry)).not.toContain(validBuyer.email);
  });

  it('the person can sign up again with the same email', async () => {
    await buyer.post(CLOSE).send(yes).expect(200);
    const again = await registeredAgent();
    const res = await again.get('/api/v1/users/me').expect(200);
    expect(res.body.data.user).toMatchObject({ email: validBuyer.email, status: 'active' });
    expect(await User.countDocuments()).toBe(4); // owner, moderator, the closed shell and the new account
  });

  it('two close requests at the same moment close it once', async () => {
    const results = await Promise.all([buyer.post(CLOSE).send(yes), buyer.post(CLOSE).send(yes)]);
    const codes = results.map((r) => r.status).sort();
    expect(codes[0]).toBe(200);
    expect([401, 409]).toContain(codes[1]);
    expect(await AuditLog.countDocuments({ action: 'user.close' })).toBe(1);
    await vi.waitFor(() => expect(outbox).toHaveLength(1));
  });

  it('a closed account receives no notifications at all', async () => {
    const user = await User.findOne({ email: validBuyer.email });
    await buyer.post(CLOSE).send(yes).expect(200);
    await notify(user._id, { type: 'report.resolved', title: 'Hello', body: 'Anyone there?' });
    expect(await Notification.countDocuments({ user: user._id })).toBe(0);
    expect(outbox).toHaveLength(1); // just the goodbye email
  });

  it("can no longer be reported through the enquiry, since there's nothing left to act on", async () => {
    const enquiry = await Enquiry.findOne();
    await buyer.post(CLOSE).send(yes).expect(200);
    const res = await owner.post('/api/v1/reports').send({ enquiryId: enquiry.id, reason: 'spam' }).expect(409);
    expect(res.body.error.code).toBe('ACCOUNT_CLOSED');
  });
});

describe('an owner closes their account', () => {
  it('withdraws listings, deletes drafts and photos, closes enquiries they received', async () => {
    const draft = (await owner.post('/api/v1/properties').send(sampleListing).expect(201)).body.data.property;
    await uploadImages(owner, draft.id).expect(201);
    const live = await Property.findById(listing.id);
    const draftDoc = await Property.findById(draft.id);
    const files = [...live.images, ...draftDoc.images].flatMap((img) => [img.key, img.thumbnailKey]);
    expect(files.every((key) => fs.existsSync(fileOf(key)))).toBe(true);

    expect((await owner.get(SUMMARY).expect(200)).body.data.summary).toMatchObject({
      listings: 1,
      drafts: 1,
      openEnquiriesReceived: 1,
    });

    await owner.post(CLOSE).send({ password: validBuyer.password, confirm: true, reason: 'sold_property' }).expect(200);

    const after = await Property.findById(listing.id).lean();
    expect(after.status).toBe('withdrawn');
    expect(after.images).toEqual([]);
    expect(after.location.addressLine).toBeUndefined();
    expect(after.location.city).toBe('Coimbatore'); // non-personal details stay for the record
    expect(await Property.exists({ _id: draft.id })).toBeNull();
    expect(files.some((key) => fs.existsSync(fileOf(key)))).toBe(false);

    // Buyers can no longer open it; the buyer's enquiry shows as closed.
    await request(app).get(`/api/v1/properties/${listing.id}`).expect(404);
    expect((await Enquiry.findOne()).status).toBe('closed');

    // The listing's history in the admin app says why it disappeared.
    const entry = await AuditLog.findOne({ action: 'property.withdraw' }).lean();
    expect(entry).toMatchObject({
      actorRole: 'owner',
      reason: 'The lister closed their account.',
      metadata: { fromStatus: 'approved', toStatus: 'withdrawn' },
    });

    // A moderator can't act on a withdrawn listing any more.
    await mod.post(`/api/v1/admin/properties/${listing.id}/decision`).send({ action: 'remove', reason: 'Test removal' }).expect(409);
  });
});

describe('who may close', () => {
  it('staff accounts are closed by a super admin, not by themselves', async () => {
    await mod.get(SUMMARY).expect(403);
    await mod.post(CLOSE).send({ password: 'staff-password-1', confirm: true }).expect(403);
    const admin = await staffAgent('super_admin');
    await admin.post(CLOSE).send({ password: 'staff-password-1', confirm: true }).expect(403);
  });

  it('needs to be logged in', async () => {
    await request(app).post(CLOSE).send(yes).expect(401);
  });
});

describe('an interrupted closure is finished later', () => {
  it('finishPendingClosures erases what was left, once, and only after the waiting time', async () => {
    const user = await User.findOne({ email: validBuyer.email });
    await closeAccount(user, {}); // step 1 only, as if the server stopped right after it

    expect(await finishPendingClosures()).toEqual({ finished: 0 }); // too recent: may still be in progress
    expect(await Favourite.countDocuments({ user: user._id })).toBe(1);

    const later = new Date(Date.now() + 6 * 60 * 1000);
    expect(await finishPendingClosures({ now: later })).toEqual({ finished: 1 });
    expect(await Favourite.countDocuments({ user: user._id })).toBe(0);
    expect((await Enquiry.findOne()).message).toBe(REMOVED_MESSAGE);

    expect(await finishPendingClosures({ now: later })).toEqual({ finished: 0 }); // nothing left
  });
});
