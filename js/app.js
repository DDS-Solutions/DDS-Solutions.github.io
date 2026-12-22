(() => {
    'use strict';

    // -------------------------------------------------------------------------
    // Native <dialog> Top-Layer Feature Detection & Lifecycle Helpers
    // -------------------------------------------------------------------------
    let supportsDisplayTransition;

    function canTransitionDisplay() {
        if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
        if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
            return false;
        }
        const probe = document.createElement('div');
        probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
        document.body.appendChild(probe);
        getComputedStyle(probe).display;
        probe.style.display = 'none';
        supportsDisplayTransition = getComputedStyle(probe).display === 'block';
        probe.remove();
        return supportsDisplayTransition;
    }

    function supportsTopLayerExit() {
        return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
    }

    function openModal(modalId) {
        const targetId = typeof modalId === 'string' ? modalId : 'featureModal';
        const dialog = document.getElementById(targetId);
        if (!dialog || typeof dialog.showModal !== 'function') return;

        dialog.removeAttribute('data-closing');
        if (!dialog.open) {
            dialog.showModal();
        }
        dialog.scrollTop = 0;
    }

    async function closeTopLayer(dialog) {
        if (!dialog || !dialog.open || dialog.hasAttribute('data-closing')) return;

        if (!supportsTopLayerExit()) {
            dialog.setAttribute('data-closing', '');
            const animations = typeof dialog.getAnimations === 'function'
                ? dialog.getAnimations({ subtree: true })
                : [];
            if (animations.length > 0) {
                await Promise.race([
                    Promise.allSettled(animations.map((animation) => animation.finished)),
                    new Promise((resolve) => setTimeout(resolve, 1000)),
                ]);
            }
            if (!dialog.hasAttribute('data-closing')) return;
            dialog.removeAttribute('data-closing');
        }

        if (dialog.open) {
            dialog.close();
        }
    }

    function closeModal(modalId) {
        const dialogs = modalId
            ? [document.getElementById(modalId)]
            : Array.from(document.querySelectorAll('dialog.modal'));
        dialogs.forEach((dialog) => {
            if (dialog?.open) {
                closeTopLayer(dialog);
            }
        });
    }

    // -------------------------------------------------------------------------
    // Responsive Site Navigation
    // -------------------------------------------------------------------------
    function setupNavigation() {
        const nav = document.querySelector('.site-nav');
        const links = nav?.querySelector('.nav-links');
        if (!links) return;

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'nav-toggle';
        toggle.setAttribute('aria-label', 'Menu');
        toggle.setAttribute('aria-expanded', 'false');
        links.id = 'navLinks';

        const cta = nav.querySelector('.nav-cta');
        if (cta) cta.id = 'navCta';
        toggle.setAttribute('aria-controls', cta ? 'navLinks navCta' : 'navLinks');
        links.before(toggle);

        const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
        const close = () => toggle.setAttribute('aria-expanded', 'false');

        toggle.addEventListener('click', () => {
            toggle.setAttribute('aria-expanded', String(!isOpen()));
        });
        nav.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && isOpen()) {
                close();
                toggle.focus();
            }
        });
        document.addEventListener('click', (event) => {
            if (isOpen() && (!nav.contains(event.target) || event.target.closest('a'))) close();
        });
        nav.addEventListener('focusout', (event) => {
            if (isOpen() && event.relatedTarget && !nav.contains(event.relatedTarget)) close();
        });
        window.matchMedia('(max-width: 62rem)').addEventListener('change', close);
    }

    // -------------------------------------------------------------------------
    // Accessible Screenshot Carousel
    // -------------------------------------------------------------------------
    function setupCarousel(track, reducedMotion) {
        const carousel = track.closest('.screenshot-carousel');
        const slides = Array.from(track.querySelectorAll('.carousel-slide'));
        if (!carousel || !slides.length) return;

        const prev = carousel.querySelector('.prev');
        const next = carousel.querySelector('.next');
        const dots = slides.map((slide, index) => {
            slide.setAttribute('role', 'group');
            slide.setAttribute('aria-roledescription', 'slide');
            slide.setAttribute('aria-label', `${index + 1} of ${slides.length}`);

            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-dot';
            dot.setAttribute('aria-label', `Go to slide ${index + 1}`);
            dot.addEventListener('click', () => goTo(index));
            return dot;
        });
        carousel.querySelector('.carousel-dots')?.replaceChildren(...dots);

        let current;
        let targetIndex = null;
        let targetTimer = null;

        function select(index) {
            if (index === current) return;
            dots[current]?.removeAttribute('aria-current');
            current = index;
            dots[current].setAttribute('aria-current', 'true');
            prev.setAttribute('aria-disabled', String(current === 0));
            next.setAttribute('aria-disabled', String(current === slides.length - 1));
        }

        function goTo(index) {
            const clamped = Math.max(0, Math.min(slides.length - 1, index));
            if (!slides[clamped]) return;
            targetIndex = clamped;
            clearTimeout(targetTimer);
            select(clamped);
            track.scrollTo({
                left: slides[clamped].offsetLeft,
                behavior: reducedMotion.matches ? 'instant' : 'smooth',
            });
            targetTimer = setTimeout(() => {
                targetIndex = null;
                syncSelection();
            }, reducedMotion.matches ? 50 : 600);
        }

        // Match scroll-snap-align: start, including the last, wider screenshot
        // whose leading edge may stop short of the left side of the track.
        function syncSelection() {
            const end = track.scrollWidth - track.clientWidth;
            const left = track.scrollLeft;
            let nearest = 0;
            let distance = Infinity;
            slides.forEach((slide, index) => {
                const delta = Math.abs(Math.min(slide.offsetLeft, end) - left);
                if (delta < distance) {
                    nearest = index;
                    distance = delta;
                }
            });
            if (targetIndex !== null) {
                if (nearest === targetIndex) {
                    clearTimeout(targetTimer);
                    targetIndex = null;
                } else {
                    return;
                }
            }
            select(nearest);
        }

        syncSelection();
        track.addEventListener('scroll', syncSelection, { passive: true });
        window.addEventListener('resize', () => {
            targetIndex = null;
            clearTimeout(targetTimer);
            syncSelection();
        });
        prev.addEventListener('click', () => {
            if (prev.getAttribute('aria-disabled') === 'true') return;
            goTo((targetIndex ?? current) - 1);
        });
        next.addEventListener('click', () => {
            if (next.getAttribute('aria-disabled') === 'true') return;
            goTo((targetIndex ?? current) + 1);
        });
        carousel.addEventListener('keydown', (event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            if (!step) return;
            event.preventDefault();
            const slide = event.target.closest('.carousel-slide');
            const dotIndex = dots.indexOf(event.target);
            const baseIndex = dotIndex !== -1
                ? dotIndex
                : (slide ? slides.indexOf(slide) : (targetIndex ?? current));
            const index = baseIndex + step;
            if (!slides[index]) return;
            if (slide) slides[index].querySelector('button')?.focus({ preventScroll: true });
            if (dotIndex !== -1) dots[index].focus({ preventScroll: true });
            goTo(index);
        });
    }

    // -------------------------------------------------------------------------
    // 3D Printed Mounts — Android Phone Size-Range & Exact-Width Filter
    // -------------------------------------------------------------------------
    const ANDROID_PHONE_SIZE_RANGES = {
        compact: { label: 'Compact (66–72 mm)', min: 66, max: 72 },
        standard: { label: 'Standard (72–77 mm)', min: 72, max: 77 },
        large: { label: 'Large / Ultra (77–84 mm)', min: 77, max: 84 },
        rugged: { label: 'Rugged / Heavy Case (84–95 mm)', min: 84, max: 95 },
    };

    function parsePhoneWidthMm(raw, { allowIncomplete = false } = {}) {
        const trimmed = String(raw ?? '').trim().replace(/\s*mm$/i, '');
        if (!trimmed) return { state: 'empty', value: null };
        if (allowIncomplete) {
            if (/^\d{1,3}\.$/.test(trimmed)) {
                return { state: 'incomplete', value: null };
            }
            if (/^\d{1,2}$/.test(trimmed)) {
                const prefixNum = Number.parseInt(trimmed, 10);
                if (prefixNum >= 1 && prefixNum < 40) {
                    return { state: 'incomplete', value: null };
                }
            }
        }
        if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return { state: 'invalid', value: null };
        const value = Number.parseFloat(trimmed);
        if (!Number.isFinite(value) || value < 40 || value > 150) {
            return { state: 'invalid', value: null };
        }
        return { state: 'valid', value };
    }

    function detectAndroidSizeRanges(widthMm) {
        if (widthMm < 66) return { keys: [], label: 'Below Compact (< 66 mm)' };
        if (widthMm > 95) return { keys: [], label: 'Above Rugged (> 95 mm — tablet / oversized)' };
        const keys = Object.keys(ANDROID_PHONE_SIZE_RANGES).filter((key) => {
            const range = ANDROID_PHONE_SIZE_RANGES[key];
            return widthMm >= range.min && widthMm <= range.max;
        });
        const label = keys.map((key) => ANDROID_PHONE_SIZE_RANGES[key].label).join(' / ');
        return { keys, label };
    }

    function syncPreservedMountLinks(links, size, widthRaw) {
        links.forEach((link) => {
            const rawHref = link.getAttribute('data-base-href') || link.getAttribute('href') || '';
            if (!link.hasAttribute('data-base-href')) {
                link.setAttribute('data-base-href', rawHref);
            }
            const hashIndex = rawHref.indexOf('#');
            const withoutHash = hashIndex === -1 ? rawHref : rawHref.slice(0, hashIndex);
            const hashPart = hashIndex === -1 ? '' : rawHref.slice(hashIndex);
            const basePath = withoutHash.split('?')[0];
            const params = new URLSearchParams();
            if (widthRaw) {
                params.set('width', widthRaw);
            } else if (size && size !== 'all') {
                params.set('size', size);
            }
            const qs = params.toString();
            link.setAttribute('href', `${basePath}${qs ? `?${qs}` : ''}${hashPart}`);
        });
    }

    function syncMountFilterUrl(category, size, widthRaw) {
        if (!window.history || typeof window.history.replaceState !== 'function') return;
        const url = new URL(window.location.href);
        if (category && category !== 'all') {
            url.searchParams.set('category', category);
        } else {
            url.searchParams.delete('category');
        }
        if (widthRaw) {
            url.searchParams.set('width', widthRaw);
            url.searchParams.delete('size');
        } else {
            url.searchParams.delete('width');
            if (size && size !== 'all') {
                url.searchParams.set('size', size);
            } else {
                url.searchParams.delete('size');
            }
        }
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }

    function filterMountCards(cards, { category, size, widthValue, matchedRangeKeys }) {
        let visibleCount = 0;
        const hasValidWidth = widthValue !== null;
        cards.forEach((card) => {
            const cardCategory = card.getAttribute('data-mount-category') || '';
            const cardRanges = (card.getAttribute('data-size-ranges') || '').trim().split(/\s+/).filter(Boolean);
            const cardMin = Number.parseFloat(card.getAttribute('data-width-min') || '0');
            const cardMax = Number.parseFloat(card.getAttribute('data-width-max') || '999');

            const matchesCategory = category === 'all' || cardCategory === category;
            const matchesPhoneSize = hasValidWidth
                ? (widthValue >= cardMin && widthValue <= cardMax)
                : (size === 'all' || cardRanges.includes(size));

            const isVisible = matchesCategory && matchesPhoneSize;
            card.hidden = !isVisible;
            if (isVisible) visibleCount += 1;

            card.querySelectorAll('.mount-size-tag[data-size]').forEach((tag) => {
                if (matchedRangeKeys.has(tag.getAttribute('data-size'))) {
                    tag.setAttribute('data-matched', 'true');
                } else {
                    tag.removeAttribute('data-matched');
                }
            });
        });
        return visibleCount;
    }

    function buildMountStatusMessage({ visibleCount, totalCount, itemNoun, category, categorySelect, size, widthValue }) {
        const filterDetails = [];
        if (category !== 'all' && categorySelect) {
            const selectedOption = categorySelect.options[categorySelect.selectedIndex];
            if (selectedOption) filterDetails.push(selectedOption.textContent.trim());
        }
        if (widthValue !== null) {
            filterDetails.push(`${widthValue} mm width`);
        } else if (size !== 'all' && ANDROID_PHONE_SIZE_RANGES[size]) {
            filterDetails.push(ANDROID_PHONE_SIZE_RANGES[size].label);
        }

        return filterDetails.length > 0
            ? `Showing ${visibleCount} of ${totalCount} planned ${itemNoun} for ${filterDetails.join(' • ')}`
            : `Showing all ${totalCount} planned ${itemNoun} across all Android phone size ranges`;
    }

    function setupMountFilters(catalog) {
        const form = catalog.querySelector('[data-mount-filter-form]');
        const cards = Array.from(catalog.querySelectorAll('[data-mount-card]'));
        if (!form || !cards.length) return;

        const sizeRadios = Array.from(form.querySelectorAll('input[name="size"]'));
        const categorySelect = form.querySelector('select[name="category"]');
        const widthInput = form.querySelector('input[name="width"]');
        const widthClearBtn = form.querySelector('[data-width-clear]');
        const widthFeedback = form.querySelector('[data-width-feedback]');
        const statusEl = catalog.querySelector('[data-mount-status]');
        const emptyState = catalog.querySelector('[data-mount-empty]');
        const resetButtons = Array.from(catalog.querySelectorAll('[data-mount-reset]'));
        const preservedLinks = Array.from(document.querySelectorAll('a[data-preserve-mount-filter]'));
        const itemNoun = catalog.getAttribute('data-mount-noun') || 'mount designs';
        const validCategories = categorySelect
            ? new Set(Array.from(categorySelect.options).map((opt) => opt.value))
            : new Set();

        let liveTimer = null;

        const getSelectedSize = () => sizeRadios.find((radio) => radio.checked)?.value || 'all';

        function setSelectedSize(value) {
            if (value === null) {
                sizeRadios.forEach((radio) => {
                    radio.checked = false;
                });
                return;
            }
            const target = sizeRadios.find((radio) => radio.value === value)
                || sizeRadios.find((radio) => radio.value === 'all');
            if (target) target.checked = true;
        }

        function applyFilters({ announceNow = true, syncHistory = true, validateWidth = false } = {}) {
            const category = categorySelect ? categorySelect.value : 'all';
            const widthParsed = widthInput
                ? parsePhoneWidthMm(widthInput.value, { allowIncomplete: !validateWidth })
                : { state: 'empty', value: null };

            if (widthClearBtn && widthInput) {
                widthClearBtn.hidden = widthInput.value.trim().length === 0;
            }

            // While mid-typing a partial number (e.g., "7" or "76."), clear prior errors without resetting cards
            if (widthParsed.state === 'incomplete') {
                widthInput?.removeAttribute('aria-invalid');
                if (widthFeedback) {
                    widthFeedback.removeAttribute('data-state');
                    widthFeedback.textContent = '';
                }
                return;
            }

            const hasValidWidth = widthParsed.state === 'valid';
            if (hasValidWidth) {
                setSelectedSize(null);
            } else if (!sizeRadios.some((radio) => radio.checked)) {
                setSelectedSize('all');
            }

            const size = hasValidWidth ? 'all' : getSelectedSize();
            const detected = hasValidWidth ? detectAndroidSizeRanges(widthParsed.value) : null;
            const matchedRangeKeys = hasValidWidth
                ? new Set(detected.keys)
                : new Set(size !== 'all' ? [size] : []);

            let feedbackText = '';
            let feedbackWarn = false;
            if (widthInput) {
                if (hasValidWidth) {
                    widthInput.removeAttribute('aria-invalid');
                    feedbackText = `${widthParsed.value} mm → ${detected.label}`;
                } else if (widthParsed.state === 'invalid' && validateWidth) {
                    widthInput.setAttribute('aria-invalid', 'true');
                    feedbackWarn = true;
                    feedbackText = 'Enter a phone width between 40 and 150 mm (e.g., 76).';
                } else {
                    widthInput.removeAttribute('aria-invalid');
                }
            }

            const widthValue = hasValidWidth ? widthParsed.value : null;
            const visibleCount = filterMountCards(cards, { category, size, widthValue, matchedRangeKeys });

            const hasActiveFilter = (category !== 'all') || (size !== 'all') || hasValidWidth;
            resetButtons.forEach((btn) => {
                if (!btn.closest('[data-mount-empty]')) {
                    btn.hidden = !hasActiveFilter;
                }
            });
            if (emptyState) emptyState.hidden = visibleCount > 0;

            const statusMessage = buildMountStatusMessage({
                visibleCount,
                totalCount: cards.length,
                itemNoun,
                category,
                categorySelect,
                size,
                widthValue,
            });

            const writeLiveRegions = () => {
                if (statusEl) statusEl.textContent = statusMessage;
                if (widthFeedback) {
                    if (feedbackWarn) {
                        widthFeedback.setAttribute('data-state', 'warn');
                    } else {
                        widthFeedback.removeAttribute('data-state');
                    }
                    widthFeedback.textContent = feedbackText;
                }
            };

            clearTimeout(liveTimer);
            if (announceNow) {
                writeLiveRegions();
            } else {
                liveTimer = setTimeout(writeLiveRegions, 250);
            }

            const cleanWidthStr = hasValidWidth ? String(widthParsed.value) : '';
            syncPreservedMountLinks(preservedLinks, size, cleanWidthStr);
            if (syncHistory) {
                syncMountFilterUrl(category, size, cleanWidthStr);
            }
        }

        // Hydrate initial filter state from URL query parameters
        const initialParams = new URLSearchParams(window.location.search);
        const paramCategory = initialParams.get('category');
        if (categorySelect && paramCategory && validCategories.has(paramCategory)) {
            categorySelect.value = paramCategory;
        }
        const paramWidth = initialParams.get('width');
        const paramSize = initialParams.get('size');
        if (widthInput && paramWidth && parsePhoneWidthMm(paramWidth).state === 'valid') {
            widthInput.value = paramWidth;
            setSelectedSize(null);
        } else if (paramSize && Object.prototype.hasOwnProperty.call(ANDROID_PHONE_SIZE_RANGES, paramSize)) {
            setSelectedSize(paramSize);
        }

        form.addEventListener('submit', (event) => {
            event.preventDefault();
            applyFilters({ announceNow: true, syncHistory: true, validateWidth: true });
        });

        sizeRadios.forEach((radio) => {
            const handleRadioSelect = () => {
                if (widthInput && widthInput.value.trim() !== '') {
                    widthInput.value = '';
                }
                radio.checked = true;
                applyFilters({ announceNow: true, syncHistory: true });
            };
            radio.addEventListener('change', handleRadioSelect);
            radio.addEventListener('click', () => {
                if (widthInput && widthInput.value.trim() !== '') {
                    handleRadioSelect();
                }
            });
        });

        categorySelect?.addEventListener('change', () => {
            applyFilters({ announceNow: true, syncHistory: true });
        });

        if (widthInput) {
            widthInput.addEventListener('input', () => {
                applyFilters({ announceNow: false, syncHistory: true, validateWidth: false });
            });
            widthInput.addEventListener('blur', () => {
                if (widthInput.value.trim() !== '') {
                    applyFilters({ announceNow: true, syncHistory: true, validateWidth: true });
                }
            });
        }

        if (widthClearBtn && widthInput) {
            widthClearBtn.addEventListener('click', () => {
                widthInput.value = '';
                if (!sizeRadios.some((radio) => radio.checked)) {
                    setSelectedSize('all');
                }
                applyFilters({ announceNow: true, syncHistory: true });
                widthInput.focus();
            });
        }

        resetButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const fromEmpty = Boolean(btn.closest('[data-mount-empty]'));
                if (categorySelect) categorySelect.value = 'all';
                setSelectedSize('all');
                if (widthInput) widthInput.value = '';
                applyFilters({ announceNow: true, syncHistory: true });
                if (fromEmpty || btn.hidden) {
                    sizeRadios[0]?.focus();
                }
            });
        });

        applyFilters({ announceNow: true, syncHistory: false });
    }

    // -------------------------------------------------------------------------
    // Native Dialog Modals, Light-Dismiss Fallback, Reveal & Shared Lightbox
    // -------------------------------------------------------------------------
    function setupModals() {
        const hasNativeInvoker = 'commandForElement' in HTMLButtonElement.prototype;

        // Single pass over command="show-modal" triggers: polyfill open or reset scroll position on native invoke
        document.querySelectorAll('button[command="show-modal"][commandfor]').forEach((trigger) => {
            trigger.addEventListener('click', () => {
                const targetId = trigger.getAttribute('commandfor');
                if (!targetId) return;
                if (!hasNativeInvoker) {
                    openModal(targetId);
                    return;
                }
                const dialog = document.getElementById(targetId);
                if (!dialog) return;
                dialog.removeAttribute('data-closing');
                requestAnimationFrame(() => {
                    dialog.scrollTop = 0;
                });
            });
        });

        if (!hasNativeInvoker) {
            document.querySelectorAll('button[command="close"][commandfor]').forEach((trigger) => {
                trigger.addEventListener('click', () => {
                    const targetId = trigger.getAttribute('commandfor');
                    if (targetId) closeModal(targetId);
                });
            });
        }

        document.querySelectorAll('[data-modal-target]').forEach((trigger) => {
            trigger.addEventListener('click', (event) => {
                event.preventDefault();
                const targetId = trigger.getAttribute('data-modal-target');
                if (targetId) openModal(targetId);
            });
        });

        const hasTopLayerExit = supportsTopLayerExit();
        document.querySelectorAll('dialog.modal').forEach((dialog) => {
            dialog.addEventListener('toggle', (event) => {
                if (event.newState === 'open' && !dialog.hasAttribute('data-closing')) {
                    dialog.scrollTop = 0;
                }
            });

            dialog.addEventListener('close', () => {
                dialog.removeAttribute('data-closing');
                dialog.returnValue = '';
            });

            if (!hasTopLayerExit) {
                dialog.addEventListener('cancel', (event) => {
                    event.preventDefault();
                    closeTopLayer(dialog);
                });

                dialog.querySelectorAll('form[method="dialog"]').forEach((form) => {
                    form.addEventListener('submit', (event) => {
                        event.preventDefault();
                        closeTopLayer(dialog);
                    });
                });
            }
        });
    }

    function setupPrintModels() {
        const dialog = document.getElementById('printModels');
        if (!dialog?.showModal) return;

        const title = dialog.querySelector('#printTitle');
        let loading;
        function showModels(event) {
            title.textContent = event.currentTarget.closest('[data-mount-card]').querySelector('h3').textContent;
            openModal(dialog.id);
            loading ??= import('./print-models.js')
                .then(({ setupViewer }) => setupViewer(dialog))
                .catch(() => {
                    dialog.querySelector('[role="status"]').textContent =
                        'Unable to load the models. Close and reopen the viewer to try again.';
                    loading = null;
                });
        }

        document.querySelectorAll('.print-models-trigger').forEach((trigger) => {
            trigger.hidden = false;
            trigger.addEventListener('click', showModels);
        });
    }

    function setupLightDismissFallback() {
        if ('closedBy' in HTMLDialogElement.prototype) return;

        const isOutsideDialog = (event, dialog) => {
            const rect = dialog.getBoundingClientRect();
            return (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
            );
        };

        document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', (event) => {
                pressedOutside = isOutsideDialog(event, dialog);
            });
            dialog.addEventListener('pointerup', (event) => {
                if (pressedOutside && isOutsideDialog(event, dialog)) {
                    closeTopLayer(dialog);
                }
                pressedOutside = false;
            });
        });
    }

    function setupRevealAnimations(reducedMotionQuery) {
        const revealElements = document.querySelectorAll('.reveal');
        if (!revealElements.length) return;

        if (reducedMotionQuery.matches || !('IntersectionObserver' in window)) {
            revealElements.forEach((element) => element.classList.add('revealed'));
            return;
        }

        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                    observer.unobserve(entry.target);
                }
            }
        }, { rootMargin: '60px' });
        revealElements.forEach((element) => observer.observe(element));
    }

    function setupLightbox() {
        const lightbox = document.getElementById('imageLightbox');
        const lightboxImage = document.getElementById('lightboxImage');
        const lightboxCaption = document.getElementById('lightboxCaption');
        if (!lightbox || !lightboxImage || typeof lightbox.showModal !== 'function') return;

        document.querySelectorAll('.carousel-zoom-btn, .workshop-preview').forEach((trigger) => {
            trigger.setAttribute('aria-haspopup', 'dialog');
            trigger.addEventListener('click', (event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                const img = trigger.querySelector('img');
                if (!img) return;
                event.preventDefault();

                const slide = trigger.closest('.carousel-slide');
                const heading = slide?.querySelector('.slide-caption h3, .slide-caption h4');
                const captionText = heading ? heading.textContent.trim() : img.alt;
                const webpSource = img.closest('picture')?.querySelector('source[type="image/webp"]');
                const webpCandidate = webpSource?.getAttribute('srcset')?.split(',')[0]?.trim().split(/\s+/)[0];

                lightboxImage.src = img.currentSrc || webpCandidate || img.src;
                lightboxImage.alt = img.alt || captionText;

                const width = img.naturalWidth || Number(img.getAttribute('width'));
                const height = img.naturalHeight || Number(img.getAttribute('height'));
                if (width && height) {
                    lightboxImage.width = width;
                    lightboxImage.height = height;
                } else {
                    lightboxImage.removeAttribute('width');
                    lightboxImage.removeAttribute('height');
                }
                if (lightboxCaption) {
                    lightboxCaption.textContent = captionText;
                }
                openModal('imageLightbox');
            });
        });
    }

    // -------------------------------------------------------------------------
    // Bootstrap
    // -------------------------------------------------------------------------
    document.addEventListener('DOMContentLoaded', () => {
        const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        setupNavigation();
        setupModals();
        setupPrintModels();
        setupLightDismissFallback();

        const track = document.getElementById('carouselTrack');
        if (track) setupCarousel(track, reducedMotionQuery);

        document.querySelectorAll('[data-mount-catalog]').forEach(setupMountFilters);
        setupRevealAnimations(reducedMotionQuery);
        setupLightbox();
    });
})();
