# Season Forever

Website and admin panel for a restaurant with guest rooms: menu and ordering, room and table bookings, enquiries, reviews, and a staff dashboard. React + Vite, with Supabase (database, sign-in, image storage, realtime, Edge Functions) and Razorpay for online payment.

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm run dev        # website on port 5173, staff area at /admin
```

`.env` points at the **live** Supabase project, so anything you do while developing is real. For throwaway data, run `cd tests && npm install && npm run backend` and start the site with the command it prints.

## Test

```bash
cd tests && npm install
npm test           # database rules and Edge Functions, on a local Supabase-compatible backend
npm run e2e        # browser walkthrough; set CHROMIUM_PATH if no browser is found
```

## Publish

Use a host whose terms allow business sites. Netlify's free plan does; GitHub Pages does not, and Vercel needs a paid plan for business use.

On <https://app.netlify.com>, choose **Add new project → Import an existing project → GitHub**, pick this repository and deploy. No settings are needed: `netlify.toml` and `.env` hold them. If the new site is private, make it public.

Without connecting GitHub: run `npm run package`, unzip `season-forever-site.zip`, and drag the folder onto <https://app.netlify.com/drop>.

### Display-only preview on GitHub Pages

`.github/workflows/publish-preview.yml` publishes a copy that shows the site (menu, rooms, gallery, contact details) and runs the admin at `/admin`, but takes no orders, bookings or forms (those need the full website). In their place visitors get Call and WhatsApp buttons for the numbers saved in **Settings**, so save those first. GitHub advises against password sign-ins on Pages; this one goes straight to Supabase, but a full host is the better long-term home. Turn it on once under **Settings → Pages → Source → GitHub Actions**, then run the workflow from the **Actions** tab; every push to `main` updates it after that. To take it down, choose **Settings → Pages → Unpublish site**.

## Before going live

- Sign in at `/admin` and set the address, phone, WhatsApp, email and opening hours in **Settings**.
- Replace the sample dishes, prices, rooms, facilities and photos. The photos are AI-generated. The owner can also remove all samples from the **Dashboard**.
- Review the privacy, terms and refund texts in **Settings**.

## Online payment

In **Admin → Settings → Payments**, enter the Razorpay key ID, key secret and a webhook secret. Copy the webhook URL shown on that page into Razorpay with the events `payment.captured`, `payment.failed`, `order.paid` and `refund.processed`. Try a payment with test keys first. Razorpay secrets belong only on that page, never in `.env` or in Git.

## Changing the backend

Database changes go in a new file in `supabase/migrations/`; never edit one that has already been applied. Edge Functions are in `supabase/functions/` and are deployed with JWT verification off, because each one does its own checks.

## Free database plan

`.github/workflows/keep-database-awake.yml` calls the database every six hours so Supabase does not pause it. The free plan has no automatic backups; the admin's Customers and Reports pages can export CSV files.
