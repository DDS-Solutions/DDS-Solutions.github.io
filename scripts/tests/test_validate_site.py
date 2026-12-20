import importlib.util
import json
import shutil
import struct
import unittest
from pathlib import Path


VALIDATOR_PATH = Path(__file__).resolve().parents[1] / "validate_site.py"
SPEC = importlib.util.spec_from_file_location("validate_site", VALIDATOR_PATH)
validate_site = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validate_site)

VALID_FINGERPRINT = (
    "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:"
    "16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5"
)


class SiteValidatorTests(unittest.TestCase):
    def setUp(self):
        validate_site.errors.clear()
        validate_site.warnings.clear()
        self.root = Path(__file__).resolve().parent / ".test-work" / self._testMethodName
        shutil.rmtree(self.root, ignore_errors=True)
        self.root.mkdir(parents=True, exist_ok=True)

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def write_assetlinks(self, fingerprint=VALID_FINGERPRINT):
        target_dir = self.root / ".well-known"
        target_dir.mkdir(parents=True)
        payload = [{
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": validate_site.EXPECTED_PACKAGE_NAME,
                "sha256_cert_fingerprints": [fingerprint],
            },
        }]
        (target_dir / "assetlinks.json").write_text(json.dumps(payload), encoding="utf-8")

    def write_robots(self):
        (self.root / "robots.txt").write_text(
            "User-agent: *\n"
            "Allow: /\n"
            "Disallow: /use-case-template.html\n"
            f"Sitemap: {validate_site.EXPECTED_SITE_ORIGIN}/sitemap.xml\n",
            encoding="utf-8",
        )

    def write_sitemap(self, urls, include_lastmod=True):
        if include_lastmod:
            entries = "".join(
                f"<url><loc>{url}</loc><lastmod>2026-10-04</lastmod></url>"
                for url in urls
            )
        else:
            entries = "".join(f"<url><loc>{url}</loc></url>" for url in urls)
        (self.root / "sitemap.xml").write_text(
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            f"{entries}</urlset>",
            encoding="utf-8",
        )

    def test_valid_assetlinks_passes(self):
        self.write_assetlinks()

        validate_site.validate_assetlinks(self.root)

        self.assertEqual([], validate_site.errors)
        self.assertEqual([], validate_site.warnings)

    def test_placeholder_fingerprint_is_blocking_by_default(self):
        self.write_assetlinks("XX:XX:XX...REPLACE_WITH_REAL_KEY...XX:XX")

        validate_site.validate_assetlinks(self.root)

        self.assertTrue(any("Placeholder SHA-256" in error for error in validate_site.errors))

    def test_placeholder_can_only_be_downgraded_explicitly(self):
        self.write_assetlinks("XX:XX:XX...REPLACE_WITH_REAL_KEY...XX:XX")

        validate_site.validate_assetlinks(self.root, allow_placeholder_fingerprint=True)

        self.assertEqual([], validate_site.errors)
        self.assertTrue(any("Placeholder SHA-256" in warning for warning in validate_site.warnings))

    def test_missing_robots_and_sitemap_are_errors(self):
        validate_site.validate_robots_and_sitemap(self.root)

        self.assertTrue(any("Missing robots.txt" in error for error in validate_site.errors))
        self.assertTrue(any("Missing sitemap.xml" in error for error in validate_site.errors))

    def test_nojekyll_is_required_to_publish_well_known_directory(self):
        validate_site.validate_github_pages_config(self.root)

        self.assertTrue(any("Missing .nojekyll" in error for error in validate_site.errors))

        validate_site.errors.clear()
        (self.root / ".nojekyll").touch()
        validate_site.validate_github_pages_config(self.root)

        self.assertEqual([], validate_site.errors)

    def test_sitemap_must_include_every_public_html_page(self):
        (self.root / "index.html").write_text("<!doctype html>", encoding="utf-8")
        (self.root / "privacy.html").write_text("<!doctype html>", encoding="utf-8")
        self.write_robots()
        self.write_sitemap([f"{validate_site.EXPECTED_SITE_ORIGIN}/"])

        validate_site.validate_robots_and_sitemap(self.root)

        self.assertTrue(any("privacy.html" in error for error in validate_site.errors))

    def test_html_requires_exactly_one_main_landmark(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '</head><body><p>No main landmark</p></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("exactly one <main>" in error for error in validate_site.errors))


    def test_malformed_fingerprint_fails_even_with_allow_placeholder(self):
        self.write_assetlinks("INVALID_CORRUPT_KEY")

        validate_site.validate_assetlinks(self.root, allow_placeholder_fingerprint=True)

        self.assertTrue(any("malformed SHA-256 certificate fingerprint" in error for error in validate_site.errors))

    def test_404_page_is_not_required_in_sitemap(self):
        (self.root / "index.html").write_text("<!doctype html>", encoding="utf-8")
        (self.root / "404.html").write_text("<!doctype html>", encoding="utf-8")
        self.write_robots()
        self.write_sitemap([f"{validate_site.EXPECTED_SITE_ORIGIN}/"])

        validate_site.validate_robots_and_sitemap(self.root)

        self.assertEqual([], validate_site.errors)

    def test_orphan_page_detection_catches_unlinked_page(self):
        (self.root / "index.html").write_text('<!doctype html><html><body><a href="page-a.html">A</a></body></html>', encoding="utf-8")
        (self.root / "page-a.html").write_text('<!doctype html><html><body><a href="index.html">Home</a></body></html>', encoding="utf-8")
        (self.root / "orphan.html").write_text('<!doctype html><html><body><a href="index.html">Home</a></body></html>', encoding="utf-8")

        validate_site.validate_page_reachability(self.root)

        self.assertTrue(any("Orphaned public page detected: 'orphan.html'" in error for error in validate_site.errors))

    def test_sitemap_requires_lastmod_for_every_url(self):
        (self.root / "index.html").write_text("<!doctype html>", encoding="utf-8")
        self.write_robots()
        self.write_sitemap([f"{validate_site.EXPECTED_SITE_ORIGIN}/"], include_lastmod=False)

        validate_site.validate_robots_and_sitemap(self.root)

        self.assertTrue(any("Missing <lastmod>" in error for error in validate_site.errors))

    def test_broken_fragment_link_is_flagged(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '</head><body>'
            '<a href="#nonexistent">Skip</a>'
            '<main id="main-content"><p>Content</p></main>'
            '</body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("Broken internal fragment link '#nonexistent'" in error for error in validate_site.errors))

    def test_indexed_page_requires_title_description_and_canonical(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '</head><body><main id="main-content"><p>Content</p></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("Missing or empty <title>" in error for error in validate_site.errors))
        self.assertTrue(any('Missing <meta name="description">' in error for error in validate_site.errors))
        self.assertTrue(any('Missing <link rel="canonical">' in error for error in validate_site.errors))

    def test_misleading_price_phrase_is_flagged(self):
        page = self.root / "pet-monitor.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Pet Monitor</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/pet-monitor.html">'
            '</head><body><main id="main-content"><p>Try our free pet monitor app today!</p></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("Misleading pricing phrase found" in error for error in validate_site.errors))

    def test_skipped_heading_level_is_flagged(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '</head><body><main id="main-content"><h1>Title</h1><h2>Section</h2><h4>Skipped</h4></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("Skipped heading level: <h2> followed by <h4>" in error for error in validate_site.errors))

    def test_img_without_dimensions_is_flagged(self):
        (self.root / "pic.png").write_bytes(b"png")
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '</head><body><main id="main-content"><img src="pic.png" alt="Demo"></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("missing explicit 'width' or 'height'" in error for error in validate_site.errors))

    def test_missing_picture_source_asset_is_flagged(self):
        (self.root / "pic.png").write_bytes(b"png")
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '</head><body><main id="main-content">'
            '<picture><source type="image/webp" srcset="missing.webp"><img src="pic.png" alt="Demo" width="100" height="100"></picture>'
            '</main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("missing.webp" in error for error in validate_site.errors))

    def test_software_application_jsonld_requires_current_version(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '<script type="application/ld+json">'
            '{"@context":"https://schema.org","@type":"SoftwareApplication",'
            '"name":"Pro Wifi Camera Remote","operatingSystem":"Android 12+","softwareVersion":"1.2"}'
            '</script>'
            '</head><body><main id="main-content"><h1>Title</h1></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(
            any("softwareVersion" in error for error in validate_site.errors)
        )

    def test_software_application_jsonld_with_current_version_passes(self):
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title>'
            '<meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '<script type="application/ld+json">'
            f'{{"@context":"https://schema.org","@graph":[{{"@type":"SoftwareApplication",'
            f'"name":"Pro Wifi Camera Remote","operatingSystem":"{validate_site.EXPECTED_OPERATING_SYSTEM}",'
            f'"softwareVersion":"{validate_site.EXPECTED_SOFTWARE_VERSION}"}}]}}'
            '</script>'
            '</head><body><main id="main-content"><h1>Title</h1></main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertEqual([], validate_site.errors)

    def make_png_header(self, width, height):
        return (
            b"\x89PNG\r\n\x1a\n"
            + struct.pack(">I", 13)
            + b"IHDR"
            + struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
            + b"\x00\x00\x00\x00"
        )

    def write_valid_design_system_site(self):
        (self.root / "DESIGN.md").write_text("# Design System\n", encoding="utf-8")
        (self.root / "css").mkdir(exist_ok=True)
        (self.root / "css" / "style.css").write_text(
            ":root { --bg-color: #080e18; --accent-cyan: #00e5ff; --accent-cyber-blue: #4cb8ff; }\n",
            encoding="utf-8",
        )
        (self.root / "images").mkdir(exist_ok=True)
        (self.root / "images" / "camera-mark.svg").write_text(
            '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#00e5ff"/></svg>',
            encoding="utf-8",
        )
        footer_html = "".join(
            f'<a href="{href}">Link</a>' for href in validate_site.EXPECTED_FOOTER_LINKS
        )
        (self.root / "index.html").write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            f'<meta name="theme-color" content="{validate_site.EXPECTED_THEME_COLOR}">'
            f'<meta name="color-scheme" content="{validate_site.EXPECTED_COLOR_SCHEME}">'
            '<title>Test</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '</head><body><main id="main-content"><h1>Title</h1></main>'
            f'<footer><div class="footer-links">{footer_html}</div></footer></body></html>',
            encoding="utf-8",
        )

    def test_neon_cyber_blue_design_system_passes(self):
        self.write_valid_design_system_site()

        validate_site.validate_design_system(self.root)

        self.assertEqual([], validate_site.errors)

    def test_purple_hex_in_css_is_flagged(self):
        self.write_valid_design_system_site()
        (self.root / "css" / "style.css").write_text(
            ":root { --accent: #bb9bff; }\n",
            encoding="utf-8",
        )

        validate_site.validate_design_system(self.root)

        self.assertTrue(any("Prohibited purple/violet color '#bb9bff'" in e for e in validate_site.errors))

    def test_purple_rgba_in_svg_and_html_is_flagged(self):
        self.write_valid_design_system_site()
        (self.root / "images" / "nested").mkdir(parents=True)
        (self.root / "images" / "nested" / "badge.svg").write_text(
            '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="rgba(120, 65, 220, 0.5)"/></svg>',
            encoding="utf-8",
        )
        index_html = (self.root / "index.html").read_text(encoding="utf-8").replace(
            '<h1>Title</h1>',
            '<h1 style="color: rgb(120 65 220 / 0.8);">Title</h1>',
        )
        (self.root / "index.html").write_text(index_html, encoding="utf-8")

        validate_site.validate_design_system(self.root)

        self.assertTrue(any("badge.svg" in e and "rgba(120, 65, 220, 0.5)" in e for e in validate_site.errors))
        self.assertTrue(any("index.html" in e and "rgb(120 65 220 / 0.8)" in e for e in validate_site.errors))

    def test_purple_modern_css_formats_and_named_colors_are_flagged(self):
        self.write_valid_design_system_site()
        (self.root / "css" / "extra.css").write_text(
            ".a { color: #a8ff; }\n"
            ".b { color: hsl(270deg 80% 60% / 50%); }\n"
            ".c { color: oklch(0.65 0.2 300); }\n"
            ".d { color: hwb(270 10% 10%); }\n"
            ".e { color: rebeccapurple; }\n"
            ".f { color: rgb(300, 100, 500); }\n",
            encoding="utf-8",
        )

        validate_site.validate_design_system(self.root)

        for expected in ("#a8ff", "hsl(270deg 80% 60% / 50%)", "oklch(0.65 0.2 300)", "hwb(270 10% 10%)", "rebeccapurple", "rgb(300, 100, 500)"):
            self.assertTrue(
                any(expected in e for e in validate_site.errors),
                f"Expected '{expected}' to be flagged, got: {validate_site.errors}",
            )

    def test_non_color_entities_fragments_selectors_and_comments_do_not_false_positive(self):
        self.write_valid_design_system_site()
        (self.root / "css" / "style.css").write_text(
            "/* replaced #bb9bff and purple with #00e5ff */\n"
            "#bad-section, #a0b { color: #00e5ff; }\n",
            encoding="utf-8",
        )
        index_html = (self.root / "index.html").read_text(encoding="utf-8").replace(
            '<h1>Title</h1>',
            '<!-- replaced #bb9bff --><h1>Espa&#209;ol #409-code</h1><a href="#bad-section">Jump</a><section id="bad-section"></section>',
        )
        (self.root / "index.html").write_text(index_html, encoding="utf-8")

        validate_site.validate_design_system(self.root)

        self.assertEqual([], validate_site.errors)

    def test_wrong_theme_color_color_scheme_duplicate_meta_and_missing_design_md_are_flagged(self):
        self.write_valid_design_system_site()
        (self.root / "DESIGN.md").unlink()
        index_html = (self.root / "index.html").read_text(encoding="utf-8").replace(
            '<meta name="theme-color" content="#080e18">',
            '<meta name="theme-color" content="#080e18"><meta name="theme-color" content="#080e18">',
        ).replace(
            '<meta name="color-scheme" content="dark">',
            '<meta name="color-scheme" content="light">',
        )
        (self.root / "index.html").write_text(index_html, encoding="utf-8")

        validate_site.validate_design_system(self.root)

        self.assertTrue(any("Missing DESIGN.md" in e for e in validate_site.errors))
        self.assertTrue(any('theme-color' in e for e in validate_site.errors))
        self.assertTrue(any('color-scheme' in e for e in validate_site.errors))

    def test_inconsistent_and_misplaced_footer_links_are_flagged(self):
        self.write_valid_design_system_site()
        footer_html = "".join(
            f'<a href="{href}">Link</a>' for href in validate_site.EXPECTED_FOOTER_LINKS
        )
        # Put footer-links inside <main> instead of body > footer, and add self-closing <br />
        (self.root / "index.html").write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            f'<meta name="theme-color" content="{validate_site.EXPECTED_THEME_COLOR}">'
            f'<meta name="color-scheme" content="{validate_site.EXPECTED_COLOR_SCHEME}">'
            '<title>Test</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            f'</head><body><main id="main-content"><h1>Title</h1><div class="footer-links">{footer_html}</div></main>'
            '<footer><div class="footer-links"><a href="index.html">Home</a><br /></div></footer></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_design_system(self.root)

        self.assertTrue(any("Canonical body > footer .footer-links" in e for e in validate_site.errors))

    def test_og_image_dimension_mismatch_relative_url_and_local_img_parity(self):
        img_dir = self.root / "images" / "screenshots"
        img_dir.mkdir(parents=True)
        (img_dir / "demo.png").write_bytes(self.make_png_header(1344, 756))
        page = self.root / "index.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Test</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/">'
            '<meta property="og:image" content="https://dds-solutions.github.io/images/screenshots/demo.png">'
            '<meta property="og:image:width" content="1200">'
            '<meta property="og:image:height" content="675">'
            '<meta name="twitter:image" content="images/screenshots/demo.png">'
            '</head><body><main id="main-content"><h1>Title</h1>'
            '<img src="images/screenshots/demo.png" alt="Demo" width="800" height="450">'
            '</main></body></html>',
            encoding="utf-8",
        )

        validate_site.validate_html_file(page, self.root)

        self.assertTrue(any("og:image dimensions (1200x675) do not match actual 'images/screenshots/demo.png' dimensions (1344x756)" in e for e in validate_site.errors))
        self.assertTrue(any("twitter:image must be an absolute https:// URL" in e for e in validate_site.errors))
        self.assertTrue(any("<img> 'images/screenshots/demo.png' width/height (800x450) do not match actual image dimensions (1344x756)" in e for e in validate_site.errors))

    def test_read_image_dimensions_supports_png_webp_variants_and_jpeg_fill_bytes(self):
        # PNG
        png_path = self.root / "a.png"
        png_path.write_bytes(self.make_png_header(1672, 941))
        self.assertEqual((1672, 941), validate_site.read_image_dimensions(png_path))

        # WebP VP8L (minimal 25 bytes!)
        w, h = 640, 360
        bits = (w - 1) | ((h - 1) << 14)
        vp8l = b"RIFF" + struct.pack("<I", 17) + b"WEBPVP8L" + struct.pack("<I", 5) + b"\x2f" + struct.pack("<I", bits)
        vp8l_path = self.root / "b.webp"
        vp8l_path.write_bytes(vp8l)
        self.assertEqual((640, 360), validate_site.read_image_dimensions(vp8l_path))

        # WebP VP8X (30 bytes)
        vp8x = (
            b"RIFF" + struct.pack("<I", 22) + b"WEBPVP8X" + struct.pack("<I", 10)
            + b"\x00\x00\x00\x00"
            + (1344 - 1).to_bytes(3, "little")
            + (756 - 1).to_bytes(3, "little")
        )
        vp8x_path = self.root / "c.webp"
        vp8x_path.write_bytes(vp8x)
        self.assertEqual((1344, 756), validate_site.read_image_dimensions(vp8x_path))

        # JPEG with repeated 0xFF fill bytes before SOF0 ending at exact EOF
        jpg = (
            b"\xff\xd8"
            + b"\xff\xff\xc0"  # 0xFF fill byte + SOF0
            + struct.pack(">HBHHB", 11, 8, 756, 1344, 3)
            + b"\x00\x00\x00"
        )
        jpg_path = self.root / "d.jpg"
        jpg_path.write_bytes(jpg)
        self.assertEqual((1344, 756), validate_site.read_image_dimensions(jpg_path))

    def test_mount_card_edge_cases_and_self_closing_img_inside_card(self):
        (self.root / "pic.png").write_bytes(self.make_png_header(100, 100))
        # Valid card containing self-closing <img /> and omitted </li> closing tags must pass cleanly!
        valid_page = self.root / "3d-mounts-window.html"
        valid_page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Window Mounts</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/3d-mounts-window.html">'
            '</head><body><main id="main-content"><h1>Window Mounts</h1>'
            '<article class="mount-card" data-mount-card data-mount-category="window" '
            'data-size-ranges="compact standard" data-width-min="66" data-width-max="77">'
            '<img src="pic.png" alt="Preview" width="100" height="100" />'
            '<ul class="mount-size-tags" role="list">'
            '<li class="mount-size-tag" data-size="compact">Compact'
            '<li class="mount-size-tag" data-size="standard">Standard'
            '</ul></article></main></body></html>',
            encoding="utf-8",
        )
        validate_site.validate_html_file(valid_page, self.root)
        self.assertEqual([], validate_site.errors)

        # Invalid cards: NaN width, over-wide span, non-contiguous gap, invalid category, multiple H1s
        bad_page = self.root / "3d-mounts-bad.html"
        bad_page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>Bad Mounts</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/3d-mounts-bad.html">'
            '</head><body><main id="main-content"><h1>One</h1><h1>Two</h1>'
            '<article data-mount-card data-mount-category="typo-cat" data-size-ranges="compact rugged" data-width-min="NaN" data-width-max="NaN">'
            '<ul class="mount-size-tags"><li class="mount-size-tag" data-size="compact">C</li><li class="mount-size-tag" data-size="rugged">R</li></ul>'
            '</article>'
            '<article data-mount-card data-mount-category="window" data-size-ranges="compact" data-width-min="66" data-width-max="95">'
            '<ul class="mount-size-tags"><li class="mount-size-tag" data-size="compact">C</li></ul>'
            '</article></main></body></html>',
            encoding="utf-8",
        )
        validate_site.validate_html_file(bad_page, self.root)
        self.assertTrue(any("Expected exactly one <h1>" in e for e in validate_site.errors))
        self.assertTrue(any("invalid or missing 'data-mount-category'" in e for e in validate_site.errors))
        self.assertTrue(any("contiguous canonical slice" in e for e in validate_site.errors))
        self.assertTrue(any("finite numeric" in e for e in validate_site.errors))
        self.assertTrue(any("does not exactly match listed ranges" in e for e in validate_site.errors))

    def test_red_team_css_quotes_leading_dots_zero_h1_svg_dims_and_malformed_jpeg(self):
        self.write_valid_design_system_site()
        (self.root / "css" / "tricky.css").write_text(
            '.a { content: "}"; color: #bb9bff; }\n'
            '.b { background: url("data:image/svg+xml;utf8,<svg><rect fill=\'purple\'/></svg>"); }\n'
            '.c { color: oklch(.65 .2 300 ); }\n'
            '.d { color: hsl(.75turn 80 60 ); }\n'
            '.e { color: rgb(120 .5 220 ); }\n',
            encoding="utf-8",
        )
        validate_site.validate_design_system(self.root)
        for token in ("#bb9bff", "purple", "oklch(.65 .2 300 )", "hsl(.75turn 80 60 )", "rgb(120 .5 220 )"):
            self.assertTrue(
                any(token in e for e in validate_site.errors),
                f"Expected '{token}' to be flagged, got: {validate_site.errors}",
            )

        # Malformed JPEG SOF0 with seg_len=4 must return None rather than reading trailing garbage
        bad_jpg = self.root / "bad.jpg"
        bad_jpg.write_bytes(b"\xff\xd8\xff\xc0" + struct.pack(">H", 4) + b"\x08\x00" + b"\x99\x99\x01\x99\x00")
        self.assertIsNone(validate_site.read_image_dimensions(bad_jpg))

        # Zero-H1 page + non-integer SVG <img> dimensions must both be flagged
        validate_site.errors.clear()
        (self.root / "logo.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"></svg>', encoding="utf-8")
        page = self.root / "no-h1.html"
        page.write_text(
            '<!doctype html><html><head>'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'">'
            '<title>No H1</title><meta name="description" content="Desc">'
            '<link rel="canonical" href="https://dds-solutions.github.io/no-h1.html">'
            '</head><body><main id="main-content"><img src="logo.svg" alt="Logo" width="abc" height="def"></main></body></html>',
            encoding="utf-8",
        )
        validate_site.validate_html_file(page, self.root)
        self.assertTrue(any("Expected exactly one <h1> heading, found 0" in e for e in validate_site.errors))
        self.assertTrue(any("invalid width/height ('abc'x'def')" in e for e in validate_site.errors))


if __name__ == "__main__":
    unittest.main()

