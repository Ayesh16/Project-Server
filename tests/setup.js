import { afterAll, afterEach, beforeAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import { UPLOAD_ROOT } from '../src/services/storage.service.js';
import { outbox } from '../src/services/email.service.js';

// Tests run against a real MongoDB that lives only in memory: started before
// the tests, wiped between them, thrown away after. Your dev data is never touched.
let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await mongoose.connection.syncIndexes(); // make sure the unique email index exists
});

afterEach(async () => {
  outbox.length = 0; // emails "sent" by the last test
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
  await fs.rm(UPLOAD_ROOT, { recursive: true, force: true }); // images written by the tests
});
