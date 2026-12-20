---
description: Design system, accessibility, and CI verification guardrails for DDS-Solutions.github.io
---

# Repository Agent Instructions (`DDS-Solutions.github.io`)

Before creating or modifying any HTML page, CSS rule, JavaScript interaction, SVG icon, or visual asset in this repository, **read [`DESIGN.md`](./DESIGN.md)** and treat it as the authoritative design-system source of truth.

## Non-Negotiable Rules

1. **Neon Cyber Blue Theme Only (No Purple Anywhere):**
   - Use the CSS custom properties in `css/style.css` (`--bg-color: #080e18`, `--bg-surface: #0e1726`, `--accent-cyan: #00e5ff`, `--accent-cyber-blue: #4cb8ff`, `--accent-blue-text: #6bc4ff`, `--primary-gradient`, `--title-gradient`).
   - **Never introduce purple, violet, lavender, or orchid hues** (`235° <= H <= 315°`, `S >= 8%`) in CSS, HTML, or SVGs — CI (`scripts/validate_site.py`) will reject them.
   - Keep `<meta name="theme-color" content="#080e18">` and `<meta name="color-scheme" content="dark">` on every HTML page.
2. **Root-Level HTML & Staging Compatibility:**
   - Place all public HTML pages at the repository root (`.github/workflows/ci.yml` stages `*.html` at root into `_site/`).
   - Register every new public page in `sitemap.xml` (with `<lastmod>`) and `PUBLIC_PAGES` in `tests/site.spec.js`, and link it from at least one public page (zero orphans).
3. **Strict CSP, Accessibility & Progressive Enhancement:**
   - Zero inline `<script>` execution, zero `on*` handlers, zero `javascript:` URIs, zero external Google Fonts.
   - Maintain one `<main id="main-content">`, `.skip-link`, sequential headings, canonical 6-link `body > footer` navigation, `@supports selector(:has(*))` fallbacks, `@media (forced-colors: active)`, `@media (scripting: none)` / `<noscript>` support, and zero horizontal overflow at `375px`.
4. **Use-Case & Media Parity:**
   - Match the exact `16:9` dual-phone Monitor/Camera composition for `images/screenshots/<slug>-use-case.{png,webp}` with optically aligned camera-node framing.
   - Ensure `<img>` `width`/`height` and `og:image:width`/`og:image:height` match the actual PNG pixel dimensions, and keep `SoftwareApplication` JSON-LD synchronized (`softwareVersion: "1.2.2"`, `operatingSystem: "Android 12+"`).
5. **3D Printed Mounts Adjustable Standard:**
   - Every mount design under `3d-printed-mounts.html` and `3d-mounts-*.html` must adjust across standardized Android phone width ranges (`compact` 66–72 mm, `standard` 72–77 mm, `large` 77–84 mm, `rugged` 84–95 mm) and keep `data-size-ranges`, `data-width-min`/`max`, and `.mount-size-tag` pills 1:1 consistent.
6. **Mandatory Verification Before Finishing:**
   - Always run:
     - `npm run test:audit:pending-fingerprint`
     - `npm run test:unit`
     - `npm run check:js`
     - `npm run test:browser`
   - Never modify `.well-known/assetlinks.json` placeholder fingerprint or Search Console verification files unless explicitly requested by the user.
