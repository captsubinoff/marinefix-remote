# MarineFix Remote

Remote technical, electrical, IT and marine troubleshooting for ships. Ship crew and company
managers raise a case, MarineFix Control (super admin) assigns a shore expert, agrees a quote
and PO, and the ship and expert work it through in a WhatsApp-style chat. It ends with a final
report, feedback, a GST tax invoice and the expert's signed payout.

The approved HTML prototype is the specification for this app.

## How it is built

| Part | Choice | Why |
|---|---|---|
| App | React + TypeScript, built with Vite | One codebase for web, phone, tablet and later the ship PC app. |
| Installable app | PWA (service worker + manifest) | Add to home screen on Android, iPhone, iPad and desktop. The app keeps working with no signal. |
| Native apps (later) | Capacitor | Wraps the same build as Android and iOS store apps (`capacitor.config.ts`). |
| Ship PC sync app (later) | Same build wrapped as a desktop app (Tauri or Electron) | Reuses the offline sync below. |
| Database, sign-in, file storage, live updates | Supabase (PostgreSQL) | Row-level security lets the **database itself** hide vessel and company details from experts. Real-time chat comes built in. |
| Offline | IndexedDB on the device (Dexie) + an outbox | Everything a user can see is kept on the device. New cases, messages, photos, PO and feedback queue up and send automatically when a connection returns. |
| Push notifications | Web Push from a Supabase Edge Function | Works on Android, desktop and on iPhone/iPad once the app is added to the home screen. The super admin also hears the brass bell when the app is open. |
| Email | Resend, from a Supabase Edge Function | Invitations, key step alerts and invoice emails. |
| Hosting | Any static host (Vercel, Netlify or Cloudflare Pages) | The app is static files, so hosting is cheap and fast worldwide. |

### Security rules (enforced in the database)
- Every table has row-level security. Users only receive rows they are allowed to see, on the
  server and in live updates, so nothing hidden ever reaches the device.
- Experts can never read vessels, companies, PO, invoices, or ship/manager names and contacts.
  They see a masked vessel reference such as `V-7F3A`.
- Case steps (assign, quote, PO, approve, connect, resolve, invoice, payment, payout) only happen
  through database functions that check the role and the current step, so nobody can skip a step.
- Private chats: ship ↔ manager and ship ↔ super admin. The expert cannot see either.
- Super admin can suspend or disable accounts; only the super admin can reactivate them.

## Project layout
```
src/                  the app (screens in src/pages, shared parts in src/components)
src/offline/          on-device database and sync (outbox, pull, live updates)
src/sw.ts             service worker: offline app shell and push notifications
supabase/migrations/  database tables, security rules and case workflow
supabase/functions/   server code: notify (push + email), invite-expert, email-invoice
supabase/tests/       database security and workflow tests
```

## Running it on a computer
```bash
npm install
cp .env.example .env      # then fill in your Supabase URL and anon key
npm run dev               # opens on http://localhost:5173
npm test                  # invoice maths
npm run test:db           # database security and workflow (needs PostgreSQL 15+ installed locally)
```

## Going live (one-time setup)
1. **Supabase**: create a project. In *SQL editor*, run each file in `supabase/migrations/` in name order
   (or `npx supabase db push` after `npx supabase link`).
2. **Super admin**: sign up in the app with Captain's email, then in the SQL editor run
   `select public.make_super_admin('that-email', 'MarineFix Control');`
3. **Email**: in Supabase *Authentication > SMTP*, add the Resend SMTP details so sign-up and
   invitation emails come from your own domain.
4. **Edge functions**: `npx supabase functions deploy notify invite-expert email-invoice` (or, in the
   browser, *Edge Functions > Deploy a new function > Via Editor* and paste each `index.ts`; each file is
   self-contained for this). Turn JWT verification off for `notify` only. Then set
   secrets: `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL`, `WEBHOOK_SECRET`, `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (make the VAPID pair in the app: *Settings > Make push keys*, or `npx web-push generate-vapid-keys`).
   `APP_URL` is optional for `invite-expert`: without it the link lands on the site the super admin used.
   Inviting an expert returns a one-time sign-in link the super admin can share (WhatsApp/copy), so it works
   before custom email is set up; with Resend secrets it is emailed too. The expert sets a password on first visit.
5. **Webhook**: in *Database > Webhooks*, add one on `notifications` INSERT that calls the `notify`
   function with header `x-webhook-secret: <WEBHOOK_SECRET>`.
6. **Hosting**: connect this GitHub repo to Vercel/Netlify/Cloudflare Pages. Build command
   `npm run build`, output folder `dist`. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
   `VITE_VAPID_PUBLIC_KEY` as environment variables.
7. In Supabase *Authentication > URL configuration*, set the site URL to the live address.

## Not in this first version yet
Photo and PDF markup editor, AI assistant, speech-to-text, in-app voice calls, the manuals/uploads
library, and the Android/iOS/ship-PC packages. The prototype shows how each should behave.
