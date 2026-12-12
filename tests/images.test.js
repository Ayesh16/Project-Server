import { describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import app from '../src/app.js';
import { UPLOAD_ROOT } from '../src/services/storage.service.js';
import { makeImage, registeredAgent, staffAgent, uploadImages } from './helpers.js';

// Fictional listing (BRD section 14 prototype sample).
const listing = {
  title: 'Independent house with garden in Vadavalli',
  description: 'Two-storey independent house with a small garden, borewell and covered car parking.',
  category: 'independent_house',
  price: 9500000,
  location: { addressLine: '4, Temple Street', locality: 'Vadavalli', city: 'Coimbatore', pincode: '641041' },
  specs: { bedrooms: 3, bathrooms: 3, builtUpArea: 1800, plotArea: 2400 },
};

const owner = (n = 1) => registeredAgent({ email: `owner${n}@example.com`, name: `Owner ${n}`, role: 'owner' });
const url = (id) => `/api/v1/properties/${id}/images`;

async function createDraft(agent) {
  const res = await agent.post('/api/v1/properties').send(listing).expect(201);
  return res.body.data.property;
}

// Turns a public image URL back into the file path on disk.
const fileFor = (imageUrl) => path.join(UPLOAD_ROOT, new URL(imageUrl).pathname.replace('/uploads/', ''));
const folderOf = (propertyId) => path.join(UPLOAD_ROOT, 'properties', propertyId);

async function approve(agent, mod, id) {
  await agent.post(`/api/v1/properties/${id}/submit`).expect(200);
  await mod.post(`/api/v1/admin/properties/${id}/decision`).send({ action: 'approve' }).expect(200);
}

describe('uploading images', () => {
  it('stores a WebP image and a thumbnail, and returns their URLs', async () => {
    const agent = await owner();
    const p = await createDraft(agent);

    const res = await uploadImages(agent, p.id, 2).expect(201);
    const images = res.body.data.property.images;
    expect(images).toHaveLength(2);
    expect(images.map((i) => i.order)).toEqual([0, 1]);

    const [first] = images;
    expect(first).toMatchObject({ width: 800, height: 600 });
    expect(first.url).toMatch(new RegExp(`^http://api\\.test/uploads/properties/${p.id}/[\\w-]+\\.webp$`));
    expect(first.thumbnailUrl).toMatch(/_thumb\.webp$/);
    expect(first).not.toHaveProperty('key'); // storage keys stay internal

    expect(fs.existsSync(fileFor(first.url))).toBe(true);
    const thumb = await sharp(fileFor(first.thumbnailUrl)).metadata();
    expect(thumb).toMatchObject({ format: 'webp', width: 480 });
  });

  it('serves the files so the frontends (other origins) can show them', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await uploadImages(agent, p.id).expect(201);

    const served = await request(app).get(new URL(res.body.data.property.images[0].url).pathname).expect(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(served.headers['cache-control']).toContain('immutable');
  });

  it('shrinks large photos and strips their metadata (e.g. GPS location)', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const big = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: '#888' } })
      .jpeg()
      .withExif({ IFD0: { Copyright: 'Owner home photo' } })
      .toBuffer();
    expect((await sharp(big).metadata()).exif).toBeDefined(); // the original has EXIF

    const res = await agent.post(url(p.id)).attach('images', big, { filename: 'big.jpg', contentType: 'image/jpeg' }).expect(201);
    const [img] = res.body.data.property.images;
    expect(img).toMatchObject({ width: 1600, height: 1200 });

    const stored = await sharp(fileFor(img.url)).metadata();
    expect(stored.exif).toBeUndefined();
  });

  it('accepts PNG and WebP too', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    await agent
      .post(url(p.id))
      .attach('images', await makeImage(800, 600, 'png'), { filename: 'a.png', contentType: 'image/png' })
      .attach('images', await makeImage(800, 600, 'webp'), { filename: 'b.webp', contentType: 'image/webp' })
      .expect(201);
  });
});

describe('rejecting bad uploads', () => {
  const errorCode = (res) => res.body.error.code;

  it('a file that only claims to be an image', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent
      .post(url(p.id))
      .attach('images', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.jpg', contentType: 'image/jpeg' })
      .expect(400);
    expect(errorCode(res)).toBe('INVALID_IMAGE');
  });

  it('a file type that is not allowed', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent
      .post(url(p.id))
      .attach('images', Buffer.from('%PDF-1.7'), { filename: 'deed.pdf', contentType: 'application/pdf' })
      .expect(400);
    expect(errorCode(res)).toBe('UNSUPPORTED_FILE_TYPE');
  });

  it('an image below the minimum size', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent
      .post(url(p.id))
      .attach('images', await makeImage(300, 200), { filename: 'tiny.jpg', contentType: 'image/jpeg' })
      .expect(400);
    expect(errorCode(res)).toBe('IMAGE_TOO_SMALL');
  });

  it('a file over 5 MB', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent
      .post(url(p.id))
      .attach('images', Buffer.alloc(6 * 1024 * 1024), { filename: 'huge.jpg', contentType: 'image/jpeg' })
      .expect(400);
    expect(errorCode(res)).toBe('FILE_TOO_LARGE');
  });

  it('more than 10 files in one request', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await uploadImages(agent, p.id, 11).expect(400);
    expect(errorCode(res)).toBe('TOO_MANY_FILES');
  });

  it('a request with no files', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const res = await agent.post(url(p.id)).expect(400);
    expect(errorCode(res)).toBe('NO_FILES');
  });

  it('more than 20 images on one listing', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    await uploadImages(agent, p.id, 10).expect(201);
    await uploadImages(agent, p.id, 10).expect(201);
    const res = await uploadImages(agent, p.id, 1).expect(400);
    expect(errorCode(res)).toBe('TOO_MANY_IMAGES');
  });

  it('one bad file refuses the whole upload and writes nothing', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    await agent
      .post(url(p.id))
      .attach('images', await makeImage(), { filename: 'good.jpg', contentType: 'image/jpeg' })
      .attach('images', Buffer.from('garbage'), { filename: 'bad.jpg', contentType: 'image/jpeg' })
      .expect(400);

    const mine = await agent.get(`/api/v1/properties/${p.id}`).expect(200);
    expect(mine.body.data.property.images).toEqual([]);
    expect(fs.existsSync(folderOf(p.id))).toBe(false);
  });

  it("someone else's listing gives 404 and stores nothing", async () => {
    const a = await owner(1);
    const b = await owner(2);
    const p = await createDraft(a);
    await uploadImages(b, p.id).expect(404);
    expect(fs.existsSync(folderOf(p.id))).toBe(false);
  });

  it('buyers cannot upload', async () => {
    const a = await owner();
    const buyer = await registeredAgent();
    const p = await createDraft(a);
    await uploadImages(buyer, p.id).expect(403);
  });
});

describe('managing images', () => {
  it('reorders images; the first one becomes the cover', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const up = await uploadImages(agent, p.id, 3).expect(201);
    const ids = up.body.data.property.images.map((i) => i.id);

    const reversed = [...ids].reverse();
    const res = await agent.put(`${url(p.id)}/order`).send({ imageIds: reversed }).expect(200);
    expect(res.body.data.property.images.map((i) => i.id)).toEqual(reversed);
  });

  it('refuses an order that does not list every image exactly once', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const up = await uploadImages(agent, p.id, 2).expect(201);
    const [a, b] = up.body.data.property.images.map((i) => i.id);

    expect((await agent.put(`${url(p.id)}/order`).send({ imageIds: [a] }).expect(400)).body.error.code).toBe('INVALID_ORDER');
    await agent.put(`${url(p.id)}/order`).send({ imageIds: [a, a] }).expect(400);
    await agent.put(`${url(p.id)}/order`).send({ imageIds: [b, 'not-an-id'] }).expect(400);
  });

  it('deletes an image and its files, and renumbers the rest', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    const up = await uploadImages(agent, p.id, 3).expect(201);
    const [first, second, third] = up.body.data.property.images;

    const res = await agent.delete(`${url(p.id)}/${first.id}`).expect(200);
    const left = res.body.data.property.images;
    expect(left.map((i) => [i.id, i.order])).toEqual([[second.id, 0], [third.id, 1]]);
    expect(fs.existsSync(fileFor(first.url))).toBe(false);
    expect(fs.existsSync(fileFor(first.thumbnailUrl))).toBe(false);
    expect(fs.existsSync(fileFor(second.url))).toBe(true);

    await agent.delete(`${url(p.id)}/${first.id}`).expect(404); // already gone
  });

  it('deleting a draft deletes its image files', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    await uploadImages(agent, p.id, 2).expect(201);
    expect(fs.existsSync(folderOf(p.id))).toBe(true);

    await agent.delete(`/api/v1/properties/${p.id}`).expect(204);
    expect(fs.readdirSync(folderOf(p.id))).toEqual([]);
  });

  it('images cannot change while a listing waits for moderation', async () => {
    const agent = await owner();
    const p = await createDraft(agent);
    await uploadImages(agent, p.id).expect(201);
    await agent.post(`/api/v1/properties/${p.id}/submit`).expect(200);

    const res = await uploadImages(agent, p.id).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATUS');
  });
});

describe('images on a live listing', () => {
  it('adding a photo sends the listing back to moderation', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    await uploadImages(agent, p.id).expect(201);
    await approve(agent, mod, p.id);

    const res = await uploadImages(agent, p.id).expect(201);
    expect(res.body.data.property.status).toBe('submitted');
    await request(app).get(`/api/v1/properties/${p.id}`).expect(404); // hidden until re-approved
  });

  it('reordering or deleting reviewed photos keeps it live, but the last photo stays', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    const up = await uploadImages(agent, p.id, 2).expect(201);
    const [a, b] = up.body.data.property.images.map((i) => i.id);
    await approve(agent, mod, p.id);

    const reordered = await agent.put(`${url(p.id)}/order`).send({ imageIds: [b, a] }).expect(200);
    expect(reordered.body.data.property.status).toBe('approved');

    const deleted = await agent.delete(`${url(p.id)}/${a}`).expect(200);
    expect(deleted.body.data.property.status).toBe('approved');

    const last = await agent.delete(`${url(p.id)}/${b}`).expect(409);
    expect(last.body.error.code).toBe('LAST_IMAGE');
  });

  it('the public sees image URLs but not internal storage keys', async () => {
    const agent = await owner();
    const mod = await staffAgent('moderator');
    const p = await createDraft(agent);
    await uploadImages(agent, p.id).expect(201);
    await approve(agent, mod, p.id);

    const res = await request(app).get(`/api/v1/properties/${p.id}`).expect(200);
    const [img] = res.body.data.property.images;
    expect(Object.keys(img).sort()).toEqual(['height', 'id', 'order', 'thumbnailUrl', 'url', 'width']);

    const search = await request(app).get('/api/v1/properties').expect(200);
    expect(search.body.data.properties[0].images[0].thumbnailUrl).toBe(img.thumbnailUrl);
  });
});
