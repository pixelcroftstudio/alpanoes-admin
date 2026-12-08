# Alpanoes seller dashboard

Admin website for Alpanoes. The shop owner signs in to see new orders, update
their status with courier and tracking number, message customers on WhatsApp,
and manage stock, prices and listings. It shares one database with the customer
store ([alpanoes-store](https://github.com/pixelcroftstudio/alpanoes-store)), so
orders placed there appear here within 15 seconds.

Built with Next.js 16 and Upstash Redis.

## Login

This is a demo login: one username and password from environment variables.
With nothing set, it uses the demo login in `.env.example` and shows it on the
sign-in page. Set `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` before using it for
real. The session is a signed, HTTP-only cookie checked in `proxy.ts`.

## Deploy on Vercel

1. Import this repository in Vercel.
2. **Storage → Connect Database** and pick the **same Upstash Redis database**
   used by the store project.
3. Under **Settings → Environment Variables**, add `NEXT_PUBLIC_STORE_URL` (the
   store's address). Optionally add `ADMIN_USERNAME`, `ADMIN_PASSWORD` and
   `ADMIN_SESSION_SECRET`.
4. Redeploy.

## Run locally

```bash
npm install
npm run dev -- --port 3001
```

Without database keys, local data is kept in memory and is not shared with the store.

## Where things are

| Path | What it does |
|---|---|
| `components/Dashboard.tsx` | Stats, orders, inventory and add-product screens |
| `components/LoginForm.tsx` | Sign-in page |
| `lib/session.ts` | Demo login check and signed session cookie |
| `lib/db.ts` | Orders, products and stock in Redis (same keys as the store) |
| `app/api/*` | Login, logout, dashboard data, order and product updates |
| `proxy.ts` | Sends anyone not signed in to the login page |
