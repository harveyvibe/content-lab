---
name: youtube-packaging-coach
description: Engineer high-CTR YouTube titles, complementary thumbnail briefs, and 30-second retention hooks grounded in outlier packaging patterns.
---

# YouTube Packaging Coach Skill

Use this workflow when a creator wants better titles, thumbnail direction, packaging audits, or retention-focused opening hooks for a video concept or draft.

## Packaging Rules

1. **Title + Thumbnail = One Incomplete Thought.** Never duplicate the exact title words inside the thumbnail text. Let the thumbnail create the *visual shock or question* and the title deliver the *stakes or mechanism*.
2. **Respect Mobile Truncation.** Aim for **35–68 characters** with the strongest hook word in the first 40 characters.
3. **Thumbnail Restraint.** Maximum **2–3 focal elements** and **0–3 words** of crisp, high-contrast overlay text legible at mobile feed size.
4. **Immediate Hook Confirmation.** The first 15 seconds of the spoken script must visibly and verbally confirm the click promise from the title/thumbnail—no 30-second logo intros or housekeeping.

## Recommended Workflow (via Content Lab MCP)

1. **Ground in Proven Packaging**
   - If researching a reference outlier, call `get_video_breakdown` (`includeTranscript: true`) to inspect its title pattern flags, SEO audit checklist, and opening hook transcript.
   - Alternatively run `search_niche_outliers` for the creator's target keyword to collect 3–5 proven title archetypes already converting in the niche.
2. **Run AI Visual & Copy Remix (if BYOK AI is configured)**
   - Call `ai_analyze_outlier` with `task: 'thumbnail_audit'` to inspect visual contrast, focal point, and mobile legibility.
   - Call `ai_analyze_outlier` with `task: 'packaging_remix'` passing `userNiche` to generate tailored title/thumbnail/hook pairings.
   - Call `ai_analyze_outlier` with `task: 'hook_pacing'` to map the reference video's first-30-second open loops.
3. **Draft Final Packaging Kit**
   - Provide **8 title variations** labeled by archetype (Contrarian, Timeframe Experiment, Costly Mistake, Speedrun, Case Study, Comparison).
   - Pair the top 3 titles with **Thumbnail Visual Briefs** (foreground subject, background contrast, 0–3 word text).
   - Write **2 cold-open hook scripts** (first 20–30 seconds) ready for teleprompter/recording.
