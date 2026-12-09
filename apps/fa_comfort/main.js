'use strict';
/**
 * Confort / Comfort - the front seats from the iDrive screen: move them with large buttons (hold to move),
 * three memories per seat, seat heating, and automatic seat heating when it is cold outside.
 *
 *   Șofer / Driver        the driver's seat: fore/aft, height, backrest, tilt, headrest; M1-M3; heating 0-3
 *   Pasager / Passenger   the same for the passenger's seat
 *   Setări / Settings     language, automatic heating (per seat, below which outside temperature, level,
 *                         minutes), the passenger's seat while driving, motor speed, axes turned round, theme
 *
 * The work is in comfort.js (which runs from the car's start, screen or not: automatic heating) and seats.js
 * (the seat modules). Inspired by IterioDev's Seats and NamelsMissing's Heating Comfort; see seats.js.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { withAlpha } = require('./kit/canvas');
const { Comfort, SIDES } = require('./comfort');
const { FakeDiag } = require('./sample');
const T = require('./texts');

const W = 1600, H = 520, TOP = 56;
const L = { literal: true }, LB = { literal: true, font: 'bold' };
const at = (o, x) => Object.assign({}, o, x);
const AXIS_UI = [
    ['SLV', 'Fore / aft', 'BACK', 'FORWARD'],
    ['SHV', 'Height', 'DOWN', 'UP'],
    ['LNV', 'Backrest', 'BACK', 'FORWARD'],
    ['SNV', 'Tilt', 'DOWN', 'UP'],
    ['KHV', 'Headrest', 'DOWN', 'UP'],
];

/**
 * A large button, drawn whether or not the kit runs the screen (G.button leaves it to the HMI's bar then: these
 * show the seat's state too). run.hold: a press-and-hold target (display.js).
 */
function button(cv, t, x, y, w, h, label, run, o) {
    o = o || {};
    const S = t.sel || t.accent, c = o.color || S;
    cv.roundRect(x, y, w, h, 18, o.primary ? withAlpha(c, 0.85) : withAlpha('#ffffff', 0.07));
    if (!o.primary) cv.strokeRoundRect(x, y, w, h, 18, 2, withAlpha(o.color || '#ffffff', o.color ? 0.75 : 0.3));
    const size = o.size || Math.min(h * 0.38, 36);
    cv.text(String(label).toUpperCase(), x + w / 2, y + h / 2 + size * 0.36, size, o.primary ? '#ffffff' : o.dim ? t.dim : o.color || t.text,
        { align: 'center', font: 'bold', spacing: 1.5, literal: true });
    if (run && cv.target) cv.target(x, y, w, h, run, o.key || label, 18);
}

const isDemo = (signals) => !(signals && signals.hasNative && signals.hasNative());

mgu.run({
    async background(bg) {
        const demo = isDemo(bg.signals);
        const c = new Comfort({ signals: bg.signals, log: bg.log, settings: bg.settings, dataDir: bg.dataDir, demo, diag: demo ? new FakeDiag() : null });
        await c.init();
        return c;
    },

    async start(ctx) {
        const { ui, settings, log } = ctx;
        const lang = () => (settings.get('language') === 'en' ? 'en' : 'ro');
        const tr = (s) => T.tr(lang(), s);
        const demo = isDemo(ctx.signals);
        const c = ctx.background || await new Comfort({ signals: ctx.signals, log, settings, dataDir: ctx.dataDir, demo, diag: demo ? new FakeDiag() : null }).init();
        const st = { page: 0, arm: 0, note: null, noteAt: 0 };
        const side = () => SIDES[st.page] || 'driver';
        const note = (s) => { st.note = s; st.noteAt = Date.now(); };

        /* ---------- the move buttons: hold (touch), nudge (controller) ---------- */
        const holders = {};
        function holder(sd, axis, dir) {
            const k = sd + axis + dir;
            if (holders[k]) return holders[k];
            const f = () => { c.nudge(sd, axis, dir); };           // the controller's press
            f.hold = true;
            f.down = () => { st.arm = 0; c.press(sd, axis, dir); redraw(); };
            f.up = () => { c.release(); redraw(); };
            return (holders[k] = f);
        }

        /* ---------- drawing ---------- */
        function drawSeat(cv, t, sd) {
            const seat = c.seats[sd];
            const a = c.allowed(sd);
            const err = seat && seat.error && Date.now() - seat.errorAt < 8000 ? T.why(lang(), seat.error) : null;
            const hint = err || (!a.ok ? tr(a.why) : tr('Hold to move'));
            G.panel(cv, t, 24, TOP, 984, 456, tr(sd === 'driver' ? "Driver's seat" : "Passenger's seat"), true);
            cv.text(hint, 992, TOP + 30, 18, err || !a.ok ? t.warn : t.dim, at(L, { align: 'right' }));
            if (!seat || seat.found !== true) {
                cv.text(seat && seat.found === false ? tr('The seat module does not answer') : tr('Looking for the seat...'), 516, 290, 30, t.dim, at(LB, { align: 'center' }));
                return;
            }
            const mv = seat.moving;
            AXIS_UI.forEach((ax, i) => {
                const x = 40 + (i % 2) * 484, y = 108 + Math.floor(i / 2) * 134;
                const has = !!seat.motors[ax[0]];
                const p = seat.pos[ax[0]];
                cv.text(tr(ax[1]), x + 4, y + 20, 22, has ? t.text : t.dim, LB);
                if (p !== undefined) cv.text(String(p), x + 452, y + 20, 16, t.dim, at(L, { align: 'right' }));
                if (!has) { cv.text('-', x + 226, y + 84, 30, t.dim, at(L, { align: 'center' })); return; }
                [[-1, ax[2]], [1, ax[3]]].forEach(([dir, word], k) => {
                    const on = mv && mv.axis === ax[0] && (c._dir(ax[0], dir) === mv.dir);
                    button(cv, t, x + k * 242, y + 32, 226, 90, tr(word), holder(sd, ax[0], dir), { primary: on, key: sd + ax[0] + dir, color: a.ok ? undefined : t.dim });
                });
            });
            // STOP: the sixth place
            button(cv, t, 524, 408, 468, 90, tr('STOP'), () => { c.stopSeat(sd); st.arm = 0; return render(); }, { primary: !!(mv || seat.recalling), color: t.crit, key: 'stop' + sd });
        }

        function drawMemory(cv, t, sd) {
            const seat = c.seats[sd];
            const armed = st.arm && Date.now() - st.arm < 8000;
            G.panel(cv, t, 1024, TOP, 552, 212, tr('Memory'), true);
            const s = c.status[sd];
            let line = armed ? tr('Tap M1, M2 or M3 to save') : st.note && Date.now() - st.noteAt < 6000 ? st.note
                : s && s.recall ? tr('Moving to') + ' M' + s.recall : s && s.recalled && Date.now() - s.at < 8000 ? tr('Reached') + ' M' + s.recalled : '';
            cv.text(line, 1560, TOP + 30, 18, armed ? t.warn : t.dim, at(L, { align: 'right' }));
            const ok = seat && seat.found === true;
            [1, 2, 3].forEach((n, i) => {
                const m = c.memory(sd, n), busy = s && s.recall === n;
                button(cv, t, 1040 + i * 178, 104, 162, 92, 'M' + n, ok ? () => memPress(sd, n) : null,
                    { primary: busy || armed, color: armed ? t.warn : m ? undefined : t.dim, key: 'm' + sd + n });
            });
            button(cv, t, 1040, 206, 518, 52, tr('SAVE'), ok ? () => { st.arm = armed ? 0 : Date.now(); return render(); } : null,
                { primary: armed, color: t.warn, key: 'save' + sd });
        }
        async function memPress(sd, n) {
            if (st.arm && Date.now() - st.arm < 8000) {
                st.arm = 0;
                note((await c.saveMemory(sd, n)) ? tr('Saved') + ' M' + n : 'M' + n + ': -');
                return render();
            }
            if (!c.memory(sd, n)) { note('M' + n + ': ' + tr('empty')); return render(); }
            const r = c.recall(sd, n);
            render().catch(() => {});
            const ok = await r;
            if (!ok && !c.seats[sd].error) note(tr('Not reached') + ' M' + n);
            return render();
        }

        function drawHeat(cv, t, sd) {
            const seat = c.seats[sd];
            G.panel(cv, t, 1024, 280, 552, 232, tr('Seat heating'), true);
            if (!seat || seat.found !== true) return;
            if (seat.heatType === 0) { cv.text(tr('no heating'), 1300, 400, 26, t.dim, at(LB, { align: 'center' })); return; }
            const h = seat.heat || {}, hold = c.hold[sd];
            if (c.outside !== null) cv.text(tr('Outside') + ' ' + Math.round(c.outside) + ' °C', 1560, 310, 18, t.dim, at(L, { align: 'right' }));
            [0, 1, 2, 3].forEach((lv, i) => {
                const on = h.level === lv;
                button(cv, t, 1040 + i * 130, 328, 120, 96, lv ? String(lv) : tr('OFF'), () => c.setHeat(sd, lv).then(render),
                    { primary: on, color: lv ? t.warn : undefined, key: 'h' + sd + lv, size: lv ? 36 : 26 });
            });
            const temps = [h.cushion != null ? tr('Cushion') + ' ' + h.cushion + ' °C' : null, h.backrest != null ? tr('Backrest ') + h.backrest + ' °C' : null].filter(Boolean).join('  ·  ');
            cv.text(temps || '-', 1040, 458, 20, t.text, L);
            const st2 = hold ? (hold.auto ? tr('auto') + (hold.until ? ', ' + Math.max(0, Math.ceil((hold.until - Date.now()) / 60000)) + ' ' + tr('min left') : '') : tr('held by the app')) : '';
            cv.text(st2, 1040, 490, 18, t.dim, L);
        }

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            const sd = side();
            drawSeat(cv, t, sd);
            drawMemory(cv, t, sd);
            drawHeat(cv, t, sd);
            const sp = c.speed;
            const badges = [demo ? { text: 'DEMO', color: 'warn' } : null, sp !== null && sp >= 3 ? { text: Math.round(sp) + ' km/h', color: 'dim' } : null];
            G.frame(cv, t, [tr('Driver'), tr('Passenger')], st.page, badges);
            await ui.image('MAIN_GFX', cv);
        }
        let pending = null;
        function redraw() {
            if (pending || !(ui.isVisible && ui.isVisible('MAIN'))) return;
            pending = setTimeout(() => { pending = null; render().catch((e) => log.error('render', e)); }, 120);
        }
        c.on('change', redraw);
        ctx.loop('MAIN', 1, () => render(), { maxFps: 8 });

        /* ---------- the HMI's own buttons (when the kit does not run the screen) ---------- */
        function labels() {
            ui.text('BTN_PAGE', tr('Next tab'));
            [1, 2, 3].forEach((n) => ui.text('BTN_M' + n, 'M' + n));
            ui.text('BTN_HEAT', tr('Heat'));
            ui.text('BTN_STOP', tr('Stop seat'));
            ui.text('BTN_SETTINGS', tr('Settings'));
        }
        ui.onClick('BTN_PAGE', () => { st.page = (st.page + 1) % 2; st.arm = 0; return render(); });
        [1, 2, 3].forEach((n) => ui.onClick('BTN_M' + n, () => memPress(side(), n)));
        ui.onClick('BTN_HEAT', () => { const l = c.heatLevel(side()); return c.setHeat(side(), ((l || 0) + 1) % 4).then(render); });
        ui.onClick('BTN_STOP', () => { c.stopSeat(side()); return render(); });
        ctx.onTab((i) => { c.release(); st.page = i; st.arm = 0; return render(); });
        if (ctx.onLayout) ctx.onLayout(redraw);
        // the screen goes away: nothing keeps moving
        if (ui.onVisible) ui.onVisible((name, v) => { if (!v) c.release(); });
        settings.onChange((key) => { if (key === 'language') labels(); redraw(); });
        labels();
        await render();
        log.info('Comfort ready' + (demo ? ' (demo)' : ''));
    },
});
