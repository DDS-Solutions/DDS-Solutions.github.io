# Design System & Brand Source of Truth (`DESIGN.md`)

> Single source of truth for **Pro Wifi Camera Remote** (`https://dds-solutions.github.io/`).
> Read this file before creating or modifying any HTML page, CSS rule, SVG icon, use-case guide, 3D mount page, or visual asset. Key invariants in this document are enforced automatically by `scripts/validate_site.py` and `tests/site.spec.js` in CI.

---

## 1. Brand Identity & Color System — Neon Cyber Blue

The site uses a dark-only (`color-scheme: dark`) **Neon Cyber Blue** visual identity synchronized with `favicon.ico` and `images/camera-mark.svg`.

### Core CSS Custom Properties (`css/style.css` `:root`)

| Token | Value | Role | Contrast on `#080e18` |
| :--- | :--- | :--- | :--- |
| `--bg-color` | `#080e18` | Primary page background & `<meta name="theme-color">` | — |
| `--bg-surface` | `#0e1726` | Elevated cards, modals, table headers | — |
| `--text-color` | `#f4fbff` | Primary body & heading text | **18.5:1** (AAA) |
| `--text-muted` | `#a3bdd2` | Secondary copy, captions, labels | **9.91:1** (AAA) |
| `--accent-cyan` | `#00e5ff` | Primary neon highlight, focus rings, active filter states, `accent-color` | **12.57:1** (AAA) |
| `--accent-cyber-blue` | `#4cb8ff` | Secondary electric cyber blue (nav active, eyebrows, category badges, `.icon-cyber`) | **8.84:1** (AAA) |
| `--accent-blue-text` | `#6bc4ff` | Bright sky-cyber blue highlights & tier badges | **10.09:1** (AAA) |
| `--primary-gradient` | `linear-gradient(110deg, #0070e0, #0052cc)` | Primary CTA buttons (`.btn-primary`) with `#ffffff` text | **4.78–6.82:1** (AA) |
| `--title-gradient` | `linear-gradient(105deg, #7ef2ff 5%, #00c8ff 52%, #2986ff 100%)` | Hero & section `.gradient-text` headings | Large text AAA |
| `--glass-bg` | `rgba(255, 255, 255, 0.035)` | Glassmorphic card surfaces | — |
| `--glass-border` | `rgba(140, 216, 255, 0.13)` | Subtle cyber-blue glass hairlines | — |

### Supporting Accent & Semantic Palette

| Role | Value | Usage |
| :--- | :--- | :--- |
| Navbar CTA Pill (`.nav-cta`) | `#38dcff` (hover `#6be7ff`) with `#031322` ink | Top-right `Get App ($1.99)` button (`11.47:1`–`12.94:1` AAA) |
| Color-Wave Heading (`.color-wave`) | `linear-gradient(110deg, #fff 20%, #7ce8ff 80%)` | Use-case & accessories hero headlines |
| Brand Mark (`images/camera-mark.svg`) | `#00e5ff` → `#0077ff`, stroke `#041322` | Navbar brand icon (matches `favicon.ico`) |
| WIP / Caution Amber | `#ffd166` on `rgba(255, 209, 102, 0.12)` | `.wip-pill`, `.wip-callout`, validation warnings |
| Semantic Pink / Rose | `--accent-pink: #ff7ab7`, `#f72585` | `.icon-pink`, safety/health callout accents, "Pro Recommended" badge |
| Semantic Red / Negative | `#ef233c`, `#ff4a62` | Comparison "bad" column headings, critical cautions |

### Strict Color Guardrails (CI-Enforced)
- **Zero Purple / Violet / Lavender / Orchid Anywhere:** Never introduce any purple/violet color (`235° <= H <= 315°`, `S >= 8%`, or OKLCH `265°–335°`) via hex (`#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`), `rgb()`/`rgba()`, `hsl()`/`hsla()`, `hwb()`, `oklch()`, or CSS named colors across `css/**/*.css`, `images/**/*.svg`, or any `*.html` file. This is enforced automatically by `scripts/validate_site.py`.
- **Theme Color Lock:** Every HTML page must declare `<meta name="theme-color" content="#080e18">` and `<meta name="color-scheme" content="dark">`.
- **WCAG Minimum Contrast:** Maintain `>= 4.5:1` for normal text and `>= 3:1` for large text, icons, borders, and focus indicators. Never convey state by color alone (WCAG 1.4.1).
- **Forced Colors Mode:** Every new interactive card, badge, pill, button, modal, or control must include a clean `@media (forced-colors: active)` fallback using CSS system keywords (`CanvasText`, `Highlight`, `ButtonText`).

---

## 2. Typography, Layout & Spacing

- **Font Family:** Self-hosted `Inter` (`fonts/inter-v13-latin-{regular,600,700}.woff2`) preloaded in `<head>` with `font-display: swap`. Never reference `fonts.googleapis.com` or `fonts.gstatic.com`.
- **Layout Tokens:** `--page-width: 1264px`, `--gutter: clamp(20px, 4vw, 48px)`.
- **Responsive Type:** Always combine `rem` + `vw` inside `clamp()` (keeping max `<= 2.5×` min so 200% browser zoom works cleanly). Never use bare `vw` for font sizes.
- **Zero Mobile Overflow:** Every public page must render with `document.documentElement.scrollWidth <= window.innerWidth` at `375px` width (verified by `tests/site.spec.js`).
- **Hero Specificity Rule:** Global centered hero rules use `header:not(.home-hero):not(.mount-hero)`. Custom left-aligned headers (like `header.mount-hero`) must be explicitly excluded rather than relying on source-order overrides.
- **Footer Specificity Rule:** Global page footer styles are scoped strictly to `body > footer` so semantic `<footer class="mount-card-footer">` elements inside `<article>` cards never inherit page-footer padding or centering.

---

## 3. Core Component & Accessibility Contracts

Follow **Modern Web Guidance** and WCAG 2.2 AA standards on every page:

1. **Document Landmarks & Headings:**
   - Exactly one `<main id="main-content">` per page, preceded by `<a class="skip-link" href="#main-content">Skip to main content</a>` and `<nav class="site-nav" aria-label="Main navigation">`.
   - Exactly one `<h1>` per page; never skip heading levels (`h1` → `h2` → `h3`).
   - Breadcrumbs use `<nav class="breadcrumbs" aria-label="Breadcrumb">` with `aria-current="page"` on the terminal `<span>`.
   - Canonical site-wide `body > footer` `.footer-links` must stay uniform across all public pages:
     `index.html`, `whats-new.html`, `accessories.html`, `alfred-camera-alternative.html`, `privacy.html`, `terms.html`.
2. **Strict CSP & Zero Inline Scripts:**
   - Every HTML page must include the canonical `<meta http-equiv="Content-Security-Policy">` (`script-src 'self'`).
   - Zero `on*` attributes, zero `javascript:` URIs, zero executable inline `<script>` blocks (only `<script type="application/ld+json">` and `<script src="js/app.js" defer></script>`).
3. **Interactive Cards & Stretched Links:**
   - Root cards as `<article>`. Use `.card-link` stretched `::after` only on the single primary heading link, elevating sibling interactive elements with `position: relative; z-index: 1`.
   - Always guard `a.card-link:focus-visible { outline: none; }` and `:has()` focus/checked selectors inside `@supports selector(:has(*))` with clean native fallbacks for older browsers.
4. **Native `<dialog>` Modals & Lightbox:**
   - Always use native `<dialog class="modal" closedby="any">` opened via `.showModal()` / `command="show-modal"`.
   - Never lock `body` overflow in JS (use CSS `overscroll-behavior: contain`).
   - Rely on `js/app.js`'s `closeTopLayer()` fallback for browsers without discrete `overlay` exit transitions (do not strip `data-closing` in async `toggle` events).
5. **Filter Forms & Live Regions:**
   - Wrap filter UIs in `<search aria-labelledby="...">` (do not also label the nested `<form>`).
   - Use `<fieldset>` + `<legend>` for grouped choices: 2–5 exclusive choices → visible radio pills; 6+ exclusive choices → `<select>`.
   - Validate text inputs on `blur` / `submit` (never flash `aria-invalid` mid-typing on partial prefixes) and debounce `role="status"` / `aria-live="polite"` announcements during typing.
   - Move focus cleanly whenever a clicked Reset/Clear button hides itself (`btn.hidden`).
   - Always include `@media (scripting: none)` + `<noscript>` fallbacks so every page stays readable and navigable with JavaScript disabled.
6. **ARIA & Target Sizes:**
   - Never apply `aria-label` to plain `<div>` or `<span>` elements; use semantic elements (`<nav>`, `<section aria-labelledby>`, `<ul role="list">`).
   - Interactive tap targets must be `>= 44px` (`48px` on inputs/buttons, `52px` under `@media (pointer: coarse)`).
   - Scrollable data tables (`.size-table-wrap`) must have `tabindex="0" role="region" aria-label="..."`.

---

## 4. Product Metadata & Copy Parity

- **App Name:** `Pro Wifi Camera Remote`
- **Package ID:** `com.ddssolutions.remotecamera`
- **Current Version / OS:** `softwareVersion: "1.2.2"`, `operatingSystem: "Android 12+"` (in `SoftwareApplication` JSON-LD across all pages that declare it; verified by `scripts/validate_site.py`).
- **Pricing Truthfulness:** One-time purchase (`$1.99` on Google Play). Never write misleading "free" phrases (`free pet monitor app`, `free baby monitor app`, `get started for one very low price`).
- **Safety & Health Notices:** Use the two-column `.nursery-safety` / `.health-guidance` pattern (`safety-grid` + `safety-box`) whenever a use case involves child safety, laser/workshop safety, or personal medical self-documentation.

---

## 5. Use-Case Page & Photorealistic Asset Standard

### Photorealistic Use-Case Image Spec (`images/screenshots/<slug>-use-case.{png,webp}`)
- **Aspect Ratio & Formats:** `16:9` landscape photorealistic photograph saved as both optimized `.png` (social/fallback) and `.webp` (quality `86`, primary `<source>`).
- **Signature Dual-Phone Composition:**
  - **Left foreground:** Hand holding dark-mode Monitor Mode Android phone (`Monitor - <Name>`, status pill `86% | 34°C | Wi-Fi -52 dBm | 14.2 GB`, control grid, cyber-blue `Zoom Control` slider).
  - **Right side:** Spare Android phone upright on matte-black tabletop stand running Camera Mode (`Server Running...`, `IP: http://10.0.2.16:8080`, `App Stream Port: 8889`, cyan `PIN: 546454`, red camera button, cyber-blue `Zoom Control` slider).
  - **Optical Alignment:** The subject area in the scene must physically and optically align with the Camera Mode phone's rear lens, and both phone screens must display the exact synchronized view of that subject.
- **Exact Dimensions Everywhere:** `width` and `height` on `<img>`, `og:image:width`, and `og:image:height` must match the actual PNG pixel dimensions (CI-enforced by `scripts/validate_site.py`).

### Checklist: Adding a New Use Case
1. Generate `images/screenshots/<slug>-use-case.png` and `.webp` (verify visually for optical alignment & text accuracy).
2. Create `<slug>.html` at the repository root (required by `.github/workflows/ci.yml` staging) with CSP, `theme-color: #080e18`, `SoftwareApplication` + `FAQPage` JSON-LD, `.use-case-showcase` `<picture>`, `Home > Use Cases > <Title>` breadcrumb, and sibling "Explore Other Use Cases" cards.
3. Add the photorealistic `<article class="feature-card use-case-card">` to `use-cases.html` in its matching category (and update `#use-cases` in `index.html` only if it ranks among the top 6 Play Store conversion guides — mobile shows top 3, desktop shows top 6, followed by the `Explore More Use Cases` CTA).
4. Add the use-case card to `accessories.html`, `alfred-camera-alternative.html`, and all sibling use-case pages.
5. Add the canonical URL with `<lastmod>` to `sitemap.xml`.
6. Add the path and photo slug to `PUBLIC_PAGES` and `USE_CASE_PHOTOS` in `tests/site.spec.js`.
7. Run `npm run test:audit:pending-fingerprint`, `npm run test:unit`, `npm run check:js`, and `npm run test:browser`.

---

## 6. 3D Printed Mounting Accessories (WIP) Standard

- **Hub:** `3d-printed-mounts.html`
- **Category Pages (root-level `3d-mounts-*.html`):**
  `window`, `shelf`, `wall`, `broom-pole`, `workshop-rail`, `clamp-pole`, `tripod-magnetic`.
- **Core Mechanical Rule:** Every mount design **must be adjustable within standardized Android phone size ranges** — never locked to a single phone model:

| Range Token | Label | Width Range | Max Thickness |
| :--- | :--- | :--- | :--- |
| `compact` | Compact | `66–72 mm` | Up to `12 mm` |
| `standard` | Standard | `72–77 mm` | Up to `13 mm` |
| `large` | Large / Ultra | `77–84 mm` | Up to `14 mm` |
| `rugged` | Rugged / Heavy Case | `84–95 mm` | Up to `22 mm` |

- **Hardware & Thermal Rules:** Open bottom USB-C cable slot, vented rear backing for 24/7 cooling alongside **Device Health Guard**, unobstructed rear camera/flash & side buttons, standard **3/4"-5 ACME** broom thread (+ optional M22 sleeve) on extension pole mounts, **1/4"-20** captive metal nut/insert on tripod mounts, and **PETG / ASA** guidance for sun-exposed windows and outdoor use.
- **Data Contract (`[data-mount-card]` — CI-Enforced):**
  Every mount card must declare `data-mount-category`, `data-size-ranges` (space-separated subset of `compact standard large rugged`), `data-width-min`, `data-width-max`, and a `<ul class="mount-size-tags" role="list">` whose `<li class="mount-size-tag" data-size="...">` items match `data-size-ranges` 1:1.

---

## 7. Verification Commands

Run all four checks before every commit:

```bash
npm run test:audit:pending-fingerprint
npm run test:unit
npm run check:js
npm run test:browser
```
