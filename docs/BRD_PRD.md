# EstateHub — Product Task Description & Business Requirements

**Document type:** Product Requirements Document (PRD) + Business Requirements Document (BRD)
**Product:** EstateHub
**Version:** 1.0
**Status:** Initial development baseline
**Initial market:** Tamil Nadu, India
**Product model:** Real-estate discovery and lead-generation marketplace
**Technology direction:** MERN stack (MongoDB, Express.js, React, Node.js)

---

## 1. Project overview

EstateHub is a web-based real-estate marketplace that helps people discover residential and commercial properties and connect with property owners or real-estate agents. The first release will focus on **buying and selling properties in Tamil Nadu**. Rental listings are outside the initial release scope.

The platform will have three main applications:

1. **Customer website** — buyers search, filter, view, shortlist and enquire about properties.
2. **Owner/agent portal** — owners and agents register, create and manage listings, respond to enquiries and monitor listing performance.
3. **Admin portal** — authorised staff review users and listings, manage reports, moderate content and oversee platform operations.

All applications use a shared backend API and MongoDB database.

### Product positioning

EstateHub is initially a property discovery and lead-generation platform. It introduces buyers to owners or agents. Unless separately agreed and legally reviewed, EstateHub is not the property seller, legal title certifier, escrow provider or a party to the property transaction.

### Vision

Make property discovery and seller-buyer connections clearer, easier and more trustworthy for people across Tamil Nadu.

---

## 2. Business problem and opportunity

### Problems to solve

- Buyers often need to search across multiple sources to compare available properties.
- Property information may be incomplete, inconsistent or difficult to compare.
- Buyers may struggle to identify the correct owner or authorised agent to contact.
- Owners and agents need a simple way to publish and manage listings.
- Enquiries can be missed when communication is spread across phone calls and messaging apps.
- Platform operators need tools to review listings, handle complaints and reduce misleading content.

### Opportunity

EstateHub can provide one structured platform where property details, search filters, seller/agent contact routes, listing status and enquiry management are organised consistently.

---

## 3. Goals, objectives and success measures

### Business goals

1. Launch a reliable property marketplace for Tamil Nadu.
2. Build an initial supply of genuine, well-described property listings.
3. Generate relevant buyer enquiries for owners and agents.
4. Create revenue through listing packages and paid property promotion.
5. Establish trust through moderation, clear status labels and transparent platform policies.

### Product goals

- Make it easy to search by location, property type and budget.
- Make property cards and detail pages easy to understand.
- Give owners and agents a straightforward listing workflow.
- Give admins practical moderation and support tools.
- Provide a responsive, accessible experience on mobile, tablet and desktop.

### Key performance indicators (KPIs)

Track these from launch; establish targets after baseline data is available.

- Number of approved active listings.
- Number of registered buyers, owners and agents.
- Search-to-property-detail click-through rate.
- Property-detail-to-enquiry conversion rate.
- Number of qualified enquiries per active listing.
- Median time from listing submission to moderation decision.
- Percentage of listings with complete required information.
- Paid listing package conversion and renewal rate.
- Featured listing revenue.
- Complaint rate and confirmed misleading-listing rate.
- Website performance, uptime and API error rate.

Do not populate the website with invented listing counts, ratings, testimonials or market statistics.

---

## 4. Scope

### In scope for the initial release (MVP)

**Customer website**

- Home page and navigation.
- Search by city/area, property category, budget and other supported attributes.
- Search results with filters, sorting and pagination.
- Property detail page with images, price, area, features and contact/enquiry options.
- Buyer registration, login and logout.
- Buyer profile.
- Favourites/shortlist.
- Enquiry submission and enquiry history.
- Responsive desktop, tablet and mobile layouts.

**Owner/agent portal**

- Registration and login.
- Profile and contact information management.
- Agent details and registration information where applicable.
- Create, edit, preview, submit and manage property listings.
- Upload and manage property images.
- View listing moderation status.
- View and respond to enquiries, using approved contact workflows.
- View basic listing performance metrics.
- View listing package and promotion options.

**Admin portal**

- Secure admin login and role-based access.
- Dashboard with operational metrics.
- Review, approve, reject, pause or remove listings.
- Review user and agent accounts.
- Manage property categories, locations and configurable options.
- Review reported listings and complaints.
- Manage listing packages and promotion placements.
- Audit important administrative actions.

**Backend**

- REST API using Node.js and Express.
- MongoDB with Mongoose.
- Authentication and role-based authorisation.
- Image upload integration with a secure storage provider.
- Input validation, error handling, logging and rate limiting.
- API documentation and automated tests.

### Out of scope for MVP

- Rental properties.
- Property buying/selling transaction execution.
- Escrow, deposits or payment custody.
- Legal title verification or legal advice.
- Loan approval or mortgage underwriting.
- Automated property valuation presented as authoritative.
- Native Android/iOS applications.
- Multi-state expansion outside Tamil Nadu.
- Complex CRM, accounting or ERP functionality.
- AI-based recommendations unless separately approved.

Out-of-scope items may be considered in later releases after business validation and legal review.

---

## 5. User roles and permissions

### 5.1 Visitor (not logged in)

Can:
- Browse public pages.
- Search and view published listings.
- View public owner/agent profile information approved for display.
- Start registration or login.

Cannot:
- Save favourites to an account.
- View private enquiry history.
- Create or manage listings.

### 5.2 Buyer/customer

Can:
- Manage own profile.
- Search and view published properties.
- Save and remove favourites.
- Submit enquiries and visit requests.
- View own submitted enquiries and their statuses.
- Manage communication preferences and consent.

Cannot:
- Edit another user's information.
- Publish property listings unless separately approved for an owner role.
- Access admin or other users' private data.

### 5.3 Property owner

Can:
- Manage own owner profile.
- Create and manage own property listings.
- Submit listings for moderation.
- View moderation decisions and listing performance.
- Receive and manage enquiries for own listings.

Cannot:
- Manage another owner's listings.
- Approve own listings.
- Access admin-only information.

### 5.4 Agent

Can:
- Manage own agent profile and relevant registration details.
- Create/manage listings they are authorised to advertise.
- Associate listings with an owner where the workflow supports it.
- Receive and manage enquiries for assigned listings.
- View listing performance.

Must provide accurate information and any applicable authorisation/registration details. The platform's checks must not be described as a legal guarantee.

### 5.5 Admin / moderator / support

Permissions should be separated by role:

- **Moderator:** review and moderate listings and reported content.
- **Support:** manage support cases and assist users without unrestricted access to sensitive data.
- **Operations admin:** manage categories, locations, packages and operational settings.
- **Super admin:** manage admin users, permissions and critical configuration.

Use least-privilege access. Record sensitive administrative actions in an audit log.

---

## 6. Business requirements (BR)

| ID | Business requirement | Priority |
|---|---|---|
| BR-01 | EstateHub shall support buying and selling property listings in Tamil Nadu for MVP. | Must |
| BR-02 | The platform shall support buyers, owners, agents and internal administrators. | Must |
| BR-03 | Visitors shall be able to search and view published properties without creating an account. | Must |
| BR-04 | Buyers shall be able to submit enquiries about published listings. | Must |
| BR-05 | Owners and agents shall be able to create and manage listings subject to moderation. | Must |
| BR-06 | Listings shall not become publicly visible until approved under the moderation workflow. | Must |
| BR-07 | Admins shall be able to review, approve, reject, pause and remove listings with a recorded reason. | Must |
| BR-08 | Buyers shall be able to save and manage favourite properties. | Should |
| BR-09 | Owners/agents shall be able to see enquiries related to listings they manage. | Must |
| BR-10 | EstateHub shall support paid listing packages. | Should |
| BR-11 | EstateHub shall support paid featured/promoted placements with clear labels. | Should |
| BR-12 | Any transaction-based commission shall only be charged where a valid agreement and legally reviewed operating model support it. | Later / conditional |
| BR-13 | Users shall be shown clear privacy, terms, consent and contact information. | Must |
| BR-14 | The platform shall provide reporting and complaint-handling workflows. | Must |
| BR-15 | The platform shall distinguish identity checks, agent registration checks, listing authorisation review and property-document review. | Must |
| BR-16 | The platform shall not claim legal title verification unless a defined, competent and documented verification process supports that claim. | Must |
| BR-17 | The platform shall support operational reporting for listings, users, enquiries and revenue. | Should |

---

## 7. Functional requirements (FR)

### 7.1 Public website and homepage

- **FR-001:** Display EstateHub branding, navigation and primary calls to action.
- **FR-002:** Provide entry points for Buy Property, locations and listing a property.
- **FR-003:** Display property categories such as apartments, independent houses, plots/land and commercial property.
- **FR-004:** Display featured listings only when they are approved and have an active promotion.
- **FR-005:** Display supported Tamil Nadu locations.
- **FR-006:** Display explanatory trust and "how it works" content.
- **FR-007:** Display real testimonials only when genuine, permissioned testimonials exist. Use clearly marked placeholders in design prototypes only.

### 7.2 Search and results

- **FR-010:** Search published listings by city and area.
- **FR-011:** Filter by property type, minimum/maximum price, bedrooms, area and other available attributes.
- **FR-012:** Sort by supported criteria such as newest, price low-to-high and price high-to-low.
- **FR-013:** Show result count based on actual matching records.
- **FR-014:** Support pagination or incremental loading.
- **FR-015:** Show an empty state when no properties match and provide a way to revise filters.
- **FR-016:** Preserve search filters when a user opens a listing and returns to results, where practical.

### 7.3 Property detail

- **FR-020:** Display title, asking price, location, property type and listing reference.
- **FR-021:** Display property images and a gallery.
- **FR-022:** Display available specifications such as bedrooms, bathrooms, built-up area, plot area, floor and facing, where relevant.
- **FR-023:** Display description, amenities and other submitted property details.
- **FR-024:** Display seller/agent contact details according to privacy and consent settings.
- **FR-025:** Allow buyers to submit an enquiry or request a visit.
- **FR-026:** Display a clear listing status and any applicable promotion label.
- **FR-027:** Show similar listings only from eligible published listings.

### 7.4 Buyer account

- **FR-030:** Register with validated contact details and required consent.
- **FR-031:** Log in and log out securely.
- **FR-032:** Support password reset or another approved account-recovery method.
- **FR-033:** Allow buyers to update permitted profile fields.
- **FR-034:** Allow buyers to add/remove favourites.
- **FR-035:** Allow buyers to view their own enquiry history and statuses.
- **FR-036:** Allow buyers to request account closure and handle their data according to applicable policy and law.

### 7.5 Owner/agent portal

- **FR-040:** Register and authenticate owner/agent accounts.
- **FR-041:** Capture required profile details and role-specific information.
- **FR-042:** Create a listing as a draft.
- **FR-043:** Validate required fields before submission.
- **FR-044:** Upload, reorder and remove listing images.
- **FR-045:** Preview a listing before submitting it.
- **FR-046:** Submit a listing for moderation.
- **FR-047:** Show statuses such as Draft, Submitted, Under Review, Changes Requested, Approved, Rejected, Paused, Expired and Sold.
- **FR-048:** Allow edits; material edits may return a published listing to moderation.
- **FR-049:** Allow owners/agents to pause or mark a listing sold, subject to platform rules.
- **FR-050:** Show enquiries associated with the user's authorised listings.
- **FR-051:** Show basic listing views and enquiry metrics when tracking is implemented.

### 7.6 Admin and moderation

- **FR-060:** Provide admin authentication and role-based permissions.
- **FR-061:** Provide a queue of listings awaiting review.
- **FR-062:** Allow moderators to inspect listing fields and images.
- **FR-063:** Allow approve, reject, request changes, pause and remove actions.
- **FR-064:** Require a reason for rejection, pause or removal.
- **FR-065:** Notify the listing owner/agent of moderation outcomes.
- **FR-066:** Allow admins to review user reports and complaints.
- **FR-067:** Allow authorised admins to manage categories, locations and package settings.
- **FR-068:** Record key admin actions with actor, action, target and timestamp.

### 7.7 Enquiries and visit requests

- **FR-070:** Capture the property, buyer, contact details, message and consent context for each enquiry.
- **FR-071:** Generate a unique enquiry reference.
- **FR-072:** Notify the relevant owner/agent through configured channels.
- **FR-073:** Allow authorised listing managers to update enquiry status.
- **FR-074:** Prevent users from accessing enquiries that do not belong to them or their managed listings.
- **FR-075:** Provide spam prevention, rate limits and duplicate-enquiry handling.

### 7.8 Packages and promotions

- **FR-080:** Admins can configure package names, duration, price, listing limits and benefits.
- **FR-081:** The system can record package purchase and entitlement status.
- **FR-082:** A featured listing must have an active, valid promotion entitlement.
- **FR-083:** Paid placements must be visibly labelled as Featured, Promoted or Sponsored as appropriate.
- **FR-084:** Payment processing, refunds, invoices and tax handling must be implemented only after provider, accounting and legal requirements are confirmed.
- **FR-085:** Do not represent a listing as promoted after its promotion expires.

---

## 8. Core business workflows

### 8.1 Buyer journey

1. Visitor opens EstateHub.
2. Visitor searches by location, category and budget.
3. System returns published listings matching the criteria.
4. Visitor opens a property detail page.
5. Visitor may register/login to save the property.
6. Visitor submits an enquiry or visit request.
7. System stores the enquiry and notifies the relevant owner/agent.
8. Buyer can view the enquiry in their account.

### 8.2 Owner/agent listing journey

1. User registers as owner or agent.
2. User completes required profile information.
3. User creates a property listing draft.
4. User adds property details, location, price and images.
5. System validates required fields.
6. User submits listing for moderation.
7. Moderator approves, rejects or requests changes.
8. Approved listing becomes publicly searchable.
9. Owner/agent receives enquiries and manages listing status.
10. Listing expires, is paused or is marked sold according to platform rules.

### 8.3 Moderation journey

1. New/edited listing enters moderation queue.
2. Moderator checks completeness, prohibited content, duplicate indicators and submitted authorisation evidence.
3. Moderator records decision and reason.
4. System updates listing status.
5. System notifies the submitter.
6. Audit log records the action.

### 8.4 Promotion journey

1. Owner/agent views available packages.
2. User selects a package or promotion.
3. System displays price, duration, benefits and terms.
4. User confirms purchase.
5. Payment provider processes payment, if enabled.
6. System records payment result and entitlement.
7. Eligible listing receives a promotion label for the active period.
8. Promotion automatically expires at the end of its validity.

---

## 9. Data requirements and proposed entities

Use MongoDB collections with Mongoose schemas. Exact schema design should be finalised during technical design.

### Core entities

- **User:** name, email/phone, password hash or identity-provider reference, role, account status, consent records, timestamps.
- **BuyerProfile:** user reference and buyer-specific preferences, if needed.
- **OwnerAgentProfile:** user reference, profile type, business/contact details, registration details where applicable, review status.
- **Property:** listing owner/agent references, title, description, category, transaction type (sale), price, address/location fields, specifications, amenities, images, status, moderation fields, timestamps.
- **PropertyImage:** property reference, storage key/URL, order, metadata and moderation state.
- **Favourite:** buyer reference, property reference, created date.
- **Enquiry:** buyer/contact reference, property reference, recipient owner/agent, message, consent context, status, timestamps.
- **VisitRequest:** enquiry/property reference, requested date/time range, status and notes.
- **Package:** name, price, duration, listing allowance, features, active status.
- **Subscription/Entitlement:** user, package, start/end dates, status and usage.
- **Promotion:** property, promotion type, start/end dates, payment/entitlement reference, status.
- **Payment:** provider reference, amount, currency, status, purpose, timestamps; never store raw card data.
- **Report/Complaint:** reporter, target listing/user, reason, evidence references, status and resolution.
- **AdminAuditLog:** actor, action, target, reason, timestamp and relevant metadata.
- **Location:** state, district, city, locality and normalised searchable values.

### Data rules

- Use stable ObjectId references and indexes for common queries.
- Store money as integer minor units (e.g. paise) or a carefully defined decimal representation; do not use imprecise floating-point arithmetic for payment calculations.
- Store timestamps consistently in UTC and display in the user's local time zone.
- Validate all input on the server, even when the frontend validates it.
- Keep personal data limited to what the service needs.
- Define retention, deletion, backup and access rules before production launch.

---

## 10. Non-functional requirements (NFR)

### Security and privacy

- Passwords must be securely hashed using a current, accepted password-hashing algorithm.
- Use HTTPS in production.
- Use secure session or token handling, secure cookies where applicable, CSRF protection where relevant and refresh-token rotation/revocation if using refresh tokens.
- Enforce server-side role and ownership checks on every protected endpoint.
- Validate and sanitise user input; protect against injection, XSS, CSRF and common web vulnerabilities.
- Apply rate limiting to authentication, enquiry and other abuse-prone endpoints.
- Restrict file types and sizes; scan or moderate uploads as appropriate.
- Do not expose private contact or account data through public APIs.
- Maintain backups, restore procedures and security logs.
- Provide privacy notice, terms, consent and user-rights workflows appropriate to applicable law.

### Performance

- Use pagination and indexed queries.
- Optimise and resize images; use a CDN or image service where appropriate.
- Avoid loading full-resolution galleries in search cards.
- Set and measure performance budgets before launch.
- Target good Core Web Vitals on representative mobile devices and networks.

### Reliability and maintainability

- Use consistent API response and error formats.
- Add structured server logs and monitoring.
- Include automated tests for critical workflows.
- Maintain development, staging and production environments.
- Keep secrets in environment variables/secret management, never committed to source control.
- Document deployment, rollback and backup procedures.

### Accessibility and usability

- Use semantic HTML and accessible labels.
- Support keyboard navigation and visible focus states.
- Maintain sufficient text/background contrast.
- Provide meaningful image alt text.
- Ensure form errors are clear and associated with their fields.
- Design responsive layouts for mobile, tablet and desktop.

---

## 11. UI/UX and Figma deliverables

Create the Figma file `EstateHub – Customer Website UI/UX – V1` with the following pages:

1. Cover and project overview.
2. Design system: colours, typography, spacing, grid, radii and shadows.
3. Components: navigation, buttons, inputs, property cards, badges, filters, modals and alerts.
4. Customer homepage — desktop.
5. Homepage — tablet and mobile.
6. Search results — desktop and responsive.
7. Property details — desktop and responsive.
8. Authentication — login, registration and password recovery.
9. Buyer dashboard — overview, favourites and enquiries.
10. Prototype flows and developer handoff.

### Recommended design frame sizes

| Breakpoint | Frame | Grid |
|---|---|---|
| Desktop | 1440 × 900 | 12 columns, 80 px margins, 24 px gutters |
| Laptop | 1280 px width | 12 columns |
| Tablet | 768 px width | 8 columns, 32 px margins, 20 px gutters |
| Mobile | 390 × 844 | 4 columns, 20 px margins, 16 px gutters |
| Small mobile | 360 px width | 4 columns |

### Brand design baseline

- Navy: `#142B4A`
- Teal: `#0E9F9A`
- Gold: `#D7A84B`
- Page background: `#F7F9FC`
- White: `#FFFFFF`
- Border: `#E5E7EB`
- Main text: `#1F2937`
- Muted text: `#6B7280`
- Typeface: Inter (confirm language coverage and fallback fonts for Tamil content).

### Customer-facing screen list

1. Homepage.
2. Search results.
3. Property detail.
4. Buyer registration.
5. Buyer login.
6. Password recovery.
7. Buyer dashboard.
8. Favourites.
9. Enquiry history.
10. Contact/enquiry confirmation.

### Owner/agent screen list

1. Owner/agent registration.
2. Login.
3. Dashboard.
4. Profile and verification information.
5. My properties.
6. Create/edit property.
7. Image management.
8. Listing preview and submission.
9. Moderation status and feedback.
10. Enquiries.
11. Packages and promotions.
12. Listing performance.

### Admin screen list

1. Admin login.
2. Operations dashboard.
3. Listing moderation queue.
4. Listing review detail.
5. User management.
6. Agent review.
7. Reports and complaints.
8. Categories and locations.
9. Packages and promotions.
10. Audit log.

Use Auto Layout for reusable components and responsive sections. Define component variants and interactive states: default, hover, focus, active, disabled, loading, error and success.

---

## 12. Suggested technology architecture

### Frontend

- React with Vite.
- React Router for routing.
- A consistent component library and design tokens.
- React Hook Form or an equivalent form approach.
- A query/cache library such as TanStack Query if appropriate.
- Responsive CSS using CSS Modules, Tailwind or another consistent system.

### Backend

- Node.js and Express.js.
- MongoDB and Mongoose.
- REST API with versioned routes (e.g. `/api/v1`).
- Authentication and role-based authorisation middleware.
- Centralised validation, error handling and logging.
- Image storage through a dedicated object-storage/image service.

### Suggested repository structure

```text
estatehub/
  customer-web/
    src/
      assets/
      components/
      sections/
      pages/
      hooks/
      services/
      store/
      styles/
  owner-portal/
    src/
      components/
      pages/
      services/
      styles/
  admin-portal/
    src/
      components/
      pages/
      services/
      styles/
  server/
    src/
      config/
      controllers/
      middleware/
      models/
      routes/
      services/
      validators/
      utils/
      app.js
      server.js
  docs/
    BRD.md
    PRD.md
    SRS.md
    API_SPEC.md
    DATA_MODEL.md
    TEST_PLAN.md
  README.md
  .gitignore
```

For an early MVP, the three frontend experiences may share a monorepo and common UI packages. Keep role-specific routes and permissions separated even if they share a codebase.

> **Implementation note:** this project uses three repositories — `estatehub-server`, `estatehub-customer-web` (customer site plus the owner/agent portal under `/portal`) and `estatehub-admin`.

---

## 13. API module outline

Use `/api/v1` as the API prefix.

| Module | Example endpoint | Purpose |
|---|---|---|
| Auth | `POST /auth/register` | Register account |
| Auth | `POST /auth/login` | Authenticate |
| Auth | `POST /auth/logout` | End session |
| Auth | `POST /auth/forgot-password` | Start recovery |
| Users | `GET /users/me` | Current user profile |
| Users | `PATCH /users/me` | Update own profile |
| Properties | `GET /properties` | Search published listings |
| Properties | `GET /properties/:id` | Get property details |
| Properties | `POST /properties` | Create owner/agent draft |
| Properties | `PATCH /properties/:id` | Update authorised listing |
| Properties | `POST /properties/:id/submit` | Submit for review |
| Properties | `POST /properties/:id/favourite` | Add favourite |
| Enquiries | `POST /enquiries` | Submit buyer enquiry |
| Enquiries | `GET /enquiries/mine` | View own enquiries |
| Owner portal | `GET /owner/properties` | List managed properties |
| Admin | `GET /admin/moderation` | Moderation queue |
| Admin | `POST /admin/properties/:id/decision` | Record moderation decision |
| Packages | `GET /packages` | View available packages |
| Promotions | `POST /promotions` | Request a promotion |

This is an endpoint outline, not a final API contract. Define request/response schemas, validation, permissions, error codes and pagination before implementation.

---

## 14. Sample property content for prototypes

The following are **fictional design examples only**. They must never be published as real properties or used as market-price evidence.

| Sample title | Location | Type | Illustrative price | Area |
|---|---|---|---:|---:|
| Premium 3 BHK Apartment | Saravanampatti, Coimbatore | Apartment | ₹85 lakh | 1,450 sq ft |
| Independent 4 BHK Villa | Anna Nagar, Chennai | Villa | ₹2.4 crore | 2,400 sq ft |
| Residential Plot | Madurai | Plot | ₹42 lakh | 1,200 sq ft |
| Commercial Office Space | Tiruppur | Commercial | ₹1.1 crore | 1,800 sq ft |

Before launch, replace every prototype listing with real listings submitted by authorised users and reviewed under the platform's published rules.

---

## 15. Legal, compliance and trust requirements

This section is a product planning checklist, not legal advice. Obtain advice from qualified Indian/Tamil Nadu legal, tax and compliance professionals before launch.

- Assess applicability of the Real Estate (Regulation and Development) Act, 2016 (RERA), Tamil Nadu RERA requirements, and any registration or advertising obligations for the platform, projects and agents.
- Define what evidence is required before an owner or agent may advertise a property.
- Do not imply that EstateHub has verified legal title, encumbrances, approvals or ownership unless a competent, documented process actually performs those checks.
- Use precise labels, for example:
  - Contact details verified.
  - Agent registration details checked.
  - Listing information reviewed.
  - Documents submitted.
  - Property document review completed (only if a defined review has actually occurred).
- Assess obligations under India's Digital Personal Data Protection Act, 2023 and applicable rules/commencement notifications. Implement appropriate notice, consent, purpose limitation, security, retention and grievance processes.
- Publish Terms of Use, Privacy Policy, Listing Policy, Promotion Terms, Refund/Cancellation Policy and Grievance Contact details as applicable.
- Define prohibited content, duplicate listing rules, impersonation handling, complaint escalation and takedown procedures.
- Make paid/sponsored placement labels clear.
- Establish payment, invoice, GST and consumer-protection requirements with professional advice before accepting payments.
- Do not collect or store payment-card details directly; use a compliant payment provider if payments are introduced.

---

## 16. Acceptance criteria for MVP

The MVP is ready for controlled release when all the following are true:

### Customer experience

- A visitor can search published properties by location and key filters.
- Search results show only eligible published listings.
- A visitor can open a property detail page and see the submitted public information.
- A buyer can register, log in and log out.
- A buyer can save/remove favourites.
- A buyer can submit an enquiry and see it in their own enquiry history.
- The site works at desktop, tablet and mobile widths.

### Owner/agent experience

- An owner/agent can register and sign in.
- An authorised user can create and edit a draft listing.
- Required fields and image constraints are validated.
- A user can submit a listing for review.
- The user can see moderation status and decision feedback.
- A user can view enquiries for listings they are authorised to manage.

### Admin experience

- Admins can sign in with role-appropriate permissions.
- Moderators can review, approve, reject or request changes to listings.
- Rejection/pause/removal requires a reason.
- Admin actions are logged.
- Unauthorised users cannot access admin routes or APIs.

### Security and operations

- Server-side access controls are tested.
- Common validation and abuse protections are implemented.
- Secrets are not committed to the repository.
- Backups and a restore procedure are documented.
- Privacy and terms pages are available before public launch.
- No fictional listings, fake reviews or invented statistics appear in production.

---

## 17. Testing requirements

Create test cases for:

- Registration, login, logout and password recovery.
- Role and ownership permissions.
- Search filters, sorting, pagination and empty results.
- Property creation, editing, submission and moderation.
- Image upload validation and failure handling.
- Favourites and enquiry submission.
- Enquiry privacy and access control.
- Package entitlement and promotion expiry, if enabled.
- Admin audit logs.
- Responsive layouts and accessibility.
- API validation, error handling, rate limiting and security controls.
- Backup and restore.

Use unit tests for business logic, integration tests for APIs and end-to-end tests for the main buyer, owner/agent and admin journeys.

---

## 18. Development phases and task plan

The schedule below is an indicative sequence for planning. Actual duration depends on team size, experience, integrations and scope.

### Phase 0 — Discovery and setup

- Confirm business model, user roles and MVP scope.
- Confirm legal/compliance questions for professional review.
- Create repository and development workflow.
- Create project README and environment setup.
- Define coding standards, branching and issue tracking.

**Deliverables:** approved scope, backlog, architecture decision record, repository setup.

### Phase 1 — UX/UI design

- Complete design tokens and reusable components.
- Design homepage at desktop, tablet and mobile.
- Design search results and property details.
- Design login, registration and buyer dashboard.
- Design owner/agent and admin workflows.
- Review prototypes with potential users.

**Deliverables:** Figma designs, clickable prototype, component specifications.

### Phase 2 — Backend foundation

- Set up Express server and MongoDB connection.
- Create models and validation.
- Implement authentication and role permissions.
- Implement error handling, logging and API documentation.
- Set up image storage integration.

**Deliverables:** working API foundation and tested data models.

### Phase 3 — Customer website

- Build homepage and shared components.
- Build property search and filters.
- Build property details and gallery.
- Build authentication and buyer profile.
- Build favourites and enquiries.

**Deliverables:** usable buyer-facing marketplace.

### Phase 4 — Owner/agent portal

- Build owner/agent registration and profile.
- Build listing creation and editing.
- Build image upload and preview.
- Build submission and status tracking.
- Build enquiry management.

**Deliverables:** end-to-end listing management.

### Phase 5 — Admin portal

- Build admin authentication and permissions.
- Build moderation queue and review screen.
- Build user/agent management.
- Build complaints and reports.
- Build packages and promotions configuration if included.

**Deliverables:** operational admin tools.

### Phase 6 — QA, security and launch

- Run functional, responsive, accessibility and security testing.
- Fix defects and test critical journeys.
- Prepare production hosting, domain, monitoring and backups.
- Publish policies and support contact.
- Load only genuine, authorised listings.
- Conduct controlled launch and monitor KPIs.

**Deliverables:** production-ready MVP and launch checklist.

---

## 19. Prioritised backlog

### Must have

- Project setup and environments.
- Authentication and role-based access.
- Public homepage.
- Property search and detail pages.
- Owner/agent listing creation and editing.
- Listing moderation.
- Buyer enquiries.
- Admin moderation tools.
- Responsive design.
- Privacy, terms and basic reporting workflows.

### Should have

- Buyer favourites and dashboard.
- Owner/agent enquiry dashboard.
- Image gallery management.
- Search sorting and advanced filters.
- Listing analytics.
- Paid listing packages.
- Featured property promotions.

### Could have

- Map-based search.
- Saved searches and alerts.
- Tamil-language UI.
- Agent public profile pages.
- Lead assignment and team accounts.
- Recommendations based on user-selected preferences.

### Won't have in MVP

- Rentals.
- Transaction/escrow management.
- Loan processing.
- Native mobile apps.
- Automated legal verification.
- Automated property valuation.

---

## 20. Risks, assumptions and open decisions

### Risks

- Fake, duplicate or misleading listings can damage trust.
- RERA or other regulatory obligations may affect platform operations and advertising.
- Low initial listing supply may reduce buyer engagement.
- Poor lead quality or slow seller response may reduce conversion.
- Image storage and search performance may become expensive at scale.
- Personal data or account security incidents may create legal and reputational harm.
- Payment disputes may arise if packages and promotion terms are unclear.

### Assumptions

- Tamil Nadu is the first market.
- Buying and selling are the only MVP transaction types.
- Owners and agents are both supported.
- EstateHub initially connects buyers and sellers/agents rather than executing transactions.
- The first release is a responsive web application.
- The product uses a MERN-oriented architecture.

### Decisions to confirm before implementation

1. Is buyer registration mandatory for enquiries, or can visitors enquire with verified contact details?
2. Which districts/cities are included in the first launch?
3. What evidence is required for owner authority and agent eligibility?
4. Which property categories and mandatory fields are required?
5. Will package payments be enabled at launch or after validation?
6. Which payment provider, image storage provider, email and SMS/WhatsApp services will be used?
7. Who handles support, complaints and moderation, and what are the service-level targets?
8. What exact privacy, retention and deletion rules apply?
9. What is the policy for listing expiry, renewals, edits and sold properties?
10. Will Tamil and English be supported at launch?

---

## 21. Definition of done

A feature is complete only when:

- Its business rule and acceptance criteria are documented.
- UI states are designed (loading, empty, error, success and disabled where relevant).
- Frontend validation and server-side validation are implemented.
- Authentication, authorisation and data ownership checks are tested.
- Relevant unit/integration/end-to-end tests pass.
- Accessibility and responsive behaviour are checked.
- Errors are logged without exposing secrets or unnecessary personal data.
- API and user-facing behaviour are documented.
- Product owner or designated reviewer accepts the feature.

---

## 22. Immediate first tasks for the founder/developer

Start in this order:

1. Create the EstateHub repository and add this document under `docs/BRD_PRD.md`.
2. Confirm the open business decisions in Section 20.
3. Create an MVP backlog from Section 19 in GitHub Projects, Jira or a similar tracker.
4. Create the Figma file and complete the design system and customer homepage.
5. Design the search results and property detail screens.
6. Finalise the database model and API contract before building dependent screens.
7. Build authentication and role/permission foundations.
8. Build the property listing and moderation workflow.
9. Build buyer search, details and enquiry journey.
10. Build owner/agent and admin portals.
11. Test all three user journeys end to end.
12. Complete legal, privacy, security and operational readiness checks before public launch.

**First milestone:** A buyer can find a real approved property and submit an enquiry; an authorised owner/agent can receive that enquiry; and an admin can moderate the listing safely.

---

## 23. Glossary

- **MVP:** Minimum Viable Product — the smallest release that delivers the core business value.
- **BRD:** Business Requirements Document — why the business needs the product and what outcomes it expects.
- **PRD:** Product Requirements Document — product scope, users, features and acceptance criteria.
- **SRS:** Software Requirements Specification — detailed system behaviour and technical requirements.
- **Lead/enquiry:** A buyer's expression of interest in a property.
- **Listing moderation:** Review of submitted property content before it is published.
- **Featured/promoted listing:** A listing given paid or otherwise authorised promotional placement, clearly labelled.
- **RBAC:** Role-Based Access Control — permissions based on a user's role.
- **RERA:** Real Estate (Regulation and Development) Act and relevant state-level regulatory framework.

---

**Document owner:** EstateHub product owner
**Review cadence:** Review scope, risks and open decisions at the end of each development phase.
**Important:** This document is a starting baseline. Confirm business decisions, detailed workflows, legal obligations, API contracts and acceptance criteria with the responsible stakeholders before production implementation.
