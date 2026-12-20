# Backend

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

Admin requests need the header `Authorization: Bearer <ADMIN_TOKEN>`.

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
npm run db:migrate:remote
npx wrangler secret put ADMIN_TOKEN         # long random string, e.g. openssl rand -hex 32
npx wrangler secret put OPENWEATHER_API_KEY
npx wrangler secret put IP_SALT             # any random string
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

## Admin examples

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://<your-domain>/api/admin/applications?status=new
curl -H "Authorization: Bearer $ADMIN_TOKEN" -o applications.csv https://<your-domain>/api/admin/applications.csv
curl -X PATCH -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"accepted"}' https://<your-domain>/api/admin/applications/12
```

To query the database directly:
`npx wrangler d1 execute taminsight-db --remote --command "SELECT * FROM applications"`
