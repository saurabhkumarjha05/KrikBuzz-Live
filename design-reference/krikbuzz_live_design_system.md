---
name: "Krikbuzz Live — Broadcast Analytics (Light)"
description: "High-contrast light sports broadcasting and real-time cricket analytics design system with rich forest green telemetry accents."
---

## Overview

Krikbuzz Live embodies a **Broadcast Analytics** aesthetic: authoritative, high-contrast, and engineered for real-time comprehension during fast-moving cricket matches. Built on crisp white (`#FFFFFF`) and subtle light grey (`#F3F5F4`) surfaces with deep slate typography (`#1F2937`), muted secondary text (`#6B7280`), and rich green (`#15803D`) reserved for primary actions, active navigation, live indicators, and key telemetry.

Every interface decision prioritizes instant scannability—large tabular scores, uncluttered card surfaces, subtle 1px structural borders (`#E5E7EB`), and restrained motion—so fans can track every ball, make rapid over predictions, and converse with AI or fellow fans with maximum clarity.

## Colors

The palette is built for a clean, minimal light broadcast environment. White (`#FFFFFF`) and subtle light grey (`#F3F5F4`) establish spatial depth without visual clutter, while rich green (`#15803D`) and soft green (`#DCFCE7`) provide unmistakable focal energy for primary CTAs, active tabs, prediction selections, and live momentum indicators.

- **Primary (`#15803D`):** Rich green used for primary actions, active navigation, live indicators, and key telemetry highlights, paired with crisp white ink (`#FFFFFF`) for maximum legibility.
- **Containers (`#DCFCE7` / `#166534`):** Soft green surfaces with dark green text for prediction selections, success states, and highlighted statistics.
- **Surfaces (`#FFFFFF` & `#F3F5F4`):** Clean white primary background with subtle light grey cards, sections, and panels bounded by `#E5E7EB` borders.
- **Semantic Status:** Green (`#16A34A`) for wins, boundaries, and correct predictions; crimson (`#DC2626`) for wickets and validation errors; amber (`#D97706`) for countdown warnings and rate-limit notices.

```yaml
colors:
  primary: "#15803D"
  on-primary: "#FFFFFF"
  primary-container: "#DCFCE7"
  on-primary-container: "#166534"
  secondary: "#166534"
  on-secondary: "#FFFFFF"
  secondary-container: "#F3F5F4"
  on-secondary-container: "#1F2937"
  tertiary: "#15803D"
  on-tertiary: "#FFFFFF"
  tertiary-container: "#DCFCE7"
  on-tertiary-container: "#166534"
  background: "#FFFFFF"
  on-background: "#1F2937"
  surface: "#FFFFFF"
  surface-dim: "#F3F5F4"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F9FAFB"
  surface-container: "#F3F5F4"
  surface-container-high: "#E5E7EB"
  surface-container-highest: "#D1D5DB"
  on-surface: "#1F2937"
  on-surface-variant: "#4B5563"
  outline: "#D1D5DB"
  outline-variant: "#E5E7EB"
  live: "#15803D"
  on-live: "#FFFFFF"
  success: "#16A34A"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#166534"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#92400E"
  error: "#DC2626"
  on-error: "#FFFFFF"
  error-container: "#FEE2E2"
  on-error-container: "#991B1B"
  inverse-surface: "#1F2937"
  inverse-on-surface: "#FFFFFF"
  shadow: "#000000"
  scrim: "#000000"
```

## Typography

**Inter** serves as both the headline and body typeface, delivering crisp geometric clarity across scoreboard numerals, dense ball-by-ball commentary, and mobile layouts. **Red Hat Mono** is paired for over counters, timestamps, ball outcomes, and system telemetry. All live scores, run rates, and tabular figures use `tabular-nums` so numbers never jitter when updating.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 48px
    fontWeight: 800
    lineHeight: 52px
    letterSpacing: -1px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.75px
  display-md:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.75px
  display-md-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Krikbuzz Live uses a **mobile-first fluid grid** that scales up to a **1280px max-width 12-column broadcast layout** on desktop. A strict 4px/8px spacing scale governs all internal card padding, grid gutters, and section rhythms. On mobile (`< 768px`), multi-column analytics grids collapse to a single column and primary navigation moves to a compact bottom/drawer bar; on desktop (`>= 1024px`), a persistent top navigation shell anchors all seven core destinations.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is communicated through **tonal surface layering** paired with **1px `outline-variant` (`#263147`) hairline borders** rather than heavy drop shadows. Elevated panels (`surface-container` and `surface-container-high`) sit cleanly atop the `#0B0F17` canvas. Subtle ambient shadows are reserved only for floating dropdowns, active modal sheets, and the primary featured scoreboard card. Excessive gradients and neon glow blobs are strictly avoided.

## Shapes

Cards, scoreboard panels, and inputs use crisp, modern rounded corners that feel engineered rather than bubbly. Nested elements step their corner radius down proportionally (e.g., `lg` 16px outer card containing `md` 12px or `DEFAULT` 8px inner modules). Status pills, live badges, and ball outcome chips use `full` pill radii.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, immediate, and purposeful—matching the tempo of live sports telemetry. Button presses and tab switches resolve within `100ms`, while panel transitions and live score updates settle smoothly within `200ms`. Unnecessary looping animations are avoided; only genuine live indicators use subtle state transitions, and all motion honors `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Sharp, knowledgeable, and electric—like a world-class cricket broadcast desk paired with an analytical companion. Never generic or overly casual.
- **Capitalisation:** Title Case for navigation items and major section headers; Sentence case for commentary, AI answers, empty states, and helper text.
- **Terminology:** Standardize on `Overs`, `CRR` (Current Run Rate), `RRR` (Required Run Rate), `Predictions`, `Ask the Match`, and `Fan Chat`.
- **Action labels:** Direct verb phrases (`Lock Prediction`, `Ask Match AI`, `Start Simulator`, `Send Message`).
- **Numbers & Telemetry:** Always use `tabular-nums`, `Overs` in `16.4` format, Strike Rate / Economy to 2 decimal places (`148.65`, `7.25`), and relative timestamps (`Just now`, `2m ago`, `19:42`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
