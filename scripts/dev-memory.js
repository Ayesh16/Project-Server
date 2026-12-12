// Runs the API with a throw-away in-memory MongoDB and fictional sample data,
// so the frontends can be developed without installing MongoDB.
//
//   npm run dev:memory
//
// Everything (data and uploaded images) is lost when you stop it.
import fs from 'node:fs/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';

console.log('Starting in-memory MongoDB (the first run downloads it, ~1 min)...');
const mongo = await MongoMemoryServer.create();

// Set BEFORE the app is imported: src/config/env.js reads these at import time
// (and dotenv never overrides variables that are already set).
process.env.MONGODB_URI = mongo.getUri('estatehub');
process.env.UPLOAD_DIR = '.dev-memory/uploads';
await fs.rm(process.env.UPLOAD_DIR, { recursive: true, force: true });

// Dynamic import() runs these modules now, after the variables are set.
// A static import at the top would run before any line of this file.
const { connectDB } = await import('../src/config/db.js');
await connectDB();
const { seedSampleData, SAMPLE_ACCOUNTS } = await import('./seed.js');
await seedSampleData();
await import('../src/server.js'); // starts listening (its connectDB() call reuses this connection)

console.log('\nSample accounts (fictional, local only):');
for (const a of SAMPLE_ACCOUNTS) console.log(`  ${a.role.padEnd(10)} ${a.email.padEnd(24)} ${a.password}`);

async function shutdown() {
  await mongo.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
