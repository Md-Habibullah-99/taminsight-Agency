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
- **Projects:** every invoice belongs to a project. A new invoice creates one named after the
  invoice title, filed in a **year → month** folder from the invoice date (e.g. `2025 / Feb /
  Motion for Akij`). Open a project to rename it, change its client, move it to another year/month
  folder, add notes, and see its **transaction history**: every invoice (billed) and money receipt
  (received) in date order, with a running balance and the amount still due. To move an invoice or
  receipt to another project, pick the project at the top of its editor.
- **Money receipts:** **New Taminsight / Inter Space money receipt**, or **+ Money receipt** on a
  project page. Pick the project and, optionally, the invoice it pays: the invoice no., client and
  the amount still due are filled in. The receipt no. (`Fuji/Aug_01/2026`) and the amount in words
  are written for you; both can be edited. **Download PDF / Print** works like the invoices. The
  receipt signature image is kept in the browser, separately from the invoice one.
- **Exports:** **Export Excel** gives an .xlsx with Projects, Transactions, Invoices and Receipts
  sheets (for everything, one year or month folder, or one project); **CSV** gives the projects or
  transactions table. Both open in Excel and upload to Google Sheets.

- **Social:** plan, review and publish social media posts with your team and clients. See
  [SOCIAL_MODULE_README.md](SOCIAL_MODULE_README.md).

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

Invoices API (used by the panel): `GET/POST /api/admin/invoices`, `GET/PUT/DELETE /api/admin/invoices/:id`
(the body may carry `projectId`: a project id, or `"new"` to file the invoice in a new project).
Projects: `GET/POST /api/admin/projects`, `GET/PUT/DELETE /api/admin/projects/:id` (a project with
invoices or receipts can't be deleted). Receipts: `GET/POST /api/admin/receipts`,
`GET/PUT/DELETE /api/admin/receipts/:id`. `GET /api/admin/export` returns all three for the exports.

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
npx wrangler kv namespace create SOCIAL_MEDIA_KV    # social module: images and videos; copy the id into wrangler.toml
npx wrangler queues create taminsight-social        # social module: publishing queue
npx wrangler secret put SOCIAL_TOKEN_KEY    # social module: 32+ random characters
npx wrangler secret put OPENWEATHER_API_KEY
npx wrangler secret put ADMIN_TOKEN         # optional: only for scripts that call /api/admin/* directly
npm run deploy
```

Remove `VITE_OPENWEATHER_API_KEY` from `.env.local` and from your build settings. The browser
doesn't need it anymore, and anything prefixed `VITE_` is published in the JS bundle.

## Local development

```bash
cp .dev.vars.example .dev.vars              # fill in the values
npm run build && npm run dev:api            # Worker + local D1 on :8787 (applies new migrations first)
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
