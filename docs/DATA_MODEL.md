# EstateHub Data Model

MongoDB collections defined with Mongoose in [`src/models`](../src/models). All documents have `createdAt` / `updatedAt` (UTC) unless noted. In JSON responses `_id` is exposed as `id`.

## User — `users`

| Field | Type | Notes |
|---|---|---|
| `name` | string | required, ≤ 100 |
| `email` | string | required, unique, lower-case |
| `phone` | string | 10-digit Indian mobile, optional |
| `passwordHash` | string | bcrypt, cost 12; never returned (`select: false`) |
| `role` | enum | `buyer`, `owner`, `agent`, `moderator`, `support`, `ops_admin`, `super_admin` |
| `status` | enum | `active`, `suspended`, `closed` |
| `consents[]` | `{ type, version, accepted, at }` | `type`: `terms`, `privacy`, `marketing` |
| `lastLoginAt` | date | |
| `emailNotifications` | boolean | default `true`; `false` = no notification emails (in-app ones are still created) |
| `sessionVersion` | number | default 0; copied into each login token (`ver`). A password reset adds 1, so all older tokens stop working. Never returned. |
| `passwordChangedAt` | date | set by a password reset |
| `passwordReset` | `{ tokenHash, expiresAt, requestedAt }` | pending "forgot password" link: SHA-256 of the emailed token, valid 30 min, one at a time; removed when used. Never returned (`select: false`). |
| `closure` | `{ closedAt, reason, dataErasedAt }` | set when the person closes the account; `reason` is a code from `src/config/account.js`; `dataErasedAt` is set once related records are cleaned up |

Indexes: `email` (unique), `role`, `status`, `passwordReset.tokenHash` (sparse), `{closure.dataErasedAt, closure.closedAt}` (sparse, finds interrupted closures).

### Closing an account (FR-036, DPDP Act)

| Data | What happens |
|---|---|
| User | Kept as an anonymous shell with the same `_id`, so old records still point at something. `name` = "Closed account"; `email` = `closed-<id>@closed.invalid`, which frees the address for a new sign-up; `phone`, `lastLoginAt`, `passwordReset` removed; `passwordHash` replaced with a hash of random bytes; `sessionVersion` + 1. **Consents kept.** |
| Favourites, notifications | Deleted |
| Enquiries they sent | Open ones closed; `message` replaced with a removal note; `contact` keeps only the name "Closed account" |
| Enquiries they received | Open ones closed (buyers' own details untouched) |
| Listings | Drafts deleted. Unfinished ones `withdrawn`. Every listing loses its photos (files deleted) and `location.addressLine` |
| Reports | Kept, so moderators can finish them and safety evidence survives |
| Audit log | Kept and never edited; the `user.close` entry stores only the reason code |

How long the kept records stay is BRD open question 8 (still undecided). The steps are in [`src/services/accountClosure.service.js`](../src/services/accountClosure.service.js). Every step is safe to repeat, so the hourly housekeeping job can finish an interrupted closure.

## Property — `properties`

| Field | Type | Notes |
|---|---|---|
| `reference` | string | unique, `EH000001`… generated from `counters` |
| `listedBy` | ObjectId → User | owner or agent who created it |
| `listerRole` | string | role at creation time |
| `title` | string | required, ≤ 120 (≥ 10 to submit) |
| `description` | string | ≤ 5000 (≥ 30 to submit) |
| `category` | enum | `apartment`, `independent_house`, `villa`, `plot`, `commercial` |
| `transactionType` | enum | `sale` only (MVP) |
| `price` | integer | whole rupees |
| `location` | object | `addressLine` (private), `locality`, `city`, `district`, `state` (fixed `Tamil Nadu`), `pincode`, plus `localityKey` / `cityKey` normalised for search |
| `specs` | object | `bedrooms`, `bathrooms`, `builtUpArea`, `plotArea` (sq ft), `floor`, `totalFloors`, `facing`, `furnishing`, `ageYears` |
| `amenities` | string[] | from the list in `src/config/property.js` |
| `images[]` | `{ _id, key, thumbnailKey, width, height, order }` | max 20. Stores storage **keys** (`properties/<propertyId>/<uuid>.webp` and `..._thumb.webp`), never URLs; the API turns keys into `url` / `thumbnailUrl` using `API_PUBLIC_URL`. `order` 0 is the cover photo. |
| `status` | enum | see lifecycle below |
| `pausedBy` | `owner` \| `admin` | who paused it; owners cannot resume an admin pause |
| `moderation` | object | `submittedAt`, `lastAction`, `reason`, `decidedAt` — the latest decision, shown to the owner |
| `publishedAt` | date | first approval |
| `expiresAt` | date | approval + 90 days; not public after this |
| `expiryReminderFor` | date | the `expiresAt` the "expires soon" reminder was sent for; claimed atomically so it is sent once per date |
| `__v` | number | version for optimistic concurrency (conflicting saves → 409) |

**Required to submit**, by category:

| Category | Required specs |
|---|---|
| apartment | bedrooms, bathrooms, builtUpArea |
| independent_house, villa | bedrooms, bathrooms, builtUpArea, plotArea |
| plot | plotArea |
| commercial | builtUpArea |

Plus for all: title, description, price, location.locality, location.city, location.pincode, and at least one image.

**Publicly visible** only when `status = approved` **and** `expiresAt > now`.

Indexes: `reference` (unique); `{status, location.cityKey, category, price}`; `{status, publishedAt}`; `{status, moderation.submittedAt}`; `{status, expiresAt}` (expiry job); `{listedBy, createdAt}`.

### Listing lifecycle

```
draft ──submit──▶ submitted ──start_review──▶ under_review
                     │                            │
                     ├──────── approve ───────────┼──▶ approved ⇄ paused
                     ├──── request_changes ───────┼──▶ changes_requested ──submit──▶ submitted
                     └──────── reject ────────────┴──▶ rejected (final)
approved / paused / expired ──mark_sold──▶ sold          any ──remove (moderator)──▶ removed
approved / paused (by owner) ──expire (job, after expiresAt)──▶ expired ──renew──▶ approved
editing an approved / paused listing ──▶ submitted (re-review)
any unfinished listing ──lister closes their account──▶ withdrawn (final)
```

Renewing (owner, from 7 days before `expiresAt`) adds 90 days to the current expiry date, or to today if it has passed. Listings paused by a moderator are not expired by the job and cannot be renewed by the owner.

Owners can edit in `draft`, `changes_requested`, `approved`, `paused`; only `draft` can be deleted.
Rules live in [`src/services/listingWorkflow.js`](../src/services/listingWorkflow.js).

## Enquiry — `enquiries`

A buyer's enquiry or visit request about one listing (BRD 7.7). Visit requests are stored as enquiries with `type: visit_request` plus a `visit` object, instead of a separate VisitRequest collection.

| Field | Type | Notes |
|---|---|---|
| `reference` | string | `EQ000001`, unique |
| `property` | ObjectId → Property | |
| `propertyReference` | string | snapshot of the listing reference |
| `buyer` | ObjectId → User | sender |
| `recipient` | ObjectId → User | the listing's owner/agent when it was sent |
| `type` | enum | `enquiry`, `visit_request` |
| `message` | string | 10–1000 characters |
| `visit` | object? | `preferredDate` (`YYYY-MM-DD` text: a calendar day, not a timestamp), `timeSlot` (`morning`/`afternoon`/`evening`) |
| `contact` | object | snapshot of `name`, `email`, `phone` the buyer agreed to share |
| `consent` | object | `version` of the consent wording, `at` |
| `status` | enum | `new` → `contacted` → `closed` (or `new` → `closed`); forward only |
| `statusChangedAt` | date | |

Indexes: `{recipient, status, createdAt}` (owner inbox), `{buyer, createdAt}` (history and daily limit), and a **partial unique** `{buyer, property}` covering only `new`/`contacted`, so a buyer has at most one open enquiry per listing.

## Favourite — `favourites`

`{ user → User, property → Property, createdAt }`. Unique `{user, property}`; index `{user, createdAt}`. Maximum 200 per user.

## AuditLog — `auditlogs`

Insert-only record of staff actions, plus the few customer actions that need a record: `user.close`, and `property.withdraw` when a lister closes their account. `createdAt` only.

| Field | Type | Notes |
|---|---|---|
| `actor` | ObjectId → User | empty for automatic actions (`actorRole: system`) |
| `actorRole` | string | role at the time |
| `action` | string | e.g. `property.approve` |
| `targetType` / `targetId` | string / ObjectId | e.g. `Property` |
| `reason` | string | required for reject, request changes, pause, remove |
| `metadata` | mixed | e.g. `{ fromStatus, toStatus, reference }` |

Indexes: `{targetType, targetId, createdAt}`, `{actor, createdAt}`.

## Notification — `notifications`

| Field | Type | Notes |
|---|---|---|
| `user` | ObjectId → User | recipient; never returned |
| `type` | enum | `listing.approved`, `listing.rejected`, `listing.changes_requested`, `listing.paused`, `listing.removed`, `listing.expiring`, `listing.expired`, `enquiry.received`, `report.resolved` |
| `title`, `body` | string | stored ready to show (a snapshot: later edits to the listing don't change it) |
| `link` | string | path on the customer website |
| `readAt` | date | empty = unread |
| `createdAt` | date | |

Indexes: `{user, createdAt}`, `{user, readAt}`, TTL on `createdAt` (deleted after 180 days).

## Report — `reports`

One person's report about a live listing or about the buyer behind an enquiry (BR-14, FR-066). Several reports about the same target are reviewed together.

| Field | Type | Notes |
|---|---|---|
| `reference` | string | `RP000001`, unique |
| `reporter` | ObjectId → User | never shown to the reported person |
| `reporterRole` | string | role at the time |
| `targetType` / `targetId` | `Property` \| `User` / ObjectId | what was reported |
| `property`, `propertyReference`, `propertyTitle` | | snapshot of the listing involved |
| `enquiry`, `enquiryReference`, `enquiryMessage` | | for reports about a buyer: snapshot of their enquiry (the evidence) |
| `reason` | string | per target type, see `src/config/report.js` |
| `details` | string | ≤ 1000; required (≥ 10) for `other` |
| `status` | enum | `open` → `actioned` \| `dismissed` |
| `resolution` | `{ note, by → User, at }` | staff-only note |

Indexes: `{status, targetType, createdAt}` (queue), `{targetType, targetId, status}` (one case), `{reporter, createdAt}` (daily limit), and a **partial unique** `{reporter, targetType, targetId}` covering only `open`, so a person has at most one open report per target.

## Counter — `counters`

`{ _id: 'property' | 'enquiry' | 'report', seq: Number }` — atomic `$inc` for sequential references.

## Upcoming

Location, Package, Entitlement, Promotion, Payment (BRD section 9).
