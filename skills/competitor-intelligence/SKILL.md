---
name: competitor-intelligence
description: Track competitor YouTube channels, detect Title/Thumbnail A/B swaps, and spot blue-ocean keyword gaps using Content Lab MCP tools.
---

# Competitor Intelligence & Keyword Gap Skill

Use this workflow when a creator wants to monitor competitor channels, spot what packaging tests rivals are running, or discover low-competition keyword opportunities.

## Recommended Workflow (via Content Lab MCP)

1. **Manage & Refresh Competitor Watchlist**
   - Call `manage_watchlist` with `action: 'list'` to review currently tracked channels and recent `packagingChangesDetected` (title/thumbnail swaps captured in snapshots).
   - Add requested competitors with `manage_watchlist` (`action: 'add'`, `channel`, `nicheTag`).
   - Pull fresh baselines and surface recent >=1.5x breakouts across all rivals via `manage_watchlist` (`action: 'refresh'`).
2. **Spot A/B Packaging Tests**
   - Whenever a rival video shows `titleChanged: true` or `thumbnailChanged: true`, call `get_video_breakdown` on that `videoId` to compare the previous vs. new packaging in `packagingChangesDetected` and evaluate whether velocity increased.
3. **Find Blue-Ocean Keyword Gaps**
   - Call `research_keywords` (`expandQuestions: true`, `analyzeCompetition: true`) for core niche topics.
   - Prioritize keywords with `verdict: 'high_opportunity'`, high `smallChannelBreakthroughs` (smaller channels breaking into the top 10), and strong `demandProxy`.

## Deliverable Format

Summarize:
- **Fresh Rival Outliers** (uploads overperforming baseline in the last 14–30 days)
- **Active A/B Packaging Swaps** (what competitors changed and what we can learn)
- **Top 5 Blue-Ocean Keyword Gaps** with recommended video formats.
