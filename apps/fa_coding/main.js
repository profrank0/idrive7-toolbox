'use strict';
/**
 * Coding (citire) / Coding (read only) - what every control unit of the car runs and how it is coded, read
 * through the head unit's own diagnostic link (no OBD adapter), kept as dated backups, compared between backups.
 *
 *   Units     every unit that answered: address, name, SGBD index, its CAFD (coding data version) and how many
 *             coding blocks were read; tap one for its details
 *   Unit      its software parts (SVK: HWEL, BTLD, SWFL, CAFD ...) and its coding blocks as hex
 *   Backups   the saved backups, and what changed between the last two (a part's version, a block's bytes)
 *
 * READ ONLY. It writes nothing to any unit: uds.js lets only UDS 0x22 (read) through. Scans run parked only
 * (speed under 3 km/h), and stop when the car moves.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { withAlpha } = require('./kit/canvas');
const { Diag } = require('./kit/diag');
const U = require('./uds');
const T = require('./texts');
const sample = require('./sample');

const W = 1600, H = 520, TOP = 44;
const L = { literal: true }, LB = { literal: true, font: 'bold' }, LM = { literal: true, font: 'label' };
const at = (o, x) => Object.assign({}, o, x);
const PAGES = ['Units', 'Unit', 'Backups'];
const ROW_H = 54;

function fit(cv, s, maxW, size, opts) {
    s = String(s || '');
    if (cv.textWidth(s, size, opts) <= maxW) return s;
    while (s.length > 1 && cv.textWidth(s + '…', size, opts) > maxW) s = s.slice(0, -1);
    return s + '…';
}

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const lang = () => (settings.get('language') === 'en' ? 'en' : 'ro');
        const tr = (s) => T.tr(lang(), s);
        const onCar = !!(ctx.signals && ctx.signals.hasNative && ctx.signals.hasNative());
        const demo = !onCar;
        const DIR = path.join(ctx.dataDir || '.', 'backups');
        try { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR); } catch (e) { log.warn('backups folder: ' + e); }

        /* ---------- backups on disk ---------- */
        const list = () => { try { return fs.readdirSync(DIR).filter((f) => /^backup-\d+\.json$/.test(f)).sort().reverse(); } catch (e) { return []; } };
        const load = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { return null; } };
        function save(bk) {
            const f = 'backup-' + bk.at + '.json';
            try { fs.writeFileSync(path.join(DIR, f + '.tmp'), JSON.stringify(bk)); fs.renameSync(path.join(DIR, f + '.tmp'), path.join(DIR, f)); } catch (e) { log.warn('save backup: ' + e); }
            // keep the newest 30
            list().slice(30).forEach((x) => { try { fs.unlinkSync(path.join(DIR, x)); } catch (e) { /* ignore */ } });
            return f;
        }
        /** the coding identifiers found per unit in the newest backup that has them: read again without looking */
        function known() {
            for (const f of list()) {
                const b = load(f);
                if (b && b.withCoding && b.complete) {
                    const k = {};
                    b.units.forEach((u) => { if (u.coding && Object.keys(u.coding).length) k[u.addr] = Object.keys(u.coding); });
                    return k;
                }
            }
            return {};
        }

        const st = { bk: null, prev: null, busy: false, stop: false, progress: null, error: null, sel: 0, top: 0, page: 0, blockTop: 0 };
        function reload() {
            if (demo) { const d = sample.backups(); st.bk = d[0]; st.prev = d[1]; return; }
            const fs2 = list();
            st.bk = fs2[0] ? load(fs2[0]) : null;
            st.prev = fs2[1] ? load(fs2[1]) : null;
        }
        reload();

        /* ---------- parked: speed from the car (no reading while driving) ---------- */
        let speed = null;
        if (onCar) {
            ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
                statusCarSpeed2: (v) => { const r = v && v.speedVehicleCentreOfGravity; speed = typeof r === 'number' && r !== 65535 ? r * 0.015625 : null; },
            }, log).catch(() => {});
        }
        const parked = () => demo || speed === null || speed < 3;

        /* ---------- the scan ---------- */
        let diag = null;
        async function scan(withCoding) {
            if (st.busy) { st.stop = true; return render(); }
            if (!parked()) { st.error = tr('Park the car to read'); return render(); }
            st.busy = true; st.stop = false; st.error = null; st.progress = { phase: 'units', done: 0, total: 0 };
            render().catch(() => {});
            try {
                if (demo) {
                    for (let i = 0; i <= 20 && !st.stop; i++) { st.progress = { phase: withCoding ? 'coding' : 'svk', done: i, total: 20, unit: 0x40 }; redraw(); await new Promise((r) => setTimeout(r, 60)); }
                    st.bk = sample.backups()[0];
                } else {
                    if (!diag) { diag = await new Diag(ctx.signals, log).init(); diag.quiet = true; diag.busyLog = false; }
                    if (diag.error) throw new Error(diag.error);
                    const sc = new U.Scanner(new U.ReadOnly(diag), log, {
                        known: withCoding ? known() : null,
                        stop: () => st.stop || !parked(),
                        onProgress: (p) => { st.progress = p; redraw(); },
                    });
                    const bk = await sc.all(withCoding);
                    bk.vin = null;
                    log.info('scan: ' + bk.units.length + ' units, ' + Math.round(bk.ms / 1000) + ' s' + (bk.complete ? '' : ' (stopped)'));
                    if (bk.units.length) { save(bk); reload(); }
                    if (!bk.complete) st.error = !parked() ? tr('Stopped: the car moved') : tr('Stopped');
                    if (!bk.units.length) st.error = tr('No unit answered');
                }
            } catch (e) {
                st.error = e.message || String(e);
                log.warn('scan: ' + st.error);
            }
            st.busy = false; st.progress = null;
            return render();
        }

        /* ---------- pages ---------- */
        const units = () => (st.bk && st.bk.units) || [];
        const cafd = (u) => (u.parts || []).filter((p) => p.cls === 'CAFD');

        function drawProgress(cv, t) {
            const p = st.progress || {};
            const what = p.phase === 'units' ? tr('Looking for units') + (p.done ? ' (' + p.done + ')' : '')
                : p.phase === 'svk' ? tr('Reading versions') + ' ' + (p.done + 1) + '/' + p.total
                    : tr('Reading coding') + (p.units ? ' ' + (p.unitIndex + 1) + '/' + p.units : '') + (p.found ? ' · ' + p.found + ' ' + tr('blocks') : '');
            G.panel(cv, t, 24, TOP, 1552, 468, tr('Reading...'), true);
            cv.text(what, 800, 230, 36, t.text, at(LB, { align: 'center' }));
            if (p.unit != null) cv.text((T.unitName(p.unit) || 'ECU') + '  ·  0x' + U.hex(p.unit), 800, 280, 26, t.dim, at(L, { align: 'center' }));
            const f = p.total ? Math.min(1, p.done / p.total) : 0;
            cv.roundRect(300, 320, 1000, 14, 7, withAlpha('#ffffff', 0.1));
            if (f) cv.roundRect(300, 320, 1000 * f, 14, 7, t.sel || t.accent);
            cv.text(tr('Only reading: nothing is written to the car. Press again to stop.'), 800, 390, 22, t.dim, at(L, { align: 'center' }));
        }

        function drawUnits(cv, t) {
            const us = units();
            const title = st.bk ? (demo ? tr('Demo data') : tr('Backup') + ' ' + T.date(st.bk.at)) + '  ·  ' + us.length + ' ' + tr('units') : tr('Units');
            const p = G.panel(cv, t, 24, TOP, 1552, 468, title, true);
            if (!us.length) {
                cv.text(tr('No backup yet'), 800, 240, 34, t.text, at(LB, { align: 'center' }));
                cv.text(tr('Press "Read versions" (about a minute) or "Read coding" (longer)'), 800, 290, 24, t.dim, at(L, { align: 'center' }));
                if (st.error) cv.text(st.error, 800, 340, 22, t.warn, at(L, { align: 'center' }));
                return;
            }
            if (st.error) cv.text(st.error, 1552, 86, 18, t.warn, at(L, { align: 'right' }));
            // header
            const y0 = 136, cols = [[48, tr('Addr')], [130, tr('Unit')], [470, 'SGBD'], [640, 'CAFD'], [1250, tr('Coding')]];
            cols.forEach((c) => cv.text(c[1], c[0], y0 - 10, 16, t.dim, LB));
            const rows = Math.floor((p.y + p.h - 10 - y0) / ROW_H);
            st.sel = Math.max(0, Math.min(st.sel, us.length - 1));
            if (st.sel < st.top) st.top = st.sel;
            if (st.sel >= st.top + rows) st.top = st.sel - rows + 1;
            us.slice(st.top, st.top + rows).forEach((u, k) => {
                const i = st.top + k, y = y0 + k * ROW_H, on = i === st.sel;
                if (on) { cv.roundRect(40, y, 1520, ROW_H - 6, 6, withAlpha('#ffffff', 0.07)); cv.fillRect(40, y + 8, 4, ROW_H - 22, t.sel || t.accent); }
                const base = y + 33;
                cv.text('0x' + U.hex(u.addr), 48, base, 22, t.dim, at(LM, { font: 'bold' }));
                cv.text(fit(cv, u.name, 330, 24, LB), 130, base, 24, t.text, LB);
                cv.text(fit(cv, u.sgbd || '-', 160, 20, L), 470, base, 20, t.dim, L);
                const c = cafd(u);
                cv.text(fit(cv, c.length ? c.map((x) => x.id + ' ' + x.version.replace(/_/g, '.')).join(', ') : (u.svkError ? u.svkError : '-'), 590, 20, L), 640, base, 20, c.length ? t.text : t.dim, L);
                const n = u.coding ? Object.keys(u.coding).length : null;
                cv.text(n === null ? '-' : n ? n + ' ' + tr(n === 1 ? 'block' : 'blocks') : u.silent ? tr('no answer') : nrcText(u.nrcs), 1250, base, 20, n ? t.text : t.dim, L);
                if (cv.target) cv.target(40, y, 1520, ROW_H - 6, () => { st.sel = i; st.page = 1; st.blockTop = 0; return render(); }, 'u' + u.addr);
            });
            if (us.length > rows) {
                const vis = rows * ROW_H, bh = Math.max(30, vis * rows / us.length);
                cv.roundRect(1564, y0 + (vis - bh) * st.top / Math.max(1, us.length - rows), 5, bh, 2, withAlpha(t.text, 0.3));
            }
        }
        function nrcText(n) {
            const k = n ? Object.keys(n) : [];
            if (!k.length) return '0';
            // 0x31 everywhere: no coding block in the range; 0x7F / 0x11: not in the default session (read only: not asked)
            if (k.indexOf('7F') >= 0 || k.indexOf('11') >= 0) return tr('needs a session');
            if (k.indexOf('33') >= 0) return tr('locked');
            return '0';
        }

        function drawUnit(cv, t) {
            const u = units()[st.sel];
            if (!u) return drawUnits(cv, t);
            G.panel(cv, t, 24, TOP, 600, 468, '0x' + U.hex(u.addr) + '  ' + u.name, true);
            cv.text('SGBD ' + (u.sgbd || '-'), 48, 120, 20, t.dim, L);
            const parts = u.parts || [];
            if (!parts.length) cv.text(u.svkError || u.svkRaw ? tr('Versions not readable') + (u.svkError ? ': ' + u.svkError : '') : '-', 48, 160, 20, t.dim, L);
            parts.slice(0, 12).forEach((p, i) => cv.text(p.name, 48, 160 + i * 28, 20, p.cls === 'CAFD' ? t.text : t.dim, at(L, { font: p.cls === 'CAFD' ? 'bold' : 'label' })));
            if (parts.length > 12) cv.text('+' + (parts.length - 12), 48, 160 + 12 * 28, 18, t.dim, L);

            const blocks = u.coding ? Object.keys(u.coding).sort() : [];
            const p = G.panel(cv, t, 648, TOP, 928, 468, tr('Coding blocks') + (blocks.length ? ' (' + blocks.length + ')' : ''), true);
            if (!u.coding) { cv.text(tr('Not read: press "Read coding"'), 672, 140, 22, t.dim, L); return; }
            if (!blocks.length) { cv.text(u.silent ? tr('The unit did not answer') : tr('No coding block answered in the default session'), 672, 140, 22, t.dim, L); return; }
            // each block: its identifier, then its bytes 16 a line
            const lines = [];
            blocks.forEach((d) => {
                const hx = u.coding[d], n = hx.length / 2;
                for (let i = 0; i < n; i += 16) lines.push([i === 0 ? d : '', hx.slice(i * 2, i * 2 + 32).replace(/(..)/g, '$1 ').trim(), i === 0 ? n + ' B' : '']);
            });
            const rows = Math.floor((p.y + p.h - 100) / 24);
            st.blockTop = Math.max(0, Math.min(st.blockTop, Math.max(0, lines.length - rows)));
            lines.slice(st.blockTop, st.blockTop + rows).forEach((ln, i) => {
                const y = 110 + i * 24;
                if (ln[0]) cv.text(ln[0], 672, y, 18, t.text, LB);
                cv.text(ln[1], 740, y, 18, t.dim, L);
                if (ln[2]) cv.text(ln[2], 1552, y, 16, t.dim, at(L, { align: 'right' }));
            });
            if (lines.length > rows) cv.scroll = true;
        }

        function drawBackups(cv, t) {
            const files = demo ? ['demo'] : list();
            const p = G.panel(cv, t, 24, TOP, 520, 468, tr('Backups') + ' (' + files.length + ')', true);
            files.slice(0, 12).forEach((f, i) => {
                const b = demo ? st.bk : (i === 0 ? st.bk : null);
                const when = demo ? st.bk.at : Number(f.replace(/\D/g, ''));
                cv.text(T.date(when), 48, 128 + i * 30, 20, i === 0 ? t.text : t.dim, i === 0 ? LB : L);
                if (b) cv.text(b.units.length + ' ' + tr('units') + (b.withCoding ? ' + coding' : ''), 520, 128 + i * 30, 18, t.dim, at(L, { align: 'right' }));
            });
            if (!files.length) cv.text(tr('No backup yet'), 48, 128, 22, t.dim, L);
            cv.text(tr('Saved on the head unit:'), 48, p.y + p.h - 50, 16, t.dim, L);
            cv.text(fit(cv, DIR, 470, 16, L), 48, p.y + p.h - 28, 16, t.dim, L);

            G.panel(cv, t, 568, TOP, 1008, 468, tr('Changes since the backup before'), true);
            if (!st.prev) { cv.text(tr('Two backups are needed to compare'), 592, 140, 22, t.dim, L); return; }
            const d = U.diff(st.prev, st.bk);
            cv.text(T.date(st.prev.at) + '  >  ' + T.date(st.bk.at), 592, 120, 18, t.dim, L);
            if (!d.length) { cv.text(tr('Nothing changed'), 592, 170, 26, t.text, LB); return; }
            d.slice(0, 11).forEach((c, i) => {
                const y = 160 + i * 30;
                cv.text(fit(cv, c.name, 220, 18, LB), 592, y, 18, t.text, LB);
                const what = c.kind === 'unit' ? (c.what === 'new' ? tr('new unit') : tr('unit gone'))
                    : c.kind === 'part' ? c.what + ': ' + c.before + ' > ' + c.after : c.what + ': ' + c.after;
                cv.text(fit(cv, what, 740, 18, L), 822, y, 18, c.kind === 'block' ? t.warn : t.dim, L);
            });
            if (d.length > 11) cv.text('+' + (d.length - 11) + ' ' + tr('more'), 592, 160 + 11 * 30, 18, t.dim, L);
        }

        /* ---------- frame ---------- */
        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            if (st.busy) drawProgress(cv, t);
            else if (st.page === 0) drawUnits(cv, t);
            else if (st.page === 1) drawUnit(cv, t);
            else drawBackups(cv, t);
            const badges = [demo ? { text: 'DEMO', color: 'warn' } : null, { text: tr('READ ONLY'), color: 'ok' }];
            G.frame(cv, t, PAGES.map(tr), st.page, badges);
            await ui.image('MAIN_GFX', cv);
        }
        function redraw() { if (ui.isVisible && ui.isVisible('MAIN')) render().catch((e) => log.error('render', e)); }
        let lastSig = '', lastDraw = 0;
        const sig = () => [st.page, st.sel, st.top, st.blockTop, st.busy, JSON.stringify(st.progress), st.error, st.bk && st.bk.at, lang(), settings.get('theme')].join('|');
        ctx.loop('MAIN', 2, () => {
            if (sig() === lastSig && Date.now() - lastDraw < 30e3) return Promise.resolve();
            lastSig = sig(); lastDraw = Date.now();
            return render();
        }, { maxFps: 8 });

        function labels() {
            ui.text('BTN_SCAN', tr('Read versions'));
            ui.text('BTN_CODING', tr('Read coding'));
            ui.text('BTN_DOWN', tr('Next unit'));
            ui.text('BTN_PAGE', tr('Next page'));
            ui.text('BTN_SETTINGS', tr('Settings'));
        }
        ui.onClick('BTN_SCAN', () => scan(false));
        ui.onClick('BTN_CODING', () => scan(true));
        ui.onClick('BTN_DOWN', () => { const n = units().length; if (n) { st.sel = (st.sel + 1) % n; st.blockTop = 0; } return render(); });
        ui.onClick('BTN_PAGE', () => { st.page = (st.page + 1) % PAGES.length; return render(); });
        ctx.onTab((i) => { st.page = i; return render(); });
        ctx.onScroll((dy) => {
            if (st.page === 1) { const b = st.blockTop; st.blockTop = Math.max(0, st.blockTop + Math.sign(dy)); render().catch(() => {}); return b !== st.blockTop; }
            if (st.page === 0) { const b = st.top; st.top = Math.max(0, Math.min(Math.max(0, units().length - 6), st.top + Math.sign(dy))); st.sel = Math.max(st.top, st.sel); render().catch(() => {}); return b !== st.top; }
            return false;
        });
        if (ctx.onLayout) ctx.onLayout(redraw);
        settings.onChange((key) => { if (key === 'language') labels(); lastSig = ''; redraw(); });
        labels();
        await render();
        log.info('Coding (read only) ready' + (demo ? ' (demo)' : ''));
    },
});
