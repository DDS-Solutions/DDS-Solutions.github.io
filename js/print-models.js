// Offsets follow the A02 export axes (X across the pane, Y into the room, Z up).
// Separate the seal, frame, hood and cradle in depth, then fan out the hardware.
const offsets = {
    GlassSeal: [0, -176, 0], Frame: [0, -114, 0], Hood: [0, -24, 0],
    Carrier: [0, 72, 0], Mask: [0, 142, 26], Gate: [0, 194, 26],
    Pivot_L: [-80, -35, 0], Pivot_R: [80, -35, 0],
    Back_L: [-8, 119, 10], Back_R: [8, 119, 10],
    Riser_L: [-18, 112, -20], Riser_R: [18, 112, -20],
    RiserBolt_L: [-18, 48, -50], RiserBolt_R: [18, 48, -50],
    Pad_L: [-25, 136, 12], Pad_R: [35, 136, 12],
    Lock_89: [65, 28, -14], Lock_115: [65, 28, -22],
    Back_T: [0, 126, 25], Back_B: [0, 126, 3],
    Pad_T: [0, 172, 45], Pad_B: [0, 172, -10],
    Lock_L: [-14, 48, -78], Lock_R: [14, 48, -78],
};

const defaultTilt = 30;

function makeParts(model, angle) {
    const landscape = 'Pad_T' in model;
    // A02 is exported at 30°. Its X-axis hinge passes through Y=32 mm, Z=0.
    const radians = (angle - defaultTilt) * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    return Object.entries(model).map(([name, mesh]) => {
        let offset = offsets[name];
        if (name === 'Jaw') offset = landscape ? [0, 100, -42] : [65, 82, 0];
        const color = /^(Pivot|Lock|Riser|Gate)/.test(name) ? [23, 201, 235]
            : /^(Carrier|Jaw)/.test(name) ? [112, 181, 235]
            : name === 'Frame' ? [155, 199, 228]
            : name === 'Hood' ? [62, 99, 135] : [68, 144, 181];
        const vertices = Float32Array.from(mesh.vertices, value => value / 10);
        if (angle !== defaultTilt && !['Frame', 'GlassSeal', 'Hood'].includes(name)) {
            for (let i = 0; i < vertices.length; i += 3) {
                const y = vertices[i + 1] - 32;
                const z = vertices[i + 2];
                vertices[i + 1] = 32 + y * cos - z * sin;
                vertices[i + 2] = y * sin + z * cos;
            }
        }
        return {
            offset, color,
            vertices,
            projected: new Float32Array(mesh.vertices.length),
            indices: new Uint16Array(mesh.indices),
        };
    });
}

// Orthographic projection with a shared fit for all the parts in a window.
// Fit the actual outline so even the outermost screws stay in view during orbit.
function project(parts, yaw, pitch, spread, width, height, zoom) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const up = Math.cos(pitch), tilt = Math.sin(pitch);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { vertices, projected, offset } of parts) {
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i] + spread * offset[0];
            const y = vertices[i + 1] + spread * offset[1];
            const z = vertices[i + 2] + spread * offset[2];
            const depth = s * x - c * y;
            const sx = c * x + s * y;
            const sy = tilt * depth - up * z;
            projected[i] = sx;
            projected[i + 1] = sy;
            projected[i + 2] = up * depth + tilt * z;
            left = Math.min(left, sx);
            right = Math.max(right, sx);
            top = Math.min(top, sy);
            bottom = Math.max(bottom, sy);
        }
    }

    const scale = zoom * 0.9 * Math.min(width / (right - left), height / (bottom - top));
    const dx = (width - (left + right) * scale) / 2;
    const dy = (height - (top + bottom) * scale) / 2;
    for (const { projected } of parts) {
        for (let i = 0; i < projected.length; i += 3) {
            projected[i] = projected[i] * scale + dx;
            projected[i + 1] = projected[i + 1] * scale + dy;
            projected[i + 2] *= scale;
        }
    }
}

// Draw the reduced meshes into one depth buffer per canvas. This also works
// in browsers without GPU acceleration or a WebGL context.
function triangle(frame, points, a, b, c, color) {
    const ax = points[a], ay = points[a + 1], az = points[a + 2];
    const bx = points[b], by = points[b + 1], bz = points[b + 2];
    const cx = points[c], cy = points[c + 1], cz = points[c + 2];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area >= -0.001) return; // Back-facing or degenerate.
    const { width, height, pixels, depth } = frame;
    const start = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const end = Math.min(height, Math.ceil(Math.max(ay, by, cy)));
    if (end <= start) return;

    // Depth gradients give both the face normal and the depth step per pixel.
    const zx = ((bz - az) * (cy - ay) - (cz - az) * (by - ay)) / area;
    const zy = ((cz - az) * (bx - ax) - (bz - az) * (cx - ax)) / area;
    const nz = 1 / Math.sqrt(1 + zx * zx + zy * zy);
    const light = Math.max(0, (0.5 * zx + 0.75 * zy + 0.43) * nz);
    const brightness = 0.48 + 0.69 * light;
    const gloss = 42 * (1 - nz) ** 3 + 55 * Math.max(0, (0.28 * zx + 0.43 * zy + 0.858) * nz) ** 26;
    const r = Math.min(255, color[0] * brightness + gloss);
    const g = Math.min(255, color[1] * brightness + gloss);
    const blue = Math.min(255, color[2] * brightness + gloss);
    const rgba = 0xff000000 | (blue << 16) | (g << 8) | r;

    // Intersect each row with the two edges that cross it.
    for (let y = start; y < end; y++) {
        const ab = (ay <= y) !== (by <= y);
        const bc = (by <= y) !== (cy <= y);
        const caX = ax + (y - ay) * (cx - ax) / (cy - ay);
        const x0 = ab ? ax + (y - ay) * (bx - ax) / (by - ay) : caX;
        const x1 = bc ? bx + (y - by) * (cx - bx) / (cy - by) : caX;
        const left = Math.max(0, Math.ceil(Math.min(x0, x1)));
        const right = Math.min(width, Math.ceil(Math.max(x0, x1)));
        let z = az + (left - ax) * zx + (y - ay) * zy;
        for (let x = left, i = y * width + left; x < right; x++, i++, z += zx) {
            if (z > depth[i]) {
                depth[i] = z;
                pixels[i] = rgba;
            }
        }
    }
}

function createRenderer(canvas) {
    const context = canvas.getContext('2d');
    let frame;
    return (parts, yaw, pitch, spread, zoom) => {
        const ratio = Math.min(2, 780 / Math.max(canvas.clientWidth, canvas.clientHeight));
        const width = Math.round(canvas.clientWidth * ratio);
        const height = Math.round(canvas.clientHeight * ratio);
        if (!width || !height) return;
        if (frame?.width !== width || frame.height !== height) {
            canvas.width = width;
            canvas.height = height;
            const image = context.createImageData(width, height);
            frame = { width, height, image, pixels: new Uint32Array(image.data.buffer),
                depth: new Float32Array(width * height) };
        }
        frame.depth.fill(-Infinity);
        frame.pixels.fill(0);
        project(parts, yaw, pitch, spread, width, height, zoom);
        for (const { indices, projected, color } of parts) {
            for (let i = 0; i < indices.length; i += 3) {
                triangle(frame, projected, indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3, color);
            }
        }
        // Give overlapping parts a fine contact shadow along depth breaks.
        const { depth, pixels } = frame;
        for (let i = width + 1; i < pixels.length; i++) {
            if (pixels[i] && Math.max(depth[i - 1], depth[i - width]) > depth[i] + 4) {
                pixels[i] = 0xff000000 | ((pixels[i] & 0xfefefe) >>> 1);
            }
        }
        context.putImageData(frame.image, 0, 0);
    };
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const icons = {
    pause: 'M8 5v14M16 5v14',
    play: 'M6 4v16l13-8z',
    reset: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
    layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    check: 'M4 12l5 5L20 6',
    minus: 'M5 12h14',
    plus: 'M5 12h14M12 5v14',
};

function icon(name) {
    return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2">
        <path d="${icons[name]}"/></svg>`;
}

function createView(orientation, model, hoods) {
    const view = document.createElement('section');
    view.className = 'print-view';
    view.setAttribute('aria-labelledby', orientation);
    view.innerHTML = `
        <div class="print-toolbar">
            <h3 id="${orientation}">${orientation}</h3>
            <button type="button" data-orbit></button>
            <button type="button" data-reset title="Reset view" aria-label="Reset view">${icon('reset')}</button>
        </div>
        <fieldset class="print-tilt">
            <legend><span class="visually-hidden">${orientation} downward </span>Tilt</legend>
            <div class="print-angles">
                ${[0, 10, 20, 30].map(angle => `
                    <label class="size-choice-option">
                        <input type="radio" name="${orientation}-tilt" value="${angle}" ${angle === defaultTilt ? 'checked' : ''}>
                        ${angle}°
                    </label>`).join('')}
            </div>
        </fieldset>
        <canvas tabindex="0" aria-label="${orientation} mount in 3D" aria-describedby="orbitHelp"></canvas>
        <div class="print-controls">
            <button type="button" data-out title="Zoom out" aria-label="Zoom out">${icon('minus')}</button>
            <button type="button" data-explode aria-pressed="false">${icon('layers')} Exploded view</button>
            <button type="button" data-in title="Zoom in" aria-label="Zoom in">${icon('plus')}</button>
        </div>`;

    const canvas = view.querySelector('canvas');
    const render = createRenderer(canvas);
    let parts = makeParts(model, defaultTilt);
    const orbit = view.querySelector('[data-orbit]');
    const explode = view.querySelector('[data-explode]');
    const zoomIn = view.querySelector('[data-in]');
    const zoomOut = view.querySelector('[data-out]');
    const initialYaw = -2.4;
    let yaw = initialYaw, pitch = 0.31, zoom = 1;
    let spread = 0, target = 0, rotating, visible = false;
    let previousTime = 0, request = 0;

    function schedule() {
        if (visible && !request) request = requestAnimationFrame(draw);
    }

    function draw(now) {
        request = 0;
        if (!visible) return;
        // Limit steady auto-orbit to about 30 fps. Direct input and the
        // assembly animation can use the full display refresh rate.
        if (rotating && spread === target && now - previousTime < 32) {
            schedule();
            return;
        }
        const dt = Math.min(0.06, (now - previousTime) / 1000);
        previousTime = now;
        if (rotating) yaw += dt * 0.21;
        const step = reducedMotion.matches ? 1 : dt / 0.9;
        spread += Math.sign(target - spread) * Math.min(step, Math.abs(target - spread));
        render(parts, yaw, pitch, spread * spread * (3 - 2 * spread), zoom);
        if (rotating || spread !== target) schedule();
    }

    function setOrbit(enabled) {
        rotating = enabled;
        orbit.title = enabled ? 'Pause orbit' : 'Start orbit';
        orbit.setAttribute('aria-label', orbit.title);
        orbit.innerHTML = icon(enabled ? 'pause' : 'play');
        schedule();
    }

    function rotate(dx, dy) {
        if (rotating) setOrbit(false);
        yaw -= dx;
        pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + dy));
        schedule();
    }

    function setZoom(value) {
        zoom = Math.max(0.6, Math.min(2.5, value));
        zoomIn.disabled = zoom === 2.5;
        zoomOut.disabled = zoom === 0.6;
        schedule();
    }

    function setExploded(enabled) {
        target = Number(enabled);
        explode.setAttribute('aria-pressed', String(enabled));
        explode.querySelector('path').setAttribute('d', enabled ? icons.check : icons.layers);
        setZoom(1);
    }

    view.querySelector('.print-tilt').addEventListener('change', event => {
        const angle = Number(event.target.value);
        const Hood = angle === defaultTilt ? model.Hood : hoods[angle];
        parts = makeParts({ ...model, Hood }, angle);
        schedule();
    });
    orbit.addEventListener('click', () => setOrbit(!rotating));
    explode.addEventListener('click', () => setExploded(!target));
    zoomIn.addEventListener('click', () => setZoom(zoom * 1.2));
    zoomOut.addEventListener('click', () => setZoom(zoom / 1.2));
    view.querySelector('[data-reset]').addEventListener('click', () => {
        yaw = initialYaw;
        pitch = 0.31;
        setOrbit(false);
        setExploded(false);
    });

    let drag;
    canvas.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        drag = event;
        setOrbit(false);
    });
    canvas.addEventListener('pointermove', event => {
        if (drag?.pointerId !== event.pointerId) return;
        rotate((event.clientX - drag.clientX) * 0.012, (event.clientY - drag.clientY) * 0.012);
        drag = event;
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    canvas.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        switch (event.key) {
            case 'ArrowLeft': rotate(-0.18, 0); break;
            case 'ArrowRight': rotate(0.18, 0); break;
            case 'ArrowUp': rotate(0, -0.18); break;
            case 'ArrowDown': rotate(0, 0.18); break;
            case '+': case '=': setZoom(zoom * 1.2); break;
            case '-': setZoom(zoom / 1.2); break;
            default: return;
        }
        event.preventDefault();
    });

    setOrbit(!reducedMotion.matches);
    reducedMotion.addEventListener('change', () => setOrbit(false));
    new ResizeObserver(schedule).observe(canvas);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        schedule();
    }).observe(canvas);
    return view;
}

export async function setupViewer(dialog) {
    const views = dialog.querySelector('.print-views');
    views.querySelector('[role="status"]').textContent = 'Loading print models…';
    const [portrait, landscape, hoods] = await Promise.all(['portrait', 'landscape', 'hoods'].map(async asset => {
        const response = await fetch(`images/models/shroud-${asset}.json`);
        if (!response.ok) throw new Error('Model unavailable');
        return response.json();
    }));
    views.replaceChildren(
        createView('Portrait', portrait, hoods.portrait),
        createView('Landscape', landscape, hoods.landscape),
    );
}
