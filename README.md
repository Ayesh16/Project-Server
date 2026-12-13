# EstateHub – Server (API)

Node.js + Express + MongoDB (Mongoose) REST API for EstateHub. Prefix: `/api/v1`.

```
src/
  config/       env, db, logger, roles & permissions
  controllers/  request handlers
  middleware/   auth, RBAC, validation, rate limiting, errors, uploads
  models/       Mongoose schemas
  routes/       versioned REST routes
  services/     storage, notifications, audit log, business rules
  validators/   request schemas
  utils/        helpers
  app.js        Express app
  server.js     entry point
scripts/        seed scripts
tests/          API tests
docs/           BRD/PRD, API spec, data model, test plan
```

## Getting started

Requires Node.js 20+ and MongoDB (local install or MongoDB Atlas).

```bash
npm install
cp .env.example .env     # then edit values (JWT_SECRET, MONGODB_URI)
npm run dev              # restarts on file changes
```

**No MongoDB installed?** `npm run dev:memory` starts the API with a throw-away in-memory
database filled with fictional sample listings and accounts (printed on start). Everything is
lost when you stop it. Useful for working on the frontends. The sample data includes staff
accounts (a moderator and an operations admin) and two listings waiting in the moderation
queue, so the admin portal has something to work on.

API runs on http://localhost:4000. Check it with `GET /api/v1/health`, which reports
`{ status: "ok", db: "connected" | "disconnected" }`. The server starts even when MongoDB is down.

| Script | Purpose |
|---|---|
| `npm run dev` | Start with auto-reload (`node --watch`) |
| `npm run dev:memory` | Start with an in-memory MongoDB and sample data (`scripts/dev-memory.js`, `scripts/seed.js`) |
| `npm start` | Start for production |
| `npm test` | Run the API tests (uses a throwaway in-memory MongoDB, no install needed) |
| `npm run create-admin -- --email a@b.com --name "Admin" --password "<12+ chars>"` | Create the first staff account (`--role` defaults to `super_admin`) |
| `npm run expire-listings` | Expire listings whose 90 days have ended, finish interrupted account closures, then exit (`scripts/expire-listings.js`) |

**Listing expiry.** Listings stay live for 90 days. The API marks overdue ones `expired`
by itself every hour (`EXPIRY_JOB_INTERVAL_MINUTES`, default 60). When running several API
servers, set it to `0` and have the hosting platform's scheduler run `npm run expire-listings`
instead. Running it twice, or on two servers at once, is harmless. The same job warns owners
once when a listing has 7 days left, and tells them when it has expired.

**Notifications.** `src/services/notification.service.js` stores each notification for the
website's bell and emails it too (users can turn the emails off in their profile). They are
sent for moderation decisions, new enquiries, listing expiry, and resolved reports.

**Reports.** Buyers, owners and agents can report a live listing, and listers can report the
buyer behind an enquiry (`POST /reports`). Moderators see them grouped by listing or user in the
admin app and resolve them with an internal note; each reporter is told the outcome. `dev:memory`
seeds three open reports.

**Closing an account.** Buyers, owners and agents can close their own account (`POST /users/me/close`,
password required). It takes effect at once:
- The person's details are erased.
- Their listings are withdrawn, and the photos are deleted.
- Their enquiries are closed and anonymised.

What is kept, and why, is listed in [docs/DATA_MODEL.md](docs/DATA_MODEL.md#closing-an-account-fr-036-dpdp-act).
The hourly job (and `npm run expire-listings`) finishes any closure that was interrupted.

**Email.** Password-reset emails go through `src/services/email.service.js`. In development,
with no `SMTP_HOST` set, it uses [Ethereal](https://ethereal.email), a free fake mail service:
nothing is delivered, and the API console prints a link to view each email (if Ethereal can't be
reached, the email text is printed instead). In production set `SMTP_HOST`, `SMTP_PORT`,
`SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` from your email provider (e.g. Brevo); the API refuses
to start in production without them. Tests never send email (they read an in-memory outbox).

`JWT_SECRET` must be at least 32 random characters. Generate one with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Endpoints are documented in [docs/API_SPEC.md](docs/API_SPEC.md).
