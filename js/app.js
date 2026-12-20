// Native <dialog> Top-Layer Exit Feature Detection & Helpers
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
        if (dialog && dialog.open) {
            closeTopLayer(dialog);
        }
    });
}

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

function setupCarousel(track, reducedMotion) {
    const carousel = track.closest('.screenshot-carousel');
    const slides = Array.from(track.querySelectorAll('.carousel-slide'));
    if (!slides.length) return;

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
    carousel.querySelector('.carousel-dots').replaceChildren(...dots);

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
        if (slide) slides[index].querySelector('button').focus({ preventScroll: true });
        if (dotIndex !== -1) dots[index].focus({ preventScroll: true });
        goTo(index);
    });
}

document.addEventListener('DOMContentLoaded', function () {
    setupNavigation();
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dialogs = Array.from(document.querySelectorAll('dialog.modal'));

    // Fallback for browsers without native Invoker Commands (command / commandfor)
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
        document.querySelectorAll('button[command="show-modal"][commandfor]').forEach((trigger) => {
            trigger.addEventListener('click', () => {
                const targetId = trigger.getAttribute('commandfor');
                if (targetId) openModal(targetId);
            });
        });

        document.querySelectorAll('button[command="close"][commandfor]').forEach((trigger) => {
            trigger.addEventListener('click', () => {
                const targetId = trigger.getAttribute('commandfor');
                if (targetId) closeModal(targetId);
            });
        });
    }

    // Generic data-modal-target triggers
    document.querySelectorAll('[data-modal-target]').forEach((trigger) => {
        trigger.addEventListener('click', (event) => {
            event.preventDefault();
            const targetId = trigger.getAttribute('data-modal-target');
            if (targetId) openModal(targetId);
        });
    });

    // Ensure native command="show-modal" triggers also reset modal scroll position and closing state
    document.querySelectorAll('button[command="show-modal"][commandfor]').forEach((trigger) => {
        trigger.addEventListener('click', () => {
            const targetId = trigger.getAttribute('commandfor');
            const dialog = targetId ? document.getElementById(targetId) : null;
            if (!dialog) return;
            dialog.removeAttribute('data-closing');
            requestAnimationFrame(() => {
                dialog.scrollTop = 0;
            });
        });
    });

    // Reset returnValue on close and animate exits in browsers without overlay/discrete display transitions
    dialogs.forEach((dialog) => {
        dialog.addEventListener('toggle', (event) => {
            if (event.newState === 'open' && !dialog.hasAttribute('data-closing')) {
                dialog.scrollTop = 0;
            }
        });

        dialog.addEventListener('close', () => {
            dialog.removeAttribute('data-closing');
            dialog.returnValue = '';
        });

        if (!supportsTopLayerExit()) {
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

    // Fallback for browsers without native <dialog closedby="any"> light-dismiss support (e.g., Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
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

    const track = document.getElementById('carouselTrack');
    if (track) setupCarousel(track, reducedMotionQuery);

    const revealElements = document.querySelectorAll('.reveal');
    if (reducedMotionQuery.matches || !('IntersectionObserver' in window)) {
        revealElements.forEach((element) => element.classList.add('revealed'));
    } else {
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

    // Reuse one lightbox for the workshop preview and app screenshots.
    const lightbox = document.getElementById('imageLightbox');
    const lightboxImage = document.getElementById('lightboxImage');
    const lightboxCaption = document.getElementById('lightboxCaption');

    if (lightbox && lightboxImage && typeof lightbox.showModal === 'function') {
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
});
