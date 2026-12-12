'use strict';
/**
 * Știri / News - the latest headlines from Romanian and international news sites, on the central display and
 * as a home-screen widget.
 *
 *   Pages (tabs)  All, Romania, Auto & Tech, World, Sport: only the groups with a source turned on
 *   List          headlines, newest first: source, age, title; tap one (or Open) for the story
 *   Story         the title, the feed's summary, and a QR code of the link to read it all on the phone
 *   Widget        (home screen) the newest headlines, three at a time, turning every few seconds
 *
 * Sources: RSS / Atom feeds (sources.js), each on or off in Settings. Over the internet the MGU Store's
 * mgu-uplink gives the app; without it the saved headlines stay, with their age. Romanian or English.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { ScaledCanvas, withAlpha } = require('./kit/canvas');
const qrcodegen = require('./kit/qrcodegen');
const T = require('./texts');
const F = require('./feeds');
const { GROUPS, SOURCES } = require('./sources');
const sample = require('./sample');

const W = 1600, H = 520, TOP = 44;
const L = { literal: true }, LB = { literal: true, font: 'bold' };
const LIST_Y = 92, ROW_H = 100, ROWS = 4;
const RETRY_MS = [60e3, 120e3, 300e3, 600e3];
const at = (o, x) => Object.assign({}, o, x);

/** words of str in lines of at most maxW px; at most maxLines, the last one cut with "…". */
function wrap(cv, str, maxW, size, opts, maxLines) {
    const words = String(str || '').split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const next = cur ? cur + ' ' + words[i] : words[i];
        if (cv.textWidth(next, size, opts) <= maxW || !cur) { cur = next; continue; }
        lines.push(cur); cur = words[i];
        if (lines.length === maxLines) { cur = null; break; }
    }
    if (cur) lines.push(cur);
    const cutAt = lines.length === maxLines && (cur === null || words.join(' ') !== lines.join(' '));
    if (cutAt) {
        let last = lines[maxLines - 1];
        while (last && cv.textWidth(last + '…', size, opts) > maxW) last = last.replace(/\s*\S+$/, '');
        lines[maxLines - 1] = (last || '') + '…';
    }
    // a single word too long for the line: cut it too
    return lines.map((ln) => {
        if (cv.textWidth(ln, size, opts) <= maxW) return ln;
        let s = ln;
        while (s.length > 1 && cv.textWidth(s + '…', size, opts) > maxW) s = s.slice(0, -1);
        return s + '…';
    });
}

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const lang = () => (settings.get('language') === 'en' ? 'en' : 'ro');
        const tr = (s) => T.tr(lang(), s);
        const onCar = !!(ctx.signals && ctx.signals.hasNative && ctx.signals.hasNative());
        const demo = !onCar && !process.env.NEWS_LIVE;
        const store = new F.Store(ctx.dataDir, log);

        const st = { busy: false, failures: 0, nextTry: 0, lastRun: 0, failed: 0, error: null };
        let group = 0, sel = 0, top = 0, detail = null;

        /* ---------- what is on ---------- */
        const enabled = () => SOURCES.filter((s) => { const v = settings.get('src_' + s.id); return v === undefined ? s.on !== false : !!v; });
        const groups = () => ['all'].concat(GROUPS.filter((g) => enabled().some((s) => s.group === g)));
        const maxAge = () => (Number(settings.get('maxAge')) || 24) * 3600e3;
        function list() {
            const g = groups()[group] || 'all';
            if (demo) return sample.items().filter((i) => g === 'all' || i.group === g);
            const ids = enabled().filter((s) => g === 'all' || s.group === g).map((s) => s.id);
            return store.items(ids, maxAge(), Date.now());
        }

        /* ---------- updates ---------- */
        const intervalMs = () => (Number(settings.get('refresh')) || 15) * 60e3;
        function due(now) {
            if (demo || st.busy || now < st.nextTry) return false;
            return now - st.lastRun >= intervalMs();
        }
        async function update(why) {
            if (st.busy || demo) return;
            st.busy = true; redraw();
            const srcs = enabled(), now = Date.now();
            log.info('update (' + why + '): ' + srcs.length + ' sources');
            let ok = 0, failed = 0, lastErr = null;
            // two at a time: quick enough, gentle on the uplink
            const queue = srcs.slice();
            const worker = async () => {
                while (queue.length) {
                    const s = queue.shift();
                    try {
                        const xml = await F.fetchText(s.url);
                        const items = F.parse(xml, s, Date.now());
                        if (!items.length) throw new Error('no items in the feed');
                        store.put(s.id, items, Date.now()); ok++;
                    } catch (e) {
                        failed++; lastErr = e.message || String(e);
                        store.fail(s.id, lastErr, Date.now());
                        log.warn(s.id + ': ' + lastErr);
                    }
                }
            };
            await Promise.all([worker(), worker()]);
            store.save();
            st.lastRun = now; st.failed = failed; st.busy = false;
            if (!ok && failed) {
                st.error = lastErr; st.nextTry = Date.now() + RETRY_MS[Math.min(st.failures, RETRY_MS.length - 1)]; st.failures++;
                st.lastRun = 0;          // nothing came: the retry above decides when to try again
                log.warn('update failed: ' + lastErr + (ctx.uplink ? '; ' + ctx.uplink.describe() : ''));
            } else { st.error = null; st.failures = 0; st.nextTry = 0; }
            log.info('update done: ' + ok + ' ok, ' + failed + ' failed');
            redraw();
        }
        setInterval(() => { if (due(Date.now())) update('timer'); }, 20e3);

        /* ---------- texts on the bar ---------- */
        function labels() {
            ui.text('BTN_PAGE', tr('Next category'));
            ui.text('BTN_DOWN', tr('Next story'));
            ui.text('BTN_OPEN', detail ? tr('Back') : tr('Open'));
            ui.text('BTN_SETTINGS', tr('Settings'));
        }
        function statusText(n) {
            if (demo) return tr('Demo data');
            if (st.busy) return tr('Updating...');
            const last = store.lastOk();
            if (st.error) return last ? tr('No internet: showing the saved news') + ' (' + T.age(lang(), last) + ')' : tr('Waiting for internet...');
            const parts = [n + ' ' + tr('stories')];
            if (last) parts.push(tr('Updated') + ' ' + T.age(lang(), last));
            if (st.failed) parts.push(st.failed + ' ' + tr('sources failed'));
            return parts.join('  ·  ');
        }

        /* ---------- pages ---------- */
        function drawList(cv, t, items) {
            const g = groups()[group] || 'all';
            const p = G.panel(cv, t, 24, TOP, 1552, 468, tr(T.GROUP_NAMES[g]), true);
            cv.text(statusText(items.length), 1552, 86, 18, st.error ? t.warn : t.dim, at(L, { align: 'right' }));
            if (!items.length) {
                const none = store.lastOk() || demo ? tr('No news in this category') : st.error ? tr('Waiting for internet...') : st.busy ? tr('Updating...') : tr('No news yet');
                cv.text(none, 800, 260, 36, t.text, at(LB, { align: 'center' }));
                cv.text(enabled().length ? tr('Install mgu-uplink and connect the car to the internet') : tr('Turn sources on in Settings'), 800, 312, 24, t.dim, at(L, { align: 'center' }));
                return;
            }
            const rows = Math.max(1, Math.floor((p.y + p.h - 8 - LIST_Y) / ROW_H));
            sel = Math.max(0, Math.min(sel, items.length - 1));
            top = Math.max(0, Math.min(top, Math.max(0, items.length - rows)));
            items.slice(top, top + rows).forEach((it, k) => {
                const i = top + k, y = LIST_Y + k * ROW_H, on = i === sel;
                if (on) {
                    cv.roundRect(40, y + 2, 1520, ROW_H - 6, 8, withAlpha('#ffffff', 0.06));
                    cv.fillRect(40, y + 12, 4, ROW_H - 26, t.sel || t.accent);
                }
                cv.text(it.source + '  ·  ' + T.age(lang(), it.at), 60, y + 26, 18, on ? t.text : t.dim, LB);
                wrap(cv, it.title, 1470, 27, LB, 2).forEach((ln, j) => cv.text(ln, 60, y + 60 + j * 32, 27, t.text, LB));
                if (k < rows - 1) cv.fillRect(60, y + ROW_H - 3, 1480, 1, withAlpha('#ffffff', 0.08));
                if (cv.target) cv.target(40, y, 1520, ROW_H - 4, () => { sel = i; openStory(items[i]); }, 'row:' + it.id);
            });
            // where in the list: a bar at the right edge
            if (items.length > rows) {
                const vis = rows * ROW_H, bh = Math.max(30, vis * rows / items.length);
                cv.roundRect(1564, LIST_Y + (vis - bh) * top / Math.max(1, items.length - rows), 5, bh, 2, withAlpha(t.text, 0.3));
                cv.scroll = true;
            }
        }

        function drawStory(cv, t, it) {
            G.panel(cv, t, 24, TOP, 1552, 468, it.source + '  ·  ' + T.age(lang(), it.at), true);
            const tl = wrap(cv, it.title, 1120, 34, LB, 3);
            tl.forEach((ln, j) => cv.text(ln, 48, 136 + j * 42, 34, t.text, LB));
            let y = 136 + tl.length * 42 + 20;
            if (it.summary) {
                const room = Math.max(1, Math.floor((496 - y) / 34));
                wrap(cv, it.summary, 1120, 25, L, room).forEach((ln, j) => cv.text(ln, 48, y + 10 + j * 34, 25, t.dim, L));
            } else cv.text(tr('No summary in the feed'), 48, y + 10, 22, t.dim, L);
            // the link as a QR code, to read it all on the phone
            if (it.link) {
                const x = 1252, qy = 88, box = 270;
                cv.roundRect(x, qy, box, box, 12, '#ffffff');
                try {
                    const qr = qrcodegen.QrCode.encodeText(it.link, qrcodegen.QrCode.Ecc.LOW);
                    const px = Math.max(1, Math.floor((box - 24) / qr.size)), off = Math.round((box - qr.size * px) / 2);
                    G.qrCode(cv, qr, it.link, x + off, qy + off, px);
                } catch (e) { log.warn('qr: ' + e); }
                wrap(cv, tr('Scan to read the full story on your phone'), 330, 18, L, 2).forEach((ln, j) => cv.text(ln, x + box / 2, qy + box + 28 + j * 22, 18, t.dim, at(L, { align: 'center' })));
            }
            // large buttons under the QR code, each as wide as its word needs (the labels fit in either language)
            if (cv.own) {
                const bh = 64, gap = 14, size = bh * 0.4;
                const wOf = (s) => Math.ceil(cv.textWidth(String(s).toUpperCase(), size, { font: 'bold', spacing: 1.5 }) + bh * 0.9);
                const wb = Math.max(150, wOf(tr('Back'))), wn = Math.max(190, wOf(tr('Next story')));
                const right = 1556, xn = right - wn, xb = xn - gap - wb;
                G.button(cv, t, xb, 426, wb, bh, tr('Back'), () => closeStory());
                G.button(cv, t, xn, 426, wn, bh, tr('Next story'), () => nextStory(), { primary: true });
            }
        }

        function openStory(it) { detail = it; labels(); return render(); }
        function closeStory() { detail = null; labels(); return render(); }
        function nextStory() {
            const items = list();
            if (!items.length) return render();
            sel = (sel + 1) % items.length;
            if (sel < top || sel >= top + ROWS) top = Math.max(0, sel - ROWS + 1);
            if (detail) detail = items[sel];
            return render();
        }

        /* ---------- frame ---------- */
        async function render() {
            const t = ctx.theme(), items = list();
            const cv = ctx.canvas(W, H).clear(t.bg);
            if (detail) drawStory(cv, t, detail); else drawList(cv, t, items);
            const badges = [demo ? { text: 'DEMO', color: 'warn' } : st.busy ? { text: '···', color: 'dim' } : st.error ? { text: 'OFFLINE', color: 'warn' } : null];
            G.frame(cv, t, groups().map((g) => tr(T.GROUP_NAMES[g])), Math.min(group, groups().length - 1), badges);
            await ui.image('MAIN_GFX', cv);
        }
        function redraw() { if (ui.isVisible && ui.isVisible('MAIN')) render().catch((e) => log.error('render', e)); }
        let lastSig = '', lastDraw = 0;
        const sig = () => [group, sel, top, detail && detail.id, lang(), settings.get('theme'), st.busy, st.error, store.lastOk()].join('|');
        ctx.loop('MAIN', 2, () => {
            if (sig() === lastSig && Date.now() - lastDraw < 60e3) return Promise.resolve();
            lastSig = sig(); lastDraw = Date.now();
            return render();
        }, { maxFps: 6 });

        ui.onClick('BTN_PAGE', () => { group = (group + 1) % groups().length; sel = 0; top = 0; detail = null; labels(); return render(); });
        ui.onClick('BTN_DOWN', () => nextStory());
        ui.onClick('BTN_OPEN', () => { if (detail) return closeStory(); const items = list(); return items[sel] ? openStory(items[sel]) : render(); });
        ctx.onTab((i) => { group = i; sel = 0; top = 0; detail = null; labels(); return render(); });
        // a finger dragged on the list, or the knob turned on it: one row at a time
        let acc = 0;
        ctx.onScroll((dy) => {
            if (detail) return false;
            const n = list().length;
            acc += dy;
            const steps = Math.trunc(acc / (ROW_H * 0.6));
            if (!steps) return true;
            acc -= steps * ROW_H * 0.6;
            const before = top;
            top = Math.max(0, Math.min(Math.max(0, n - ROWS), top + steps));
            sel = Math.max(top, Math.min(sel, top + ROWS - 1));
            if (top !== before) render().catch(() => {});
            return top !== before;
        });
        if (ctx.onLayout) ctx.onLayout(redraw);
        settings.onChange((key) => {
            if (key === 'language') labels();
            if (/^src_/.test(key)) { group = Math.min(group, groups().length - 1); st.lastRun = 0; st.nextTry = 0; }
            lastSig = ''; redraw();
        });
        labels();

        /* ---------- home-screen widget ---------- */
        if (ctx.widget) {
            const spec = ctx.spec.startWidget || {};
            const ws = spec.size || [384, 256], k = spec.scale || 2, safe = spec.safe || [0.09, 0.17];
            const wc = new ScaledCanvas(ws[0], ws[1], k), drawn = {};
            const page = () => Math.floor(Date.now() / 12000) % 3;
            const wsig = () => [lang(), store.lastOk(), st.error ? 1 : 0, page(), Math.floor(Date.now() / 60e3), settings.get('theme')].join('|');
            ctx.widget.loop(1, (inst) => {
                widgetCells(inst, smallLines, bigLines);
                if (!inst.big) return null;
                const s = wsig();
                if (drawn[inst.spawnId] === s) return null;
                drawn[inst.spawnId] = s;
                return drawWidget(wc, ws[0], ws[1], safe, page()).canvas;
            });
            ctx.widget.onChange(() => { Object.keys(drawn).forEach((x) => delete drawn[x]); Object.keys(wtext).forEach((x) => delete wtext[x]); if (due(Date.now())) update('widget'); });
        }
        /*
         * The small widget (a single tile, like Media/Radio) shows no picture: the layout's own text lines instead.
         * The big one gets only the title (drawn sharp by the HMI above the picture, whose top it fades).
         */
        const wtext = {};
        function widgetCells(inst, small, big) {
            const lines = inst.big ? big() : small();
            const cells = { Title: lines.title || '', TextRecordings: lines.line1 || '', TextCam: lines.line2 || '',
                TimeElapsed: lines.left || '', TimeRemaining: lines.right || '' };
            const prev = wtext[inst.spawnId] || (wtext[inst.spawnId] = {});
            Object.keys(cells).forEach((k) => {
                if (prev[k] === cells[k]) return;
                prev[k] = cells[k];
                ctx.widget.set(inst.spawnId, k, cells[k], 'Text');
            });
            if (prev.ProgressbarVisible !== false) { prev.ProgressbarVisible = false; ctx.widget.set(inst.spawnId, 'ProgressbarVisible', false, 'Bool'); }
        }
        function bigLines() {
            const last = demo ? Date.now() : store.lastOk();
            return { title: (lang() === 'ro' ? 'Stiri' : 'News') + (st.error ? '  ·  ' + (lang() === 'ro' ? 'fără internet' : 'no internet') : last ? '  ·  ' + T.age(lang(), last) : '') };
        }
        /** the small widget: the newest stories in turn, one at a time */
        function smallLines() {
            const all = demo ? sample.items() : store.items(enabled().map((x) => x.id), maxAge(), Date.now());
            const title = lang() === 'ro' ? 'Stiri' : 'News';
            if (!all.length) return { title, line1: st.error ? (lang() === 'ro' ? 'fără internet' : 'no internet') : tr('No news yet') };
            const show = all.slice(0, 6), it = show[Math.floor(Date.now() / 12000) % show.length];
            return { title: it.source + '  ·  ' + T.age(lang(), it.at), line1: it.title };
        }
        /* The HMI shows the widget's picture faded (the top most): white text, light grey, bold, larger, further in. */
        const WC = { text: '#ffffff', soft: '#e2e2e2', warn: '#ffb43c' };
        function drawWidget(cv, w, h, safe, pg) {
            cv.clear([0, 0, 0, 0]);
            const x0 = Math.round(w * (safe[0] + 0.05)), x1 = w - x0, y0 = Math.round(h * (safe[1] + 0.08)), iw = x1 - x0;
            const all = demo ? sample.items() : store.items(enabled().map((s) => s.id), maxAge(), Date.now());
            // (the name and age are the layout's title, above the picture)
            if (!all.length) { cv.text(tr('No news yet'), x0, y0 + 30, 16, WC.soft, LB); return cv; }
            // two stories at a time, in turn
            const show = all.slice(0, 8), pages = Math.max(1, Math.ceil(show.length / 2)), p = pg % pages;
            show.slice(p * 2, p * 2 + 2).forEach((it, i) => {
                const y = y0 + 4 + i * 66;
                cv.text(it.source + ' · ' + T.age(lang(), it.at), x0, y + 4, 12, WC.soft, LB);
                wrap(cv, it.title, iw, 16, LB, 2).forEach((ln, j) => cv.text(ln, x0, y + 24 + j * 20, 16, WC.text, LB));
            });
            for (let i = 0; i < pages; i++) cv.circle(x1 - (pages - 1 - i) * 11, y0 + 4 + 2 * 66 + 2, 3, i === p ? WC.text : withAlpha(WC.text, 0.4));
            return cv;
        }
        if (process.env.NEWS_WIDGET_OUT) {
            const spec = ctx.spec.startWidget || {}, ws = spec.size || [384, 256];
            require('fs').writeFileSync(process.env.NEWS_WIDGET_OUT, drawWidget(new ScaledCanvas(ws[0], ws[1], spec.scale || 2), ws[0], ws[1], spec.safe || [0.09, 0.17], 0).canvas.png());
        }

        if (due(Date.now())) update('start');
        await render();
        log.info('News ready (' + (demo ? 'sample data' : enabled().length + ' sources') + ')');
    },
});
