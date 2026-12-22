const { test, expect } = require('@playwright/test');

const PUBLIC_PAGES = [
    '/',
    '/3d-mounts-broom-pole.html',
    '/3d-mounts-clamp-pole.html',
    '/3d-mounts-shelf.html',
    '/3d-mounts-tripod-magnetic.html',
    '/3d-mounts-wall.html',
    '/3d-mounts-window.html',
    '/3d-mounts-workshop-rail.html',
    '/3d-printed-mounts.html',
    '/3d-printer-monitor.html',
    '/accessories.html',
    '/air-gapped-security.html',
    '/alfred-camera-alternative.html',
    '/aquarium-terrarium-monitor.html',
    '/baby-monitor.html',
    '/bbq-smoker-monitor.html',
    '/elder-care-monitor.html',
    '/form-check-monitor.html',
    '/front-door-cam.html',
    '/garage-security.html',
    '/home-lab-monitor.html',
    '/laser-cnc-monitor.html',
    '/personal-health.html',
    '/pet-monitor.html',
    '/pole-inspection-camera.html',
    '/privacy.html',
    '/rv-camper-security.html',
    '/self-haircut-viewfinder.html',
    '/solo-work-monitor.html',
    '/terms.html',
    '/trailer-hitch-camera.html',
    '/use-cases.html',
    '/whats-new.html',
    '/wildlife-monitor.html',
];

test('every public page exposes one main landmark, a skip link, main navigation, and dark color-scheme without console warnings', async ({ page }) => {
    const consoleIssues = [];
    page.on('console', (msg) => {
        if (msg.type() === 'error' || msg.type() === 'warning') {
            consoleIssues.push(`${msg.type()}: ${msg.text()}`);
        }
    });
    page.on('pageerror', (err) => {
        consoleIssues.push(`pageerror: ${err.message}`);
    });

    for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await expect(page.locator('main#main-content')).toHaveCount(1);
        await expect(page.locator('.skip-link')).toHaveAttribute('href', '#main-content');
        await expect(page.locator('nav.site-nav')).toHaveCount(1);
        await expect(page.locator('nav.site-nav .nav-container > .nav-cta')).toHaveCount(1);
        await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
    }

    expect(consoleIssues).toEqual([]);
});

test('homepage reveals content and exposes accessible carousel state and arrow navigation', async ({ page }) => {
    await page.goto('/');

    const firstReveal = page.locator('.reveal').first();
    await firstReveal.scrollIntoViewIfNeeded();
    await expect(firstReveal).toHaveClass(/revealed/);

    const carousel = page.getByRole('region', { name: 'Application screenshots' });
    await expect(carousel).toHaveAttribute('tabindex', '0');

    const dots = page.locator('.carousel-dot');
    await expect(dots).toHaveCount(16);
    await expect(dots.first()).toHaveAttribute('aria-current', 'true');

    await dots.nth(5).click();
    await expect(dots.nth(5)).toHaveAttribute('aria-current', 'true');
    await expect(dots.first()).not.toHaveAttribute('aria-current', 'true');

    // Jump to final landscape slide (slide 16, index 15) and verify Previous button navigates cleanly back to slide 15 (index 14)
    await dots.nth(15).click();
    await expect(dots.nth(15)).toHaveAttribute('aria-current', 'true');
    await page.locator('.carousel-nav.prev').click();
    await expect(dots.nth(14)).toHaveAttribute('aria-current', 'true');
});

test('carousel arrows move one screenshot at a time from the first slide at desktop and mobile widths', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 812 });
        await page.goto('/');
        const track = page.getByRole('region', { name: 'Application screenshots' });
        const prev = page.getByRole('button', { name: 'Previous slide' });
        const next = page.getByRole('button', { name: 'Next slide' });
        const active = page.locator('.carousel-dot[aria-current="true"]');

        await expect(prev).toBeDisabled();
        await next.click();
        await expect(active).toHaveAccessibleName('Go to slide 2');
        await track.press('ArrowRight');
        await expect(active).toHaveAccessibleName('Go to slide 3');
        await prev.click();
        await expect(active).toHaveAccessibleName('Go to slide 2');
        await track.press('ArrowLeft');
        await expect(active).toHaveAccessibleName('Go to slide 1');
        await expect(prev).toBeDisabled();
    }
});

test('mobile navigation closes on Escape, outside clicks, and section navigation', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const toggle = nav.getByRole('button', { name: 'Menu' });
    const features = nav.getByRole('link', { name: 'Features' });
    await expect(features).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(features).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(features).toBeHidden();

    await toggle.click();
    await page.locator('h1').click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await features.click();
    await expect(features).toBeHidden();
    await expect(page).toHaveURL(/#features$/);
    await expect(page.getByRole('heading', { name: 'Latest Features' })).toBeInViewport();
    await page.setViewportSize({ width: 1280, height: 812 });
    await expect(toggle).toBeHidden();
    await expect(features).toBeVisible();
});

test('workshop preview uses the shared lightbox and returns keyboard focus', async ({ page }) => {
    await page.goto('/');
    const preview = page.getByRole('link', { name: 'Enlarge workshop preview' });
    await preview.press('Enter');
    const lightbox = page.locator('#imageLightbox');
    await expect(lightbox).toBeVisible();
    await expect(lightbox.locator('img')).toHaveAttribute('src', /workshop-use-case\.webp$/);
    await expect(lightbox.locator('figcaption')).toHaveText(await preview.locator('img').getAttribute('alt'));
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await expect(preview).toBeFocused();
});

test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });

    test('mobile links, features and the full workshop photo remain available', async ({ page }) => {
        await page.goto('/');
        const nav = page.getByRole('navigation', { name: 'Main navigation' });
        await expect(nav.getByRole('link', { name: 'Get App ($1.99)' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Enlarge workshop preview' }))
            .toHaveAttribute('href', 'images/screenshots/workshop-use-case.png');
        await nav.getByRole('link', { name: 'Features' }).click();
        await expect(page.getByRole('heading', { name: 'Latest Features' })).toBeInViewport();
        await expect(page.locator('.new-features-grid')).toHaveCSS('opacity', '1');
    });

    test('nursery guidance keeps monitor placement and CPSC resources available on mobile', async ({ page }) => {
        await page.goto('/baby-monitor.html');
        const safety = page.getByRole('region', { name: 'Nursery Safety' });
        await expect(safety).toBeVisible();
        await expect(safety).toContainText('at least 3 feet');
        await expect(safety).toContainText('out of reach');
        await expect(safety).toContainText('on their back');
        await expect(safety).toContainText('only a fitted sheet');
        await expect(safety.getByRole('link', { name: /monitor cord/i }))
            .toHaveAttribute('href', 'https://www.cpsc.gov/s3fs-public/5066.pdf');
        await expect(safety.getByRole('link', { name: /safe sleep/i }))
            .toHaveAttribute('href', 'https://www.cpsc.gov/SafeSleep');
    });

    test('3D printed mounts hub and broom pole page remain readable and navigable without JavaScript', async ({ page }) => {
        await page.goto('/3d-printed-mounts.html');
        await expect(page.locator('.mount-filter-form')).toBeHidden();
        await expect(page.locator('.mount-noscript-note')).toBeVisible();
        await expect(page.locator('.mount-category-card')).toHaveCount(7);
        await expect(page.locator('[data-mount-card]')).toHaveCount(14);
        await page.getByRole('link', { name: 'Broom & Extension Pole Mounts' }).click();
        await expect(page).toHaveURL(/3d-mounts-broom-pole\.html$/);
        await expect(page.locator('[data-mount-card]')).toHaveCount(5);
        await expect(page.locator('main')).toContainText('3/4"-5 ACME');
    });
});

test('native dialog modal opens, light-dismisses, closes via button and Escape, restores focus, and leaves body overflow untouched', async ({ page }) => {
    await page.goto('/');

    const trigger = page.locator('#openFeatureModalBtn');
    const modal = page.locator('dialog#featureModal');
    const originalOverflow = await page.locator('body').evaluate((body) => ({
        inlineY: body.style.overflowY,
        computedX: getComputedStyle(body).overflowX,
    }));

    await trigger.click();
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('open', '');
    await expect(modal.evaluate((el) => el.matches(':modal'))).resolves.toBe(true);

    // Body overflow must remain untouched (scroll containment is handled via CSS overscroll-behavior)
    const openOverflow = await page.locator('body').evaluate((body) => ({
        inlineY: body.style.overflowY,
        computedX: getComputedStyle(body).overflowX,
    }));
    expect(openOverflow).toEqual(originalOverflow);

    await page.locator('#closeFeatureModalBtn').click();
    await expect(modal).toBeHidden();
    await expect(modal).not.toHaveAttribute('open', '');
    await expect(trigger).toBeFocused();

    // Verify Escape key closes native dialog and restores focus
    await trigger.click();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();

    // Verify light-dismiss on backdrop click outside dialog bounds
    await trigger.click();
    await expect(modal).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();

    // Verify Multi-device support modal opens, displays topology + platform cards, closes cleanly, and restores focus
    const ecoTrigger = page.locator('#openEcosystemModalBtn');
    const ecoModal = page.locator('dialog#ecosystemModal');
    await ecoTrigger.click();
    await expect(ecoModal).toBeVisible();
    await expect(ecoModal.locator('.eco-diagram')).toBeVisible();
    await expect(ecoModal.locator('.eco-platform-card')).toHaveCount(2);
    await page.locator('#closeEcosystemModalBtn').click();
    await expect(ecoModal).toBeHidden();
    await expect(ecoTrigger).toBeFocused();
});

test('dialog close fallback completes cleanly when Escape is pressed immediately after opening', async ({ page }) => {
    await page.addInitScript(() => {
        const origSupports = CSS.supports.bind(CSS);
        CSS.supports = (prop, value) => (prop === 'overlay' ? false : origSupports(prop, value));
    });
    await page.goto('/');

    const trigger = page.locator('#openFeatureModalBtn');
    const modal = page.locator('dialog#featureModal');

    await trigger.click();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(modal).toBeVisible();
    await page.locator('#closeFeatureModalBtn').click();
    await expect(modal).toBeHidden();
    await expect(trigger).toBeFocused();
});

const USE_CASE_PHOTOS = [
    ['/3d-printer-monitor.html', 'workshop-use-case'],
    ['/baby-monitor.html', 'baby-monitor-use-case'],
    ['/front-door-cam.html', 'front-door-use-case'],
    ['/pet-monitor.html', 'pet-monitor-use-case'],
    ['/garage-security.html', 'garage-security-use-case'],
    ['/home-lab-monitor.html', 'home-lab-use-case'],
    ['/air-gapped-security.html', 'air-gapped-use-case'],
    ['/wildlife-monitor.html', 'wildlife-use-case'],
    ['/rv-camper-security.html', 'rv-camper-use-case'],
    ['/laser-cnc-monitor.html', 'laser-cnc-use-case'],
    ['/solo-work-monitor.html', 'solo-work-use-case'],
    ['/personal-health.html', 'personal-health-use-case'],
    ['/trailer-hitch-camera.html', 'trailer-hitch-use-case'],
    ['/pole-inspection-camera.html', 'pole-inspection-use-case'],
    ['/self-haircut-viewfinder.html', 'self-haircut-use-case'],
    ['/elder-care-monitor.html', 'elder-care-use-case'],
    ['/bbq-smoker-monitor.html', 'bbq-smoker-use-case'],
    ['/form-check-monitor.html', 'form-check-use-case'],
    ['/aquarium-terrarium-monitor.html', 'aquarium-terrarium-use-case'],
];

const HOMEPAGE_TOP_USE_CASES = [
    ['/baby-monitor.html', 'baby-monitor-use-case'],
    ['/pet-monitor.html', 'pet-monitor-use-case'],
    ['/front-door-cam.html', 'front-door-use-case'],
    ['/trailer-hitch-camera.html', 'trailer-hitch-use-case'],
    ['/3d-printer-monitor.html', 'workshop-use-case'],
    ['/garage-security.html', 'garage-security-use-case'],
];

test('homepage shows top 6 use cases on desktop, top 3 on mobile, and Explore More opens the full 19-guide directory', async ({ page }) => {
    // Desktop: 6 highest-conversion cards visible + Explore More CTA
    await page.setViewportSize({ width: 1280, height: 812 });
    await page.goto('/');
    const cards = page.locator('#use-cases .use-case-card');
    await expect(cards).toHaveCount(6);
    await expect(page.locator('#use-cases .use-case-card:visible')).toHaveCount(6);

    for (const [path, photo] of HOMEPAGE_TOP_USE_CASES) {
        const href = path.slice(1);
        const card = page.locator('#use-cases .use-case-card').filter({
            has: page.locator(`a.card-link[href="${href}"]`),
        });
        await expect(card).toHaveCount(1);
        await expect(card).toBeVisible();
        const image = card.locator('picture img');
        const base = `images/screenshots/${photo}`;
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
        await expect(image).toHaveAttribute('src', `${base}.png`);
        await expect(image).toHaveAttribute('loading', 'lazy');
        expect(await image.evaluate((img) => img.currentSrc)).toContain(`${base}.webp`);
    }

    // Mobile boundary (767px and 375px): slimmed to 3 stacked single-column cards; cards 4–6 hidden
    for (const width of [767, 375]) {
        await page.setViewportSize({ width, height: 812 });
        await expect(page.locator('#use-cases .use-case-card:visible')).toHaveCount(3);
        const cols = await page.locator('#use-cases .home-use-cases-grid').evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
        );
        expect(cols).toBe(1);
        for (let i = 0; i < 3; i += 1) {
            await expect(cards.nth(i)).toBeVisible();
        }
        for (let i = 3; i < 6; i += 1) {
            await expect(cards.nth(i)).toBeHidden();
        }
    }

    // Breakpoint 768px transitions cleanly to 6 visible cards
    await page.setViewportSize({ width: 768, height: 812 });
    await expect(page.locator('#use-cases .use-case-card:visible')).toHaveCount(6);
    await page.setViewportSize({ width: 375, height: 812 });

    // Explore More Use Cases navigates cleanly to the full directory page
    const exploreMore = page.locator('#use-cases a.use-cases-explore-btn');
    await expect(exploreMore).toBeVisible();
    await exploreMore.click();
    await expect(page).toHaveURL(/\/use-cases\.html$/);
    await expect(page.locator('.use-case-card')).toHaveCount(USE_CASE_PHOTOS.length);
});

test('use-cases directory loads all 19 WebP use-case photos and jump pills land cleanly below sticky nav', async ({ page }) => {
    const jumpTargets = [
        ['#home-security', '#cat-home-security'],
        ['#vehicles-outdoor', '#cat-vehicles-outdoor'],
        ['#workshop-trades', '#cat-workshop-trades'],
        ['#personal-hobby', '#cat-personal-hobby'],
    ];

    for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 812 });
        await page.goto('/use-cases.html');
        await expect(page.locator('.use-case-directory-section h2')).toHaveCount(4);

        for (const [href, headingSelector] of jumpTargets) {
            await page.evaluate(() => window.scrollTo(0, 0));
            const navHeight = await page.locator('nav.site-nav').evaluate((el) => el.getBoundingClientRect().height);
            await page.locator(`.use-case-jump-nav a[href="${href}"]`).click();
            await expect.poll(async () => {
                const top = await page.locator(headingSelector).evaluate((el) => el.getBoundingClientRect().top);
                return top >= navHeight - 2 && top < 400;
            }).toBe(true);
        }
    }

    await page.setViewportSize({ width: 1280, height: 812 });
    await page.goto('/use-cases.html');
    const cards = page.locator('.use-case-card');
    await expect(cards).toHaveCount(USE_CASE_PHOTOS.length);

    for (const [path, photo] of USE_CASE_PHOTOS) {
        const href = path.slice(1);
        const card = page.locator('.use-case-card').filter({
            has: page.locator(`a.card-link[href="${href}"]`),
        });
        await expect(card).toHaveCount(1);
        const image = card.locator('picture img');
        const base = `images/screenshots/${photo}`;
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
        await expect(image).toHaveAttribute('src', `${base}.png`);
        expect(await image.evaluate((img) => img.currentSrc)).toContain(`${base}.webp`);
    }
});

test('use-case guides load the matching WebP photo and share its PNG fallback', async ({ page }) => {
    for (const [path, photo] of USE_CASE_PHOTOS) {
        await page.goto(path);
        const image = page.locator('.use-case-showcase img');
        const base = `images/screenshots/${photo}`;
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
        await expect(image).toHaveAttribute('src', `${base}.png`);
        expect(await image.evaluate((img) => img.currentSrc)).toContain(`${base}.webp`);
        const socialImage = `https://dds-solutions.github.io/${base}.png`;
        await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', socialImage);
        await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', socialImage);
    }
});

test('paid product messaging is consistent on the pet monitor page', async ({ page }) => {
    await page.goto('/pet-monitor.html');

    await expect(page.locator('body')).not.toContainText('Free pet monitor app');
    await expect(page.getByRole('link', { name: 'Get the App — One-Time Purchase' })).toBeVisible();
});

test('personal health guide exposes non-medical self-documentation notice and local privacy guidance', async ({ page }) => {
    await page.goto('/personal-health.html');
    const guidance = page.getByRole('region', { name: 'Health & Privacy Guidance' });
    await expect(guidance).toBeVisible();
    await expect(guidance).toContainText('not a medical device');
    await expect(guidance).toContainText('dermatologist or healthcare provider');
    await expect(guidance).toContainText('6-digit Pairing PIN');
    await expect(guidance.getByRole('link', { name: /skin self-exam/i }))
        .toHaveAttribute('href', 'https://www.aad.org/public/diseases/skin-cancer/find/check-skin');
});

test('new use-case guides expose tailored safety, privacy, and 3D-mount cross-link guidance', async ({ page }) => {
    const checks = [
        ['/trailer-hitch-camera.html', 'Safe Hitching & Mounting Guidance', 'remove and stow the spare phone', '3d-mounts-tripod-magnetic.html'],
        ['/pole-inspection-camera.html', 'Electrical Safety & 3/4"-5 ACME Pole Hardware', '10 feet', '3d-mounts-broom-pole.html'],
        ['/self-haircut-viewfinder.html', 'Hands-Free Framing & Bathroom Privacy', '6-digit Pairing PIN', 'personal-health.html'],
        ['/elder-care-monitor.html', 'Caregiver Safety, Dignity & Privacy Notice', 'not a certified medical device', 'privacy.html'],
        ['/bbq-smoker-monitor.html', 'Heat Protection & Safe Grilling Guidance', 'Device Health Guard', '3d-mounts-clamp-pole.html'],
        ['/form-check-monitor.html', 'Live Coaching Angles & Range Safety Tips', 'safely offset behind cover', '3d-mounts-tripod-magnetic.html'],
        ['/aquarium-terrarium-monitor.html', 'Glare-Free Glass Viewing & Moisture Protection', 'Black Screen Mode', '3d-mounts-window.html'],
    ];

    for (const [path, regionName, expectedText, expectedHref] of checks) {
        await page.goto(path);
        const guidance = page.getByRole('region', { name: regionName });
        await expect(guidance).toBeVisible();
        await expect(guidance).toContainText(expectedText);
        await expect(guidance.locator(`a[href="${expectedHref}"]`)).toHaveCount(1);
    }
});

test('native screenshot lightbox opens from carousel button, renders WebP image, and restores focus', async ({ page }) => {
    await page.goto('/');

    const firstZoomTrigger = page.locator('.carousel-zoom-btn').first();
    await firstZoomTrigger.scrollIntoViewIfNeeded();
    await firstZoomTrigger.click();

    const lightbox = page.locator('dialog#imageLightbox');
    const lightboxImg = page.locator('#lightboxImage');
    await expect(lightbox).toBeVisible();
    await expect(lightbox).toHaveAttribute('open', '');
    await expect(page.locator('#lightboxCaption')).toHaveText('App Start Up Screen');
    await expect(lightboxImg).toHaveAttribute('src', /\.webp$/);
    await expect(lightboxImg.evaluate((img) => img.naturalWidth > 0)).resolves.toBe(true);

    await page.locator('#closeLightboxBtn').click();
    await expect(lightbox).toBeHidden();
    await expect(firstZoomTrigger).toBeFocused();
});

test('carousel rapid next clicks, dot arrow navigation, modal scroll reset, and lazy lightbox switch behave cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 812 });
    await page.goto('/');

    // 1. Rapid double-click on Next advances two slides instead of stalling on slide 2
    const next = page.getByRole('button', { name: 'Next slide' });
    const dots = page.locator('.carousel-dot');
    await next.click();
    await next.click();
    await expect(dots.nth(2)).toHaveAttribute('aria-current', 'true');

    // 2. Pressing ArrowRight from a focused non-active dot moves to the adjacent dot
    await dots.nth(7).focus();
    await page.keyboard.press('ArrowRight');
    await expect(dots.nth(8)).toBeFocused();
    await expect(dots.nth(8)).toHaveAttribute('aria-current', 'true');

    // 3. Reopening a scrolled dialog resets scrollTop to 0 (including via native command="show-modal")
    const trigger = page.locator('#openFeatureModalBtn');
    const modal = page.locator('dialog#featureModal');
    await trigger.click();
    await expect(modal).toBeVisible();
    await modal.evaluate((el) => { el.scrollTop = 200; });
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await trigger.click();
    await expect(modal).toBeVisible();
    await expect.poll(() => modal.evaluate((el) => el.scrollTop)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    // 4. Switching lightbox from landscape Workshop preview to a portrait slide updates src & portrait dimensions
    await page.getByRole('link', { name: 'Enlarge workshop preview' }).click();
    const lightboxImg = page.locator('#lightboxImage');
    await expect(lightboxImg).toHaveAttribute('width', '1200');
    await expect(lightboxImg).toHaveAttribute('height', '675');
    await page.keyboard.press('Escape');

    await page.locator('.carousel-zoom-btn').nth(9).click();
    await expect(lightboxImg).toHaveAttribute('src', /custom-sound-picker\.webp$/);
    await expect(lightboxImg).toHaveAttribute('width', '720');
    await expect(lightboxImg).toHaveAttribute('height', '1600');
    await page.keyboard.press('Escape');
});

test('no public page overflows horizontally on a 375px mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
        }));
        expect(overflow.scrollWidth, `Horizontal overflow on ${path}`).toBeLessThanOrEqual(overflow.innerWidth);
    }
});

test('v1.2.2 release highlights, changelog entries, and legal metadata stay synchronized', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.version-badge')).toContainText('v1.2.2');
    await expect(page.locator('.whats-new-section')).toContainText('Camera Health HUD');
    await expect(page.locator('.whats-new-section')).toContainText('Device Health Guard');
    await expect(page.locator('.whats-new-section')).toContainText('6-Digit Pairing PIN');

    const showcaseImg = page.locator('.use-case-showcase img');
    await showcaseImg.scrollIntoViewIfNeeded();
    await expect(showcaseImg).toBeVisible();
    await expect(showcaseImg.evaluate((img) => img.naturalWidth > 0)).resolves.toBe(true);

    const jsonLd = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(jsonLd).softwareVersion).toBe('1.2.2');

    await page.goto('/whats-new.html');
    await expect(page.locator('main')).toContainText('Version 1.2.2');
    await expect(page.locator('main')).toContainText('Version 1.2.1');
    await expect(page.locator('main')).not.toContainText('Enhanced web interface with full controls');

    await page.goto('/privacy.html');
    await expect(page.locator('main')).toContainText('v1.2.2 Release');
    await expect(page.locator('main')).toContainText('allowBackup="false"');

    await page.goto('/terms.html');
    await expect(page.locator('main')).toContainText('v1.2.2 Release');
    await expect(page.locator('main')).toContainText('Device Health Guard');
});

// Count opaque pixels so a blank canvas or an unchanged render fails the test.
function coverage(view) {
    return view.locator('canvas').evaluate(el => {
        const { data } = el.getContext('2d').getImageData(0, 0, el.width, el.height);
        let count = 0;
        for (let i = 3; i < data.length; i += 4) {
            if (data[i]) count++;
        }
        return count;
    });
}

test('each shroud tilt changes the geometry and preserves the exploded view', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/3d-printed-mounts.html');
    await page.getByRole('button', { name: 'View Print Models' }).click();
    const dialog = page.getByRole('dialog');
    const portrait = dialog.getByRole('region', { name: 'Portrait' });
    const landscape = dialog.getByRole('region', { name: 'Landscape' });
    for (const [view, other] of [[portrait, landscape], [landscape, portrait]]) {
        await expect(view.getByRole('radio')).toHaveCount(4);
        await expect(view.getByRole('radio', { name: '30°' })).toBeChecked();
        await expect.poll(() => coverage(view)).toBeGreaterThan(1000);
        await expect.poll(() => coverage(other)).toBeGreaterThan(1000);
        const original = await coverage(view);
        const unchanged = await coverage(other);
        const explode = view.getByRole('button', { name: 'Exploded view' });
        const exploded = new Set();
        await explode.click();
        await expect.poll(() => coverage(view)).not.toBe(original);
        for (const angle of ['0°', '10°', '20°', '30°']) {
            const before = await coverage(view);
            await view.getByText(angle, { exact: true }).click();
            await expect(view.getByRole('radio', { name: angle, exact: true })).toBeChecked();
            await expect.poll(() => coverage(view)).not.toBe(before);
            await expect(explode).toHaveAttribute('aria-pressed', 'true');
            const pixels = await coverage(view);
            expect(pixels).toBeGreaterThan(1000);
            exploded.add(pixels);
            expect(await coverage(other)).toBe(unchanged);
            await expect(other.getByRole('radio', { name: '30°' })).toBeChecked();
        }
        expect(exploded.size).toBe(4);
        await explode.click();
        await expect.poll(() => coverage(view)).toBe(original);
    }
    // A tilt round trip should retain the user's camera position and zoom.
    const initial = await coverage(portrait);
    await portrait.locator('canvas').press('ArrowLeft');
    await expect.poll(() => coverage(portrait)).not.toBe(initial);
    const rotated = await coverage(portrait);
    await portrait.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(() => coverage(portrait)).toBeGreaterThan(rotated);
    const zoomed = await coverage(portrait);
    await portrait.getByRole('radio', { name: '30°' }).press('ArrowLeft');
    await expect(portrait.getByRole('radio', { name: '20°' })).toBeChecked();
    await expect.poll(() => coverage(portrait)).not.toBe(zoomed);
    await portrait.getByRole('radio', { name: '20°' }).press('ArrowRight');
    await expect.poll(() => coverage(portrait)).toBe(zoomed);
});

test('the upper-story wedge lists all four tilts and shares the window model viewer', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/3d-mounts-window.html');
    const title = 'Upper-Story Window Wedge (0°–30° Tilt)';
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: title }) });
    await expect(card.locator('.mount-spec-item').filter({ hasText: 'Downward Tilt' }).locator('dd'))
        .toHaveText('0°, 10°, 20°, 30°');
    const trigger = card.getByRole('button', { name: 'View Print Models' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: title });
    for (const name of ['Portrait', 'Landscape']) {
        const view = dialog.getByRole('region', { name });
        await expect(view.getByRole('radio')).toHaveCount(4);
        await view.getByText('20°', { exact: true }).click();
        await expect(view.getByRole('radio', { name: '20°' })).toBeChecked();
        await expect.poll(() => coverage(view)).toBeGreaterThan(1000);
        await view.getByRole('button', { name: 'Exploded view' }).click();
        await expect(view.getByRole('button', { name: 'Exploded view' })).toHaveAttribute('aria-pressed', 'true');
    }
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    const shroud = 'Anti-Glare Glass Shroud Tilt Mount';
    await page.getByRole('article').filter({ hasText: shroud }).getByRole('button', { name: 'View Print Models' }).click();
    await expect(page.getByRole('dialog', { name: shroud })).toBeVisible();
    await expect(page.locator('#printModels canvas')).toHaveCount(2);
});

test('shroud print models orbit and explode independently on both mount pages', async ({ page }) => {
    const trigger = page.getByRole('article').filter({ hasText: 'Anti-Glare Glass Shroud Tilt Mount' })
        .getByRole('button', { name: 'View Print Models' });
    const dialog = page.getByRole('dialog', { name: 'Anti-Glare Glass Shroud Tilt Mount' });
    const portrait = dialog.getByRole('region', { name: 'Portrait' });
    const landscape = dialog.getByRole('region', { name: 'Landscape' });
    const canvas = portrait.locator('canvas');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/3d-printed-mounts.html');
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Start orbit' })).toHaveCount(2);
    await expect.poll(() => coverage(portrait)).toBeGreaterThan(1000);
    await expect.poll(() => coverage(landscape)).toBeGreaterThan(1000);
    const assembled = await coverage(portrait);
    const landscapeBefore = await coverage(landscape);
    await portrait.getByRole('button', { name: 'Exploded view' }).click();
    await expect(portrait.getByRole('button', { name: 'Exploded view' })).toHaveAttribute('aria-pressed', 'true');
    await expect(landscape.getByRole('button', { name: 'Exploded view' })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => coverage(portrait)).not.toBe(assembled);
    expect(await coverage(landscape)).toBe(landscapeBefore);
    const exploded = await coverage(portrait);
    await landscape.getByRole('button', { name: 'Exploded view' }).click();
    await expect.poll(() => coverage(landscape)).not.toBe(landscapeBefore);
    await canvas.press('ArrowLeft');
    await expect.poll(() => coverage(portrait)).not.toBe(exploded);
    await portrait.getByRole('button', { name: 'Reset view' }).click();
    await expect.poll(() => coverage(portrait)).toBe(assembled);
    await portrait.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(() => coverage(portrait)).toBeGreaterThan(assembled);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/3d-mounts-window.html');
    await trigger.click();
    await expect(dialog.getByRole('button', { name: 'Pause orbit' })).toHaveCount(2);
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect.poll(() => coverage(portrait)).toBeGreaterThan(1000);
    const initial = await coverage(portrait);
    await expect.poll(() => coverage(portrait)).not.toBe(initial);
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 90, { steps: 5 });
    await page.mouse.up();
    await expect(portrait.getByRole('button', { name: 'Start orbit' })).toBeVisible();
    await portrait.getByText('0°', { exact: true }).click();
    await expect(portrait.getByRole('radio', { name: '0°', exact: true })).toBeChecked();
    // The second canvas is rendered only when it scrolls into view on mobile.
    await landscape.scrollIntoViewIfNeeded();
    await expect.poll(() => coverage(landscape)).toBeGreaterThan(1000);
    await landscape.getByRole('button', { name: 'Pause orbit' }).click();
    const atThirty = await coverage(landscape);
    await landscape.getByText('10°', { exact: true }).click();
    await expect(landscape.getByRole('radio', { name: '10°' })).toBeChecked();
    await expect.poll(() => coverage(landscape)).not.toBe(atThirty);
    const before = await coverage(landscape);
    await landscape.getByRole('button', { name: 'Exploded view' }).click();
    await expect(landscape.getByRole('button', { name: 'Exploded view' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => coverage(landscape)).not.toBe(before);
    const during = await coverage(landscape);
    await expect.poll(() => coverage(landscape)).not.toBe(during);
    await landscape.getByRole('button', { name: 'Exploded view' }).click();
    await expect.poll(() => coverage(landscape)).toBe(before);
    await dialog.getByRole('button', { name: 'Close print models' }).click();
    await expect(dialog).toBeHidden();
});

test('3D printed mounting hub and category pages filter by Android phone size range, exact width, and preserve filters across links', async ({ page }) => {
    // 1. Entry points on Home and Accessories pages
    await page.goto('/');
    const homeMountLink = page.getByRole('link', { name: '3D Printed Mounting Accessories' });
    await expect(homeMountLink).toHaveAttribute('href', '3d-printed-mounts.html');

    await page.goto('/accessories.html');
    await expect(page.locator('#printed-mounts')).toContainText('3/4"-5 ACME');
    await page.getByRole('link', { name: /Explore 3D Printed Mounts/i }).click();
    await expect(page).toHaveURL(/3d-printed-mounts\.html$/);

    // 2. Hub size range + category filtering + card footer CSS isolation + focusable table region
    const hubCards = page.locator('[data-mount-card]');
    await expect(hubCards).toHaveCount(14);
    await expect(page.locator('.size-table-wrap')).toHaveAttribute('tabindex', '0');

    const cardFooterStyle = await page.locator('.mount-card-footer').first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { paddingBottom: s.paddingBottom, textAlign: s.textAlign };
    });
    expect(cardFooterStyle).toEqual({ paddingBottom: '0px', textAlign: 'left' });

    await page.locator('label[for="sizeRugged"]').click();
    await expect(page).toHaveURL(/\?size=rugged$/);
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(5);
    await expect(page.locator('[data-mount-status]')).toContainText('Showing 5 of 14');

    // Toolbar Reset filters restores focus to #sizeAll rather than dropping to BODY
    await page.locator('.mount-filter-status-bar [data-mount-reset]').click();
    await expect(page.locator('#sizeAll')).toBeFocused();
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(14);

    await page.locator('label[for="sizeRugged"]').click();
    await page.locator('#mountCategorySelect').selectOption('broom-pole');
    await expect(page).toHaveURL(/category=broom-pole/);
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(1);

    // Clicking a category link carries the active Android size range into the category page
    await page.getByRole('link', { name: 'Broom & Extension Pole Mounts' }).click();
    await expect(page).toHaveURL(/3d-mounts-broom-pole\.html\?size=rugged$/);
    await expect(page.locator('#sizeRugged')).toBeChecked();
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(2);
    await expect(page.locator('.mount-size-tag[data-matched="true"]').first()).toContainText('Rugged');

    // 3. Exact width (mm): partial typing stays calm, unchecks radios, clicking "All Sizes" clears width
    const widthInput = page.locator('#phoneWidthInput');
    await widthInput.fill('7');
    await expect(widthInput).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-width-feedback]')).not.toHaveAttribute('data-state', 'warn');

    await widthInput.fill('70');
    await expect(page.locator('[data-width-feedback]')).toContainText('70 mm → Compact (66–72 mm)');
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(4);
    await expect(page.locator('input[name="size"]:checked')).toHaveCount(0);

    // Clicking "All Sizes" while exact width is active clears exact width and restores all cards
    await page.locator('label[for="sizeAll"]').click();
    await expect(widthInput).toHaveValue('');
    await expect(page.locator('#sizeAll')).toBeChecked();
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(5);

    // Clear button restores focus to widthInput and re-checks All Sizes
    await widthInput.fill('88');
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(2);
    await page.locator('[data-width-clear]').click();
    await expect(widthInput).toHaveValue('');
    await expect(widthInput).toBeFocused();
    await expect(page.locator('#sizeAll')).toBeChecked();

    // Empty state + reset
    await widthInput.fill('120');
    await expect(page.locator('[data-mount-empty]')).toBeVisible();
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(0);

    await page.locator('[data-mount-empty] [data-mount-reset]').click();
    await expect(page.locator('[data-mount-empty]')).toBeHidden();
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(5);
    await expect(page.locator('#sizeAll')).toBeFocused();

    // 4. Invalid width validation on Enter submit and blur (including 39.9 and 150.1)
    for (const invalidVal of ['abc', '39.9', '150.1']) {
        await widthInput.fill(invalidVal);
        await widthInput.press('Enter');
        await expect(widthInput).toHaveAttribute('aria-invalid', 'true');
        await expect(page.locator('[data-width-feedback]')).toHaveAttribute('data-state', 'warn');
    }

    // 5. Boundary width (77 mm) highlights matching pills on EVERY visible card (including 66-77 mm and 77-95 mm)
    await page.goto('/3d-mounts-window.html?width=77');
    await expect(page.locator('input[name="size"]:checked')).toHaveCount(0);
    await expect(page.locator('[data-width-feedback]')).toContainText('77 mm → Standard (72–77 mm) / Large / Ultra (77–84 mm)');
    await expect(page.locator('[data-mount-card]:not([hidden])')).toHaveCount(5);
    const cardsMissingMatch = await page.locator('[data-mount-card]:not([hidden])').evaluateAll((els) =>
        els.filter((el) => el.querySelectorAll('.mount-size-tag[data-matched="true"]').length === 0).length
    );
    expect(cardsMissingMatch).toBe(0);

    // Preserved ?width=77 carries into sibling category link
    await page.locator('.mount-category-nav a[href^="3d-mounts-shelf.html"]').click();
    await expect(page).toHaveURL(/3d-mounts-shelf\.html\?width=77$/);
    await expect(page.locator('#phoneWidthInput')).toHaveValue('77');

    // 6. All 7 category pages expose 5 planned adjustable mount cards and deep-link ?size=compact cleanly
    const categoryPages = [
        '/3d-mounts-window.html',
        '/3d-mounts-shelf.html',
        '/3d-mounts-wall.html',
        '/3d-mounts-broom-pole.html',
        '/3d-mounts-workshop-rail.html',
        '/3d-mounts-clamp-pole.html',
        '/3d-mounts-tripod-magnetic.html',
    ];
    for (const catPath of categoryPages) {
        await page.goto(`${catPath}?size=compact`);
        await expect(page.locator('#sizeCompact')).toBeChecked();
        await expect(page.locator('[data-mount-card]')).toHaveCount(5);
        await expect(page.locator('[data-mount-card]:not([hidden])').first()).toBeVisible();
    }
});
