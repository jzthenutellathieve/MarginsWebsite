# Persistent article views

The counter uses a private Vercel Function and an Upstash Redis database. The
database belongs to the site owner and survives application deployments.

## Connect storage

1. Open the existing **margins-website** Vercel project.
2. Open **Storage**, choose **Create Database**, and select **Upstash for Redis**.
3. Choose the plan and region in the provider screen, then connect the database
   to **margins-website**, **Production**. Review any plan charges before accepting.
4. The integration should add `KV_REST_API_URL` and `KV_REST_API_TOKEN`. The code
   also accepts `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from an
   existing Upstash database. These values must remain private environment
   variables; never paste them into HTML, a commit, or a chat.
5. Redeploy the latest main commit so the function receives the variables.

`GET /api/views` returns `{"ready":true}` when production credentials are present.
An actual visit must still succeed to verify the database connection. Before
configuration, the endpoint returns `{"ready":false}` and the page hides the
counter. Provider failures never turn an existing number into a fake zero.

Do not enable key eviction on the database: this is persistent storage, not an
expendable cache. Keep backups or analytics exports for recovery. Deleting the
database or changing the permanent article ID changes which total is available.

## What counts

- The page first shows the existing total. It requests a new view after five
  continuous seconds in a visible tab. Hiding or leaving cancels that timer.
- Redis checks the elapsed time and counts at most once for that browser
  receipt and article during the 30 minutes following an accepted view.
  Reloads, duplicate tabs sharing a receipt, retries and history navigation
  cannot add another view during that window.
- Existing totals retain views collected under the previous page-load rule.
  No migration, reset or estimate of historical duplicates is involved.
- The homepage, lists and related stories read totals in batches. GET requests,
  old page-load events, previews, prerenders and known crawlers add no views.
- These figures measure qualifying views. Separate browsers, cookie clearing
  and automation can affect the count. Disabled cookies, JavaScript blocking
  and network failures can prevent a view being counted.

The server issues an independent random receipt per article in a short-lived,
first-party HttpOnly cookie scoped to /api/views over HTTPS. Redis keeps the
pending or counted receipt for 30 minutes. The counter stores no email or IP
addresses. The hosting provider may keep its normal request logs independently.

## Initial value and historical imports

New articles start at zero. There is no fixed starting number in the client,
HTML, article JSON, environment, or build script. A first qualifying view increases the total to 1.
Counts use stable Redis keys (`margins:article-views:{article-id}`), and those
article hashes never expire. Only temporary visit receipts expire.

If a previous analytics export supports an initial total, import that genuine
historical number **once per article**, with the report's cutoff and source.
Newly recorded views remain separate and are not overwritten. The operation
rejects a reporting period that overlaps the live counter's start date. The
public response distinguishes historical and newly recorded views, and the
counter tooltip identifies included historical totals.

Create a private JSON array with `id`, `views` (integer), `through` (ISO timestamp)
and `source` (report/export description) for each article. Use measured page
views, not an arbitrary display offset, and keep the supporting export.

```sh
node --env-file=.env.local scripts/import-article-views.cjs historical-views.json
```

This owner-only script is never run by a deployment and is not a public API.
Importing twice is rejected. The displayed total is historical plus recorded;
the import cannot reset the recorded portion.

## Verify after connecting

1. With an isolated database and HTTPS origin, check a known article's total
   using GET. Reload its page several times in under five seconds each.
2. Confirm the total is unchanged. Remain on the article for five visible
   seconds and confirm one additional view. Reopen it within 30 minutes and
   check that it stays unchanged even after another five seconds.
3. Verify that opening another article qualifies independently, and that a
   new qualifying visit after expiry can increment the first article again.
4. Verify that two reads of `/api/views?id=after-wang-fuk-court` leave totals
   unchanged. Redeploy and confirm that totals persist using only GET.

Use a separate analytics product (for example Vercel Web Analytics or Google
Analytics) for unique visitors, acquisition sources and reading engagement.
Use Google Search Console for organic search impressions, queries and clicks.
