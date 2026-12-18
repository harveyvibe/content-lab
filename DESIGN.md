# DESIGN.md — Content Lab Visual System ("Studio Signal")

> Authoritative design specification for AI coding agents and contributors across `packages/ui`, `apps/saas`, and `apps/oss`. Read this before creating or editing any UI surface.

## 1. Visual World & Surface Modes

Content Lab operates in two deliberate modes built from one cohesive **Studio Signal** identity—combining warm archival precision with high-contrast broadcast telemetry:

- **Persuade Mode (`apps/saas` Landing, Pricing, Public Reports):**
  - Warm archival paper (`#FAF9F6`) with crisp `#FFFFFF` elevated panels, deep carbon ink (`#121210`), and **Signal Vermilion (`#C93316`)** strictly reserved for primary conversion actions, active states, and high-signal accents.
  - Editorial display typography (`Bricolage Grotesque`) for headlines paired with `Plus Jakarta Sans` UI copy and `JetBrains Mono` strictly for scores, credits, multipliers, and CLI snippets.
  - Asymmetric composition, real interactive product specimens, generous whitespace, and a dark carbon (`#121210`) closing CTA band.
- **Operate Mode (`apps/saas` Workspace & `apps/oss` Dev Workbench):**
  - Familiarity and scanability lead. The tool disappears into the creator's workflow.
  - **`apps/oss` (Dark Dev Workbench):** Warm carbon obsidian (`#0A0A09`), matte surfaces (`#131311`), hairline warm-neutral borders (`#272622`), bone-white ink (`#F5F4F0`), and Signal Vermilion (`#D63B1A`).
  - **`apps/saas` (Light Creator Workspace):** Warm alabaster (`#FAF9F6`), pure `#FFFFFF` workspace cards, hairline `#E5E1D8` borders, carbon ink (`#121210`), and Signal Vermilion (`#C93316`).
  - Single UI sans family (`Plus Jakarta Sans`) + `JetBrains Mono` for metrics/code, fixed `rem` scale, instant `⌘K` Command Palette (`cmdk`).

## 2. Color Tokens (WCAG AA Verified >= 4.5:1)

All components MUST reference semantic `--cl-*` CSS variables via `@content-lab/ui` tokens—never hardcoded Tailwind `indigo-*`, `purple-*`, `violet-*`, or raw hexes.

### Light Theme (`packages/ui/src/styles/light.css`)
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--cl-canvas` | `#FAF9F6` | Page background (warm paper) |
| `--cl-surface` | `#FFFFFF` | Cards, panels, topbar, sidebar |
| `--cl-surface-subtle` | `#F3F1EC` | Inset trays, muted pills, hover fill |
| `--cl-border` | `#E5E1D8` | Default hairline divider (1px) |
| `--cl-border-strong` | `#CEC8BC` | Inputs, secondary button borders, hover borders |
| `--cl-ink` | `#121210` | Primary copy & headings (18.7:1 on white) |
| `--cl-ink-secondary` | `#4E4C46` | Supporting copy & nav labels (8.4:1 on white) |
| `--cl-ink-muted` | `#6E6A61` | Captions, metadata, placeholders (5.3:1 on white) |
| `--cl-accent` | `#C93316` | Primary CTA & active indicator (5.3:1 with white text) |
| `--cl-accent-hover` | `#A82810` | Primary hover (7.1:1 with white text) |
| `--cl-accent-soft` | `#FDF0EC` | Active nav background, soft badges |
| `--cl-accent-ink` | `#9E250E` | Text on soft accent surfaces (7.0:1) |
| `--cl-warm` | `#C2570A` | Breakout / warm highlight |
| `--cl-success` | `#047857` | YPP Safe / positive velocity |
| `--cl-warning` | `#A16207` | YPP Caution |
| `--cl-danger` | `#BE123C` | YPP High Risk / destructive action |

### Dark Theme (`packages/ui/src/styles/dark.css`)
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--cl-canvas` | `#0A0A09` | Page background (warm obsidian) |
| `--cl-surface` | `#131311` | Sidebar, cards, primary panels |
| `--cl-surface-subtle` | `#1B1B18` | Inset controls, code blocks, hover fill |
| `--cl-border` | `#272622` | Hairline divider |
| `--cl-border-strong` | `#3E3C36` | Input & interactive borders |
| `--cl-ink` | `#F5F4F0` | Primary copy (16.9:1 on surface) |
| `--cl-ink-secondary` | `#A8A49B` | Supporting copy (7.5:1) |
| `--cl-ink-muted` | `#827E75` | Muted metadata (4.65:1 on surface) |
| `--cl-accent` | `#D63B1A` | Primary CTA & active indicator (4.78:1 with white text) |
| `--cl-accent-hover` | `#BD3012` | Primary hover (5.8:1 with white text) |
| `--cl-accent-soft` | `rgba(214, 59, 26, 0.16)` | Active nav & soft badge fill |
| `--cl-accent-ink` | `#FFA88F` | Text on soft accent fill (~8.6:1) |

## 3. Typography & Rhythm

- **Display (`--font-display`, Persuade only):** `Bricolage Grotesque`, weight `700–800`, `letter-spacing: -0.025em` to `-0.035em` (never tighter than `-0.04em`), `text-wrap: balance`.
- **UI & Body (`--font-sans`):** `Plus Jakarta Sans`, body prose constrained to `65–75ch`.
- **Data & Code (`--font-mono`):** `JetBrains Mono` strictly for metrics, multipliers, credit costs, timestamps, and CLI/JSON snippets—never as decorative costume.
- **Numerals:** Always apply `tabular-nums` to view counts, outlier scores, rankings, credit balances, and prices.

## 4. Motion & Micro-Interaction Discipline

Derived from Emil Kowalski's design engineering rules (`.agents/skills/emil-design-eng/`):

- **Easing curves:**
  - `--cl-ease-out: cubic-bezier(0.23, 1, 0.32, 1)` (entrances, press feedback, dropdowns, modals)
  - `--cl-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` (shared-element `layoutId` tab slides)
  - `--cl-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` (mobile drawers & sheets)
- **Never use `transition-all`.** Transition explicit compositor-friendly properties (`transform`, `opacity`, `background-color`, `border-color`, `color`, `box-shadow`).
- **Tactile press feedback:** Pressable buttons and controls apply `active:scale-[0.97]` (`150ms var(--cl-ease-out)`).
- **Frequency rule:** High-frequency actions like `⌘K` Command Palette open and close **instantly** (0ms lag). Operate screens avoid page-load choreography.
- **Scale floor:** Never animate from `scale(0)`; popovers and dialogs enter from `scale(0.96)` + `opacity: 0` with origin-aware `transform-origin`.
- **Numbers:** Use `<AnimatedNumber>` (`@number-flow/react`) for dynamic counters, outlier multipliers, YPP score transitions, and pricing switches.
- **Reduced motion:** All transitions and animations degrade gracefully under `prefers-reduced-motion: reduce`.

## 5. Strict Anti-Slop Bans

1. **No indigo/purple default palettes** (`#4F46E5`, `#6366F1`, neon purple gradients).
2. **No ambient `blur-3xl` glow orbs** behind headers or cards.
3. **No kicker / eyebrow pills above headings.** Let headline hierarchy and spacing carry the structure.
4. **No nested cards inside cards** and no uniform 3-column icon+heading+paragraph feature card grids as page architecture.
5. **No gradient text**—use weight, scale, and color contrast instead.
6. **Declare elevation once:** use a crisp 1px border OR subtle shadow, never heavy soft shadows stacked under thick borders. Keep card radii disciplined (`12px–16px` / `rounded-xl`–`rounded-2xl`).
7. **Honest data only:** never invent testimonials, user counts, or fake benchmarks; label illustrative UI previews clearly.
