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

`JWT_SECRET` must be at least 32 random characters. Generate one with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Endpoints are documented in [docs/API_SPEC.md](docs/API_SPEC.md).
