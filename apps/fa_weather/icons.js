'use strict';
/**
 * icons.js - weather symbols drawn with the kit's canvas (kit/runtime/canvas.js: circles, round rects, lines and
 * quads, the calls both the software canvas and the GPU recorder have), so they are sharp at any size and need no image files.
 *
 *   icons.draw(cv, code, isDay, cx, cy, size, opts)   WMO code (Open-Meteo weather_code) at centre cx, cy;
 *                                                      size = the symbol's width in px
 *   icons.kind(code, isDay) -> 'sun' | 'moon' | 'partly-day' | ... (what is drawn)
 *
 * Works on a Canvas and on a ScaledCanvas (the widget). opts.dim: draw it fainter (past hours).
 */
const { withAlpha } = require('./kit/canvas');

const C = {
    sun: '#ffc53d', sunRay: '#ffb000', moon: '#e9e4c8',
    cloud: '#d9e1ea', cloudDark: '#8f9bab', cloudStorm: '#6f7a89',
    rain: '#4da6ff', snow: '#ffffff', bolt: '#ffd84a', fog: '#b9c3cf', ice: '#9fe3ff',
};

function kind(code, isDay) {
    const d = isDay === 0 || isDay === false ? 'night' : 'day';
    if (code == null) return 'none';
    if (code === 0) return d === 'day' ? 'sun' : 'moon';
    if (code === 1 || code === 2) return 'partly-' + d;
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 55) return 'drizzle';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if (code >= 61 && code <= 65) return code === 65 ? 'rain-heavy' : 'rain';
    if (code >= 71 && code <= 77) return 'snow';
    if (code >= 80 && code <= 82) return 'showers-' + d;
    if (code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloud';
}

function a(c, o) { return o && o.dim ? withAlpha(c, 0.45) : c; }

function sun(cv, x, y, r, o) {
    for (let i = 0; i < 8; i++) {
        const ang = i * Math.PI / 4, c = Math.cos(ang), s = Math.sin(ang);
        cv.line(x + c * r * 1.35, y + s * r * 1.35, x + c * r * 1.75, y + s * r * 1.75, Math.max(1.5, r * 0.16), a(C.sunRay, o));
    }
    cv.circle(x, y, r, a(C.sun, o));
}

/** A crescent: the disc of radius r at x, y less the same disc moved right by 0.55 r and up a little. */
function moon(cv, x, y, r, o) {
    const d = r * 0.62, up = r * 0.18, steps = Math.max(12, Math.round(r));
    const edge = (yy) => {
        const h = r * r - yy * yy;
        if (h < 0) return null;
        const outerL = x - Math.sqrt(h), outerR = x + Math.sqrt(h);
        const yi = yy + up, hi = r * r - yi * yi;
        const innerL = hi >= 0 ? x + d - Math.sqrt(hi) : Infinity;
        const right = Math.min(outerR, innerL);
        return right > outerL ? [outerL, right] : null;
    };
    for (let i = 0; i < steps; i++) {
        const y0 = -r + (2 * r) * i / steps, y1 = -r + (2 * r) * (i + 1) / steps;
        const e0 = edge(y0 + 0.001), e1 = edge(y1 - 0.001);
        if (!e0 || !e1) continue;
        cv.quad([[e0[0], y + y0], [e0[1], y + y0], [e1[1], y + y1], [e1[0], y + y1]], a(C.moon, o));
    }
}

/** A cloud w wide, its flat bottom at y + h/2. */
function cloud(cv, x, y, w, col, o) {
    const h = w * 0.5, bottom = y + h / 2, r1 = w * 0.22, r2 = w * 0.3, r3 = w * 0.18;
    const c = a(col, o);
    cv.roundRect(x - w / 2, bottom - w * 0.26, w, w * 0.26, w * 0.13, c);
    cv.circle(x - w * 0.24, bottom - r1 * 0.95, r1, c);
    cv.circle(x + w * 0.04, bottom - r2 * 1.25, r2, c);
    cv.circle(x + w * 0.3, bottom - r3 * 1.05, r3, c);
}

function drops(cv, x, y, w, n, col, len, o) {
    const gap = w / (n + 1);
    for (let i = 1; i <= n; i++) {
        const px = x - w / 2 + gap * i, py = y + (i % 2) * len * 0.45;
        cv.line(px + len * 0.25, py, px - len * 0.25, py + len, Math.max(1.5, w * 0.045), a(col, o));
    }
}

function flakes(cv, x, y, w, n, o) {
    const gap = w / (n + 1), r = Math.max(1.5, w * 0.045);
    for (let i = 1; i <= n; i++) {
        const px = x - w / 2 + gap * i, py = y + (i % 2) * r * 3;
        cv.circle(px, py + r, r, a(C.snow, o));
    }
}

function bolt(cv, x, y, s, o) {
    const c = a(C.bolt, o);
    cv.quad([[x + s * 0.05, y], [x + s * 0.22, y], [x + s * 0.06, y + s * 0.34], [x - s * 0.12, y + s * 0.34]], c);
    cv.quad([[x - s * 0.02, y + s * 0.26], [x + s * 0.16, y + s * 0.26], [x - s * 0.1, y + s * 0.62], [x - s * 0.1, y + s * 0.62]], c);
}

function draw(cv, code, isDay, cx, cy, size, opts) {
    const o = opts || {}, s = size, k = kind(code, isDay);
    const cw = s * 0.82;                             // cloud width
    const cyCloud = cy - s * 0.06;                    // a cloud with something falling sits higher
    switch (k) {
        case 'sun': sun(cv, cx, cy, s * 0.26, o); break;
        case 'moon': moon(cv, cx, cy, s * 0.32, o); break;
        case 'partly-day': sun(cv, cx - s * 0.14, cy - s * 0.14, s * 0.2, o); cloud(cv, cx + s * 0.06, cy + s * 0.08, cw * 0.85, C.cloud, o); break;
        case 'partly-night': moon(cv, cx - s * 0.12, cy - s * 0.14, s * 0.24, o); cloud(cv, cx + s * 0.06, cy + s * 0.08, cw * 0.85, C.cloud, o); break;
        case 'cloud':
            cloud(cv, cx + s * 0.12, cy - s * 0.1, cw * 0.7, C.cloudDark, o);
            cloud(cv, cx - s * 0.04, cy + s * 0.04, cw, C.cloud, o);
            break;
        case 'fog':
            cloud(cv, cx, cy - s * 0.12, cw * 0.85, C.cloudDark, o);
            [0.14, 0.26, 0.38].forEach((f, i) => cv.roundRect(cx - s * (0.38 - i * 0.05), cy + s * f, s * (0.76 - i * 0.1), Math.max(2, s * 0.055), s * 0.03, a(C.fog, o)));
            break;
        case 'drizzle': cloud(cv, cx, cyCloud - s * 0.06, cw, C.cloud, o); drops(cv, cx, cy + s * 0.2, cw * 0.8, 3, C.rain, s * 0.12, o); break;
        case 'rain': cloud(cv, cx, cyCloud - s * 0.06, cw, C.cloud, o); drops(cv, cx, cy + s * 0.18, cw * 0.85, 3, C.rain, s * 0.2, o); break;
        case 'rain-heavy': cloud(cv, cx, cyCloud - s * 0.06, cw, C.cloudDark, o); drops(cv, cx, cy + s * 0.18, cw * 0.9, 5, C.rain, s * 0.22, o); break;
        case 'sleet':
            cloud(cv, cx, cyCloud - s * 0.06, cw, C.cloud, o);
            drops(cv, cx - s * 0.1, cy + s * 0.18, cw * 0.45, 2, C.ice, s * 0.18, o);
            flakes(cv, cx + s * 0.16, cy + s * 0.2, cw * 0.45, 2, o);
            break;
        case 'snow': cloud(cv, cx, cyCloud - s * 0.06, cw, C.cloud, o); flakes(cv, cx, cy + s * 0.2, cw * 0.85, 4, o); break;
        case 'showers-day': case 'showers-night':
            if (k === 'showers-day') sun(cv, cx - s * 0.16, cy - s * 0.2, s * 0.17, o); else moon(cv, cx - s * 0.16, cy - s * 0.2, s * 0.2, o);
            cloud(cv, cx + s * 0.05, cyCloud - s * 0.02, cw * 0.9, C.cloud, o);
            drops(cv, cx + s * 0.05, cy + s * 0.22, cw * 0.7, 3, C.rain, s * 0.17, o);
            break;
        case 'storm':
            cloud(cv, cx, cyCloud - s * 0.08, cw, C.cloudStorm, o);
            bolt(cv, cx - s * 0.02, cy + s * 0.08, s * 0.55, o);
            drops(cv, cx + s * 0.04, cy + s * 0.2, cw * 0.9, 2, C.rain, s * 0.16, o);
            break;
        default:
            cv.circle(cx, cy, s * 0.06, a(C.cloudDark, o));
    }
}

module.exports = { draw, kind, COLORS: C };
