# Creator Desk

Sign in and open **Creator Desk** at `/creator`. Everything stays in the current workspace. These actions use no paid AI and do not spend credits. Only signed-in browser sessions can read records or connect a channel.

## First report

1. Save long videos or follow channels in Saved & Watchlist. Click **Run report**. You can also use **Compare a video manually** without linking Google. Replace the example with two consecutive 14-day windows from Studio.
2. Optionally connect your own YouTube channel for automatic comparisons, thumbnail checks and examples from your catalog. The first connected report can create a daily Reporting job. [Google documents a delay of up to 48 hours and a historical backfill](https://developers.google.com/youtube/reporting/v1/reports). A fresh connection can produce ideas while reach data is pending.
3. Enable weekly reports if you want the server to refresh automatically. Reports appear in the desk's history selector. A connection with incomplete reach data is retried daily. Manual refreshes also reset the next scheduled date. No email is sent.
4. Choose a video and **Log an experiment**. Save your hypothesis, run a [Studio A/B test](https://support.google.com/youtube/answer/16391400?hl=en) on an eligible video and enter the verdict using watch time. The desk does not change videos or run native tests. Overlapping windows cannot establish causation.

## How suggestions work

- **Video review** downloads 28 consecutive days of [combined reach](https://developers.google.com/youtube/reporting/v1/reports/channel_reports), choosing the newest replacement for each Pacific date. It weights CTR by impressions within [YouTube Search and Browse](https://developers.google.com/youtube/reporting/v1/reports/dimensions) and compares two 14-day windows. It looks up retention and metadata for the 50 highest-volume overlapping candidates. Results require both sources, retention in both periods, and public videos over three minutes published before the first window. Other traffic sources are excluded from combined CTR. Average percentage viewed covers the video as a whole.
- Fewer than 1,000 impressions in either source in either period calls for waiting. An average percentage viewed decline over three points calls for reviewing retention. If both CTRs drop at least one point with relatively stable viewing, consider a packaging test. These are adjustable product assumptions in `packages/cloud/src/creator/model.ts`, not statistical tests or platform thresholds. Compare the same numbers with Studio before acting.
- **Weekly ideas** inspects up to three tracked channels for long videos from the last 28 days reaching at least 1.5× their baseline. Saved references supplement the pool. It deprioritizes previously used references, checks for unanswered public questions and matches related titles from your above-baseline uploads. Up to three structured drafts include sources, a title, an angle, a thumbnail and an opening. Start a production record from a draft and enter post-publish results and lessons to reuse in the next planning session.
- **Evidence** reviews title overlap in up to 100 saved records and recent connected uploads. It compares structural thumbnail hashes on up to ten public uploads at a 90% similarity threshold. A match prompts a review of the actual production process. It cannot determine eligibility or predict a [YPP review](https://support.google.com/youtube/answer/1311392?hl=en). Use the private text export to collect examples for [a video appeal](https://support.google.com/youtube/answer/9564590?hl=en). Avoid secrets, signed links and sensitive personal data.

## Operations

Configure the existing Google client, Better Auth origin and vault secret in the SaaS environment. Register the exact redirect URI `<BETTER_AUTH_URL>/api/youtube/callback` in addition to the login callback. Enable the YouTube Data API v3, Analytics API and Reporting API and allow the read-only scopes `youtube.readonly` and `yt-analytics.readonly`. Confirm OAuth consent, verification and [YouTube API policy requirements](https://developers.google.com/youtube/terms/developer-policies-guide) for the deployment. The reach reader expects percentage points. Set `CONTENT_LAB_CTR_UNIT=fraction` if the raw report uses fractions. Verify with the same channel, dates and source in Studio.

Set a random private `CRON_SECRET` on Vercel. The configured daily job calls `GET /api/creator/cron` at 04:15 UTC with a bearer token. Other hosts can call it with the same header from a scheduler. Each invocation handles at most ten due workspaces with two workers and a five-minute lease. Schedule more invocations for larger queues. A run also purges reports older than 28 days. Without a scheduler, expired reports are hidden and physical cleanup requires running the job. Only the latest four reports are kept per workspace.

Disconnect removes the local connection, reports and schedule, and attempts to revoke the Google credential. YouTube may continue producing reports in the separate Google job. User-authored notes and up to ten previous versions are retained until deletion. The editor rejects stale saves. Deleting a record removes its version history. Exported files are private copies managed by the person downloading them.

## Verification

Run `npm run build:saas`, `npm test` and `npm run typecheck`. The cloud tests include mocked Google reports, a traffic mix example, OAuth renewal, concurrent refreshes, record isolation, version cleanup and cancellation on disconnect. No creator credentials are required for these tests.
