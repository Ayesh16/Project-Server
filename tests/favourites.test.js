import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Favourite from '../src/models/Favourite.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent } from './helpers.js';

const fav = (id) => `/api/v1/properties/${id}/favourite`;
const MY_FAVOURITES = '/api/v1/users/me/favourites';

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

describe('favourites', () => {
  it('saving is idempotent: 201 the first time, 200 after that', async () => {
    await buyer.put(fav(listing.id)).expect(201);
    await buyer.put(fav(listing.id)).expect(200);
    expect(await Favourite.countDocuments()).toBe(1);
  });

  it('two saves at the same moment still store one favourite', async () => {
    const results = await Promise.all([buyer.put(fav(listing.id)), buyer.put(fav(listing.id))]);
    results.forEach((r) => expect(r.status).toBeLessThan(300));
    expect(await Favourite.countDocuments()).toBe(1);
  });

  it('lists saved properties newest first, as summaries', async () => {
    const second = await publishedListing(owner, mod, { title: 'Villa with garden in Vadavalli area' });
    await buyer.put(fav(listing.id)).expect(201);
    await buyer.put(fav(second.id)).expect(201);

    const res = await buyer.get(MY_FAVOURITES).expect(200);
    const props = res.body.data.favourites.map((f) => f.property);
    expect(props.map((p) => p.id)).toEqual([second.id, listing.id]);
    expect(props[1]).toMatchObject({ title: sampleListing.title, available: true, location: { city: 'Coimbatore' } });
    expect(props[1].thumbnailUrl).toMatch(/_thumb\.webp$/);
    expect(JSON.stringify(res.body)).not.toContain('Lake View Road'); // no private address
    expect(res.body.meta.total).toBe(2);

    const ids = await buyer.get(`${MY_FAVOURITES}/ids`).expect(200);
    expect(ids.body.data.propertyIds.sort()).toEqual([listing.id, second.id].sort());
  });

  it('removing is idempotent too', async () => {
    await buyer.put(fav(listing.id)).expect(201);
    await buyer.delete(fav(listing.id)).expect(204);
    await buyer.delete(fav(listing.id)).expect(204);
    expect((await buyer.get(`${MY_FAVOURITES}/ids`).expect(200)).body.data.propertyIds).toEqual([]);
  });

  it('a listing that is no longer live stays in the list, marked unavailable', async () => {
    await buyer.put(fav(listing.id)).expect(201);
    await owner.post(`/api/v1/properties/${listing.id}/mark-sold`).expect(200);

    const res = await buyer.get(MY_FAVOURITES).expect(200);
    expect(res.body.data.favourites[0].property).toMatchObject({ id: listing.id, available: false });
    await buyer.put(fav(listing.id)).expect(404); // but it can't be saved again
  });

  it('only live listings can be saved', async () => {
    const draft = await owner.post('/api/v1/properties').send(sampleListing).expect(201);
    await buyer.put(fav(draft.body.data.property.id)).expect(404);
    await buyer.put(fav(new mongoose.Types.ObjectId())).expect(404);
  });

  it('favourites are private to each buyer', async () => {
    await buyer.put(fav(listing.id)).expect(201);
    const other = await registeredAgent({ email: 'arun@example.com', name: 'Arun Kumar' });
    expect((await other.get(MY_FAVOURITES).expect(200)).body.data.favourites).toEqual([]);
  });

  it('needs a buyer account', async () => {
    await request(app).put(fav(listing.id)).expect(401);
    await owner.put(fav(listing.id)).expect(403);
    await owner.get(MY_FAVOURITES).expect(403);
  });

  it('a buyer can save at most 200 properties', async () => {
    const me = await buyer.get('/api/v1/auth/me').expect(200);
    const user = me.body.data.user.id;
    await Favourite.insertMany(Array.from({ length: 200 }, () => ({ user, property: new mongoose.Types.ObjectId() })));

    const res = await buyer.put(fav(listing.id)).expect(400);
    expect(res.body.error.code).toBe('FAVOURITES_LIMIT');
  });
});
