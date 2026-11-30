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
    if (!dialog || !dialog.open) return;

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

document.addEventListener('DOMContentLoaded', function () {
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

    // Reset returnValue on close and animate exits in browsers without overlay/discrete display transitions
    dialogs.forEach((dialog) => {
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

    // Screenshot Carousel Logic
    const carouselWrapper = document.querySelector('.carousel-wrapper') || document.getElementById('carouselTrack')?.parentElement;
    const track = document.getElementById('carouselTrack');
    const dotsContainer = document.getElementById('carouselDots');
    const slides = track ? track.querySelectorAll('.carousel-slide') : [];
    const prevBtn = document.querySelector('.carousel-nav.prev');
    const nextBtn = document.querySelector('.carousel-nav.next');

    if (track && slides.length > 0) {
        // Create dot indicators atomically via replaceChildren() (no innerHTML parsing)
        if (dotsContainer) {
            const dotButtons = Array.from(slides, (slide, index) => {
                slide.setAttribute('role', 'group');
                slide.setAttribute('aria-roledescription', 'slide');
                slide.setAttribute('aria-label', `${index + 1} of ${slides.length}`);

                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = 'carousel-dot' + (index === 0 ? ' active' : '');
                dot.setAttribute('aria-label', `Go to slide ${index + 1}`);
                if (index === 0) dot.setAttribute('aria-current', 'true');
                dot.addEventListener('click', () => scrollToSlide(index));
                return dot;
            });
            dotsContainer.replaceChildren(...dotButtons);
        }

        const dots = dotsContainer ? dotsContainer.querySelectorAll('.carousel-dot') : [];

        // Find slide index closest to current viewport center
        function getClosestSlideIndex() {
            const trackCenter = track.scrollLeft + track.clientWidth / 2;
            let closestIndex = 0;
            let closestDistance = Infinity;

            slides.forEach((slide, index) => {
                const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
                const distance = Math.abs(trackCenter - slideCenter);
                if (distance < closestDistance) {
                    closestDistance = distance;
                    closestIndex = index;
                }
            });
            return closestIndex;
        }

        // Scroll to specific slide
        function scrollToSlide(index) {
            const boundedIndex = Math.max(0, Math.min(slides.length - 1, index));
            const slide = slides[boundedIndex];
            if (slide) {
                const trackRect = track.getBoundingClientRect();
                const slideRect = slide.getBoundingClientRect();
                const scrollPos = track.scrollLeft + slideRect.left - trackRect.left - (trackRect.width - slideRect.width) / 2;
                track.scrollTo({
                    left: scrollPos,
                    behavior: reducedMotionQuery.matches ? 'auto' : 'smooth',
                });
            }
        }

        // Update active dot on scroll with rAF throttle
        function updateActiveDot() {
            if (dots.length === 0) return;
            const closestIndex = getClosestSlideIndex();

            dots.forEach((dot, index) => {
                const isActive = index === closestIndex;
                dot.classList.toggle('active', isActive);
                if (isActive) {
                    dot.setAttribute('aria-current', 'true');
                } else {
                    dot.removeAttribute('aria-current');
                }
            });
        }

        let rafId = null;
        track.addEventListener('scroll', function () {
            if (rafId === null) {
                rafId = window.requestAnimationFrame(() => {
                    updateActiveDot();
                    rafId = null;
                });
            }
        }, { passive: true });

        // Arrow button navigation (index-based to handle variable-width landscape slides)
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                scrollToSlide(getClosestSlideIndex() - 1);
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                scrollToSlide(getClosestSlideIndex() + 1);
            });
        }

        // Keyboard navigation scoped to carousel focus / hover
        const isCarouselFocusedOrHovered = () => {
            if (!carouselWrapper && !track) return false;
            const active = document.activeElement;
            const hasFocus = (track && track.contains(active)) ||
                (carouselWrapper && carouselWrapper.contains(active)) ||
                (dotsContainer && dotsContainer.contains(active));
            const isHovered = (carouselWrapper && carouselWrapper.matches(':hover')) ||
                (track && track.matches(':hover'));
            return hasFocus || isHovered;
        };

        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft' && isCarouselFocusedOrHovered()) {
                e.preventDefault();
                scrollToSlide(getClosestSlideIndex() - 1);
            } else if (e.key === 'ArrowRight' && isCarouselFocusedOrHovered()) {
                e.preventDefault();
                scrollToSlide(getClosestSlideIndex() + 1);
            }
        });
    }

    // Scroll Reveal Animation (IntersectionObserver)
    const revealElements = document.querySelectorAll('.reveal');

    if (revealElements.length > 0) {
        const revealAllImmediately = () => {
            revealElements.forEach((el) => {
                el.classList.add('revealed');
                el.style.opacity = '1';
                el.style.transform = 'none';
            });
        };

        if (reducedMotionQuery.matches) {
            revealAllImmediately();
        } else {
            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('revealed');
                        observer.unobserve(entry.target);
                    }
                });
            }, {
                threshold: 0.15,
                rootMargin: '0px 0px -50px 0px'
            });

            revealElements.forEach((el) => observer.observe(el));

            reducedMotionQuery.addEventListener('change', (event) => {
                if (event.matches) {
                    observer.disconnect();
                    revealAllImmediately();
                }
            });
        }
    }

    // Native <dialog> Screenshot Lightbox (replaces external medium-zoom dependency)
    const lightbox = document.getElementById('imageLightbox');
    const lightboxImage = document.getElementById('lightboxImage');
    const lightboxCaption = document.getElementById('lightboxCaption');

    if (lightbox && lightboxImage && typeof lightbox.showModal === 'function') {
        document.querySelectorAll('.carousel-zoom-btn').forEach((trigger) => {
            trigger.addEventListener('click', () => {
                const img = trigger.querySelector('img');
                if (!img) return;
                const slide = trigger.closest('.carousel-slide');
                const heading = slide?.querySelector('.slide-caption h3, .slide-caption h4');
                const captionText = heading ? heading.textContent.trim() : img.alt;

                lightboxImage.src = img.currentSrc || img.src;
                lightboxImage.alt = img.alt || captionText;
                if (img.naturalWidth && img.naturalHeight) {
                    lightboxImage.width = img.naturalWidth;
                    lightboxImage.height = img.naturalHeight;
                }
                if (lightboxCaption) {
                    lightboxCaption.textContent = captionText;
                }
                openModal('imageLightbox');
            });
        });
    }
});
