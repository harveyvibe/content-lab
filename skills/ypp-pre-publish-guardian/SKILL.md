---
name: ypp-pre-publish-guardian
description: Run a pre-publish YPP flight check on a draft YouTube video (title, thumbnail, script, duration) and monitor channel portfolios before hitting Publish.
---

# YPP Pre-Publish Guardian Skill

Use this workflow right before a creator publishes a new video—especially on faceless, educational, news, or AI-assisted channels—to avoid triggering YouTube's Inauthentic / Repetitious Content policy.

## Workflow

1. **Collect Draft Inputs**
   - Target `channel` (`@handle`, URL, or `UC...` ID)
   - Draft `title`
   - Optional: draft `script` (or first 60 seconds), planned `durationSeconds`, and draft `thumbnailUrl` or JPEG base64
2. **Execute `pre_publish_ypp_check`**
   - Inspect `flightScore` (`0–100`) and `verdict`:
     - `clear_for_takeoff` (>= 70 and 0 red flags)
     - `caution_revise` (45–69 or 1 red flag)
     - `hold_high_risk` (< 45 or 2+ red flags)
   - Surface exact `closestThumbnailMatch` and `closestTitleMatch` so the creator sees which past video looks too similar.
3. **Fleet Check (Optional)**
   - If the user manages multiple channels, call `audit_channel_portfolio` with up to 25 channel handles to spot rising risk deltas across the portfolio.
4. **Actionable Revision Loop**
   - Walk through `actionChecklist` and offer 2–3 concrete rewrites for any failing check (`thumbnail_similarity`, `title_repetition`, `script_originality`, `duration_monotony`, `upload_cadence`).
