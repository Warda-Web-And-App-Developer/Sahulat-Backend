# Sahulat Server (FemHack 2026 · MWAD-F)

Express + Mongoose REST API with Socket.IO real-time alerts. Lives in `/server`, deployable as its own Vercel project.

## Quick start
```bash
cd server
cp .env.example .env      # fill MONGO_URI, JWT_SECRET, ADMIN_INVITE_CODE, CLIENT_URL
npm install
npm run seed              # demo data (wipes the DB!)
npm run dev               # API + Socket.IO on http://localhost:5000
```

## Seed accounts
| Role | Email | Password |
|---|---|---|
| Admin | admin@sahulat.pk | Admin@123 |
| Customer (PKR 15,000) | ayesha@sahulat.pk | User@123 |
| Customer | bilal@sahulat.pk | User@123 |
| Provider (Verified) | usman.electric@sahulat.pk | User@123 |
| Provider (Verified) | dr.sara@sahulat.pk | User@123 |
| Provider (Pending) | kamran.tutor@sahulat.pk | User@123 |

## API
| Method & path | Access | Notes |
|---|---|---|
| GET `/api/health` | public | `{ status: "ok", timestamp }` |
| POST `/api/auth/register` | public | `role` = Customer/Provider/Admin. Admin needs `adminInviteCode` = `ADMIN_INVITE_CODE`, else 403 |
| POST `/api/auth/login` | public | returns `{ token, user }` |
| GET `/api/auth/me` | any | current user + wallet |
| GET `/api/services?category=` | public | service catalogue (extra, needed to book) |
| POST `/api/providers/apply` | Provider | multipart, file field `document` (JPG/PNG/WEBP/PDF, 5 MB). Cloudinary, automatic local `/uploads` fallback |
| GET `/api/providers/verified?category=&area=` | public | verified providers only |
| GET `/api/admin/providers?status=Pending` | Admin | review queue (extra) |
| PATCH `/api/admin/providers/:id/verify` | Admin | body `{ status: "Verified" \| "Rejected" }` (default Verified) |
| POST `/api/bookings` | Customer | `providerId, serviceId, address, scheduledDate, scheduledTime, area?, notes?` |
| GET `/api/bookings?status=` | any | own bookings; Admin sees all |
| GET `/api/bookings/:id` | owner/Admin | includes `statusHistory` |
| PATCH `/api/bookings/:id/status` | owner/Admin | body `{ status }`, validated state machine |
| PUT/PATCH/DELETE `/api/bookings/:id/history/...` | – | always `405` (append-only) |
| POST `/api/payments/pay` | Customer | body `{ bookingId, idempotencyKey? }` (or `Idempotency-Key` header) |
| GET `/api/notifications` | any | `?unread=true` optional |
| PATCH `/api/notifications/:id/read`, `/read-all` | any | |
| GET `/api/admin/stats` | Admin | bookings by status/category/area, revenue, users |

### Booking state machine
`Requested → Accepted → On the way → In Progress → Completed`; `Cancelled` allowed from Requested/Accepted/On the way.
Customers may only cancel; providers and admins can move forward. Paid bookings cannot be cancelled (no refunds in this demo). Updates use an atomic compare-and-set, and `statusHistory` can only be appended to (enforced by route, save hook and query hooks).

### Payments (simulated wallet)
Idempotent: a repeated call with the same key, or for an already-paid booking, returns the existing receipt with `200` and `duplicate: true` and never deducts twice. First payment returns `201`. Insufficient funds → `402`. The booking must be accepted (not `Requested`/`Cancelled`). Debit/credit use atomic `$inc` with compensation on failure, so it works on a standalone MongoDB as well as Atlas.

## Socket.IO
Connect with a JWT: `io(API_URL, { auth: { token } })`. Each user auto-joins `user_<id>`.
Events: `new_booking_alert` (to provider), `booking_status_updated` (to customer + provider, also fired on payment), plus `provider_application` (to admins) and `provider_verification_updated` (to the provider).

### ⚠️ Vercel caveat
Vercel serverless functions cannot hold persistent WebSocket connections, so **Socket.IO is only attached when `server.js` is run directly** (`node server.js`). On Vercel the REST API works fully and `emitToUsers` is a safe no-op (`app.get('io')` is undefined).
If real-time must work during grading:
1. Run `node server.js` on a persistent host (Render, Railway, Fly.io) **or** locally with a tunnel: `npx ngrok http 5000` / `cloudflared tunnel --url http://localhost:5000`.
2. Point the client's Socket.IO URL at that host and keep the REST URL on Vercel (both must use the same `MONGO_URI` and `JWT_SECRET`).
Note: events are only emitted by the process that has the `io` instance, so for live alerts have the client call the REST API on the persistent host too (or use it for everything).

## Deploying to Vercel
1. Create a new Vercel project with **Root Directory = `server`** (`vercel.json` routes everything to `server.js`).
2. Add env vars: `MONGO_URI`, `JWT_SECRET`, `ADMIN_INVITE_CODE`, `CLIENT_URL` (comma-separated, e.g. `http://localhost:5173,https://sahulat-client.vercel.app`), `CLOUDINARY_*`.
3. In MongoDB Atlas allow access from anywhere (`0.0.0.0/0`) since Vercel IPs are dynamic.
4. **Uploads:** configure Cloudinary on Vercel. The local `/uploads` fallback writes to `/tmp`, which is ephemeral and per-instance; it is meant for local dev.
