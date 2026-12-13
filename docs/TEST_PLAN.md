# EstateHub — Test Plan

This plan covers everything built so far: the API, the customer website (buyers and the owner/agent portal) and the admin app. It follows section 17 of [BRD_PRD.md](BRD_PRD.md). Update it whenever a feature is added.

- **Automated tests** check the rules on every change. They run in about 6 minutes.
- **Manual end-to-end checks** (section 5) are run before every release, and after any change to how pages look or flow.

---

## 1. Test levels

| Level | What it checks | Tool | Where |
|---|---|---|---|
| Unit | Small pieces of logic: formatting, form checks, expiry dates | Vitest | `estatehub-customer-web/src/**/*.test.js`, `estatehub-admin/src/**/*.test.js` |
| API integration | Each endpoint against a real (in-memory) MongoDB: validation, permissions, ownership, the listing workflow, emails sent | Vitest + supertest + mongodb-memory-server | `estatehub-server/tests/*.test.js` |
| End-to-end | Full journeys in a real browser across the three apps | Manual (section 5); scripted browser runs used during development | — |
| Non-functional | Mobile layout, keyboard use, screen-reader labels, rate limits, security headers | Manual (sections 6 and 7) | — |

### How to run the automated tests

On Windows, run Vitest from **PowerShell**. From Git Bash it fails with "Vitest failed to find the runner".

```powershell
cd estatehub-server;       npm test     # API: about 6 minutes
cd estatehub-customer-web; npm test; npm run build
cd estatehub-admin;        npm test; npm run build
```

Every test must pass, and both builds must succeed, before a commit is pushed.

---

## 2. Test environment and data

Start everything locally:

```powershell
cd estatehub-server;       npm run dev:memory   # API on :4000, fresh sample data every start
cd estatehub-customer-web; npm run dev          # http://localhost:5173
cd estatehub-admin;        npm run dev          # http://localhost:5174
```

`dev:memory` starts an in-memory database, loads the sample data and runs the expiry job once. Restarting it gives fresh data and also resets the login rate limit.

Emails go to **Ethereal**, a fake inbox: the API console prints a "View it:" link for each email sent.

### Sample accounts (local only, never in production)

| Role | Email | Password |
|---|---|---|
| Buyer | priya@example.com | password123 |
| Owner | owner@example.com | password123 |
| Agent | agent@example.com | password123 |
| Moderator | moderator@example.com | moderator-pass-1 |
| Ops admin | ops@example.com | ops-admin-pass-1 |

There is no sample support or super-admin account. Create one with `npm run create-admin -- --email … --name "…" --password "…" --role support` against a real local database.

### Sample listings after startup

- **7 live listings** across Coimbatore, Chennai, Madurai, Tiruchirappalli and Salem.
- **1 expired listing:** the Madurai plot. It was 2 days past its date, and the startup job expired it.
- **1 live listing in its last 5 days:** the Salem 2 BHK. The startup job sent the owner a reminder.
- **2 listings waiting for moderation:** the Saibaba Colony duplex and the Anna Nagar 1 BHK.
- **3 open reports:**
  - 2 about the agent's Thiruvanmiyur flat: fraud, from Priya, and wrong photos, from the owner
  - 1 about the agent's Tiruchirappalli shop: "sold", from Priya, 30 hours old, so it shows as overdue

Because of these, the owner's notification bell shows **2** on first login, and the admin app's Reports badge shows **2**.

---

## 3. Coverage by BRD testing area (section 17)

"Auto" means covered by the API test file shown. "Manual" refers to the cases in section 5.

| BRD area | Auto (server tests) | Manual cases | Gaps / notes |
|---|---|---|---|
| Registration, login, logout, password recovery | `auth.test.js`, `passwordReset.test.js` | B-01 to B-05 | — |
| Role and ownership permissions | `auth.test.js`, `admin.test.js`, `property.test.js`, `enquiries.test.js`, `images.test.js`, `notifications.test.js` | S-01 to S-04 | — |
| Search filters, sorting, pagination, empty results | `property.test.js` (public search) | B-06 to B-08 | FR-016 (filters kept after going back) is manual only |
| Property creation, editing, submission, moderation | `property.test.js`, `admin.test.js` | O-01 to O-06, A-01 to A-04 | — |
| Image upload validation and failure handling | `images.test.js` | O-02 | — |
| Favourites and enquiry submission | `favourites.test.js`, `enquiries.test.js` | B-09 to B-11 | — |
| Enquiry privacy and access control | `enquiries.test.js` (FR-074) | S-02 | — |
| Listing expiry and renewal | `expiry.test.js`, `notifications.test.js` | O-07, O-08 | — |
| Notifications (FR-065, FR-072) | `notifications.test.js` | N-01 to N-04 | SMS/WhatsApp not built |
| Reports and complaints (BR-14, FR-066) | `reports.test.js` | RP-01 to RP-08 | Evidence uploads not built (text details only) |
| Account closure (FR-036) | `accountClosure.test.js` | AC-01 to AC-06 | How long kept records stay is BRD open question 8 |
| Package entitlement and promotion expiry | — | — | **Not built yet** (FR-080 to FR-085) |
| Admin audit logs | `admin.test.js`, `expiry.test.js`, `property.test.js` | A-05 | — |
| Responsive layouts and accessibility | — | R-01 to R-05 | Manual only; no automated accessibility scan yet |
| API validation, errors, rate limits, security | every server test file | S-05 to S-09 | Rate limits are switched off in automated tests, so check them manually (S-05) |
| Backup and restore | — | — | **Not possible yet**: needs the production database (Atlas). Write the procedure at deployment. |

### Requirements not built yet (nothing to test)

- FR-004 / FR-082 to FR-085: packages, featured listings, payments.
- FR-027: similar listings.
- FR-051: listing view counts.
- FR-067: managing categories, locations and package settings.

---

## 4. What the automated tests check (summary)

The test names in each file describe the rules they check. The most important ones:

- **Auth:**
  - the password hash is never returned
  - the same error for a wrong password and an unknown email
  - staff roles can't be chosen at sign-up
  - suspending an account ends its sessions immediately
- **Password reset:**
  - only a hash of the token is stored
  - the same answer whether or not the email exists
  - at most one email a minute per account
  - only the newest link works, and only once, for 30 minutes
  - a reset logs out every session
  - two simultaneous resets with one link: only one succeeds
- **Listings:**
  - the client can't set the status
  - another owner's listing looks like it doesn't exist (404)
  - the status workflow, including editing a live listing sending it back to review
  - a moderator's pause can't be undone by the owner
  - the public view hides the address line
- **Images:**
  - checked by their real content, not the file name
  - size, count and resolution limits
  - location data (GPS) stripped
  - one bad file stops the whole upload
  - files deleted with the listing
- **Enquiries:**
  - consent required
  - live listings only
  - one open enquiry per buyer per listing (even with two at the same moment)
  - 20 a day per buyer
  - visit dates from tomorrow (India time)
  - status only moves forward
- **Favourites:**
  - saving twice is harmless
  - private to each buyer
  - up to 200 per buyer
  - a listing that leaves the site stays in the list, marked unavailable
- **Expiry:**
  - the job is safe to run twice
  - listings paused by a moderator never expire this way
  - renewing early keeps the remaining days
  - staff see expiries in the audit log
- **Notifications:**
  - one reminder per expiry date, even when two job runs overlap
  - the email preference is respected
  - user text is escaped in HTML emails
  - nobody can see or change another user's notifications
- **Reports:**
  - live listings only, and not your own
  - a lister can report only buyers whose enquiries they received
  - one open report per person per target (even with two at the same moment)
  - 10 a day per person
  - the queue groups reports by target, fraud first
  - moderators see no email or phone for reported users
  - resolving closes every open report on the target, is audit-logged, and tells each reporter without the internal note
  - two moderators resolving at once: each report is announced only once
- **Account closure:**
  - needs the password and `confirm: true`; staff (including super admins) can't close their own account
  - every session ends and the old password no longer works
  - name, email, phone and password erased; consent records kept
  - favourites and notifications deleted; sent enquiries closed and anonymised; received ones closed
  - listings withdrawn, drafts deleted, photo files and the private address removed, each withdrawal audit-logged
  - the same email can sign up again
  - two close requests at once close it once
  - a closed account gets no notifications and can't be reported
  - an interrupted clean-up is finished by the housekeeping job, once, after 5 minutes
- **Admin:**
  - stats show only the sections a role may see
  - staff accounts and the admin's own account are protected
  - support staff can view users but not suspend them

---

## 5. Manual end-to-end test cases

Run these on fresh data: restart `dev:memory` first. Record each case as Pass or Fail, with a note for any failure (see section 9).

### Buyer journey (customer website, http://localhost:5173)

| ID | Steps | Expected result |
|---|---|---|
| B-01 | Register as a buyer, leaving every field empty, then fill them in properly and tick both consent boxes | Each problem is shown next to its field. With valid details the account is created and you are logged in. |
| B-02 | Register again with the same email | "Email already registered" style error; no second account |
| B-03 | Log out, then log in with a wrong password, then with the right one | Wrong password: a general error that doesn't say whether the email exists. Right password: logged in, name shown in the header. |
| B-04 | "Forgot password?" → enter the email → open the "View it:" link from the API console → follow the link → set a new password | Same confirmation message for any email. The email link opens the reset page. After the reset you're sent to login with a success message, and a "password changed" email arrives. |
| B-05 | After B-04, try the old password, and open the same reset link again | The old password is refused. The link says it's invalid or used, and offers "Request a new link". |
| B-06 | Home page: search "coimbatore" (lower case, with extra spaces) | Results show only live Coimbatore listings, and the count matches the cards shown |
| B-07 | On the results page, set a price range, bedrooms and property type, then sort by price low to high | Only matching listings, in price order. The address bar keeps the filters (reloading the page gives the same results). |
| B-08 | Filter on something with no matches (e.g. Salem plus a 5-crore minimum price) | An empty-state message with a "Clear all filters" link, not an error |
| B-09 | Open a listing, go back | Detail page shows the title, price, reference (EH…), gallery and specifications; no street address line. Going back keeps your filters (FR-016). |
| B-10 | Logged in as a buyer, save two listings to favourites, then remove one | The Favourites page lists what you saved, newest first. Removing one updates the list. |
| B-11 | Send an enquiry without ticking consent; then a proper one; then a second one on the same listing; then a visit request for today | Without consent: blocked with a message. Proper one: success with an enquiry reference, and it appears in Account → Enquiries as "New". Second open enquiry on the same listing: refused. Visit date today: refused (from tomorrow onwards only). |

### Owner / agent journey (portal at /portal)

| ID | Steps | Expected result |
|---|---|---|
| O-01 | Log in as owner@example.com → My portal → new listing → fill in only the title → Save | The draft saves half-finished and gets a reference |
| O-02 | Add photos: a valid JPEG, a .txt renamed to .jpg, a tiny image, a file over 5 MB; then reorder and delete one | Only the valid photo is accepted, and each refusal explains why. The first photo is marked as the cover after reordering. |
| O-03 | Submit the half-finished draft | A list of what's missing; nothing is submitted |
| O-04 | Complete the required fields → preview → submit | "Submitted. We will review it…". The listing is locked for editing and isn't on the public site. |
| O-05 | After a moderator approves it (A-02), edit the price and save | The listing goes back to review and disappears from public search until it's approved again |
| O-06 | Pause a live listing, then resume it; then mark another listing sold | Paused: hidden from public search; resume brings it back. Sold: off the market for good, with no resume option. |
| O-07 | Open the Salem 2 BHK (5 days left) → Renew | The renewal note was shown; after renewing, the expiry date is about 95 days away (90 added to the 5 left) |
| O-08 | Open the expired Madurai plot → Renew | It goes live again for 90 days |
| O-09 | Portal → Enquiries after B-11 | The buyer's enquiry shows with their contact details. Status can move New → Contacted → Closed, never backwards. |
| O-10 | Log in as agent@example.com and try to open one of the owner's listings by its URL (/portal/listings/&lt;id&gt;) | "Not found"; nothing about the listing is shown |

### Admin journey (admin app, http://localhost:5174)

| ID | Steps | Expected result |
|---|---|---|
| A-01 | Log in to the admin app as priya@example.com (a buyer) | Refused: buyers have no admin access |
| A-02 | Log in as moderator@example.com → Moderation queue → open the Saibaba Colony duplex → Start review → Approve | The queue shows both waiting listings. After approval the listing is live on the public site with a 90-day expiry. |
| A-03 | Open the Anna Nagar 1 BHK → Request changes with an empty reason, then with a reason | An empty reason is blocked. With a reason, the owner sees it in the portal and can edit and resubmit. |
| A-04 | Listings → find a live listing by its reference → Pause (with a reason) | It's hidden from the public. The owner can't resume it (the portal offers no Resume button). |
| A-05 | Log in as ops@example.com → Audit log | Entries for A-02 to A-04 with who did it, the action, the listing and the time. The expiry entries show "System" as the actor. |
| A-06 | As ops: Users → suspend priya@example.com, while Priya is logged in on the customer site in another browser | Priya's next action logs her out, and she can't log in again. Reactivate: she can log in again. |
| A-07 | As ops: try to suspend the moderator account, and your own account | Both refused |
| A-08 | As the moderator, try to open Users and the Audit log | No menu links, and the pages say there's no access |

### Notifications

| ID | Steps | Expected result |
|---|---|---|
| N-01 | Log in as the owner on fresh data | The bell shows 2 (expired + expiring). Screen readers announce "Notifications, 2 unread". |
| N-02 | Do A-02 (approve) and B-11 (enquiry on an owner listing); wait up to 1 minute | The owner's bell count goes up by 2, and matching emails appear via "View it:" links. A rejection or change request includes the moderator's reason. |
| N-03 | Click a notification; then "Mark all as read" | It opens the linked page and the count drops by one. Mark all: count 0, "All caught up". |
| N-04 | Profile → untick "Email me about my listings and enquiries" → Save → have a buyer send an enquiry | A website notification appears, but no email is sent. Password-reset emails still arrive (account emails can't be switched off). |

### Reports and complaints

| ID | Steps | Expected result |
|---|---|---|
| RP-01 | Logged out, open a live listing → "Report this listing" | Taken to login with "Log in to report a listing." |
| RP-02 | As Priya, open the villa → Report this listing → Send with no reason; then "Something else" with "bad"; then "Duplicate" | "Choose a reason"; then a request for at least 10 characters; then "Thank you…" with a reference (RP…), and a note that the lister isn't told who reported |
| RP-03 | As Priya, report the Thiruvanmiyur flat (already reported in the sample data) | "You have already reported this (RP000001)…" |
| RP-04 | Priya sends an enquiry to the owner; as the owner, Portal → Enquiries → "Report this buyer" → Spam | Success with a reference |
| RP-05 | Admin app as the moderator → Dashboard and Reports | A Reports section and a menu badge. The queue lists the Thiruvanmiyur flat first (fraud, 2 reports); the 30-hour-old report is marked overdue. |
| RP-06 | Open the Thiruvanmiyur case → Action taken → enter a note → Confirm | "Resolved 2 reports…". No open reports remain; the listing's History shows "took action on 2 reports"; Priya and the owner each get "Update on your report" (on the website and by email), without the note. |
| RP-07 | Open the report about Priya → Dismiss with a note | The case shows her enquiry message as evidence, her status and no email address. The owner is told nothing broke the rules. |
| RP-08 | As ops@example.com, open /reports in the admin app | No Reports menu link; the page says there's no access |

### Account closure

Closing can't be undone, so restart `npm run dev:memory` to get the sample accounts back afterwards.

| ID | Steps | Expected result |
|---|---|---|
| AC-01 | As Priya, send the agent an enquiry; then Account → Profile → "Close my account…" | The form lists what will happen, including "1 open enquiry you sent will be closed…"; the reasons offered suit a buyer ("I found a property") |
| AC-02 | Press "Close my account" with nothing filled in; then with a wrong password and the box ticked | "Enter your password to confirm" and "Tick the box…"; then "That password is not correct." |
| AC-03 | Enter password123 → Close my account | The "Your account is closed" page; the header shows Log in / Sign up; logging in as Priya gives "Incorrect email or password"; the API console shows the email "Your EstateHub account is closed" |
| AC-04 | As the agent, Portal → Enquiries | Priya's enquiry is Closed, from "Closed account", with the message removed, no email link and no "Report this buyer" |
| AC-05 | As the owner, Portal → Profile → close the account | "5 listings will be withdrawn…"; afterwards none of the owner's listings appear in search |
| AC-06 | Admin app: as the moderator open one of the owner's listings; as ops@example.com open Audit log and Users | Status Withdrawn, no photos, no address line, no decision buttons, History "Closed account (Owner) withdrew… The lister closed their account."; the audit log shows "closed their account"; Users lists two Closed accounts with `closed-…@closed.invalid` emails |

---

## 6. Responsive layout and accessibility (manual)

Check in Edge or Chrome DevTools at **375 px** (phone), **768 px** (tablet) and **1280 px** (desktop).

| ID | Check | Expected result |
|---|---|---|
| R-01 | Home, search, listing, login, portal editor and admin queue at all three widths | No sideways scrolling; nothing overlaps; buttons are big enough to tap |
| R-02 | Use only the keyboard (Tab, Shift+Tab, Enter, Space) to search, open a listing, send an enquiry and log out | Every control can be reached and used, and you can always see where the focus is |
| R-03 | Submit forms with errors | Each error is shown next to its field, in text and not only by colour |
| R-04 | Check images and icon buttons (bell, photo arrows, delete) | Photos have alt text; icon-only buttons have a label (e.g. "Move photo 2 earlier") |
| R-05 | Phone width, logged in with unread notifications | The Menu button shows the unread count |

Before launch, also run Lighthouse (Accessibility and Performance) on the home, search and listing pages, and record the scores.

---

## 7. Security checks (manual)

| ID | Check | Expected result |
|---|---|---|
| S-01 | Call `GET /api/admin/users` with no login, then as a buyer | 401, then 403 |
| S-02 | As a second buyer, request another buyer's enquiry by its id | 404; no data |
| S-03 | Edit a listing's `status` field in a PATCH request (DevTools or curl) | The status is ignored, not changed |
| S-04 | Register with `"role": "super_admin"` in the request body | Refused: staff roles can't be chosen at sign-up |
| S-05 | Rate limits: 11 failed logins in 15 minutes; 6 "forgot password" requests in 15 minutes; 6 enquiries in 10 minutes from one buyer | The 11th, 6th and 6th attempts get 429 "Too many…" |
| S-06 | Look at the login cookie in DevTools → Application → Cookies | `HttpOnly` is set (and `Secure` in production) |
| S-07 | Put `<script>alert(1)</script>` in a listing title and an enquiry message, then view them on the site and in the emails | Shown as plain text everywhere; nothing runs |
| S-08 | Open a public listing's API response (`GET /api/properties/:id`) | No street address line, internal storage keys, or the lister's email or phone |
| S-09 | `git log -p` / search each repo for `.env`, passwords or secret keys | No secrets committed; only `.env.example` with empty values |

---

## 8. Release checklist (exit criteria)

A release is ready when:

- [ ] All automated tests pass in all three repos, and both front-end builds succeed
- [ ] Every manual case in sections 5–7 is Pass, or has a recorded, accepted reason
- [ ] No open defects of severity **Blocker** or **Major**
- [ ] Production settings are checked: `NODE_ENV=production`, a strong `JWT_SECRET`, real `SMTP_*`, `CUSTOMER_WEB_URL`, HTTPS
- [ ] Backup and restore procedure written and tried once (after the database is chosen)
- [ ] Privacy and terms pages live; no sample listings or accounts in the production database (BRD section 16)

---

## 9. Reporting defects

For each failure, record:

- **ID** of the test case
- **Steps** you actually took, and the account used
- **Expected** result versus **actual** result (screenshot, or the API response's `error.code`)
- **Severity:**
  - **Blocker:** a main journey can't be completed, or private data is exposed
  - **Major:** a feature is wrong, but there's a way around it
  - **Minor:** a cosmetic or wording problem

---

## 10. Last results

| Date | Server API | Customer web | Admin | Manual |
|---|---|---|---|---|
| 2026-12-13 (account closure) | 184 / 184 pass (11 files) | 29 / 29 pass, build OK | 25 / 25 pass, build OK | Scripted browser run of AC-01 to AC-06 passed, with no page errors; phone width has no sideways scrolling. |
| 2026-12-13 (reports) | 173 / 173 pass (10 files) | 29 / 29 pass, build OK | 25 / 25 pass, build OK | Scripted browser run of RP-01 to RP-07 passed, with no page errors; phone width has no sideways scrolling. |
| 2026-12-13 | 155 / 155 pass (9 files) | 29 / 29 pass, build OK | 25 / 25 pass (2 files) | Scripted browser runs for password reset and notifications passed. The full manual pass in section 5 has not been run yet. |
