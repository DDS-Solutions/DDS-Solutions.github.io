# DDS-Solutions.github.io

Official website, privacy policy, terms of service, and Android Digital Asset Links verification for **Pro Wifi Camera Remote**.

## 🌐 Overview

**Pro Wifi Camera Remote** (**v1.2.2**, Android 12+ / `targetSdk 37`) transforms Android devices into a private, local Wi-Fi camera and monitor system without requiring cloud subscriptions or external internet access—featuring a live **Camera Health HUD**, **Device Health Guard** (thermal FPS throttling, power-loss alerts, and opt-in circular storage pruning), optional **6-digit Pairing PIN with brute-force rate limiting**, interactive 16:9 **Motion Zone Editor**, **Custom SAF Save Folders**, and a **CSWSH-hardened Web Browser PWA**.

This repository hosts the static site deployed to GitHub Pages at [https://dds-solutions.github.io/](https://dds-solutions.github.io/).

---

## 📁 Repository Structure

```
├── .github/
│   └── workflows/
│       ├── ci.yml               # Automated CI auditor, Playwright suite & Pages deploy
│       └── production-smoke.yml # Post-deploy live GitHub Pages smoke checks
├── .well-known/
│   └── assetlinks.json          # Android App Links domain verification
├── .nojekyll                     # Publish .well-known unchanged on GitHub Pages
├── AGENTS.md                    # Repo-level agent instructions pointing to DESIGN.md
├── DESIGN.md                    # Design system, Neon Cyber Blue tokens & page checklists
├── css/
│   └── style.css                # Site-wide responsive Neon Cyber Blue stylesheet
├── fonts/                       # Self-hosted subsetted Inter font files (.woff2)
├── images/
│   └── screenshots/             # App preview captures and 16:9 use-case visuals (WebP + PNG)
├── js/
│   └── app.js                   # Accessible modals, carousel, mount filters & reveals
├── scripts/
│   ├── validate_site.py         # Custom site integrity, CSP, theme & media validator
│   ├── check_deployed_site.py   # Live deployed GitHub Pages smoke verifier
│   └── tests/
│       └── test_validate_site.py # Unit tests for the site validator
├── tests/
│   └── site.spec.js             # Playwright browser smoke & accessibility tests
├── sitemap.xml                  # Search engine sitemap
├── robots.txt                   # Crawler directives
├── index.html                   # Homepage & app landing page (top 3 mobile / 6 desktop use cases)
├── use-cases.html               # Complete 19-guide categorized use-case directory
├── whats-new.html               # Version changelog & feature highlights
├── accessories.html             # Curated hardware & mounting recommendations
├── 3d-printed-mounts.html       # 3D Printed Mounting Accessories (WIP) hub
├── 3d-mounts-*.html             # 7 adjustable 3D mount category pages (Window, Shelf, Wall, Broom Pole, etc.)
├── alfred-camera-alternative.html # Competitor comparison & migration guide
├── privacy.html                 # Privacy policy
├── terms.html                   # User agreement & terms of service
├── 404.html                     # Custom 404 error page
└── [use-case].html              # 19 targeted use-case landing pages (Trailer Hitch, Pole Inspection, Self-Haircut, Elder Care, BBQ Smoker, Form Check, Aquarium/Terrarium, Personal Health, Baby, Pet, 3D Printer, RV, Laser/CNC, Solo Work, etc.)
```

---

## 🛡️ Security & Architecture Standards

1. **Strict Content Security Policy (CSP)**:
   - Zero inline JavaScript execution.
   - All CDN dependencies strictly pinned with Subresource Integrity (SRI) hashes.
   - Self-hosted fonts and assets.
2. **Accessible Native Dialogs & Navigation**:
   - Native HTML `<dialog>` modals and screenshot lightbox (`showModal()`, `closedby="any"` light-dismiss with Safari fallback, Escape dismissal, and automatic focus restoration).
   - Scoped keyboard arrow controls and `aria-current` state for the screenshot carousel.
3. **SEO & Performance Optimization**:
   - Schema.org `SoftwareApplication` JSON-LD structured data verified for version (`1.2.2`) and OS (`Android 12+`) parity across pages.
   - Font preloads and WebP `<picture>` assets with explicit `width`/`height` dimensions for fast FCP/LCP and zero CLS.
   - Lazy loading on below-the-fold images (`loading="lazy"`).
   - Progressive enhancement fallback for users with JavaScript disabled.

---

## 🔍 Local Validation

To run the site auditor and integrity check locally:

```bash
python scripts/validate_site.py
```

Until the production Play app-signing fingerprint replaces the documented placeholder, use the temporary local-only mode to verify every other rule:

```bash
python scripts/validate_site.py --allow-placeholder-fingerprint
```

The default command remains intentionally strict and fails on a placeholder fingerprint.

To run JavaScript syntax checks, validator regression tests, and the browser smoke suite:

```bash
npm ci
npm test
```

The validator checks:
- Content Security Policy (CSP) tag presence and policy validity.
- Subresource Integrity (SRI) for external scripts and stylesheets.
- Existence of all local asset paths (`<img>`, `<script>`, `<link>`), internal links (`<a>`), and in-page `#fragment` anchor targets.
- Required SEO metadata (`<title>`, `<meta name="description">`, `<link rel="canonical">`) on all public indexed pages.
- JSON-LD syntax validation and `SoftwareApplication` metadata parity (`softwareVersion` & `operatingSystem`) in `<script type="application/ld+json">`.
- Digital Asset Links (`.well-known/assetlinks.json`) format and certificate fingerprint validity.
- GitHub Pages publishing configuration for the `.well-known` directory.
- Exactly one `<main>` landmark per HTML page.
- Disallow / noindex rules for draft or template pages (`use-case-template.html`, `404.html`).
- Sitemap XML structure, `<lastmod>` presence, duplicates, missing public pages, and unexpected URLs.
- Reachability of every public HTML page (zero orphaned pages) and absence of misleading pricing phrases.
- Design-system consistency (`DESIGN.md`): canonical `<meta name="theme-color" content="#080e18">` and `<meta name="color-scheme" content="dark">`, zero purple/violet hues (`235°–315°`, hex/rgb/hsl/hwb/oklch/named) across CSS/HTML/SVGs, single `<h1>`, Open Graph & local raster `<img>` exact pixel dimension parity, canonical `body > footer` navigation, and 3D mount card attribute/badge consistency.

---

## 📱 Android App Links Configuration

Android App Links allow URLs under `https://dds-solutions.github.io/` to open directly in the Pro Wifi Camera Remote app.

To update the verification fingerprint:
1. Obtain your SHA-256 App Signing Certificate Fingerprint from the **Google Play Console** (`Release > Setup > App Integrity > App Signing`).
2. Update `.well-known/assetlinks.json` with the SHA-256 fingerprint array.
3. Commit and push to `main`.

---

## 📄 License

Copyright &copy; 2026 DDS Solutions. All rights reserved. See [LICENSE](LICENSE) for details.
