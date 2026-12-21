# Backend

## Admin panel (the easy way)

Open **`https://<your-domain><ADMIN_PATH>`** in a browser, for example
`https://taminsight.com/api/desk-xxxxxxxxxxxx`, and sign in with `ADMIN_PASSWORD`. No tokens and
no command line needed. Bookmark it.

- **Applications:** every affiliate and partnership form submission. Click a row to see it in
  full, set the status (new, reviewed, accepted, rejected), add private notes, or delete it.
  **Download CSV** opens in Excel and Google Sheets.
- **Invoices:** **New Taminsight invoice** or **New Inter Space invoice**. Fill in the form on the
  left. The A4 preview on the right updates as you type: totals, VAT, advance, due amount, the
  amount in words (Lac/Crore) and the notes are all calculated for you. **Download PDF / Print**
  saves the invoice and opens the print window. Choose *Save as PDF*, A4, margins *None*. The file
  name is filled in for you (e.g. `Invoice_Twilight_Limited_Taminsight`). Saved invoices are listed
  with **Open / Duplicate / Delete**. Duplicate is the quick way to bill a repeat client.
- **Signature image (optional):** upload it in the invoice form. It's kept only in that browser.

Security: the panel's address isn't linked anywhere, and any other `/api/...` address answers like
it doesn't exist. The real protection is the password. After 5 wrong passwords an IP is locked out
for 15 minutes. Sessions last 12 hours and use a secure, HttpOnly cookie. Changing the password
signs everyone out.

A Cloudflare Worker (`worker/index.js`) that serves the API under `/api/*`. It deploys with the
site in the same `wrangler deploy`. Everything that isn't `/api/*` is still served from `./dist`.
Data is stored in a Cloudflare D1 (SQLite) database. The schema is in `migrations/`.

## Endpoints

| Method | Path | Auth | What it does |
|---|---|---|---|
| GET | `/api/health` | – | Status check (also checks the database) |
| GET | `/api/weather` | – | Dhaka weather. Proxies OpenWeather and caches for 10 min, so the key stays on the server |
| POST | `/api/applications` | – | Saves an affiliate/partnership application (used by both forms) |
| GET | `/api/admin/stats` | admin | Counts by program and status |
| GET | `/api/admin/applications` | admin | Lists applications. Query: `program`, `status`, `q` (name/email/company), `limit`, `offset` |
| GET | `/api/admin/applications.csv` | admin | CSV export (same filters). Opens in Excel and Google Sheets |
| GET | `/api/admin/applications/:id` | admin | Returns one application |
| PATCH | `/api/admin/applications/:id` | admin | `{ "status": "new|reviewed|accepted|rejected", "notes": "..." }` |
| DELETE | `/api/admin/applications/:id` | admin | Deletes an application |

Admin requests work from the logged-in panel automatically. Scripts can use the header
`Authorization: Bearer <ADMIN_TOKEN>` instead.

Invoices API (used by the panel): `GET/POST /api/admin/invoices`, `GET/PUT/DELETE /api/admin/invoices/:id`.

`POST /api/applications` body (JSON or form data):
`program` (`affiliate`|`partnership`), `fullName`*, `email`*, `category`*, `agreedToTerms`*,
`companyLink`, `jobTitle`, `referralReason`. A `422` response includes a `fields` object with a
message for each invalid field.

Built-in protection: server-side validation and length limits, a hidden honeypot field (`website`),
5 submissions per IP per 10 minutes (IPs are stored only as salted hashes), same-origin CORS,
constant-time token comparison, and CSV formula-injection escaping.

## First-time setup (production)

```bash
npx wrangler login
npx wrangler d1 create taminsight-db        # copy the printed database_id into wrangler.toml
npm run db:migrate:remote                   # creates the tables (run again after pulling new migrations)
npx wrangler secret put ADMIN_PASSWORD      # the password you'll type on the login page
npx wrangler secret put ADMIN_PATH          # hidden address, must start with /api/  e.g. /api/desk-xxxxxxxxxxxx
npx wrangler secret put IP_SALT             # any random string
npx wrangler secret put OPENWEATHER_API_KEY
npx wrangler secret put ADMIN_TOKEN         # optional: only for scripts that call /api/admin/* directly
npm run deploy
```

Remove `VITE_OPENWEATHER_API_KEY` from `.env.local` and from your build settings. The browser
doesn't need it anymore, and anything prefixed `VITE_` is published in the JS bundle.

## Local development

```bash
cp .dev.vars.example .dev.vars              # fill in the values
npm run db:migrate:local
npm run build && npm run dev:api            # Worker + local D1 on :8787
npm run dev                                 # Vite on :5173, proxies /api to :8787
```

The example file includes `ALLOWED_ORIGINS="http://localhost:5173"` for local login through
Vite's proxy. Replace the placeholder admin path and password before signing in.

## Admin examples (command line, optional)

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://<your-domain>/api/admin/applications?status=new
curl -H "Authorization: Bearer $ADMIN_TOKEN" -o applications.csv https://<your-domain>/api/admin/applications.csv
curl -X PATCH -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"accepted"}' https://<your-domain>/api/admin/applications/12
```

To query the database directly:
`npx wrangler d1 execute taminsight-db --remote --command "SELECT * FROM applications"`
