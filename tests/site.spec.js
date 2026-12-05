const { test, expect } = require('@playwright/test');

const PUBLIC_PAGES = [
    '/',
    '/3d-printer-monitor.html',
    '/accessories.html',
    '/air-gapped-security.html',
    '/alfred-camera-alternative.html',
    '/baby-monitor.html',
    '/front-door-cam.html',
    '/garage-security.html',
    '/home-lab-monitor.html',
    '/laser-cnc-monitor.html',
    '/pet-monitor.html',
    '/privacy.html',
    '/rv-camper-security.html',
    '/solo-work-monitor.html',
    '/terms.html',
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
});

test('paid product messaging is consistent on the pet monitor page', async ({ page }) => {
    await page.goto('/pet-monitor.html');

    await expect(page.locator('body')).not.toContainText('Free pet monitor app');
    await expect(page.getByRole('link', { name: 'Get the App — One-Time Purchase' })).toBeVisible();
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
