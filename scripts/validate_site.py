#!/usr/bin/env python3
import argparse
from collections import Counter
import colorsys
import json
import math
import re
import struct
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

# Global error / warning collectors
errors = []
warnings = []

EXPECTED_PACKAGE_NAME = "com.ddssolutions.remotecamera"
EXPECTED_SITE_ORIGIN = "https://dds-solutions.github.io"
EXPECTED_SOFTWARE_VERSION = "1.2.2"
EXPECTED_OPERATING_SYSTEM = "Android 12+"
EXPECTED_THEME_COLOR = "#080e18"
EXPECTED_COLOR_SCHEME = "dark"
EXPECTED_FOOTER_LINKS = [
    "index.html",
    "whats-new.html",
    "accessories.html",
    "alfred-camera-alternative.html",
    "privacy.html",
    "terms.html",
]
MOUNT_SIZE_ORDER = ("compact", "standard", "large", "rugged")
MOUNT_SIZE_BOUNDS = {
    "compact": (66.0, 72.0),
    "standard": (72.0, 77.0),
    "large": (77.0, 84.0),
    "rugged": (84.0, 95.0),
}
VALID_MOUNT_CATEGORIES = {
    "window",
    "shelf",
    "wall",
    "broom-pole",
    "workshop-rail",
    "clamp-pole",
    "tripod-magnetic",
}
HTML_VOID_ELEMENTS = {
    "area", "base", "br", "col", "embed", "hr", "img",
    "input", "link", "meta", "param", "source", "track", "wbr",
}
OPTIONAL_CLOSE_ELEMENTS = {"li", "p", "dt", "dd", "option", "tr", "td", "th", "thead", "tbody", "tfoot"}
SVG_COLOR_ATTRS = {"fill", "stroke", "stop-color", "flood-color", "lighting-color", "color"}
PROHIBITED_PURPLE_NAMES = {
    "purple", "rebeccapurple", "violet", "blueviolet", "darkviolet",
    "indigo", "mediumpurple", "orchid", "mediumorchid", "darkorchid",
    "plum", "lavender", "thistle", "magenta", "fuchsia", "darkmagenta",
    "slateblue", "darkslateblue", "mediumslateblue",
}
PURPLE_NAME_PATTERN = re.compile(
    r'(?<![a-zA-Z0-9_-])(?:' + '|'.join(sorted(PROHIBITED_PURPLE_NAMES, key=len, reverse=True)) + r')(?![a-zA-Z0-9_-])',
    re.I,
)
NUM_PATTERN = r'[+-]?(?:\d+(?:\.\d+)?|\.\d+)'
HEX_COLOR_PATTERN = re.compile(r'(?<![&a-zA-Z0-9_-])#([0-9a-fA-F]{3,8})(?![0-9a-fA-F_-])')
RGB_FUNC_PATTERN = re.compile(
    rf'\brgba?\(\s*({NUM_PATTERN}%?)\s*[,\s]\s*({NUM_PATTERN}%?)\s*[,\s]\s*({NUM_PATTERN}%?)(?:\s*[,/]\s*[^)]+)?\s*\)',
    re.I,
)
HSL_FUNC_PATTERN = re.compile(
    rf'\bhsla?\(\s*({NUM_PATTERN})(deg|rad|grad|turn)?\s*[,\s]\s*({NUM_PATTERN})%?\s*[,\s]\s*({NUM_PATTERN})%?(?:\s*[,/]\s*[^)]+)?\s*\)',
    re.I,
)
HWB_FUNC_PATTERN = re.compile(
    rf'\bhwb\(\s*({NUM_PATTERN})(deg|rad|grad|turn)?\s+({NUM_PATTERN})%?\s+({NUM_PATTERN})%?(?:\s*/\s*[^)]+)?\s*\)',
    re.I,
)
OKLCH_FUNC_PATTERN = re.compile(
    rf'\boklch\(\s*({NUM_PATTERN}%?)\s+({NUM_PATTERN}%?)\s+({NUM_PATTERN})(deg|rad|grad|turn)?(?:\s*/\s*[^)]+)?\s*\)',
    re.I,
)
FINGERPRINT_PATTERN = re.compile(r"(?:[0-9A-F]{2}:){31}[0-9A-F]{2}")
NON_INDEXED_PAGES = {'use-case-template.html', '404.html'}
MISLEADING_PRICE_PHRASES = (
    "free pet monitor app",
    "free baby monitor app",
    "get started for one very low price",
)


def log_error(file_path, line_num, message):
    error_str = f"[FAIL] {file_path}:{line_num} - {message}"
    errors.append(error_str)


def log_warning(file_path, line_num, message):
    warn_str = f"[WARN] {file_path}:{line_num} - {message}"
    warnings.append(warn_str)


def log_info(message):
    print(f"[INFO] {message}")


def _clamp(val, lo, hi):
    return max(lo, min(hi, val))


def _angle_to_degrees(value, unit):
    u = (unit or "deg").lower()
    if u == "rad":
        deg = math.degrees(value)
    elif u == "grad":
        deg = value * 0.9
    elif u == "turn":
        deg = value * 360.0
    else:
        deg = value
    return deg % 360.0


def _parse_rgb_channel(token):
    if token.endswith("%"):
        pct = float(token[:-1])
        return _clamp(pct * 2.55, 0.0, 255.0)
    return _clamp(float(token), 0.0, 255.0)


def is_prohibited_purple_rgb(r, g, b):
    rc = _clamp(float(r), 0.0, 255.0) / 255.0
    gc = _clamp(float(g), 0.0, 255.0) / 255.0
    bc = _clamp(float(b), 0.0, 255.0) / 255.0
    hue, _lightness, sat = colorsys.rgb_to_hls(rc, gc, bc)
    hue_deg = hue * 360.0
    sat_pct = sat * 100.0
    return 235.0 <= hue_deg <= 315.0 and sat_pct >= 8.0


def _strip_css_comments_preserve_lines(text):
    def repl(match):
        return "\n" * match.group(0).count("\n")
    return re.sub(r'/\*.*?\*/', repl, text, flags=re.S)


def find_prohibited_purple_in_value(value_text, base_line=1):
    hits = []
    seen = set()

    def record(raw, offset):
        key = raw.lower()
        if key not in seen:
            seen.add(key)
            hits.append((raw, base_line + value_text.count('\n', 0, offset)))

    for match in HEX_COLOR_PATTERN.finditer(value_text):
        raw = match.group(0)
        hex_body = match.group(1)
        if len(hex_body) in (3, 4):
            r, g, b = (int(c * 2, 16) for c in hex_body[:3])
        elif len(hex_body) in (6, 8):
            r, g, b = int(hex_body[0:2], 16), int(hex_body[2:4], 16), int(hex_body[4:6], 16)
        else:
            continue
        if is_prohibited_purple_rgb(r, g, b):
            record(raw, match.start())

    for match in RGB_FUNC_PATTERN.finditer(value_text):
        r = _parse_rgb_channel(match.group(1))
        g = _parse_rgb_channel(match.group(2))
        b = _parse_rgb_channel(match.group(3))
        if is_prohibited_purple_rgb(r, g, b):
            record(match.group(0), match.start())

    for match in HSL_FUNC_PATTERN.finditer(value_text):
        hue_deg = _angle_to_degrees(float(match.group(1)), match.group(2))
        sat_pct = _clamp(float(match.group(3)), 0.0, 100.0)
        light_pct = _clamp(float(match.group(4)), 0.0, 100.0)
        if 235.0 <= hue_deg <= 315.0 and sat_pct >= 8.0 and 0.0 < light_pct < 100.0:
            record(match.group(0), match.start())

    for match in HWB_FUNC_PATTERN.finditer(value_text):
        hue_deg = _angle_to_degrees(float(match.group(1)), match.group(2))
        w = _clamp(float(match.group(3)), 0.0, 100.0) / 100.0
        bk = _clamp(float(match.group(4)), 0.0, 100.0) / 100.0
        if w + bk >= 1.0:
            continue
        r0, g0, b0 = colorsys.hls_to_rgb(hue_deg / 360.0, 0.5, 1.0)
        factor = 1.0 - w - bk
        r = (r0 * factor + w) * 255.0
        g = (g0 * factor + w) * 255.0
        b = (b0 * factor + w) * 255.0
        if is_prohibited_purple_rgb(r, g, b):
            record(match.group(0), match.start())

    for match in OKLCH_FUNC_PATTERN.finditer(value_text):
        l_tok, c_tok = match.group(1), match.group(2)
        light = float(l_tok[:-1]) / 100.0 if l_tok.endswith("%") else float(l_tok)
        chroma = float(c_tok[:-1]) * 0.004 if c_tok.endswith("%") else float(c_tok)
        hue_deg = _angle_to_degrees(float(match.group(3)), match.group(4))
        if 265.0 <= hue_deg <= 335.0 and chroma >= 0.03 and 0.02 < light < 0.99:
            record(match.group(0), match.start())

    for match in PURPLE_NAME_PATTERN.finditer(value_text):
        record(match.group(0), match.start())

    return hits


def _split_css_unquoted(text, sep=';'):
    """Split CSS text on sep outside single/double-quoted strings, returning (segment, start_offset)."""
    parts = []
    start = 0
    in_quote = None
    escaped = False
    for idx, ch in enumerate(text):
        if escaped:
            escaped = False
            continue
        if in_quote:
            if ch == '\\':
                escaped = True
            elif ch == in_quote:
                in_quote = None
        else:
            if ch in ("'", '"'):
                in_quote = ch
            elif ch == sep:
                parts.append((text[start:idx], start))
                start = idx + 1
    parts.append((text[start:], start))
    return parts


def scan_css_declarations_for_purple(decl_text, base_line=1):
    cleaned = _strip_css_comments_preserve_lines(decl_text)
    hits = []
    for segment, seg_offset in _split_css_unquoted(cleaned, ';'):
        if ':' in segment:
            colon_idx = segment.index(':')
            val = segment[colon_idx + 1:]
            val_line = base_line + cleaned.count('\n', 0, seg_offset + colon_idx + 1)
            hits.extend(find_prohibited_purple_in_value(val, val_line))
    return hits


def scan_css_stylesheet_for_purple(css_text, base_line=1):
    """Scan only CSS declaration values inside rule blocks, respecting quotes and comments."""
    cleaned = _strip_css_comments_preserve_lines(css_text)
    hits = []
    depth = 0
    token_start = 0
    in_quote = None
    escaped = False
    i = 0
    n = len(cleaned)
    while i < n:
        ch = cleaned[i]
        if escaped:
            escaped = False
            i += 1
            continue
        if in_quote:
            if ch == '\\':
                escaped = True
            elif ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ("'", '"'):
            in_quote = ch
        elif ch == '{':
            depth += 1
            token_start = i + 1
        elif ch == '}':
            if depth > 0:
                seg = cleaned[token_start:i]
                if ':' in seg:
                    seg_line = base_line + cleaned.count('\n', 0, token_start)
                    hits.extend(scan_css_declarations_for_purple(seg, seg_line))
                depth -= 1
                token_start = i + 1
        elif ch == ';' and depth > 0:
            seg = cleaned[token_start:i]
            if ':' in seg and not seg.lstrip().startswith('@'):
                seg_line = base_line + cleaned.count('\n', 0, token_start)
                hits.extend(scan_css_declarations_for_purple(seg, seg_line))
            token_start = i + 1
        i += 1

    deduped = []
    seen = set()
    for val, line_num in hits:
        if val.lower() not in seen:
            seen.add(val.lower())
            deduped.append((val, line_num))
    return deduped


class SVGColorParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hits = []
        self.in_style = False
        self.style_buf = ""
        self.style_line = 1

    def handle_starttag(self, tag, attrs):
        line_num = self.getpos()[0]
        for attr_name, attr_val in attrs:
            if not attr_val:
                continue
            name_lower = attr_name.lower()
            if name_lower in SVG_COLOR_ATTRS:
                self.hits.extend(find_prohibited_purple_in_value(attr_val, line_num))
            elif name_lower == "style":
                self.hits.extend(scan_css_declarations_for_purple(attr_val, line_num))
        if tag.lower() == "style":
            self.in_style = True
            self.style_buf = ""
            self.style_line = line_num

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag.lower() == "style":
            self.in_style = False

    def handle_data(self, data):
        if self.in_style:
            self.style_buf += data

    def handle_endtag(self, tag):
        if tag.lower() == "style" and self.in_style:
            self.in_style = False
            self.hits.extend(scan_css_stylesheet_for_purple(self.style_buf, self.style_line))


def scan_svg_for_purple(svg_text):
    parser = SVGColorParser()
    parser.feed(svg_text)
    parser.close()
    deduped = []
    seen = set()
    for val, line_num in parser.hits:
        if val.lower() not in seen:
            seen.add(val.lower())
            deduped.append((val, line_num))
    return deduped


def read_image_dimensions(path):
    try:
        if not path.is_file():
            return None
        data = path.read_bytes()
    except OSError:
        return None

    # PNG: signature + IHDR chunk
    if len(data) >= 24 and data[:8] == b'\x89PNG\r\n\x1a\n' and data[12:16] == b'IHDR':
        return struct.unpack('>II', data[16:24])

    # WebP: RIFF....WEBP with VP8L (25+ bytes), VP8X (30+ bytes), or VP8 keyframe (30+ bytes)
    if len(data) >= 25 and data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        chunk = data[12:16]
        if chunk == b'VP8L':
            bits = struct.unpack('<I', data[21:25])[0]
            return ((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1)
        if chunk == b'VP8X' and len(data) >= 30:
            w = 1 + int.from_bytes(data[24:27], 'little')
            h = 1 + int.from_bytes(data[27:30], 'little')
            return (w, h)
        if chunk == b'VP8 ' and len(data) >= 30 and data[23:26] == b'\x9d\x01\x2a':
            w, h = struct.unpack('<HH', data[26:30])
            return (w & 0x3FFF, h & 0x3FFF)

    # JPEG: SOI + ITU-T T.81 marker loop handling 0xFF fill bytes
    if len(data) >= 4 and data[:2] == b'\xff\xd8':
        sof_markers = {
            0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
            0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
        }
        i = 2
        n = len(data)
        while i < n:
            if data[i] != 0xFF:
                i += 1
                continue
            while i < n and data[i] == 0xFF:
                i += 1
            if i >= n:
                break
            marker = data[i]
            i += 1
            if marker in (0xD9, 0xDA):  # EOI or SOS
                break
            if marker in (0x00, 0x01, 0xD8) or 0xD0 <= marker <= 0xD7:
                continue
            if i + 2 > n:
                break
            seg_len = struct.unpack('>H', data[i:i + 2])[0]
            if seg_len < 2 or i + seg_len > n:
                break
            if marker in sof_markers and seg_len >= 7 and i + 7 <= n:
                h, w = struct.unpack('>HH', data[i + 3:i + 7])
                return (w, h)
            i += seg_len

    return None


class SiteHTMLParser(HTMLParser):
    def __init__(self, file_path):
        super().__init__()
        self.file_path = file_path
        self.has_csp = False
        self.csp_content = ""
        self.has_noindex = False
        self.has_title = False
        self.in_title = False
        self.title_text = ""
        self.has_description = False
        self.has_canonical = False
        self.theme_colors = []
        self.color_schemes = []
        self.og_images = []
        self.og_image_widths = []
        self.og_image_heights = []
        self.twitter_images = []
        self.main_count = 0
        self.ids = set()
        self.headings = []         # List of (level, line)
        self.in_script = False
        self.script_type = None
        self.script_content = ""
        self.script_line = 0
        self.in_style = False
        self.style_content = ""
        self.style_line = 0

        self.tag_stack = []
        self.in_page_footer = False
        self.page_footer_stack_depth = 0
        self.in_footer_links = False
        self.footer_links_stack_depth = 0
        self.footer_link_groups = []
        self.active_footer_links = None

        self.active_mount_card = None
        self.mount_card_stack_depth = 0
        self.mount_cards = []

        self.img_checks = []       # List of (src, width_str, height_str, line)
        self.assets_to_check = []  # List of (attr, path, line)
        self.links_to_check = []   # List of (href, line)
        self.json_ld_blocks = []   # List of (parsed_obj, line)
        self.purple_color_hits = []

    def _auto_close_optional(self, incoming_tag):
        if not self.tag_stack:
            return
        top = self.tag_stack[-1]
        if incoming_tag == 'li' and top == 'li':
            self._pop_tag('li')
        elif incoming_tag in {'dt', 'dd'} and top in {'dt', 'dd'}:
            self._pop_tag(top)
        elif incoming_tag == 'p' and top == 'p':
            self._pop_tag('p')

    def _finalize_containers_at_depth(self):
        depth = len(self.tag_stack)
        if self.in_footer_links and depth <= self.footer_links_stack_depth:
            self.footer_link_groups.append(self.active_footer_links)
            self.active_footer_links = None
            self.in_footer_links = False
            self.footer_links_stack_depth = 0
        if self.in_page_footer and depth <= self.page_footer_stack_depth:
            self.in_page_footer = False
            self.page_footer_stack_depth = 0
        if self.active_mount_card is not None and depth <= self.mount_card_stack_depth:
            self.mount_cards.append(self.active_mount_card)
            self.active_mount_card = None
            self.mount_card_stack_depth = 0

    def _pop_tag(self, tag_lower):
        if tag_lower not in self.tag_stack:
            return
        # Pop back to the closest matching open tag (handles omitted optional closing tags cleanly)
        while self.tag_stack:
            popped = self.tag_stack.pop()
            self._finalize_containers_at_depth()
            if popped == tag_lower:
                break

    def close(self):
        super().close()
        while self.tag_stack:
            self.tag_stack.pop()
            self._finalize_containers_at_depth()

    def handle_startendtag(self, tag, attrs):
        tag_lower = tag.lower()
        self.handle_starttag(tag, attrs)
        if tag_lower not in HTML_VOID_ELEMENTS:
            self.handle_endtag(tag)

    def handle_starttag(self, tag, attrs):
        tag_lower = tag.lower()
        self._auto_close_optional(tag_lower)
        # Gracefully handle valueless attributes where v is None
        attr_dict = {k.lower(): (v if v is not None else "") for k, v in attrs}
        line_num = self.getpos()[0]

        if 'id' in attr_dict and attr_dict['id'].strip():
            self.ids.add(attr_dict['id'].strip())

        if tag_lower == 'title':
            self.has_title = True
            self.in_title = True

        # Check style & SVG color attributes for prohibited purple hues
        for attr_name, attr_val in attrs:
            attr_name_lower = attr_name.lower()
            if attr_name_lower.startswith('on'):
                log_error(self.file_path, line_num, f"Forbidden inline event handler found: '{attr_name}=\"{attr_val}\"'")
            if attr_val and attr_val.strip().lower().startswith('javascript:'):
                log_error(self.file_path, line_num, f"Forbidden 'javascript:' URI found in attribute '{attr_name}'")
            if attr_val:
                if attr_name_lower == 'style':
                    self.purple_color_hits.extend(scan_css_declarations_for_purple(attr_val, line_num))
                elif attr_name_lower in SVG_COLOR_ATTRS and 'svg' in self.tag_stack or (tag_lower == 'svg' and attr_name_lower in SVG_COLOR_ATTRS):
                    self.purple_color_hits.extend(find_prohibited_purple_in_value(attr_val, line_num))

        # Check CSP meta tag, theme/color-scheme, OG/Twitter, and robots meta tags
        if tag_lower == 'meta':
            http_equiv = (attr_dict.get('http-equiv') or '').lower()
            if http_equiv == 'content-security-policy':
                self.has_csp = True
                self.csp_content = attr_dict.get('content') or ''

            meta_name = (attr_dict.get('name') or '').lower()
            meta_prop = (attr_dict.get('property') or '').lower()
            meta_content = (attr_dict.get('content') or '').strip()
            if meta_name == 'robots':
                if 'noindex' in meta_content.lower():
                    self.has_noindex = True
            elif meta_name == 'description':
                if meta_content:
                    self.has_description = True
            elif meta_name == 'theme-color':
                self.theme_colors.append((meta_content.lower(), line_num))
                self.purple_color_hits.extend(find_prohibited_purple_in_value(meta_content, line_num))
            elif meta_name == 'color-scheme':
                self.color_schemes.append((meta_content.lower(), line_num))
            elif meta_name == 'twitter:image':
                self.twitter_images.append((meta_content, line_num))

            if meta_prop == 'og:image':
                self.og_images.append((meta_content, line_num))
            elif meta_prop == 'og:image:width':
                self.og_image_widths.append((meta_content, line_num))
            elif meta_prop == 'og:image:height':
                self.og_image_heights.append((meta_content, line_num))

        if tag_lower == 'main':
            self.main_count += 1

        if re.fullmatch(r'h[1-6]', tag_lower):
            self.headings.append((int(tag_lower[1]), line_num))

        # Track canonical body > footer and its .footer-links container
        classes = set((attr_dict.get('class') or '').split())
        if tag_lower == 'footer' and self.tag_stack and self.tag_stack[-1] == 'body':
            self.in_page_footer = True
            self.page_footer_stack_depth = len(self.tag_stack)
        elif self.in_page_footer and not self.in_footer_links and tag_lower == 'div' and 'footer-links' in classes:
            self.in_footer_links = True
            self.footer_links_stack_depth = len(self.tag_stack)
            self.active_footer_links = []
        elif self.in_footer_links and tag_lower == 'a' and 'href' in attr_dict:
            self.active_footer_links.append(attr_dict['href'].strip())

        # Track [data-mount-card] elements and their nested .mount-size-tag badges
        if 'data-mount-card' in attr_dict:
            if self.active_mount_card is not None:
                self.mount_cards.append(self.active_mount_card)
            self.active_mount_card = {
                'line': line_num,
                'category': (attr_dict.get('data-mount-category') or '').strip(),
                'size_ranges': (attr_dict.get('data-size-ranges') or '').strip().split(),
                'width_min': (attr_dict.get('data-width-min') or '').strip(),
                'width_max': (attr_dict.get('data-width-max') or '').strip(),
                'tag_sizes': [],
            }
            self.mount_card_stack_depth = len(self.tag_stack)
        elif self.active_mount_card is not None and 'mount-size-tag' in classes and 'data-size' in attr_dict:
            self.active_mount_card['tag_sizes'].append(attr_dict['data-size'].strip())

        # Collect local assets and check SRI on external assets
        if tag_lower == 'img':
            src_val = attr_dict.get('src', '')
            w_val = (attr_dict.get('width') or '').strip()
            h_val = (attr_dict.get('height') or '').strip()
            if 'src' in attr_dict:
                self.assets_to_check.append(('src', src_val, line_num))
                self.img_checks.append((src_val, w_val, h_val, line_num))
            if not w_val or not h_val:
                log_error(self.file_path, line_num, "<img> element missing explicit 'width' or 'height' attribute")
        elif tag_lower == 'source' and 'srcset' in attr_dict:
            for candidate in attr_dict['srcset'].split(','):
                candidate_url = candidate.strip().split()[0] if candidate.strip() else ''
                if candidate_url:
                    self.assets_to_check.append(('srcset', candidate_url, line_num))
        elif tag_lower == 'script' and 'src' in attr_dict:
            src_val = attr_dict['src']
            self.assets_to_check.append(('src', src_val, line_num))
            if src_val.startswith('http://') or src_val.startswith('https://'):
                if 'integrity' not in attr_dict or 'crossorigin' not in attr_dict:
                    log_error(self.file_path, line_num, f"External script '{src_val}' missing 'integrity' or 'crossorigin' attribute")
        elif tag_lower == 'link' and 'href' in attr_dict:
            href_val = attr_dict['href']
            rel_val = (attr_dict.get('rel') or '').lower()
            if rel_val == 'canonical' and href_val.strip():
                self.has_canonical = True
            if rel_val in ['stylesheet', 'icon', 'shortcut icon', 'apple-touch-icon', 'preload']:
                self.assets_to_check.append(('href', href_val, line_num))
            if rel_val == 'stylesheet' and (href_val.startswith('http://') or href_val.startswith('https://')):
                if 'integrity' not in attr_dict or 'crossorigin' not in attr_dict:
                    log_error(self.file_path, line_num, f"External stylesheet '{href_val}' missing 'integrity' or 'crossorigin' attribute")

        if tag_lower == 'a' and 'href' in attr_dict:
            self.links_to_check.append((attr_dict['href'], line_num))

        if tag_lower == 'script':
            self.in_script = True
            self.script_type = (attr_dict.get('type') or '').lower()
            self.script_content = ""
            self.script_line = line_num
            if 'src' in attr_dict:
                self.in_script = False

        if tag_lower == 'style':
            self.in_style = True
            self.style_content = ""
            self.style_line = line_num

        if tag_lower not in HTML_VOID_ELEMENTS:
            self.tag_stack.append(tag_lower)

    def handle_data(self, data):
        if self.in_title:
            self.title_text += data
        if self.in_script:
            self.script_content += data
        if self.in_style:
            self.style_content += data

    def handle_endtag(self, tag):
        tag_lower = tag.lower()
        if tag_lower in HTML_VOID_ELEMENTS:
            return
        if tag_lower == 'title':
            self.in_title = False
        if tag_lower == 'style' and self.in_style:
            self.in_style = False
            self.purple_color_hits.extend(scan_css_stylesheet_for_purple(self.style_content, self.style_line))
        if tag_lower == 'script' and self.in_script:
            self.in_script = False
            content_stripped = self.script_content.strip()
            if content_stripped:
                if self.script_type == 'application/ld+json':
                    try:
                        parsed = json.loads(content_stripped)
                        self.json_ld_blocks.append((parsed, self.script_line))
                    except json.JSONDecodeError as e:
                        log_error(self.file_path, self.script_line, f"Invalid JSON-LD syntax: {e}")
                else:
                    log_error(self.file_path, self.script_line, "Forbidden executable inline <script> block found")
        self._pop_tag(tag_lower)


def parse_csp(csp_str):
    directives = {}
    for part in csp_str.split(';'):
        tokens = part.strip().split()
        if tokens:
            directives[tokens[0].lower()] = tokens[1:]
    return directives


def _resolve_local_path(root_dir, base_dir, target):
    clean_target = target.split('?')[0].split('#')[0]
    if clean_target.startswith('/'):
        resolved = (root_dir / clean_target.lstrip('/')).resolve()
    else:
        resolved = (base_dir / clean_target).resolve()
    return clean_target, resolved


def _parse_positive_int_pair(w_val, h_val):
    try:
        decl_w = int(w_val)
        decl_h = int(h_val)
        if decl_w <= 0 or decl_h <= 0:
            return None
        return decl_w, decl_h
    except (TypeError, ValueError):
        return None


def _validate_csp_and_protocol(rel_path, content, parser):
    if not parser.has_csp:
        log_error(rel_path, 1, "Missing <meta http-equiv=\"Content-Security-Policy\"> tag")
    else:
        directives = parse_csp(parser.csp_content)
        if "'unsafe-inline'" in directives.get('script-src', []):
            log_error(rel_path, 1, "CSP 'script-src' contains unsafe-inline")
        for tokens in directives.values():
            for token in tokens:
                if "fonts.googleapis.com" in token or "fonts.gstatic.com" in token:
                    log_error(rel_path, 1, "CSP contains legacy Google Fonts domain rules")

    http_matches = re.findall(r'http://(?!www\.w3\.org|schema\.org)[^\s"\'<>]+', content)
    for match in set(http_matches):
        log_error(rel_path, 1, f"Insecure 'http://' URL found: {match}")


def _validate_landmarks_and_headings(rel_path, parser):
    if parser.main_count != 1:
        log_error(rel_path, 1, f"Expected exactly one <main> landmark, found {parser.main_count}")

    h1_count = sum(1 for level, _ in parser.headings if level == 1)
    if h1_count != 1:
        log_error(rel_path, 1, f"Expected exactly one <h1> heading, found {h1_count}")
    for (prev_level, _), (curr_level, curr_line) in zip(parser.headings, parser.headings[1:]):
        if curr_level - prev_level > 1:
            log_error(rel_path, curr_line, f"Skipped heading level: <h{prev_level}> followed by <h{curr_level}>")


def _validate_assets_and_images(rel_path, file_path, root_resolved, parser):
    for _attr, target, line_num in parser.assets_to_check:
        if target.startswith(('http://', 'https://', 'data:')):
            continue
        _clean, asset_path = _resolve_local_path(root_resolved, file_path.parent, target)
        if not asset_path.is_relative_to(root_resolved) or not asset_path.is_file():
            log_error(rel_path, line_num, f"Referenced local asset does not exist: '{target}' (Resolved: {asset_path.name})")

    for src_val, w_val, h_val, line_num in parser.img_checks:
        if not w_val or not h_val:
            continue
        dims = _parse_positive_int_pair(w_val, h_val)
        if dims is None:
            log_error(rel_path, line_num, f"<img> '{src_val}' has invalid width/height ('{w_val}'x'{h_val}') — must be positive integers")
            continue
        if src_val.startswith(('http://', 'https://', 'data:')):
            continue
        clean_src, asset_path = _resolve_local_path(root_resolved, file_path.parent, src_val)
        if clean_src.lower().endswith('.svg') or not asset_path.is_relative_to(root_resolved) or not asset_path.is_file():
            continue
        actual_dims = read_image_dimensions(asset_path)
        if actual_dims is not None and dims != actual_dims:
            log_error(
                rel_path,
                line_num,
                f"<img> '{src_val}' width/height ({dims[0]}x{dims[1]}) do not match actual image dimensions ({actual_dims[0]}x{actual_dims[1]})",
            )


def _validate_links(rel_path, file_path, root_resolved, parser):
    for href, line_num in parser.links_to_check:
        if href.startswith('#'):
            if len(href) > 1 and href[1:] not in parser.ids:
                log_error(rel_path, line_num, f"Broken internal fragment link '{href}' (no matching id='{href[1:]}')")
            continue
        if href.startswith(('http://', 'https://', 'mailto:', 'tel:')):
            continue
        clean_href, link_path = _resolve_local_path(root_resolved, file_path.parent, href)
        if not clean_href:
            continue
        if not link_path.is_relative_to(root_resolved) or not link_path.exists():
            log_error(rel_path, line_num, f"Referenced local link target does not exist: '{href}'")


def _validate_seo_and_pricing(rel_path, file_path, content, parser):
    if file_path.name in NON_INDEXED_PAGES:
        if not parser.has_noindex:
            log_error(rel_path, 1, f"Non-indexed page '{file_path.name}' is missing '<meta name=\"robots\" content=\"noindex\">'")
    else:
        if not parser.has_title or not parser.title_text.strip():
            log_error(rel_path, 1, "Missing or empty <title> tag on indexed public page")
        if not parser.has_description:
            log_error(rel_path, 1, "Missing <meta name=\"description\"> tag on indexed public page")
        if not parser.has_canonical:
            log_error(rel_path, 1, "Missing <link rel=\"canonical\"> tag on indexed public page")

    content_lower = content.lower()
    for phrase in MISLEADING_PRICE_PHRASES:
        if phrase in content_lower:
            log_error(rel_path, 1, f"Misleading pricing phrase found: '{phrase}'")


def _validate_software_jsonld(rel_path, parser):
    for block, line_num in parser.json_ld_blocks:
        nodes = []
        if isinstance(block, dict):
            graph = block.get('@graph')
            if isinstance(graph, list):
                nodes.extend(n for n in graph if isinstance(n, dict))
            else:
                nodes.append(block)
        elif isinstance(block, list):
            nodes.extend(n for n in block if isinstance(n, dict))

        for node in nodes:
            if node.get('@type') != 'SoftwareApplication':
                continue
            version = node.get('softwareVersion')
            if version != EXPECTED_SOFTWARE_VERSION:
                log_error(
                    rel_path,
                    line_num,
                    f"SoftwareApplication JSON-LD 'softwareVersion' must be '{EXPECTED_SOFTWARE_VERSION}', found '{version}'",
                )
            os_val = node.get('operatingSystem')
            if os_val != EXPECTED_OPERATING_SYSTEM:
                log_error(
                    rel_path,
                    line_num,
                    f"SoftwareApplication JSON-LD 'operatingSystem' must be '{EXPECTED_OPERATING_SYSTEM}', found '{os_val}'",
                )


def _validate_social_media_meta(rel_path, root_resolved, parser):
    if len(parser.og_images) > 1:
        log_error(rel_path, parser.og_images[1][1], "Duplicate <meta property=\"og:image\"> tags found")
    if len(parser.twitter_images) > 1:
        log_error(rel_path, parser.twitter_images[1][1], "Duplicate <meta name=\"twitter:image\"> tags found")

    origin_prefix = f"{EXPECTED_SITE_ORIGIN}/"
    og_url = parser.og_images[0][0] if parser.og_images else None
    tw_url = parser.twitter_images[0][0] if parser.twitter_images else None
    if og_url and tw_url and og_url != tw_url:
        log_error(rel_path, parser.twitter_images[0][1], f"twitter:image ('{tw_url}') does not match og:image ('{og_url}')")

    for label, entries in (('og:image', parser.og_images[:1]), ('twitter:image', parser.twitter_images[:1])):
        for img_url, img_line in entries:
            if not img_url.startswith('https://'):
                log_error(rel_path, img_line, f"{label} must be an absolute https:// URL, found '{img_url}'")
                continue
            if not img_url.startswith(origin_prefix):
                continue
            local_rel = img_url[len(origin_prefix):].split('?')[0].split('#')[0]
            local_path = (root_resolved / local_rel).resolve()
            if not local_path.is_relative_to(root_resolved) or not local_path.is_file():
                log_error(rel_path, img_line, f"{label} references missing local asset: '{local_rel}'")
                continue
            if label != 'og:image':
                continue
            actual_dims = read_image_dimensions(local_path)
            if actual_dims is None:
                log_error(rel_path, img_line, f"og:image '{local_rel}' is not a readable raster PNG/WebP/JPEG image")
                continue
            if not parser.og_image_widths or not parser.og_image_heights:
                log_error(rel_path, img_line, "og:image is missing required og:image:width or og:image:height meta tags")
                continue
            if len(parser.og_image_widths) > 1 or len(parser.og_image_heights) > 1:
                log_error(rel_path, img_line, "Duplicate og:image:width or og:image:height meta tags found")
                continue
            w_str = parser.og_image_widths[0][0]
            h_str = parser.og_image_heights[0][0]
            dims = _parse_positive_int_pair(w_str, h_str)
            if dims is None:
                log_error(rel_path, img_line, f"og:image:width / og:image:height must be positive integers (found '{w_str}'x'{h_str}')")
            elif dims != actual_dims:
                log_error(
                    rel_path,
                    img_line,
                    f"og:image dimensions ({dims[0]}x{dims[1]}) do not match actual '{local_rel}' dimensions ({actual_dims[0]}x{actual_dims[1]})",
                )


def _validate_mount_cards(rel_path, parser):
    for card in parser.mount_cards:
        line_num = card['line']
        if card['category'] not in VALID_MOUNT_CATEGORIES:
            log_error(
                rel_path,
                line_num,
                f"Mount card has invalid or missing 'data-mount-category': '{card['category']}'",
            )
        ranges = card['size_ranges']
        if not ranges:
            log_error(rel_path, line_num, "Mount card missing 'data-size-ranges'")
            continue
        if len(ranges) != len(set(ranges)):
            log_error(rel_path, line_num, f"Mount card has duplicate tokens in data-size-ranges: {ranges}")
            continue
        invalid_ranges = [r for r in ranges if r not in MOUNT_SIZE_BOUNDS]
        if invalid_ranges:
            log_error(rel_path, line_num, f"Mount card has unknown size range token(s): {invalid_ranges}")
            continue
        indices = [MOUNT_SIZE_ORDER.index(r) for r in ranges]
        if indices != list(range(min(indices), max(indices) + 1)):
            log_error(
                rel_path,
                line_num,
                f"Mount card data-size-ranges {ranges} must be a contiguous canonical slice of {list(MOUNT_SIZE_ORDER)}",
            )
        if card['tag_sizes'] != ranges:
            log_error(
                rel_path,
                line_num,
                f"Mount card .mount-size-tag badges {card['tag_sizes']} do not match data-size-ranges {ranges}",
            )
        try:
            w_min = float(card['width_min'])
            w_max = float(card['width_max'])
            if not (math.isfinite(w_min) and math.isfinite(w_max)):
                raise ValueError("non-finite")
        except ValueError:
            log_error(rel_path, line_num, "Mount card missing finite numeric 'data-width-min' or 'data-width-max'")
            continue
        if w_min > w_max:
            log_error(rel_path, line_num, f"Mount card data-width-min ({w_min}) exceeds data-width-max ({w_max})")
            continue
        expected_min = min(MOUNT_SIZE_BOUNDS[r][0] for r in ranges)
        expected_max = max(MOUNT_SIZE_BOUNDS[r][1] for r in ranges)
        if (w_min, w_max) != (expected_min, expected_max):
            log_error(
                rel_path,
                line_num,
                f"Mount card width span ({w_min:g}-{w_max:g} mm) does not exactly match listed ranges {ranges} ({expected_min:g}-{expected_max:g} mm)",
            )


def validate_html_file(file_path, root_dir):
    root_resolved = root_dir.resolve()
    rel_path = file_path.relative_to(root_dir)
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    parser = SiteHTMLParser(rel_path)
    parser.feed(content)
    parser.close()

    _validate_csp_and_protocol(rel_path, content, parser)
    _validate_landmarks_and_headings(rel_path, parser)
    _validate_assets_and_images(rel_path, file_path, root_resolved, parser)
    _validate_links(rel_path, file_path, root_resolved, parser)
    _validate_seo_and_pricing(rel_path, file_path, content, parser)
    _validate_software_jsonld(rel_path, parser)
    _validate_social_media_meta(rel_path, root_resolved, parser)
    _validate_mount_cards(rel_path, parser)
    return parser


def validate_design_system(root_dir, parsed_html_map=None):
    design_doc = root_dir / 'DESIGN.md'
    if not design_doc.exists():
        log_error('DESIGN.md', 1, "Missing DESIGN.md design-system source of truth")

    # 1. Scan all CSS stylesheets recursively under css/
    css_dir = root_dir / 'css'
    if css_dir.exists():
        for css_file in sorted(css_dir.rglob('*.css')):
            rel_path = css_file.relative_to(root_dir)
            for color_val, line_num in scan_css_stylesheet_for_purple(css_file.read_text(encoding='utf-8')):
                log_error(
                    rel_path,
                    line_num,
                    f"Prohibited purple/violet color '{color_val}' found (Neon Cyber Blue theme per DESIGN.md)",
                )

    # 2. Scan all SVGs recursively under images/
    images_dir = root_dir / 'images'
    if images_dir.exists():
        for svg_file in sorted(images_dir.rglob('*.svg')):
            rel_path = svg_file.relative_to(root_dir)
            for color_val, line_num in scan_svg_for_purple(svg_file.read_text(encoding='utf-8')):
                log_error(
                    rel_path,
                    line_num,
                    f"Prohibited purple/violet color '{color_val}' found (Neon Cyber Blue theme per DESIGN.md)",
                )

    # 3. Scan HTML pages for purple colors, canonical theme-color, color-scheme, and uniform body > footer links
    for html_file in sorted(root_dir.glob('*.html')):
        if html_file.name.startswith('google'):
            continue
        rel_path = html_file.relative_to(root_dir)
        if parsed_html_map is not None and html_file.name in parsed_html_map:
            parser = parsed_html_map[html_file.name]
        else:
            parser = SiteHTMLParser(rel_path)
            parser.feed(html_file.read_text(encoding='utf-8'))
            parser.close()

        seen_purple = set()
        for color_val, line_num in parser.purple_color_hits:
            if color_val.lower() not in seen_purple:
                seen_purple.add(color_val.lower())
                log_error(
                    rel_path,
                    line_num,
                    f"Prohibited purple/violet color '{color_val}' found (Neon Cyber Blue theme per DESIGN.md)",
                )

        if len(parser.theme_colors) != 1 or parser.theme_colors[0][0] != EXPECTED_THEME_COLOR:
            found = [val for val, _ in parser.theme_colors]
            log_error(
                rel_path,
                1,
                f"Expected exactly one <meta name=\"theme-color\" content=\"{EXPECTED_THEME_COLOR}\">, found {found}",
            )

        if len(parser.color_schemes) != 1 or parser.color_schemes[0][0] != EXPECTED_COLOR_SCHEME:
            found = [val for val, _ in parser.color_schemes]
            log_error(
                rel_path,
                1,
                f"Expected exactly one <meta name=\"color-scheme\" content=\"{EXPECTED_COLOR_SCHEME}\">, found {found}",
            )

        if html_file.name not in NON_INDEXED_PAGES:
            if len(parser.footer_link_groups) != 1 or parser.footer_link_groups[0] != EXPECTED_FOOTER_LINKS:
                log_error(
                    rel_path,
                    1,
                    f"Canonical body > footer .footer-links {parser.footer_link_groups} do not match expected [{EXPECTED_FOOTER_LINKS}]",
                )


def validate_assetlinks(root_dir, allow_placeholder_fingerprint=False):
    assetlinks_path = root_dir / '.well-known' / 'assetlinks.json'
    if not assetlinks_path.exists():
        log_error(".well-known/assetlinks.json", 1, "Missing .well-known/assetlinks.json file")
        return

    try:
        data = json.loads(assetlinks_path.read_text(encoding='utf-8'))
        if not isinstance(data, list) or not data:
            log_error(".well-known/assetlinks.json", 1, "Root value must be a non-empty JSON array")
            return

        expected_statement_found = False
        for index, entry in enumerate(data, start=1):
            if not isinstance(entry, dict):
                log_error(".well-known/assetlinks.json", 1, f"Statement {index} must be a JSON object")
                continue

            relation = entry.get('relation')
            if not isinstance(relation, list) or 'delegate_permission/common.handle_all_urls' not in relation:
                log_error(".well-known/assetlinks.json", 1,
                          f"Statement {index} is missing relation 'delegate_permission/common.handle_all_urls'")

            target = entry.get('target')
            if not isinstance(target, dict):
                log_error(".well-known/assetlinks.json", 1, f"Statement {index} is missing a valid target object")
                continue

            if target.get('namespace') != 'android_app':
                log_error(".well-known/assetlinks.json", 1,
                          f"Statement {index} target namespace must be 'android_app'")

            package_name = target.get('package_name')
            if package_name != EXPECTED_PACKAGE_NAME:
                log_error(".well-known/assetlinks.json", 1,
                          f"Statement {index} package_name must be '{EXPECTED_PACKAGE_NAME}', found '{package_name}'")
            else:
                expected_statement_found = True

            fingerprints = target.get('sha256_cert_fingerprints')
            if not isinstance(fingerprints, list) or not fingerprints:
                log_error(".well-known/assetlinks.json", 1,
                          f"Statement {index} must contain at least one SHA-256 certificate fingerprint")
                continue

            for fp in fingerprints:
                if not isinstance(fp, str):
                    log_error(".well-known/assetlinks.json", 1,
                              f"Statement {index} contains a non-string certificate fingerprint")
                    continue
                if 'REPLACE_WITH_REAL_KEY' in fp or fp.startswith('XX:'):
                    message = ("Placeholder SHA-256 fingerprint found. Replace it with the production "
                               "Play app-signing certificate fingerprint.")
                    if allow_placeholder_fingerprint:
                        log_warning(".well-known/assetlinks.json", 1, message)
                    else:
                        log_error(".well-known/assetlinks.json", 1, message)
                    continue
                if not FINGERPRINT_PATTERN.fullmatch(fp):
                    log_error(".well-known/assetlinks.json", 1,
                              f"Statement {index} contains a malformed SHA-256 certificate fingerprint")

        if not expected_statement_found:
            log_error(".well-known/assetlinks.json", 1,
                      f"No statement found for expected package '{EXPECTED_PACKAGE_NAME}'")
    except (OSError, json.JSONDecodeError) as e:
        log_error(".well-known/assetlinks.json", 1, f"Invalid assetlinks.json format: {e}")


def validate_github_pages_config(root_dir):
    if not (root_dir / '.nojekyll').exists():
        log_error('.nojekyll', 1,
                  "Missing .nojekyll file; GitHub Pages will exclude the .well-known directory")


def validate_robots_and_sitemap(root_dir):
    robots_path = root_dir / 'robots.txt'
    if not robots_path.exists():
        log_error("robots.txt", 1, "Missing robots.txt file")
    else:
        robots_text = robots_path.read_text(encoding='utf-8')
        if 'Disallow: /use-case-template.html' not in robots_text:
            log_error("robots.txt", 1, "Missing 'Disallow: /use-case-template.html' rule")
        expected_sitemap_line = f"Sitemap: {EXPECTED_SITE_ORIGIN}/sitemap.xml"
        if expected_sitemap_line not in robots_text:
            log_error("robots.txt", 1, f"Missing canonical sitemap declaration '{expected_sitemap_line}'")

    sitemap_path = root_dir / 'sitemap.xml'
    if not sitemap_path.exists():
        log_error("sitemap.xml", 1, "Missing sitemap.xml file")
        return

    try:
        sitemap_root = ET.parse(sitemap_path).getroot()
    except (OSError, ET.ParseError) as e:
        log_error("sitemap.xml", 1, f"Invalid sitemap XML: {e}")
        return

    if sitemap_root.tag.split('}')[-1] != 'urlset':
        log_error("sitemap.xml", 1, "Root element must be <urlset>")
        return

    locations = []
    for url_elem in sitemap_root:
        if url_elem.tag.split('}')[-1] != 'url':
            continue
        loc_text = None
        lastmod_text = None
        for child in url_elem:
            tag_name = child.tag.split('}')[-1]
            if tag_name == 'loc' and child.text:
                loc_text = child.text.strip()
                locations.append(loc_text)
            elif tag_name == 'lastmod' and child.text:
                lastmod_text = child.text.strip()
        if loc_text and not lastmod_text:
            log_error("sitemap.xml", 1, f"Missing <lastmod> for sitemap URL: '{loc_text}'")

    duplicate_locations = [url for url, count in Counter(locations).items() if count > 1]
    for url in duplicate_locations:
        log_error("sitemap.xml", 1, f"Duplicate sitemap URL: '{url}'")

    html_files = [path for path in root_dir.glob('*.html')
                  if not path.name.startswith('google') and path.name not in NON_INDEXED_PAGES]
    expected_locations = {
        f"{EXPECTED_SITE_ORIGIN}/" if path.name == 'index.html'
        else f"{EXPECTED_SITE_ORIGIN}/{path.name}"
        for path in html_files
    }
    actual_locations = set(locations)

    for url in sorted(expected_locations - actual_locations):
        log_error("sitemap.xml", 1, f"Missing public page from sitemap: '{url}'")
    for url in sorted(actual_locations - expected_locations):
        log_error("sitemap.xml", 1, f"Unexpected sitemap URL: '{url}'")

    if f"{EXPECTED_SITE_ORIGIN}/index.html" in actual_locations:
        log_error("sitemap.xml", 1, "Use the canonical site root '/' instead of '/index.html'")
    for page_name in NON_INDEXED_PAGES:
        if f"{EXPECTED_SITE_ORIGIN}/{page_name}" in actual_locations:
            log_error("sitemap.xml", 1, f"Non-indexed page '{page_name}' must not appear in sitemap.xml")


def validate_page_reachability(root_dir, parsed_html_map=None):
    public_pages = {
        path.name for path in root_dir.glob('*.html')
        if not path.name.startswith('google') and path.name not in NON_INDEXED_PAGES
    }
    linked_targets = set()
    for page_name in public_pages:
        if parsed_html_map is not None and page_name in parsed_html_map:
            parser = parsed_html_map[page_name]
        else:
            page_path = root_dir / page_name
            try:
                content = page_path.read_text(encoding='utf-8')
                parser = SiteHTMLParser(page_name)
                parser.feed(content)
                parser.close()
            except OSError as e:
                log_error(page_name, 1, f"Failed to read page for reachability check: {e}")
                continue
        for href, _ in parser.links_to_check:
            clean_href = href.split('?')[0].split('#')[0].strip().lstrip('/')
            if clean_href in public_pages:
                linked_targets.add(clean_href)

    orphaned = public_pages - linked_targets - {'index.html'}
    for orphan in sorted(orphaned):
        log_error(orphan, 1, f"Orphaned public page detected: '{orphan}' is not linked from any public page")


def main():
    parser = argparse.ArgumentParser(description="Site integrity, security, and CSP auditor.")
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parent.parent,
                        help="Root directory of the static site")
    parser.add_argument('--allow-placeholder-fingerprint', action='store_true',
                        help="Temporarily downgrade the known signing fingerprint placeholder to a warning")
    args = parser.parse_args()

    root_dir = args.root.resolve()
    errors.clear()
    warnings.clear()
    log_info(f"Starting site validation in root directory: {root_dir}")

    html_files = [f for f in sorted(list(root_dir.glob('*.html'))) if not f.name.startswith('google')]
    log_info(f"Found {len(html_files)} HTML pages to validate.")

    parsed_html_map = {}
    for html_file in html_files:
        parsed_html_map[html_file.name] = validate_html_file(html_file, root_dir)

    validate_github_pages_config(root_dir)
    validate_assetlinks(root_dir, allow_placeholder_fingerprint=args.allow_placeholder_fingerprint)
    validate_robots_and_sitemap(root_dir)
    validate_page_reachability(root_dir, parsed_html_map=parsed_html_map)
    validate_design_system(root_dir, parsed_html_map=parsed_html_map)

    print("\n--- Audit Summary ---")
    if warnings:
        print(f"WARNINGS ({len(warnings)}):")
        for warn in warnings:
            print(f"  - {warn}")

    if errors:
        print(f"\nFAILED: Found {len(errors)} error(s) during validation:")
        for err in errors:
            print(f"  - {err}")
        sys.exit(1)
    elif warnings:
        print(f"\nSUCCESS WITH WARNINGS: Validation passed across {len(html_files)} pages with {len(warnings)} warning(s).")
        sys.exit(0)
    else:
        print(f"\nSUCCESS: All validation and security checks passed cleanly across {len(html_files)} pages!")
        sys.exit(0)


if __name__ == '__main__':
    main()
