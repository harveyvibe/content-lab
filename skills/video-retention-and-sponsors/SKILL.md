---
name: video-retention-and-sponsors
description: Reverse-engineer YouTube video retention peaks using Most Replayed heatmaps, mine comments for viewer pain points and follow-up video ideas, and audit SponsorBlock monetization data.
---

# Video Retention, Comment Miner & Sponsor Intelligence Skill

Use this workflow when analyzing *why* an outlier video held viewer attention, *what* viewers wish was covered next, and *which* brands are sponsoring a niche.

## Workflow

1. **Retention Forensics (`get_video_retention_heatmap`)**
   - Check `hookIntensity` (first 30 seconds average replay score) and `peaks`.
   - Map each peak's `timestampLabel` + `transcriptExcerpt` to identify the exact curiosity payoff, visual reveal, or proof moment viewers replayed most.
2. **Audience Idea Mining (`mine_video_comments`)**
   - Inspect `unansweredQuestions`, `painPointsAndRequests`, `objectionsAndDebates`, and synthesized `ideaClusters`.
   - Turn top clusters into 3 concrete follow-up video titles with an explicit differentiator over the original video.
3. **Sponsor & Monetization Intel (`get_video_sponsor_intel`)**
   - Review `hasPaidSponsor`, `totalSponsorSeconds`, `placementBucket` (`pre_roll`, `early_mid`, `mid_roll`, `late_roll`), `detectedBrands`, `promoDomains`, and `couponCodes`.
   - Combine across 3–5 niche outliers to identify recurring sponsors actively buying integrations in that niche.
