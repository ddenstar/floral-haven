# Floral Haven — Project Status

_Audit date: 2026-12-12 · Base: `ai-agent-workspace` @ `9851276` · Working branch: `dev/project-completion`_

## 1. Architecture

| Layer | Location | Notes |
|---|---|---|
| Frontend | `aurelia-floral-react/` | React 18 + Vite 6, plain CSS (`styles.css`, ~2,600 lines), `lucide-react` icons. Hash routing in `App.jsx`. Vite `base` is `/floral-haven/`. Dev proxy sends `/floral-haven/api` and `/floral-haven/uploads` to `localhost:5000`. |
| Backend | `backend/` | Express 5 single file (`server.js`). better-sqlite3 (`backend/orders.db`). JWT auth (bcryptjs). multer uploads to `backend/uploads/`. Checkout logic lives in `checkout.js` and is unit-tested. |
| Deploy | `.github/workflows/deploy.yml` | On push to `main`, deploys **only the frontend** to GitHub Pages. No backend hosting is defined, and `VITE_API_URL` is not set at build time. |

**Required backend env vars (undocumented, no `.env.example`):** `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (bcrypt). The port is hard-coded to 5000.

### Database schema (created and migrated at startup in `server.js`)
- **products**: id, name, price, image_key, tag, category (default `'Flowers'`), description, stock, active, created_at. Six starter products are seeded when the table is empty.
- **orders**: id, items (JSON snapshot), subtotal, created_at, customer_id, customer (JSON), status (default `'New'`), discount, points_redeemed, total.
- **customers**: id, name, email (unique), password_hash, phone, points, created_at.
- **add_ons**: id, name (unique), price (nullable), active. Seeded inactive: Teddy Bear, Balloons, Chocolates.
- **setup_requests**: id, request_type, setup_id, setup_title, setup_image, customer_name, contact, event_date, location, budget, notes, created_at.
- **checkout_requests**: request_id, fingerprint, response. Makes checkout idempotent (created in `checkout.js`).

### API endpoints
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/products` | — | Active products |
| GET | `/api/add-ons` | — | Enabled, priced extras |
| POST | `/api/orders` | optional customer | Atomic checkout (stock, rewards, idempotency) |
| POST | `/api/setup-requests` | — | Decor/event setup enquiry |
| POST | `/api/customers/register`, `/api/customers/login` | — | Customer auth (7-day JWT) |
| GET | `/api/customers/me`, `/api/customers/me/orders` | customer | Profile, points, order history |
| POST | `/api/admin/login` | — | Admin auth (env credentials, 8-hour JWT) |
| GET | `/api/orders` | admin | All orders |
| PATCH | `/api/orders/:id/status` | admin | New → Preparing → Ready → Out for Delivery → Delivered |
| GET/POST | `/api/admin/products` | admin | List all / create |
| PATCH/DELETE | `/api/admin/products/:id` | admin | Edit / hide (soft delete) |
| DELETE | `/api/admin/products/:id/permanent` | admin | Hard delete |
| POST | `/api/admin/upload` | admin | Product image upload (≤5 MB, jpg/png/webp) |
| GET/PATCH | `/api/admin/add-ons[/:id]` | admin | Manage extras |
| GET | `/api/admin/setup-requests` | admin | View setup requests |

## 2. Feature status

### Completed (working end-to-end locally)
- Storefront home: hero, categories, best sellers, search with accent-insensitive matching, category filters
- Product detail page with quantity, stock display and add-on selection
- Cart drawer with per-combination rows (product + extras) and stock-capped quantities
- Checkout: server-verified prices, atomic stock decrement, idempotent retries, reward redemption (500 pts → $5, 1000 pts → $15), 1 point per $1 earned
- Customer registration, login, account page (profile, points progress, order history with extras)
- Admin login, orders dashboard with status updates and item images, product CRUD with image upload, hide/restore/sold-out, add-on pricing and availability
- Decor and Events setup galleries with request form, stored in the backend and shown in the admin Requests tab
- Unit tests for checkout (8 tests)

### Partially completed
- **API base URL handling is inconsistent across three strategies**, so the site works only on the dev machine:
  - `App.jsx` and `SetupRequestForm.jsx` use `VITE_API_URL` and fall back to `http://localhost:5000`.
  - `Admin.jsx` (most calls) and `AdminLogin.jsx` hard-code `http://localhost:5000`.
  - `CustomerLogin.jsx` and `CustomerAccount.jsx` use relative `/floral-haven/api/...`, which only works through the Vite dev proxy.
- **Uploaded image URLs** are saved as absolute `http://localhost:5000/uploads/...`. `Admin.jsx` normalizes them via `resolveProductImage`, but the storefront (`App.jsx`) does not.
- **iPad/HTTP support**: `ipadSupport.createCheckoutId` exists, but checkout still calls `crypto.randomUUID()` directly. That call is unavailable on plain-HTTP LAN origins, so checkout fails there.
- **Setup-request tests** (`requests.test.js`) don't exercise `server.js`. They use a mock server and an in-memory table, and the date regex is double-escaped, so only rejection paths are checked. `server.js` can't be imported in tests because it opens `orders.db` and calls `listen` at load time.
- **Category filters**: seeded products have category `Flowers`, so every filter except "All" shows 0 items until an admin recategorizes them.
- **Admin product edit** cannot change the image or tag. New products require an upload and can't use the built-in image catalog.
- **Order totals in admin** show `subtotal` instead of `total`, so the rewards discount isn't reflected. The customer account recomputes the total instead of reading the stored `total`.
- **Delivery pricing**: the announcement promises free delivery over $95 and the cart says "Delivery and taxes are calculated at checkout," but no delivery fee or tax is ever calculated.

### Missing
- Online payment (orders are placed with no payment step)
- Production backend hosting and a production API URL. The GitHub Pages build talks to `localhost:5000`.
- Sections linked from the main nav: `#custom-order`, `#faq`, `#gallery`. "Our Story" (`#about`) points at the newsletter block.
- Newsletter signup (the form does nothing), real social links (`href="#"`), verified testimonials, real setup photos
- Order or request notifications to the shop and customer (email/SMS)
- Customer password reset and profile editing
- Setup-request status workflow in admin (contacted, quoted, booked…)
- `.env.example` / setup README (the README still describes the "Aurelia Floral" template)
- Frontend tests and linting

## 3. Defects and risks found

**Data / repo safety**
1. `.gitignore` does **not** cover `backend/uploads/`, `*.db-wal`/`*.db-shm`, backups (`*.bak`), or `.env.*` variants. Uploaded files could be committed by accident.
2. A stray root `package-lock.json` is named for the frontend and contains no packages.

**Security**
3. Upload filename extension comes from the client's `originalname`, and the type check trusts the client-sent MIME type. A file such as `x.html` sent as `image/png` would be served from `/uploads`, which is a stored-XSS vector on the API origin.
4. Setup requests accept any client-supplied `setupImage` string as long as it contains the key (e.g. "spring"), and admin renders it as `<img src>`. The image should be derived server-side from `setupId`.
5. No rate limiting on admin or customer login, or on public POST endpoints. CORS is fully open.
6. No startup check for `JWT_SECRET` and the admin env vars. A missing value produces 500s at login instead of a clear startup error.

**Validation**
7. Admin product create and edit accept negative or non-numeric price and stock (e.g. `NaN`, strings, any `active` value). An empty stock field becomes 0.
8. Customer register doesn't validate email format or field types. Checkout accepts past delivery dates and malformed email or phone. There are no length limits on free-text fields.

**Frontend logic**
9. `App.jsx` sets `window.location.hash` during render for login/account redirects (a side effect in render).
10. `#product/<id>` renders a blank page while products load or when the id is invalid, so `ProductDetails`'s "not found" view never appears.
11. The local stock decrement after checkout only counts the first cart row per product. Several extras combinations of the same product under-decrement until reload.
12. If the backend is unreachable, the fallback `initialProducts` have no `stock`, so every "Add to bag" fails with "unavailable."
13. `index.html` meta description still says "Aurelia Floral — modern flower shop React concept."

## 4. Verification results (baseline, 2026-12-12)

Toolchain: Node v24.24.0 via nvm (`~/.nvm`). Node 20 can't be used: `better-sqlite3@13.0.3` requires Node >=22.

| Check | Result |
|---|---|
| Backend install | `npm ci` fails: npm tries `node-gyp rebuild` (no `make`/compiler on this machine) even though the package ships a `linux-x64` prebuilt binary. **`npm ci --ignore-scripts` works.** No backend dependency needs install scripts (0 `hasInstallScript` in the lockfile). |
| Backend tests (`npm test`) | **9 passed, 1 failed.** `requests.test.js` "setup request validation and persistence" expects SQLite to reject an empty `customer_name`, but `NOT NULL` accepts `''`. The test was broken when committed and doesn't touch `server.js`. |
| Frontend build (`npm run build`) | **Passes** (Vite 6.4.3). JS 204.7 kB (62.2 kB gzip), CSS 33.9 kB. `logo-image-for-website.png` is **881 kB** and should be compressed. |
| Backend `npm audit` | 4 issues: proxy-addr (critical), body-parser (high), qs (moderate) are transitive via express; **multer (high, direct)**. Fixes are available. |
| Frontend `npm audit` | vite (high, direct; dev server), source-map-js (high, transitive). Fixes are available. |
| `.gitignore` | `aurelia-floral-react/dist/` is also **not ignored**. |

### After Phase 1 (2026-12-12)
| Check | Result |
|---|---|
| Backend tests | **57/57 pass** (checkout 8, config 7, validation 7, server 35) |
| Frontend unit tests | **9/9 pass** (`npm test`, Node test runner) |
| Frontend build | Passes (Vite 6.4.6) |
| `npm audit` | 0 vulnerabilities in backend and frontend |

## 5. Completion checklist

Legend: `[ ]` to do · `[~]` in progress · `[x]` done and tested

### Phase 0 — Baseline
- [x] Read and document architecture, schema, endpoints, features
- [x] Create `dev/project-completion` branch from `ai-agent-workspace`
- [x] Install Node.js runtime (v24 via nvm) and record baseline test and build results

### Phase 1 — Safety and configuration
- [x] Harden `.gitignore` (uploads, SQLite WAL/SHM/journal, backups, `.env.*` except `.env.example`, `dist/`, logs); remove stray root lockfile. _Verified with `git check-ignore` on each path; no sensitive file is tracked._
- [x] Fix the failing setup-request test. _Replaced by real endpoint tests, including empty and whitespace-only names._
- [x] Apply `npm audit fix` (no `--force`): multer 2.5.0, express transitive deps, vite 6.4.6. _Both projects: 0 vulnerabilities. Lockfiles only; tests and build pass._
- [x] Document install in root `README.md` (Node >=22, `npm ci --ignore-scripts`, env setup, never-commit list); `engines` and `start` script in `backend/package.json`
- [x] Add `backend/.env.example`; `config.js` validates required env vars (incl. bcrypt hash format and PORT) **before** opening the DB or creating `uploads/`; `PORT`, `DATABASE_PATH`, `UPLOADS_DIR` from env with unchanged defaults; `.env` always loaded from `backend/`. _Verified by `config.test.js` and by starting the server with missing, invalid and valid settings._
- [x] Make `server.js` testable: exports `{ app, db }` and only listens when run directly. Routes and business logic are unchanged.
- [x] Replace mock `requests.test.js` with `server.test.js`: 20 tests against the real app (catalog, setup requests, admin auth on all 11 admin routes, product create/edit/hide/restore, add-ons, customer auth, checkout idempotency, overselling, rewards, order status). Each run uses a temp DB and uploads folder.

### Phase 2 — Correctness fixes (done 2026-12-12)
- [x] Single API helper `src/api.js` (`apiUrl`) used by every component. Without `VITE_API_URL` requests go to `/floral-haven/api/...` (Vite dev/preview proxy), which also fixes LAN/iPad access. No hard-coded `localhost:5000` remains.
- [x] Uploads stored as relative `/uploads/<file>`; storefront, product page and admin share `resolveProductImage`. Legacy `http://localhost:5000/uploads/...` rows still resolve. Unknown/unsafe values (e.g. `javascript:`) resolve to nothing.
- [x] Checkout uses `createCheckoutId` (works without `crypto.randomUUID` on plain HTTP). `ipadSupport.js` merged into `api.js`.
- [x] Admin order cards show the discounted total plus a "Subtotal · Rewards" line. Shared `orderTotals` helper. Customer account already recomputed subtotal − discount, which is correct for pre-migration orders whose stored `total` defaulted to 0, so it now uses the same helper rather than the raw column.
- [x] Login/account redirects moved into an effect; product page shows a loading state, then "Product not found" for bad ids (was a blank page). Product fetch now checks `response.ok`.
- [x] Post-checkout stock decrement sums every cart line for a product.
- Tests: backend 36/36 (added upload-path test); frontend unit tests 8/8 (`npm test`); build passes; browser run on temp data (production build via `vite preview` + Windows Chrome) confirmed images, redirects, not-found page, totals in account and admin, all API traffic via proxy, 0 console errors.
- Not browser-tested in Phase 2: placing an order through the UI and the stock decrement (later confirmed in the Phase 3 browser run); access from a real iPad (still untested).

### Phase 3 — Security and validation (done 2026-12-12)
- [x] Uploads: type detected from file content (JPG/PNG/WEBP signatures); browser type and file name ignored; random file names with the detected extension. `/uploads` served with `nosniff` and a sandboxing CSP. Upload errors return JSON (400/413) instead of an HTML 500.
- [x] Setup requests: server stores the approved setup's image key (`spring`, ...) and ignores the client's; admin resolves it. Older rows with full URLs still display. Length limits, event date today or later, `__proto__`-style ids rejected.
- [x] Admin products: name required (≤120), price > 0 with ≤2 decimals, stock whole number 0–100000, active 0/1/boolean, length limits, image must be a catalog name or `/uploads/<file>`. An unchanged stored image (including old `localhost` URLs) is always accepted on edit. Category is free text (existing data uses `Flowers`).
- [x] Customers: register checks email format, password type/length (8–200), optional phone; checkout checks email, phone (≥7 digits), address/message length, real delivery date from today to one year ahead. Order snapshots keep only safe image keys. Date fields in checkout and setup form start at today.
- [x] Rate limits (in-memory, per address): 10 failed logins / 15 min (admin and customer share it; successes don't count), 10 registrations / hour, 10 setup requests / hour, 30 orders / 10 min. `TRUST_PROXY` setting for hosting behind a proxy.
- [x] CORS: `CORS_ORIGINS` list; when empty only localhost/127.0.0.1 origins get CORS headers. Security headers on all responses; JSON body limit 100 KB; bad JSON returns a JSON 400.
- [x] Logins: missing/odd bodies return 401/400 instead of crashing; bcrypt always runs so response time does not reveal valid usernames or customer emails.
- Tests: backend 57/57 (checkout 8, config 7, validation 7, server 35); frontend 9/9; build passes. Mutation check: disabling the upload content check, CORS restriction or price validation each makes tests fail. Browser run (production build, temp data): checkout through the UI refused phone `123` with the server message, then placed the order; stock 10 → 8 for two of the same bouquet; admin setup-request image loads from the server-side key; 0 console errors.
- Limits to know: rate limits reset when the server restarts and are per process; behind a hosting proxy `TRUST_PROXY=1` is required or all visitors share one limit.

### Phase 4 — Missing features (need client input)
- [x] Pushed `dev/project-completion` to GitHub as a backup (2026-12-12). `main` untouched, no deploy (the deploy workflow runs only on `main` or by hand).
- [x] Delivery and tax promises removed until the owner supplies real numbers: the "Complimentary local delivery on orders over $95" banner (×2) and the cart note "Delivery and taxes are calculated at checkout". No fees or taxes are charged; nothing was calculating them.
- [x] Placeholder sections, all marked with the shared `<Placeholder>` component (`src/PlaceholderSections.jsx`, search for `PLACEHOLDER`):
  - Custom Order (`#custom-order`), Gallery (`#gallery`, empty labelled frames, no stock photos), FAQ (`#faq`), Our Story (`#about`), Contact (`#contact`: address, phone, email, hours "to be provided").
  - FAQ answers are placeholders except rewards, which describes what the code does (1 point per whole dollar while signed in; 500 → $5, 1,000 → $15).
  - Testimonials: placeholder marker, no reviews.
  - Newsletter: form disabled and labelled "not connected yet" (it never saved anything). Its anchor is now `#newsletter`, so "Our Story"/"About" no longer land on it.
  - Social icons are no longer `#` links; "Favorites" heart removed (no such feature).
  - Linked sections get `scroll-margin-top` so the sticky header no longer covers their headings.
  - Verified in headless Chrome (desktop and 390 px mobile): every nav/footer link resolves, no bare `#` links, no horizontal overflow, no console errors.
- [ ] Owner content to replace each placeholder (copy, photos, real reviews, contact details, social URLs)
- [ ] Owner decision: the "Subscriptions — A little joy, on repeat" occasion tile links to the shop, but there is no subscription service
- [ ] Delivery fee and tax rules — waiting on the owner's numbers
- [ ] Stripe payments in test mode — plan below, not started
- [ ] Production hosting for the backend — comparison below, waiting on a decision
- [ ] Newsletter storage or provider
- [ ] Shop and customer notifications (email on new order / request)
- [ ] Setup-request status workflow in admin
- [ ] Password reset / profile edit
- [ ] Assign real categories to products (all seeded products are "Flowers")
- [ ] Update README and meta description
- [ ] Compress the 881 kB logo image

## 6. Stripe plan (test mode)

**Approach: Stripe Checkout (hosted payment page).** Card details never touch this site, which keeps PCI scope minimal and avoids building a card form.

1. `POST /api/orders` keeps its current server-side pricing, stock check and idempotency, but saves the order as **Awaiting Payment**, reserves stock and holds any redeemed points.
2. The server creates a Checkout Session from the **server-verified** line items (amounts in cents), with the order id in metadata, a 30-minute expiry and success/cancel URLs back to the site. The browser is redirected to Stripe.
3. A new `POST /api/stripe/webhook` route (raw body, signature checked with `STRIPE_WEBHOOK_SECRET`) handles:
   - `checkout.session.completed` → order **Paid** (shows as New in admin), points earned.
   - `checkout.session.expired` → order **Cancelled**, stock and redeemed points released.
   - Each Stripe event id is stored so duplicate deliveries are ignored.
4. The success page shows "payment received" only once the webhook has marked the order paid (the page polls the order), never just because the browser came back.
5. Admin shows a payment-status column; unpaid orders are hidden from the active list by default.

**Safety:** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` live only in `backend/.env` / the host's secret settings. Startup validation refuses an `sk_live_` key unless `STRIPE_ALLOW_LIVE=true` is set deliberately.

**Testing:** a fake Stripe client is injected in unit tests. Webhook signatures are tested with Stripe's test-header helper. Locally, `stripe listen --forward-to localhost:5000/api/stripe/webhook` with test cards: 4242 4242 4242 4242 succeeds, 4000 0000 0000 9995 is declined, 4000 0025 0000 3155 requires 3-D Secure.

**Needed from the owner:** a Stripe account (test keys only for now), the currency (the site shows `$` but doesn't say USD or CAD), and whether pay-on-delivery or invoicing should remain as an option. Delivery fees and tax can be added to the session later (Stripe Tax or fixed amounts) once the owner gives the numbers.

## 7. Backend hosting comparison (prices checked 2026-12-12)

The frontend stays on GitHub Pages. The backend needs **one always-on Node process with a persistent disk** holding both `orders.db` and `uploads/`. Since Phase 1, that's just `DATABASE_PATH` and `UPLOADS_DIR` pointing at the mount path. Production also needs `CORS_ORIGINS=https://ddenstar.github.io`, `TRUST_PROXY=1` and `VITE_API_URL` set in the deploy workflow.

| Option | Approx. monthly cost | How data persists | Backups | Upkeep |
|---|---|---|---|---|
| **Render** — Starter web service + 1 GB disk | $7 + $0.25 ≈ **$7.25** | Disk at a mount path; everything else is wiped on each deploy | Automatic daily disk snapshot, kept 7 days; whole-disk restore only | Lowest: GitHub auto-deploy, HTTPS and dashboard included. A few seconds of downtime per deploy; one instance only |
| **Railway** — Hobby + 1 GB volume | $5 plan includes $5 usage; a 0.5 GB service is about $5 RAM + CPU, so roughly **$5–8** | Volume at a mount path | Manual and automated backups supported; docs don't say which plans include them (unconfirmed) | Low. Brief downtime per deploy; no replicas with volumes |
| **Fly.io** — shared-cpu-1x 512 MB + 1 GB volume | $3.69 + $0.15 ≈ **$4** (may be covered by the $5/month allowance once a card is added) | Volume pinned to one machine in one region | Automatic daily snapshots kept 5 days; first 10 GB free | Medium: CLI, Dockerfile, `fly.toml`; volume tied to a single machine |
| **VPS** — DigitalOcean 1 GB droplet (or Hetzner from €5.49) | $6 + $1.20 weekly backups ≈ **$7.20** | Ordinary server disk | Weekly whole-server backup (20 % surcharge) | Highest: OS updates, firewall, HTTPS (e.g. Caddy), process manager and security are all on you |

**Not suitable:** Render's free tier (no disk, sleeps when idle), Vercel or Netlify functions, Heroku — none keep files between restarts, so orders and uploads would be lost.

**On every option:** add an app-level nightly SQLite backup (better-sqlite3's `db.backup()` to a dated file on the disk, plus an off-site copy). A whole-disk snapshot taken mid-write can restore a database in a damaged state, and Render's docs warn against relying on disk snapshots for databases.

**Recommendation: Render (≈ $7.25/month).** It is the easiest for a small shop to keep running: deploys from the GitHub branch, HTTPS and secret settings are in the dashboard, and there are automatic daily snapshots. Fly.io is the cheaper choice if saving about $3/month matters more than ease of upkeep.

Sources: render.com/pricing, render.com/docs/disks, railway.com/pricing, docs.railway.com/reference/volumes, docs.fly.io/about/pricing, digitalocean.com/pricing/droplets, hetzner.com/cloud.
