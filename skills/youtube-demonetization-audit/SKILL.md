---
name: youtube-demonetization-audit
description: Audit any YouTube channel or niche competitor for YouTube Partner Program (YPP) repetitive-content and AI-slop demonetization risks across 9 signals and generate protective fixes.
---

# YouTube Channel Demonetization Risk Audit Skill

Use this workflow when a creator asks whether their channel—or a niche/competitor channel they want to model—faces demonetization risk under YouTube's repetitive, mass-produced, or inauthentic content policies.

## The 9 Risk Signals

1. **Repetitive Thumbnails**: Identical layout, same background/arrows, minimal color or font variation across consecutive uploads.
2. **Repetitive Title Formulas**: Locking onto a single prefix or keyword saturation template across almost every upload.
3. **Uniform Video Length**: Near-identical video durations (low Coefficient of Variation) signaling automated batch rendering.
4. **Factory Upload Velocity**: Posting 5–7+ long-form videos per week with low craft variation instead of 1–3 higher-craft videos.
5. **Repetitive Scripts & Opening Hooks**: One-shot AI boilerplate intros and reused narrative templates across uploads.
6. **Lack of Author Opinion / AI Clichés**: Neutral, opinion-less summaries packed with generic LLM filler phrases.
7. **Low Format Diversity**: Running only 1–2 video formats instead of rotating 5–10 distinct styles.
8. **Weak Brand Identity**: Missing handle/bio/banner, generic keyword-stuffed channel name, and no recurring host or character persona.
9. **Stock AI Voice & Zero Human Presence**: Unedited default TTS voices and zero human touch or recognizable brand identity.

## Recommended Workflow (via Content Lab MCP)

1. **Run the 9-Signal Audit**
   - Call `audit_channel_demonetization` with the target `channel` (`includeThumbnails: true`, `includeTranscripts: true`).
   - If auditing the user's own channel, ask the 5 quick production workflow questions (`voiceSource`, `humanPresence`, `scriptProcess`, `visualVariety`, `footageOriginality`) or run the public check first and refine with the quiz.
   - Pass `includeAiReview: true` if the user wants a BYOK AI YPP-reviewer critique.
2. **Pre-Publish Flight Check (Before Uploading)**
   - Before releasing a new video, call `pre_publish_ypp_check` with `channel`, draft `title`, optional `script`, `durationSeconds`, and `thumbnailUrl` to verify visual/title/script/cadence differentiation against the channel's recent catalog.
3. **Batch Agency / Fleet Portfolio Monitor**
   - For faceless automation fleets or MCN agencies managing multiple channels, call `audit_channel_portfolio` with `channels` (`1–25`) to score every channel in parallel and track risk score deltas over time.
4. **Interpret Results Honestly**
   - Always treat the risk score (`0–100`) and verdict (`low_risk`, `moderate_risk`, `high_risk`, `critical_risk`) as heuristic risk diagnostics—never claim to predict an official YouTube decision with certainty.
   - Highlight the specific measured evidence (`thumbnailSimilarityAvg`, title overlap, duration CV, uploads/week, transcript opener overlap, opinion vs AI cliché ratio).
5. **Deliver the 5 Protective Moves**
   - Present prioritized fixes from `protectiveMoves` tailored to the user's failing signals (e.g., breaking visual templates, mining Reddit/community debates for authentic opinions, diversifying into 5–10 formats, adding a 15s human cameo or custom character, and pacing uploads at 1–3/week).
