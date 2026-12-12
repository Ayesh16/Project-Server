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

API runs on http://localhost:4000. Check it with `GET /api/v1/health`, which reports
`{ status: "ok", db: "connected" | "disconnected" }`. The server starts even when MongoDB is down.

| Script | Purpose |
|---|---|
| `npm run dev` | Start with auto-reload (`node --watch`) |
| `npm start` | Start for production |
