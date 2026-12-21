# MockKaro Social Bot

Zero-cost growth bot for the MockKaro Facebook Page and Instagram (@mockkaro), built only on Meta's official API.
It doesn't send automated follow requests or cold DMs, because Meta bans accounts for that.

## What it does
| Part | How it works |
|---|---|
| **Comment → DM** | Someone comments "NTPC mock", "link", "free test" and so on, on any FB/IG post or reel. The bot DMs them the free mock link, the follow ask and the Telegram link, and replies publicly "Link sent to your inbox". |
| **DM auto-reply** | Answers keyword or "hi" DMs with the right exam link. Max 1 auto message per person per 24h. |
| **Language** | West Bengal exams → Bengali. North-Indian state exams → Hindi. RRB/SSC/central → Hindi + English. |
| **Prospect finder** | Every day at 09:00 IST it finds the best 30 recent Instagram posts under exam hashtags and queues them on the dashboard. You open each one, like it and leave a helpful comment (~10 min/day). Commenters and DMers are added as warm leads. |
| **Dashboard** | `index.html` on Cloudflare Pages: stats, to-do queue, Done/Skip buttons, a "Find new" button. |

Everything runs on Cloudflare's free tier: one Worker, one D1 database, one cron and Pages.

```
worker/src/index.js   bot (webhook + cron + API)
worker/schema.sql     D1 tables
worker/wrangler.toml  config (hashtags, links, cron)
index.html            dashboard (Cloudflare Pages)
.github/workflows/deploy.yml  auto-deploys the worker on every push to main
```

## One-time setup

### A. Instagram and Facebook (5 min)
1. Instagram app → Profile → ☰ → **Account type and tools** → make sure it is a **Professional (Business)** account.
2. Same menu → **Connect or create Facebook Page** → pick the MockKaro page.
3. Instagram → Settings → **Messages and story replies** → **Message controls / Connected tools** → turn **Allow access to messages** ON.

### B. Cloudflare (10 min)
1. dash.cloudflare.com → **Storage & Databases → D1** → **Create** → name `mockkaro-social` → copy the **Database ID**.
2. Open `worker/wrangler.toml` on GitHub → replace `REPLACE_WITH_D1_DATABASE_ID` with that ID → commit.
3. Profile icon → **My Profile → API Tokens → Create Token** → template **Edit Cloudflare Workers** → add permission **Account › D1 › Edit** → Create → copy the token.
4. Copy your **Account ID** (right side of the Workers & Pages overview page).
5. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**: add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
6. GitHub → **Actions → Deploy bot → Run workflow**. When it's green, the worker URL is `https://mockkaro-social-bot.<your-subdomain>.workers.dev`.

### C. Meta app — Instagram login (new unified setup)
App dashboard → Instagram → **Set up** → **API setup with Instagram login**.
1. **Generate access tokens** → **Add account** → log in as @mockkaro → copy the token → Cloudflare secret `IG_ACCESS_TOKEN` (the bot refreshes it daily by itself).
2. **Set up Instagram business login / App settings** → copy **Instagram app secret** → Cloudflare secret `IG_APP_SECRET`.
3. **Configure webhooks** → callback `https://<worker-url>/webhook`, verify token = `META_VERIFY_TOKEN` → **Verify and save** → subscribe `comments` and `messages`.
4. Turn on **Webhook subscription** for the @mockkaro account in step 1.

Facebook Page comments and the hashtag finder are optional and use the older Facebook-login token (steps below).

### C2. Optional: Facebook Page + hashtag finder (legacy Facebook login)
1. developers.facebook.com → **My Apps → Create App** → use case **Other** → type **Business** → name "MockKaro Bot".
2. Add products **Webhooks**, **Messenger** and **Instagram** (Instagram API with Facebook Login).
3. **App settings → Basic** → copy the **App Secret**.
4. **Tools → Graph API Explorer** → select the app → **Get Page Access Token** with these permissions:
   `pages_show_list, pages_manage_metadata, pages_read_engagement, pages_manage_engagement, pages_messaging, instagram_basic, instagram_manage_comments, instagram_manage_messages, business_management`
5. Make it permanent: **Tools → Access Token Debugger** → paste the token → **Extend Access Token**. Then in Graph Explorer, call `me/accounts` with the extended user token. The page `access_token` there never expires. Save it, plus the page `id`.
6. In Graph Explorer, call `PAGE_ID?fields=instagram_business_account` → that `id` is your `IG_USER_ID`.
7. Cloudflare → **Workers & Pages → mockkaro-social-bot → Settings → Variables and Secrets → Add** (type **Secret**):
   - `META_APP_SECRET` = App Secret
   - `META_VERIFY_TOKEN` = any random word you choose
   - `PAGE_ACCESS_TOKEN` = permanent page token
   - `PAGE_ID`, `IG_USER_ID`
   - `ADMIN_TOKEN` = a long random password for the dashboard
8. Meta app → **Webhooks**:
   - **Page** object: callback `https://<worker-url>/webhook`, verify token = your word → subscribe to `feed` and `messages`.
   - **Instagram** object: same URL and token → subscribe to `comments` and `messages`.
9. **Messenger → Instagram settings / Messenger API settings** → **Add Page subscriptions** for the MockKaro page.
10. **Go live:** until the app is approved, Meta only sends events from people who have a role on the app, so test with your own second account. Then **App Review → Permissions and features** → request **Advanced Access** for the permissions above plus **Instagram Public Content Access** (needed for the hashtag finder) → record a short screen video of comment → DM → submit. Review is free. Meta may ask for Business Verification first (free, needs a business document).

### D. Dashboard
If the Cloudflare Pages project is linked to this repo, it redeploys by itself. Otherwise: Workers & Pages → `mockkaro-prospects` → **Create deployment** → upload `index.html`.
Open the dashboard → **Settings** → paste the worker URL and `ADMIN_TOKEN` → Save.

## Daily use
- The bot replies to comments and DMs on its own, 24/7.
- Every reel/post caption should end with: *Comment "MOCK" for the free test link*. That's what drives the DMs.
- Open the dashboard → work through the to-do list → like and comment helpfully → **Done**.

## Changing things
- Hashtags, links, daily count: `worker/wrangler.toml` → commit → it auto-deploys. Meta allows max 30 different hashtags per 7 days.
- Reply texts and exam keywords: `EXAMS`, `dmText`, `PUBLIC` in `worker/src/index.js`.

## Safety limits built in
- Replies only to people who commented on or messaged MockKaro first (Meta-allowed private replies).
- 1 DM per person per 24h. It never replies to its own comments. Each comment is handled once.
- Webhooks are signature-checked with the App Secret. The dashboard API is token-protected.
