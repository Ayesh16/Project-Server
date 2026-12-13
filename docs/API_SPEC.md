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
| 409 | `EMAIL_TAKEN`, `DUPLICATE`, `CONFLICT`, `INVALID_STATUS`, `LAST_IMAGE` | Conflicts with existing data or the listing's current status |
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

### `POST /auth/forgot-password`
Public, rate-limited (5 per 15 min per IP). Body `{ email }`.
**200** `{ message }`: always the same answer, whether or not the email has an account, so the endpoint can't be used to find out who is registered.
If the email belongs to an active account, an email is sent with a link to `CUSTOMER_WEB_URL/reset-password#token=<64 hex chars>`.
The link works once, for 30 minutes; a newer request replaces it. At most one email per account per minute (extra requests are ignored silently).

### `POST /auth/reset-password`
Public, rate-limited (10 per 15 min per IP). Body `{ token, password }` (password rules as in register).
**200** `{ message }`: the password is changed, the link is used up, **every existing login on every device is ended** and the cookie is cleared; a "your password was changed" email is sent. The user then logs in again.
**400** `INVALID_RESET_LINK` (unknown, used, replaced or expired link, or the account is no longer active). **400** `VALIDATION_ERROR` for a weak password (the link stays usable).

### `GET /auth/me`
Logged in. **200** `{ user, permissions }`. The frontend calls this on page load to restore the session.

## Users

### `GET /users/me`
Logged in. **200** `{ user }`.

### `PATCH /users/me`
Permission `profile:manage_own`. Body: any of `{ name, phone, emailNotifications }`; `phone: null` removes it; `emailNotifications: false` stops notification emails (in-app notifications and account emails such as password reset continue).
Email, role and status cannot be changed here. **200** `{ user }`.

### `GET /users/me/closure`
Permission `account:close_own` (buyer, owner, agent; never staff). What closing would affect, shown before the person confirms.
**200** `{ summary: { listings, drafts, openEnquiriesSent, openEnquiriesReceived, favourites } }`. `listings` counts unfinished listings that would be withdrawn (submitted, under review, changes requested, live, paused, expired).

### `POST /users/me/close`
Permission `account:close_own`. Closes the account (FR-036). It can't be undone. Limited to 5 tries per 15 minutes per account.

| Field | Rules |
|---|---|
| `password` | required; the account's current password |
| `confirm` | must be `true` |
| `reason` | optional: `found_property`, `sold_property`, `not_useful`, `too_many_messages`, `privacy`, `other` |

What happens:
- The account is closed at once. Every session ends, the auth cookie is cleared, and the name becomes "Closed account". The email becomes a placeholder, so the person can sign up again with it. Phone, password and last login are erased.
- A goodbye email goes to the real address. It is the last email to that address.
- Favourites and notifications are deleted.
- **Enquiries the person sent:** open ones are closed. The message is replaced with a removal note, and the contact snapshot keeps only the name "Closed account".
- **Enquiries the person received:** open ones are closed.
- **Listings:**
  - Drafts are deleted.
  - Unfinished listings become `withdrawn`, a final status that is audit-logged as `property.withdraw`.
  - Every listing loses its photos and private address.
- Kept: consent records, the audit log (`user.close`, with the reason code only), and reports the person sent or that are about them.

If the clean-up after closing is interrupted, the hourly housekeeping job finishes it. **200** `{ message }`. **400** `WRONG_PASSWORD` (field `password`), or a validation error. **403** for staff accounts. **409** `ALREADY_CLOSED` if a second request arrives during closing.

## Admin

Every `/admin` route needs permission `admin:portal` (all staff roles) plus the permission listed.

### `GET /admin/stats`
Dashboard counts. Each section is present only if the role may see it:
`listings: { byStatus: { approved: 12, submitted: 3, ... }, oldestWaitingSince }` with `moderation:review`;
`reports: { open, openCases, oldestOpenSince }` with `report:review` (`openCases` = listings and users with open reports);
`users: { byRole: { buyer: 40, ... }, suspended, newThisWeek }` with `user:view`;
`recentActions` (the last 5 [audit entries](#audit-entry)) with `audit:view`.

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

### `PATCH /admin/users/:id/status`
Permission `user:manage` (ops_admin, super_admin). Body `{ status: "suspended" | "active", reason }`, reason 5–1000 characters.
A suspended user's session stops working on its next request and login returns `ACCOUNT_DISABLED`. Audit-logged as `user.suspend` / `user.reactivate`; repeating the current status is a no-op and is not logged.
**200** `{ user }`. **400** `OWN_ACCOUNT` for your own account. **403** for a staff account unless you have `admin:manage` (super_admin). **409** `INVALID_STATUS` for a closed account.

### `GET /admin/properties`
Permission `moderation:review`. Every listing in any status (full view, with `listedBy: { name, role }`), most recently updated first.
Query `status`, `q` (a reference such as `EH000012`, otherwise matched against the title, case-insensitive), `city`, `page`, `limit` (max 50). **200** `{ properties }` with `meta`.

### `GET /admin/properties/:id/history`
Permission `moderation:review`. The listing's moderation decisions as [audit entries](#audit-entry), newest first. **200** `{ entries }`.

### `GET /admin/audit`
Permission `audit:view` (ops_admin, super_admin). Newest first. Query `targetType` (`Property` | `User`), `targetId`, `action` (exact, e.g. `property.approve`, or a prefix ending in `.`, e.g. `user.`), `page`, `limit` (default 50, max 100). **200** `{ entries }` with `meta`.

### Audit entry
```json
{ "id": "...", "actor": { "id": "...", "name": "Meena", "role": "moderator" }, "actorRole": "moderator",
  "action": "property.reject", "targetType": "Property", "targetId": "...", "reason": "...",
  "metadata": { "fromStatus": "submitted", "toStatus": "rejected", "reference": "EH000012" }, "createdAt": "..." }
```
Entries made automatically (the listing expiry job) have `actor: null` and `actorRole: "system"`. For entries made by someone who has since closed their account, `actor.name` is "Closed account".

### `GET /admin/moderation`
Permission `moderation:review`. Listings in `submitted` / `under_review`, oldest submission first.
Query: `status` (one of those two), `page`, `limit` (max 50). **200** `{ properties }` with `meta`.

### `POST /admin/properties/:id/decision`
Permission `moderation:review`. Body `{ action, reason? }`.

| `action` | Allowed from | Result | Reason |
|---|---|---|---|
| `start_review` | submitted | under_review | optional |
| `approve` | submitted, under_review | approved (publishes; sets 90-day expiry) | optional |
| `request_changes` | submitted, under_review | changes_requested | **required** |
| `reject` | submitted, under_review | rejected (final) | **required** |
| `pause` | approved | paused (owner cannot resume) | **required** |
| `remove` | any | removed | **required** |

Every decision is written to the audit log. **200** `{ property }`. **409** `INVALID_STATUS` if the action is not allowed from the current status.

### `GET /admin/reports`
Permission `report:review` (moderator, super_admin). Reports grouped into **cases**, one per reported listing or user (FR-066).
Query `status` (`open` default, `actioned`, `dismissed`), `targetType` (`Property` | `User`), `page`, `limit` (default 20, max 50).
Open cases come with any `fraud` report first, then oldest first; resolved cases newest resolution first.
**200** `{ cases }` with `meta`. Each case:
```json
{ "targetType": "Property", "targetId": "675a...", "count": 2, "reasons": ["fraud", "wrong_photos"], "urgent": true,
  "firstReportedAt": "...", "lastReportedAt": "...", "resolvedAt": null,
  "target": { "id": "675a...", "reference": "EH000002", "title": "...", "location": { "locality": "...", "city": "Chennai" },
              "status": "approved", "pausedBy": null, "listedBy": { "name": "Meena Realty", "role": "agent" } } }
```
For a listing, `target` is a [property summary](#property-summary) plus `status`, `pausedBy` and `listedBy`. For a user, `target` is `{ id, name, role, status, createdAt }` (no email or phone). `target` is `null` if it no longer exists.

### `GET /admin/reports/:targetType/:targetId`
Permission `report:review`. `targetType` is `property` or `user` (**400** otherwise). Every report about the target, newest first (up to 100), open and resolved.
**200** `{ targetType, targetId, target, openCount, reports }`. Each report has `reference`, `reason`, `details`, `status`, `createdAt`, `reporter: { id, name, role }`, the context snapshot (`propertyReference`, `propertyTitle`; for a user: `enquiryReference`, `enquiryMessage`) and, once resolved, `resolution: { note, by: { name, role }, at }`. **404** if nothing was ever reported about it.

### `POST /admin/reports/:targetType/:targetId/resolve`
Permission `report:review`. Body `{ outcome: "actioned" | "dismissed", note }`, note 5–1000 characters (internal: never shown to the reporter or the reported person).
Resolves **every open report** about the target in one decision. Each report is claimed atomically, so with two moderators at once each report is resolved and announced exactly once. Audit-logged on the target as `report.actioned` / `report.dismissed` with `metadata: { reports, count }`. Each reporter gets a `report.resolved` notification.
This records the outcome only: pause or remove the listing with `POST /admin/properties/:id/decision`, or suspend the account with `PATCH /admin/users/:id/status`.
**200** `{ resolved, outcome }`. **409** `NOTHING_TO_RESOLVE` if no report is open (e.g. someone else just resolved them).

## Properties

### `GET /properties`
Public search. Returns only approved, unexpired listings in the public shape (no address line, no moderation data).

| Query | Notes |
|---|---|
| `city`, `locality` | case- and space-insensitive exact match |
| `category` | `apartment`, `independent_house`, `villa`, `plot`, `commercial` |
| `minPrice`, `maxPrice` | whole rupees |
| `minBedrooms` | |
| `minArea`, `maxArea` | sq ft; plot area when `category=plot`, otherwise built-up area |
| `sort` | `newest` (default), `price_asc`, `price_desc` |
| `page`, `limit` | default 1 / 12, max limit 50 |

**200** `{ properties }` with `meta`.

### `GET /properties/:id`
Public listings in the public shape. The owner (any status, for preview) and moderators get the full listing. Otherwise **404**.

### `POST /properties`
Permission `property:create`. Creates a **draft**. Body: `title` and `category` required; `description`, `price`, `location`, `specs`, `amenities` optional. See [DATA_MODEL.md](DATA_MODEL.md) for field rules. **201** `{ property }`.

### `PATCH /properties/:id`
Own listings only (others → 404). Any subset of the create fields; `location` and `specs` are merged, and `null` clears a spec.
Allowed in `draft`, `changes_requested`, `approved`, `paused`. Editing an approved/paused listing moves it back to `submitted`. **409** `INVALID_STATUS` otherwise, **409** `CONFLICT` if someone else saved first.

### `DELETE /properties/:id`
Own drafts only. **204**. **409** for any other status.

### `POST /properties/:id/submit`
From `draft` or `changes_requested`. **400** `INCOMPLETE_LISTING` with `details` listing missing fields (including `images` when there are none).

### `POST /properties/:id/pause` · `/resume` · `/mark-sold`
Pause: approved → paused. Resume: paused → approved (**403** `PAUSED_BY_ADMIN` if a moderator paused it; **409** `LISTING_EXPIRED` if its expiry date has passed, so renew first). Mark sold: approved/paused/expired → sold.

### `POST /properties/:id/renew`
Extends a listing by 90 days. Allowed from 7 days before `expiresAt` onwards, in status approved, paused or expired. The new `expiresAt` is the old one + 90 days (renewing early loses nothing), or today + 90 days if it had already passed. Expired → approved; approved and paused keep their status. **409** `RENEWAL_TOO_EARLY` before the window; **403** `PAUSED_BY_ADMIN` if a moderator paused it.

### Listing expiry
A listing stops being public the moment `expiresAt` passes. A scheduled job then changes its status from approved or paused (by the owner) to `expired` and writes a `property.expire` audit entry with `actor: null`, `actorRole: "system"`. Listings a moderator paused are never expired automatically. The job runs inside the API every `EXPIRY_JOB_INTERVAL_MINUTES` (default 60; `0` turns it off), or once per run with `npm run expire-listings`.
The same job sends the owner a `listing.expiring` notification once per expiry date when a live listing enters its last 7 days (the renewal window), and a `listing.expired` notification when it expires.

### `POST /properties/:id/images`
Own listings in an editable status (`draft`, `changes_requested`, `approved`, `paused`).
`multipart/form-data` with the files in the field **`images`**.

| Rule | Error |
|---|---|
| JPEG, PNG or WebP (declared type) | 400 `UNSUPPORTED_FILE_TYPE` |
| Decodes as a real JPEG/PNG/WebP image | 400 `INVALID_IMAGE` |
| At least 400 × 300 px | 400 `IMAGE_TOO_SMALL` |
| At most 5 MB per file | 400 `FILE_TOO_LARGE` |
| At most 10 files per request | 400 `TOO_MANY_FILES` |
| At most 20 images per listing | 400 `TOO_MANY_IMAGES` |
| At least one file | 400 `NO_FILES` |
| Field name is `images` | 400 `UNEXPECTED_FIELD` |

All-or-nothing: if any file fails, none is stored. Each image is re-encoded as WebP (max 1600 px, metadata such as GPS removed) with a 480 px wide thumbnail.
Adding images to an approved/paused listing moves it back to `submitted`. **201** `{ property }`.

### `PUT /properties/:id/images/order`
Body `{ imageIds: [...] }`: every image id of the listing exactly once; the first becomes the cover. Does not trigger re-review. **200** `{ property }`. **400** `INVALID_ORDER`.

### `DELETE /properties/:id/images/:imageId`
Removes the image and its files; the others are renumbered. Does not trigger re-review. **200** `{ property }`. **404** unknown image. **409** `LAST_IMAGE` when it is the only image of an approved/paused listing.

### Image object
```json
{ "id": "675b...", "url": "http://localhost:4000/uploads/properties/675a.../3f2c....webp", "thumbnailUrl": ".../3f2c..._thumb.webp", "width": 1600, "height": 1200, "order": 0 }
```
Files are served from `/uploads/...` (outside `/api/v1`) with `Cross-Origin-Resource-Policy: cross-origin` and a 30-day immutable cache.

## Favourites

Permission `favourite:manage` (buyers). Both write operations are idempotent.

### `PUT /properties/:id/favourite`
Saves a **live** listing (others → **404**). **201** `{ favourited: true }` when newly saved, **200** if already saved. **400** `FAVOURITES_LIMIT` at 200 saved properties.

### `DELETE /properties/:id/favourite`
**204**, whether or not it was saved, and whatever the listing's status.

### `GET /users/me/favourites`
Query `page`, `limit` (default 12, max 50). Newest first. **200** `{ favourites: [{ savedAt, property }] }` with `meta`, where `property` is a [property summary](#property-summary). Listings that are no longer live stay in the list with `available: false`.

### `GET /users/me/favourites/ids`
**200** `{ propertyIds: [...] }`, to mark saved listings on a results page.

## Enquiries

An account is required (BRD open decision 1, decided for the MVP).

### `POST /enquiries`
Permission `enquiry:create` (buyers). Rate-limited to 5 per 10 minutes per account, and at most 20 per 24 hours (**429** `ENQUIRY_LIMIT`).

| Field | Type | Rules |
|---|---|---|
| `propertyId` | string | a **live** listing (otherwise **404**) |
| `type` | string? | `enquiry` (default) or `visit_request` |
| `message` | string | 10–1000 characters |
| `phone` | string? | Indian mobile; defaults to the profile phone |
| `visit` | object | required for `visit_request`, not allowed otherwise: `{ preferredDate: "YYYY-MM-DD", timeSlot: "morning" \| "afternoon" \| "evening" }`, date from tomorrow (India time) up to 60 days ahead |
| `shareContact` | `true` | required: consent to share name, email and phone with the lister |

The buyer's name, email and phone are copied into the enquiry (`contact`) together with the consent wording version (`consent`).
**201** `{ enquiry }` (buyer view). **409** `DUPLICATE_ENQUIRY` if the buyer already has an open (`new`/`contacted`) enquiry for this listing.

### `GET /enquiries/mine`
Permission `enquiry:view_own`. Query `status`, `page`, `limit` (default 20). Newest first. **200** `{ enquiries }` (buyer view) with `meta`.

### `GET /enquiries/:id`
Only the buyer who sent it (buyer view) or the lister who received it (lister view). Anyone else → **404**.

### Enquiry views
Both contain `id`, `reference` (`EQ000001`), `type`, `message`, `visit`, `contact`, `consent`, `status`, `statusChangedAt`, `propertyReference`, `createdAt`, and `property` as a [property summary](#property-summary).
- **Buyer view** adds `lister: { name, role }`.
- **Lister view** adds `buyer` (user id).

### Property summary
```json
{ "id": "675a...", "reference": "EH000001", "title": "...", "category": "apartment", "price": 8500000,
  "location": { "locality": "Saravanampatti", "city": "Coimbatore" }, "thumbnailUrl": "http://.../..._thumb.webp", "available": true }
```

## Reports

Anyone with an account can report a problem to EstateHub (BR-14). Staff review them under [`/admin/reports`](#get-adminreports). The reported person is never told who reported them.

### `POST /reports`
Permission `report:create` (buyers, owners, agents). Body: **either** `propertyId` **or** `enquiryId`, plus `reason` and `details`.

| Report | Body | Who | Reasons |
|---|---|---|---|
| A listing | `{ propertyId }` | anyone except its lister; the listing must be **live** (otherwise **404**) | `fraud`, `wrong_details`, `not_available`, `duplicate`, `wrong_photos`, `offensive`, `other` |
| The buyer behind an enquiry | `{ enquiryId }` | only the lister who received it (otherwise **404**) | `spam`, `abusive`, `fraud`, `other` |

`details` is optional (up to 1000 characters) except for `other`, which needs at least 10. A report about a buyer keeps a copy of their enquiry message as evidence.
At most one **open** report per person per listing or user (**409** `DUPLICATE_REPORT`, which names the earlier report), and 10 reports per 24 hours (**429** `REPORT_LIMIT`).
**201** `{ report: { id, reference, targetType, propertyReference, enquiryReference, reason, details, status, createdAt } }`, reference like `RP000001`. **400** `OWN_LISTING` for your own listing. **409** `ACCOUNT_CLOSED` if the buyer has closed their account.

## Notifications

Logged in (any role). Users only ever see and change their own notifications.

Each notification is stored for the website (kept 180 days, then deleted automatically) and, unless the user set `emailNotifications: false`, also emailed.

| `type` | Sent to | When |
|---|---|---|
| `listing.approved`, `listing.rejected`, `listing.changes_requested`, `listing.paused`, `listing.removed` | listing owner | a moderator decision (FR-065); the reason is included |
| `enquiry.received` | listing owner | a buyer sends an enquiry or visit request (FR-072) |
| `listing.expiring` | listing owner | 7 days or less left, once per expiry date |
| `listing.expired` | listing owner | the expiry job expired it |
| `report.resolved` | the person who reported | a moderator resolved their report: says whether action was taken, never what, and not the moderator's note |

### `GET /notifications`
Query: `page` (default 1), `limit` (default 20, max 50), `unread=true` for unread only. Newest first.
**200** `{ notifications }`, `meta: { page, limit, total, totalPages, unreadCount }`.

### `GET /notifications/unread-count`
**200** `{ count }`. Cheap; the website polls it every minute.

### `POST /notifications/:id/read`
**200** `{ notification }`. Calling it again keeps the first `readAt`. **404** if it isn't yours.

### `POST /notifications/read-all`
**200** `{ updated }`: how many were marked read.

### Notification object
```json
{ "id": "675c...", "type": "listing.approved", "title": "Your listing is live", "body": "\"Spacious 3 BHK...\" (EH000001) was approved...", "link": "/portal/listings/675a...", "readAt": null, "createdAt": "2026-12-13T09:00:00.000Z" }
```
`link` is a path on the customer website.

## Owner portal

### `GET /owner/properties`
Permission `property:manage_own`. The user's listings in every status, most recently updated first. Query `status`, `page`, `limit`. **200** `{ properties }` with `meta`.

### `GET /owner/enquiries`
Permission `enquiry:manage_received`. Enquiries about the user's listings, newest first. Query `status`, `propertyId`, `page`, `limit`. **200** `{ enquiries }` (lister view) with `meta`.

### `PATCH /owner/enquiries/:id`
Permission `enquiry:manage_received`. Body `{ status: "contacted" | "closed" }`. Status only moves forward: `new → contacted → closed` or `new → closed`; repeating the current status is a no-op. **409** `INVALID_STATUS` otherwise. Another lister's enquiry → **404**.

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
  "emailNotifications": true,
  "createdAt": "2026-12-12T10:00:00.000Z",
  "updatedAt": "2026-12-12T10:05:00.000Z"
}
```

## Not yet implemented

- Cloud image storage (S3 / Cloudinary / R2): images are on local disk for now; only `src/services/storage.service.js` must change (BRD open decision 6).
- Moderation of individual images (BRD `PropertyImage` moderation state): images are reviewed as part of the listing.
- SMS / WhatsApp notifications: only in-app and email for now (`src/services/notification.service.js` is the one place to add channels).
- Packages and promotions: upcoming.
- Evidence uploads (photos, documents) on reports: reports carry text details only for now.
