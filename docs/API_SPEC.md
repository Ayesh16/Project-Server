# EstateHub API Specification

Base URL: `http://localhost:4000/api/v1` (development)

## Conventions

**Success response**
```json
{ "success": true, "data": { ... }, "meta": { ... } }
```
`meta` appears on paginated lists: `{ page, limit, total, totalPages }`.

**Error response**
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid.", "details": [{ "field": "email", "message": "Enter a valid email address" }] } }
```
The frontend should branch on `error.code`; `message` is for display and may change.

| Status | Codes | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_ID` | The request is malformed or has invalid fields |
| 401 | `UNAUTHENTICATED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS` | Not logged in, session expired, or wrong email/password |
| 403 | `FORBIDDEN`, `ACCOUNT_DISABLED` | Logged in but not allowed, or the account is suspended/closed |
| 404 | `NOT_FOUND` | No such route or resource |
| 409 | `EMAIL_TAKEN`, `DUPLICATE` | Conflicts with existing data |
| 429 | `RATE_LIMITED` | Too many attempts |
| 500 | `INTERNAL` | Server bug (details are logged, not returned) |

**Authentication.** Login and register set an `httpOnly` cookie named `eh_token` holding a JWT.
Browsers send it automatically: call the API with `fetch(url, { credentials: 'include' })`.
Non-browser clients may instead send `Authorization: Bearer <token>`.

**Roles and permissions.** See [`src/config/roles.js`](../src/config/roles.js). Endpoints below list the permission they require.

---

## Health

### `GET /health`
Public. Returns `{ status: "ok", db: "connected" | "disconnected" | "connecting" }`.

## Auth

### `POST /auth/register`
Public, rate-limited (10 per 15 min per IP). Creates an account and logs it in.

| Field | Type | Rules |
|---|---|---|
| `name` | string | 2–100 characters |
| `email` | string | valid email; stored lower-case; unique |
| `phone` | string? | Indian mobile, 10 digits starting 6–9; `+91`/`0` prefix and spaces are removed |
| `password` | string | 8–72 characters, at least one letter and one number |
| `role` | string? | `buyer` (default), `owner` or `agent`; staff roles are rejected |
| `acceptTerms` | `true` | required |
| `acceptPrivacy` | `true` | required |
| `marketingOptIn` | boolean? | default `false` |

**201** `{ user, permissions }` and sets the cookie. **409** `EMAIL_TAKEN`.

### `POST /auth/login`
Public, rate-limited. Body `{ email, password }`.
**200** `{ user, permissions }` and sets the cookie. **401** `INVALID_CREDENTIALS` (the same response whether the email exists or not). **403** `ACCOUNT_DISABLED`.

### `POST /auth/logout`
Clears the cookie. **200**.

### `GET /auth/me`
Logged in. **200** `{ user, permissions }`. The frontend calls this on page load to restore the session.

## Users

### `GET /users/me`
Logged in. **200** `{ user }`.

### `PATCH /users/me`
Permission `profile:manage_own`. Body: any of `{ name, phone }`; `phone: null` removes it.
Email, role and status cannot be changed here. **200** `{ user }`.

## Admin

### `GET /admin/users`
Permission `user:view` (support, ops_admin, super_admin).

| Query | Default | Notes |
|---|---|---|
| `page` | 1 | |
| `limit` | 20 | max 100 |
| `role` | | filter by role |
| `status` | | `active`, `suspended`, `closed` |
| `q` | | case-insensitive search in name or email |

**200** `{ users }` with `meta`.

## User object

```json
{
  "id": "675a...",
  "name": "Priya Raman",
  "email": "priya@example.com",
  "phone": "9876543210",
  "role": "buyer",
  "status": "active",
  "consents": [{ "type": "terms", "version": "2026-12-01", "accepted": true, "at": "2026-12-12T10:00:00.000Z" }],
  "lastLoginAt": "2026-12-12T10:05:00.000Z",
  "createdAt": "2026-12-12T10:00:00.000Z",
  "updatedAt": "2026-12-12T10:05:00.000Z"
}
```

## Not yet implemented

- `POST /auth/forgot-password`: needs an email provider (BRD open decision 6).
- Properties, enquiries, favourites, moderation, packages: upcoming.
