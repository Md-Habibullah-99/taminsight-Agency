# Social media module

Plan, review and publish social posts from the admin panel: **Social** in the top menu, or
`https://<your-domain>/api/social`. No AI services, no paid services required.

## How each platform is published

| Platform | Free way | Needs |
|---|---|---|
| Facebook Page | Automatic (official API) | A free Meta developer app |
| Instagram Business | Automatic (official API) | The same Meta app; the account linked to a Facebook Page |
| LinkedIn profile | Automatic (official API) | A free LinkedIn developer app |
| LinkedIn company page | Automatic after LinkedIn approves the app | Community Management API access |
| X | **One-click by hand**, or the **browser helper** on your PC | Nothing |

- **One-click by hand** works for every platform. At the scheduled time you get an alert; the panel
  gives you the caption, the files and a button that opens the platform.
- **Browser helper** (X only) posts through a browser window on your computer. See below.
- The X API also works, but X charges for every post, so it stays off until you set `X_API_ENABLED="true"`.

## Setup (production)

`database_id` in `wrangler.toml` must be your real D1 id (see BACKEND.md). Then:

```bash
npx wrangler kv namespace create SOCIAL_MEDIA_KV   # copy the id into wrangler.toml
npx wrangler queues create taminsight-social
npx wrangler secret put SOCIAL_TOKEN_KEY      # 32+ random characters; encrypts the platform tokens
npm run db:migrate:remote
npm run deploy
```

Also set `SOCIAL_PUBLIC_URL = "https://<your-domain>"` under `[vars]` in `wrangler.toml` before deploying.
Keep `SOCIAL_TOKEN_KEY` safe: if it changes, every channel has to be connected again.

There is no separate worker process. The same Cloudflare Worker has a cron (every minute: publish
due posts; hourly: analytics) and a queue consumer, and `npm run deploy` deploys them all.

### Variables

| Name | Kind | Meaning |
|---|---|---|
| `SOCIAL_TOKEN_KEY` | secret, required | Encrypts access tokens (AES-256-GCM) |
| `SOCIAL_PUBLIC_URL` | var, required | Public address of the site: OAuth redirects, media links for Meta |
| `META_APP_ID`, `META_APP_SECRET` | secrets | Facebook and Instagram |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | secrets | LinkedIn |
| `LINKEDIN_ORG_ACCESS` | var | `"true"` once LinkedIn approves company page access |
| `X_API_ENABLED`, `X_CLIENT_ID`, `X_CLIENT_SECRET` | var, secrets | Paid X API |
| `X_ANALYTICS_ENABLED` | var | `"true"` to also read X statistics (paid per read) |
| `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_SECRET` | secrets | Optional. Every alert is also POSTed here as JSON, e.g. to an e-mail or Telegram automation. Signed in `x-taminsight-signature` (HMAC-SHA256 of the body, hex) |
| `META_GRAPH_VERSION`, `LINKEDIN_VERSION` | vars | Default `v26.0` and `202611`. LinkedIn retires versions after about a year, so raise it yearly |
| `SOCIAL_MOCK` | var | `"true"` shows the Mock channel. For testing |

### Facebook and Instagram

1. Create a Business app at developers.facebook.com and add **Facebook Login**.
2. Add this redirect address for each platform you use:
   `https://<your-domain>/api/social/oauth/facebook/callback` and `…/oauth/instagram/callback`.
3. `npx wrangler secret put META_APP_ID` and `META_APP_SECRET`, then press **Connect** on the Channels page.

Pages you manage yourself normally work while you have a role in the app. Pages of other people need
Meta's App Review. Switch the app to **Live**, or only people with a role in the app may see the posts.

### LinkedIn

1. Create an app at linkedin.com/developers and add the products **Sign In with LinkedIn using OpenID
   Connect** and **Share on LinkedIn**.
2. Redirect address: `https://<your-domain>/api/social/oauth/linkedin/callback`.
3. Set `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` as secrets, then **Connect**.

Without special approval LinkedIn sign-ins last about 60 days. The Channels page shows the date.

## Browser helper for X (optional, on your PC)

It opens a browser window, waits while you log in to X the first time, then posts what is due.

> **Risk:** X's rules forbid automating the website, and X can lock or suspend the account. Use it
> only for an account you can afford to lose. The one-click way has no such risk.

1. Channels → **+ Channel posted by hand** → X → *Browser helper*. The name must be the account's @name.
2. Team → **Create key** next to Owner.
3. On your PC, in `tools/browser-publisher`:

```bash
npm install
npx playwright install chromium
SOCIAL_URL=https://<your-domain> SOCIAL_KEY=tsk_... npm start
```

On Windows PowerShell, start it with:

```powershell
$env:SOCIAL_URL="https://<your-domain>"; $env:SOCIAL_KEY="tsk_..."; npm start
```

Your PC must be on and the helper running at posting time; late posts go out when it starts again.
The X login stays in `tools/browser-publisher/profile` on your PC: never share or commit that folder.
The helper stops when X shows something unexpected, such as a captcha. If X changes its page, the
helper needs an update; use one-click posting meanwhile.

## Try it locally with the Mock channel

```bash
cp .dev.vars.example .dev.vars          # keep SOCIAL_MOCK="true"
npm run db:migrate:local
npm run build && npm run dev:api        # http://localhost:8787
```

1. Sign in at your `ADMIN_PATH`, open **Social**, create a workspace, then Channels → **+ Mock channel**.
2. Team → add an Editor and a Reviewer. Open `/api/social` in private windows and sign in with their keys.
3. As the Editor, write a post, mention the Reviewer with `@name`, and press **Send for review**.
4. As the Reviewer, request changes or approve. Or create a **Client link** and approve without an account.
5. Press **Publish now**. For scheduled posts, run the cron by hand (`wrangler dev` doesn't run it by itself):

```bash
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"
```

Put `[mock:flaky]`, `[mock:fail]`, `[mock:timeout]` or `[mock:auth]` in the caption to see retries and failures.

Automated tests: `npm test`. They start their own local Worker and database.

## Rules worth knowing

- **Status:** Idea → Draft → In review → (Changes requested) → Approved → Scheduled → Publishing → Published or Failed.
- Changing the caption, media or channels of an approved post sends it back to review. Changing the time doesn't.
- Temporary errors are tried 3 times with growing pauses. When it's unclear whether a post went out, it is
  marked Failed and never retried by itself, so nothing is posted twice.
- **Roles:** Owner and Admin manage; Editor writes and schedules; Reviewer comments and approves; Viewer looks.
  Reviewers, viewers and client links never see internal comments.
- Times are stored in UTC and shown in each person's local time.
- Files are kept in Workers KV: free, no payment card, 1 GB in total and up to 50 MB each. Delete old files in
  the media window when it fills up. With a card you can bind an R2 bucket instead (`wrangler.toml`): 10 GB
  free, 95 MB each. Files already uploaded are not moved.
- Their web addresses are random but public, because Meta downloads from them.
- Analytics: every 6 hours for 30 days after publishing, for automatically published posts. LinkedIn
  reports numbers for company pages only.

## Code

```
migrations/0004_social.sql     tables (all start with social_)
worker/social/index.js         pages and routing        auth.js       sign-in and roles
worker/social/posts.js         posts, workflow, history comments.js   comments and client links
worker/social/scheduler.js     publishing, retries      accounts.js   channels, OAuth, slots
worker/social/media.js         uploads and inspection   storage.js    KV or R2 file storage
                                analytics.js  statistics
worker/social/adapters/        one file per platform; base.js describes the interface
worker/admin/social.html       the page                 review.html   the client's page
tools/browser-publisher/       browser helper for X
```

All API routes are under `/api/social`. Scripts can send `Authorization: Bearer <sign-in key>`.
