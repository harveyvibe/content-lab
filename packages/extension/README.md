# `@content-lab/extension` (Phase 2 Roadmap)

Browser extension overlay (Chrome / Edge / Brave Manifest V3) designed to inject Content Lab intelligence directly onto YouTube search results, channel grids, and watch pages:

- **Inline Outlier Badges (`10.2x`, `1 of 10`)** directly on YouTube cards using `@content-lab/core/client` formatters (`formatMultiplier`, `getOutlierTierMeta`).
- **Live VPH & Channel Baseline Pill** on watch pages backed by the local Content Lab HTTP API (`http://localhost:3000/api/...`).
- **One-Click Save to Swipe File & AI Studio Launch** straight from any YouTube video page.

See the root [README.md](../../README.md) for the current MVP (Web App, Local SQLite Engine, MCP Server, and Agent Skills).
