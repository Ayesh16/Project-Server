// Creates a staff account (moderator, support, ops_admin or super_admin).
// Staff cannot sign up through the website, so the first admin is made here.
//
//   npm run create-admin -- --email admin@example.com --name "Site Admin" --password "S3cure-pass" --role super_admin
//
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { STAFF_ROLES } from '../src/config/roles.js';
import User from '../src/models/User.js';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    password: { type: 'string' },
    role: { type: 'string', default: 'super_admin' },
  },
});

const { email, name, password, role } = values;

if (!email || !name || !password) {
  console.error('Usage: npm run create-admin -- --email <email> --name "<name>" --password "<password>" [--role super_admin]');
  process.exit(1);
}
if (!STAFF_ROLES.includes(role)) {
  console.error(`--role must be one of: ${STAFF_ROLES.join(', ')}`);
  process.exit(1);
}
if (password.length < 12) {
  console.error('Admin passwords must be at least 12 characters.');
  process.exit(1);
}

try {
  await connectDB();
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    console.error(`A user with email ${email} already exists (role: ${existing.role}).`);
    process.exitCode = 1;
  } else {
    const user = new User({ email, name, role });
    await user.setPassword(password);
    await user.save();
    console.log(`Created ${role} account for ${user.email} (id ${user.id}).`);
  }
} catch (err) {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
