'use strict';
/**
 * Vremea / Weather - the forecast where the car is, on the central display and as a home-screen widget.
 *
 *   Now      the weather now: symbol, temperature, feels like, today's high and low, humidity, wind and gusts,
 *            precipitation, pressure, cloud cover, UV index, sunrise and sunset, and the car's own outside
 *            temperature next to it
 *   Hourly   the next 24 hours: every second hour with its symbol, temperature and chance of rain, under them
 *            the temperature as a line and the chance of rain as bars, hour by hour
 *   7 days   each day's symbol, high and low, chance and amount of rain, strongest wind
 *   Widget   (home screen) place, symbol, temperature, words, high / low, the next hours
 *
 * Where: the car's GPS (navigation.positioning.Positioning, gps.js), else the last position it had, else the city
 * chosen in Settings; or always a fixed city. Romanian or English (Settings, switched at once).
 * Data: Open-Meteo (CC BY 4.0) and OpenStreetMap Nominatim for the place's name (weather.js), over the internet
 * the MGU Store's mgu-uplink gives the app. Without it the last forecast stays on screen, with its age.
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { ScaledCanvas, withAlpha } = require('./kit/canvas');
const T = require('./texts');
const icons = require('./icons');
const W8 = require('./weather');
const { Gps } = require('./gps');
const sample = require('./sample');

const W = 1600, H = 520, TOP = 44;
const PAGES = ['Now', 'Hourly', '7 days'];
const L = { literal: true };
const LB = { literal: true, font: 'bold' };
const RETRY_MS = [60e3, 120e3, 300e3, 600e3];     // after a failed update: try again after 1, 2, 5, then every 10 min
const MOVED_KM = 8;                              // the forecast follows the car once it is this far from where it was for
const CITIES = {
    bucuresti: ['București', 44.4268, 26.1025], cluj: ['Cluj-Napoca', 46.7712, 23.6236], iasi: ['Iași', 47.1585, 27.6014],
    timisoara: ['Timișoara', 45.7489, 21.2087], constanta: ['Constanța', 44.1598, 28.6348], brasov: ['Brașov', 45.6427, 25.5887],
    craiova: ['Craiova', 44.3302, 23.7949], sibiu: ['Sibiu', 45.7983, 24.1256], oradea: ['Oradea', 47.0465, 21.9189],
    galati: ['Galați', 45.4353, 28.0080], ploiesti: ['Ploiești', 44.9462, 26.0365], pitesti: ['Pitești', 44.8565, 24.8692],
    suceava: ['Suceava', 47.6514, 26.2556],
};

const isNum = (v) => typeof v === 'number' && isFinite(v);
const deg = (v) => (isNum(v) ? Math.round(v) + '°' : '--');
/** Local time of a Unix time at the forecast's place: a Date read with getUTC*(). */
const local = (unix, offset) => new Date((unix + (offset || 0)) * 1000);
const hhmm = (d) => ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);

/** str cut (with "..") to fit maxW px. */
function fit(cv, str, maxW, size, opts) {
    str = String(str || '');
    if (cv.textWidth(str, size, opts) <= maxW) return str;
    let lo = 0, hi = str.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cv.textWidth(str.slice(0, m) + '..', size, opts) <= maxW) lo = m; else hi = m - 1; }
    return str.slice(0, lo).replace(/\s+$/, '') + '..';
}

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        const lang = () => (settings.get('language') === 'en' ? 'en' : 'ro');
        const tr = (s) => T.tr(lang(), s);
        const cache = new W8.Cache(ctx.dataDir, log);
        const gps = new Gps(ctx.signals, log, ctx.dataDir);
        const onCar = !!(ctx.signals && ctx.signals.hasNative && ctx.signals.hasNative());
        // on a computer (preview, emulator) there is no car and usually no uplink: sample data, marked as such
        const demo = !onCar && !process.env.WEATHER_LIVE;

        let page = 0;
        const st = {
            fc: cache.forecast, place: null, busy: false, error: null, failures: 0, nextTry: 0,
            outside: null, outsideAt: 0, forPos: null, source: null,
        };
        if (st.fc && st.fc.where) { st.place = st.fc.where.name; st.forPos = st.fc.where; st.source = st.fc.where.source; }
        if (demo) { st.fc = sample.forecast(); st.place = 'București'; st.source = 'city'; }

        /* ---------- where ---------- */
        /** { lat, lon, source: 'gps' | 'saved' | 'city', name? } for the forecast now. */
        function where() {
            const mode = settings.get('location') || 'gps';
            if (mode !== 'gps' && CITIES[mode]) { const c = CITIES[mode]; return { lat: c[1], lon: c[2], source: 'city', name: c[0] }; }
            const f = gps.fix();
            if (f) return { lat: f.lat, lon: f.lon, source: gps.live() ? 'gps' : 'saved' };
            const c = CITIES[settings.get('fallback')] || CITIES.bucuresti;
            return { lat: c[1], lon: c[2], source: 'city', name: c[0] };
        }

        /* ---------- updates ---------- */
        const intervalMs = () => (Number(settings.get('refresh')) || 30) * 60e3;
        function due(now) {
            if (demo || st.busy || now < st.nextTry) return false;
            if (!st.fc) return true;
            if (now - st.fc.at >= intervalMs()) return true;
            const w = where();
            // moved on (GPS), or the place chosen in Settings changed
            if (!st.forPos || W8.km(w, st.forPos) > (w.source === 'city' ? 1 : MOVED_KM)) return true;
            return false;
        }
        async function update(why) {
            if (st.busy || demo) return;
            st.busy = true; redraw();
            const w = where();
            log.info('update (' + why + '): ' + w.source + ' ' + w.lat.toFixed(2) + ',' + w.lon.toFixed(2));
            try {
                const fc = await W8.fetchForecast(w.lat, w.lon);
                let name = w.name || cache.place(w, lang());
                if (!name) {
                    try { name = await W8.placeName(w.lat, w.lon, lang()); if (name) cache.addPlace(w, lang(), name); } catch (e) { log.warn('place name: ' + e.message); }
                }
                fc.where = { lat: Math.round(w.lat * 1000) / 1000, lon: Math.round(w.lon * 1000) / 1000, source: w.source, name: name || null };
                cache.setForecast(fc);
                st.fc = fc; st.place = name; st.forPos = fc.where; st.source = w.source;
                st.error = null; st.failures = 0; st.nextTry = 0;
            } catch (e) {
                st.error = e.message || String(e);
                st.nextTry = Date.now() + RETRY_MS[Math.min(st.failures, RETRY_MS.length - 1)];
                st.failures++;
                log.warn('update failed (' + st.failures + '): ' + st.error + (ctx.uplink ? '; ' + ctx.uplink.describe() : ''));
            }
            st.busy = false; redraw();
        }
        // the place's name in the other language when the setting changes
        async function rename() {
            if (!st.forPos || demo) return;
            const w = st.forPos;
            if (w.source === 'city') { const c = Object.keys(CITIES).map((k) => CITIES[k]).find((x) => W8.km({ lat: x[1], lon: x[2] }, w) < 1); st.place = c ? c[0] : st.place; redraw(); return; }
            const known = cache.place(w, lang());
            if (known) { st.place = known; redraw(); return; }
            try { const n = await W8.placeName(w.lat, w.lon, lang()); if (n) { cache.addPlace(w, lang(), n); st.place = n; redraw(); } } catch (e) { /* keep the old one */ }
        }
        setInterval(() => { if (due(Date.now())) update('timer'); }, 20e3);
        gps.onFix(() => { if (due(Date.now())) update('moved'); });
        gps.start().catch((e) => log.warn('gps: ' + e));

        // the car's own outside temperature (0.5 deg C per bit from -40, 255 = none), sent on change only
        if (onCar) {
            ctx.signals.watch('de.bmw.infrastructure.EnvironmentalInformation', '1', {
                ExteriorTemperature: (v) => { const r = v && v.temperatureExterior; if (isNum(r) && r !== 255) { st.outside = r * 0.5 - 40; st.outsideAt = Date.now(); } },
            }, log).catch(() => {});
        }

        /* ---------- the forecast, cut to now ---------- */
        function nowUnix() { return Math.floor(Date.now() / 1000); }
        /** hourly entries from the current hour on */
        function hoursAhead(n) {
            const fc = st.fc; if (!fc) return [];
            const now = nowUnix(), i = Math.max(0, fc.hourly.findIndex((h) => h.t + 3600 > now));
            return fc.hourly.slice(i, i + n);
        }
        /** daily entries from today (the place's day) on */
        function daysAhead() {
            const fc = st.fc; if (!fc) return [];
            const now = nowUnix();
            const i = fc.daily.findIndex((d) => d.t + 86400 > now);
            return i < 0 ? [] : fc.daily.slice(i);
        }
        function dayName(d, i) {
            if (i === 0) return tr('Today');
            if (i === 1) return tr('Tomorrow');
            return T.day(lang(), local(d.t, st.fc.offset).getUTCDay());
        }
        function ageText() {
            if (!st.fc) return '';
            const m = Math.round((Date.now() - st.fc.at) / 60e3);
            if (m < 1) return tr('just now');
            const v = m < 60 ? m + ' min' : m < 48 * 60 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + (lang() === 'ro' ? ' zile' : ' days');
            return lang() === 'ro' ? 'acum ' + v : v + ' ' + tr('ago');
        }
        function sourceText() {
            const s = st.source;
            return s === 'gps' ? tr('Car GPS') : s === 'saved' ? tr('Last GPS position') : tr('Fixed city');
        }
        function statusText() {
            if (demo) return tr('Demo data');
            if (st.busy) return tr('Updating...');
            if (st.error) {
                const online = ctx.uplink && ctx.uplink.isOnlineSync && ctx.uplink.isOnlineSync();
                return st.fc ? tr('No internet: showing the last forecast') + ' (' + ageText() + ')' : online ? st.error : tr('Waiting for internet...');
            }
            return st.fc ? tr('Updated') + ' ' + ageText() : '';
        }

        /* ---------- pages ---------- */
        function noData(cv, t) {
            G.panel(cv, t, 24, TOP, 1552, 468, tr('No forecast yet'), true);
            cv.text(st.busy ? tr('Updating...') : st.error ? tr('No internet yet') : tr('Updating...'), 800, 250, 40, t.text, Object.assign({ align: 'center' }, LB));
            cv.text(tr('Install mgu-uplink and connect the car to the internet'), 800, 310, 26, t.dim, Object.assign({ align: 'center' }, L));
            if (st.error) cv.text(fit(cv, st.error, 1400, 20, L), 800, 360, 20, t.dim, Object.assign({ align: 'center' }, L));
        }

        function drawNow(cv, t) {
            const fc = st.fc, c = fc.current, today = daysAhead()[0] || {};
            // left: the weather now
            const left = G.panel(cv, t, 24, TOP, 760, 468, fit(cv, st.place || sourceText(), 700, 26, LB), true);
            const ey = Math.round((left.h - 468) / 2);
            icons.draw(cv, c.weather_code, c.is_day, 170, 210 + ey, 210);
            const tw = cv.text(isNum(c.temperature_2m) ? String(Math.round(c.temperature_2m)) : '--', 300, 262 + ey, 150, t.text, { font: 'num', literal: true });
            cv.text('°C', 306 + tw, 172 + ey, 40, t.dim, LB);
            cv.text(fit(cv, T.weather(lang(), c.weather_code), 440, 34, LB), 300, 316 + ey, 34, t.text, LB);
            cv.text(tr('Feels like') + ' ' + deg(c.apparent_temperature), 300, 356 + ey, 26, t.dim, L);
            const hl = 'max ' + deg(today.temperature_2m_max) + '   min ' + deg(today.temperature_2m_min);
            cv.text(hl, 48, 420 + ey * 2, 28, t.text, LB);
            if (st.outsideAt) cv.text(tr('Outside (car)') + ' ' + (Math.round(st.outside * 10) / 10).toFixed(1) + '°', 760, 420 + ey * 2, 24, t.dim, Object.assign({ align: 'right' }, L));
            cv.text(fit(cv, sourceText() + '  ·  ' + statusText(), 712, 20, L), 48, 470 + ey * 2, 20, st.error ? t.warn : t.dim, L);

            // right: the details, two columns
            const right = G.panel(cv, t, 808, TOP, 768, 468, T.weather(lang(), c.weather_code) === '--' ? '' : tr('Now'), true);
            const ry = Math.round((right.h - 468) / 5);
            cv.text('Open-Meteo.com (CC BY 4.0) · OpenStreetMap', 1552, 86, 15, t.dim, Object.assign({ align: 'right' }, L));
            // (Unix seconds with timeformat=unixtime; an ISO local time "2026-12-09T07:48" is read as well)
            const clock = (v) => (isNum(v) ? hhmm(local(v, fc.offset)) : typeof v === 'string' && /T(\d\d:\d\d)/.test(v) ? v.match(/T(\d\d:\d\d)/)[1] : '--');
            const sr = clock(today.sunrise), ss = clock(today.sunset);
            const wind = isNum(c.wind_speed_10m) ? Math.round(c.wind_speed_10m) + ' km/h ' + T.compass(lang(), c.wind_direction_10m) : '--';
            const rows = [
                [tr('Humidity'), isNum(c.relative_humidity_2m) ? Math.round(c.relative_humidity_2m) + ' %' : '--'],
                [tr('Wind'), wind],
                [tr('Gusts'), isNum(c.wind_gusts_10m) ? Math.round(c.wind_gusts_10m) + ' km/h' : '--'],
                [tr('Precipitation'), isNum(c.precipitation) ? c.precipitation.toFixed(1) + ' mm' : '--'],
                [tr('Pressure'), isNum(c.pressure_msl) ? Math.round(c.pressure_msl) + ' hPa' : '--'],
                [tr('Cloud cover'), isNum(c.cloud_cover) ? Math.round(c.cloud_cover) + ' %' : '--'],
                [tr('UV index'), isNum(today.uv_index_max) ? today.uv_index_max.toFixed(1) : '--'],
                [tr('Chance of rain'), isNum(today.precipitation_probability_max) ? Math.round(today.precipitation_probability_max) + ' %' : '--'],
                [tr('Sunrise'), sr],
                [tr('Sunset'), ss],
            ];
            rows.forEach((r, i) => {
                const col = i % 2, row = Math.floor(i / 2);
                const x = 832 + col * 372, y = 130 + row * (76 + ry);
                cv.text(r[0], x, y, 20, t.dim, LB);
                cv.text(r[1], x, y + 34, 30, t.text, LB);
            });
        }

        function drawHourly(cv, t) {
            const fc = st.fc, hs = hoursAhead(24);
            const p = G.panel(cv, t, 24, TOP, 1552, 468, tr('Next 24 hours') + '  ·  ' + (st.place || ''), true);
            const ey = p.h - 468;
            // every second hour: time, symbol, temperature, chance of rain
            const cols = hs.filter((h, i) => i % 2 === 0).slice(0, 12), cw = 1504 / 12;
            cols.forEach((h, i) => {
                const x = 48 + cw * i + cw / 2;
                cv.text(i === 0 ? tr('Now') : hhmm(local(h.t, fc.offset)), x, 120, 22, t.dim, Object.assign({ align: 'center' }, LB));
                icons.draw(cv, h.weather_code, h.is_day, x, 166, 60);
                cv.text(deg(h.temperature_2m), x, 236, 32, t.text, Object.assign({ align: 'center' }, LB));
                const pp = h.precipitation_probability;
                cv.text(isNum(pp) ? Math.round(pp) + ' %' : '', x, 266, 20, isNum(pp) && pp >= 50 ? icons.COLORS.rain : t.dim, Object.assign({ align: 'center' }, LB));
            });
            // hour by hour: chance of rain as bars, the temperature as a line over them
            const cx = 48, cy = 292, cwid = 1504, ch = 170 + ey;
            const temps = hs.map((h) => h.temperature_2m).filter(isNum);
            if (temps.length < 2) return;
            let lo = Math.floor(Math.min.apply(null, temps)) - 1, hi = Math.ceil(Math.max.apply(null, temps)) + 1;
            if (hi - lo < 6) { const m = (hi + lo) / 2; lo = Math.floor(m - 3); hi = Math.ceil(m + 3); }
            const n = hs.length, X = (i) => cx + cwid * (i + 0.5) / n, Y = (v) => cy + ch - 24 - (v - lo) / (hi - lo) * (ch - 40);
            cv.fillRect(cx, cy + ch - 24, cwid, 1, withAlpha(t.tick, 0.6));
            hs.forEach((h, i) => {
                const pp = h.precipitation_probability;
                if (isNum(pp) && pp > 0) {
                    const bh = (ch - 40) * pp / 100;
                    cv.roundRect(X(i) - cwid / n * 0.32, cy + ch - 24 - bh, cwid / n * 0.64, bh, 3, withAlpha(icons.COLORS.rain, 0.35));
                }
                if (i % 3 === 0) cv.text(hhmm(local(h.t, fc.offset)).slice(0, 2), X(i), cy + ch - 2, 16, t.dim, Object.assign({ align: 'center' }, L));
            });
            const pts = hs.map((h, i) => [X(i), Y(h.temperature_2m)]).filter((q) => isNum(q[1]));
            cv.polyline(pts, 3, t.warn);
            // the highest and lowest of the 24 hours, marked
            const iMax = hs.findIndex((h) => h.temperature_2m === Math.max.apply(null, temps)), iMin = hs.findIndex((h) => h.temperature_2m === Math.min.apply(null, temps));
            [[iMax, -10], [iMin, 26]].forEach((m) => {
                if (m[0] < 0) return;
                cv.circle(X(m[0]), Y(hs[m[0]].temperature_2m), 5, t.warn);
                cv.text(deg(hs[m[0]].temperature_2m), X(m[0]), Y(hs[m[0]].temperature_2m) + m[1], 18, t.text, Object.assign({ align: 'center' }, LB));
            });
            cv.text(tr('Temperature'), cx + cwid, cy + 4, 16, t.warn, Object.assign({ align: 'right' }, LB));
            cv.text(tr('Chance of rain'), cx + cwid, cy + 24, 16, icons.COLORS.rain, Object.assign({ align: 'right' }, LB));
        }

        function drawDays(cv, t) {
            const fc = st.fc, ds = daysAhead().slice(0, 7);
            const p = G.panel(cv, t, 24, TOP, 1552, 468, tr('7 days') + '  ·  ' + (st.place || ''), true);
            const ey = p.h - 468;
            const all = ds.reduce((a, d) => a.concat([d.temperature_2m_min, d.temperature_2m_max]), []).filter(isNum);
            const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
            const cw = 1504 / 7;
            ds.forEach((d, i) => {
                const x = 48 + cw * i + cw / 2, dt = local(d.t, fc.offset);
                if (i > 0) cv.fillRect(48 + cw * i, 100, 1, 382 + ey, withAlpha('#ffffff', 0.08));
                cv.text(dayName(d, i), x, 124, 24, i === 0 ? t.text : t.dim, Object.assign({ align: 'center' }, LB));
                cv.text(dt.getUTCDate() + ' ' + T.monthShort(lang(), dt.getUTCMonth()), x, 150, 18, t.dim, Object.assign({ align: 'center' }, L));
                icons.draw(cv, d.weather_code, 1, x, 206, 80);
                cv.text(fit(cv, T.weather(lang(), d.weather_code), cw - 16, 17, L), x, 272, 17, t.dim, Object.assign({ align: 'center' }, L));
                // high over low, with a bar for the day's range on the week's scale
                cv.text(deg(d.temperature_2m_max), x, 316, 36, t.text, Object.assign({ align: 'center' }, LB));
                const bx = x - 6, top = 330, bh = 66 + ey * 0.5;
                const Y = (v) => top + bh - (v - lo) / Math.max(1, hi - lo) * bh;
                cv.roundRect(bx, top, 12, bh, 6, withAlpha('#ffffff', 0.08));
                if (isNum(d.temperature_2m_max) && isNum(d.temperature_2m_min)) {
                    const y1 = Y(d.temperature_2m_max), y2 = Y(d.temperature_2m_min);
                    cv.roundRect(bx, y1, 12, Math.max(12, y2 - y1), 6, t.warn);
                }
                cv.text(deg(d.temperature_2m_min), x, top + bh + 34, 28, t.dim, Object.assign({ align: 'center' }, LB));
                const pp = d.precipitation_probability_max, mm = d.precipitation_sum;
                const rain = (isNum(pp) ? Math.round(pp) + ' %' : '--') + (isNum(mm) && mm >= 0.1 ? '  ' + mm.toFixed(1) + ' mm' : '');
                cv.text(rain, x, top + bh + 68, 18, isNum(pp) && pp >= 50 ? icons.COLORS.rain : t.dim, Object.assign({ align: 'center' }, LB));
                cv.text(isNum(d.wind_speed_10m_max) ? Math.round(d.wind_speed_10m_max) + ' km/h' : '', x, top + bh + 94, 16, t.dim, Object.assign({ align: 'center' }, L));
            });
        }

        /* ---------- frame ---------- */
        let shown = false;
        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            if (!st.fc) noData(cv, t);
            else if (page === 0) drawNow(cv, t);
            else if (page === 1) drawHourly(cv, t);
            else drawDays(cv, t);
            const badges = [demo ? { text: 'DEMO', color: 'warn' } : st.busy ? { text: '···', color: 'dim' } : st.error ? { text: tr('NO INTERNET'), color: 'warn' } : null,
                st.source === 'gps' ? { text: 'GPS', color: 'ok' } : null];
            G.frame(cv, t, PAGES.map(tr), page, badges);
            await ui.image('MAIN_GFX', cv);
            shown = true;
        }
        function redraw() { if (ui.isVisible && ui.isVisible('MAIN')) render().catch((e) => log.error('render', e)); }
        let lastSig = '', lastDraw = 0;
        function sig() { return [page, lang(), settings.get('theme'), st.fc && st.fc.at, st.busy, st.error, st.place, st.source, Math.round(st.outside || 0)].join('|'); }
        ctx.loop('MAIN', 2, () => {
            // an unchanged page is drawn again once a minute (the age, the hour moving on)
            if (sig() === lastSig && Date.now() - lastDraw < 60e3) return Promise.resolve();
            lastSig = sig(); lastDraw = Date.now();
            return render();
        }, { maxFps: 4 });

        function labels() {
            ui.text('BTN_REFRESH', tr('Refresh'));
            ui.text('BTN_PAGE', tr('Next page'));
            ui.text('BTN_SETTINGS', tr('Settings'));
        }
        ui.onClick('BTN_PAGE', () => { page = (page + 1) % PAGES.length; return render(); });
        ui.onClick('BTN_REFRESH', () => { st.nextTry = 0; return update('button'); });
        ctx.onTab((i) => { page = i; return render(); });
        if (ctx.onLayout) ctx.onLayout(redraw);
        settings.onChange((key) => {
            if (key === 'language') { labels(); rename(); }
            if (key === 'location' || key === 'fallback') { st.nextTry = 0; update('setting'); }
            lastSig = ''; redraw();
        });
        labels();

        /* ---------- home-screen widget ---------- */
        if (ctx.widget) {
            const spec = ctx.spec.startWidget || {};
            const ws = spec.size || [384, 256], k = spec.scale || 2, safe = spec.safe || [0.09, 0.17];
            const wc = new ScaledCanvas(ws[0], ws[1], k);
            const drawn = {};
            const wsig = () => [lang(), st.fc && st.fc.at, st.place, st.error ? 1 : 0, Math.floor(Date.now() / 600e3)].join('|');
            // (the kit writes the layout's fixed cells, app.json startWidget.cells, to each placed widget itself)
            ctx.widget.loop(1, (inst) => {
                widgetCells(inst, smallLines, bigLines);
                if (!inst.big) return null;
                const s = wsig();
                if (drawn[inst.spawnId] === s) return null;      // unchanged: nothing to push
                drawn[inst.spawnId] = s;
                return drawWidget(wc, ws[0], ws[1], safe).canvas;
            });
            // placed, shown again, resized: draw it afresh (and update if the forecast is old)
            ctx.widget.onChange(() => { Object.keys(drawn).forEach((k2) => delete drawn[k2]); Object.keys(wtext).forEach((k2) => delete wtext[k2]); if (due(Date.now())) update('widget'); });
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
        /*
         * Once per version, on the car: which home-screen widget layouts the HMI has and whether it draws their
         * picture through the dark-edged mask (kit/hmi_widgets.js, read-only). The result goes to the log and to
         * widget-layouts.txt, to look for a layout that shows the picture as it is.
         */
        if (!demo) setTimeout(() => {
            const fs = require('fs'), path = require('path');
            const mark = path.join(ctx.dataDir, 'widget-layouts.txt');
            try { if (fs.readFileSync(mark, 'utf8').indexOf('version ' + ctx.spec.version + '\n') === 0) return; } catch (e) { /* not yet */ }
            const HW = require('./kit/hmi_widgets');
            HW.scan({}).then((r) => {
                const txt = HW.text(r);
                try { fs.writeFileSync(mark, 'version ' + ctx.spec.version + '\n' + txt); } catch (e) { /* the log has it */ }
                txt.split('\n').filter((l) => l.trim()).slice(0, 400).forEach((l) => log.info('widget layouts: ' + l));
            }, (e) => log.warn('widget layouts: ' + e));
        }, 90000);
        function bigLines() {
            return { title: (st.place || sourceText()) + (st.error ? '  ·  ' + tr('no internet') : '') };
        }
        function smallLines() {
            if (!st.fc) return { title: tr('Weather'), line1: tr('No forecast yet'), line2: tr('Waiting for internet...') };
            const c = st.fc.current, today = daysAhead()[0] || {};
            // (the text cells show no degree sign)
            const dc = (v) => (isNum(v) ? Math.round(v) + ' C' : '--');
            return {
                title: dc(c.temperature_2m) + '  ' + T.weather(lang(), c.weather_code),
                line1: 'max ' + dc(today.temperature_2m_max) + '  min ' + dc(today.temperature_2m_min) + '  ·  ' + tr('Feels like') + ' ' + dc(c.apparent_temperature),
                line2: (st.place || sourceText()) + '  ·  ' + (st.error ? tr('no internet') : ageText()),
            };
        }
        /*
         * The HMI shows the widget's picture faded (more towards the edges, the top most) over the tile: white text,
         * light grey instead of the theme's dim, bold, larger, and everything a little further in from the top.
         */
        const WC = { text: '#ffffff', soft: '#e2e2e2', warn: '#ffb43c', line: withAlpha('#ffffff', 0.35) };
        function drawWidget(cv, w, h, safe) {
            cv.clear([0, 0, 0, 0]);
            const x0 = Math.round(w * (safe[0] + 0.05)), x1 = w - x0, y0 = Math.round(h * (safe[1] + 0.08)), y1 = h - Math.round(h * safe[1] * 0.7);
            const iw = x1 - x0;
            if (!st.fc) {
                cv.text(tr('No forecast yet'), w / 2, h / 2, 20, WC.text, Object.assign({ align: 'center' }, LB));
                cv.text(tr('Waiting for internet...'), w / 2, h / 2 + 26, 16, WC.soft, Object.assign({ align: 'center' }, LB));
                return cv;
            }
            const c = st.fc.current, today = daysAhead()[0] || {};
            // (the place is the layout's title, above the picture)
            const my = y0 + 44;
            icons.draw(cv, c.weather_code, c.is_day, x0 + 38, my - 10, 76);
            const tw = cv.text(isNum(c.temperature_2m) ? String(Math.round(c.temperature_2m)) : '--', x0 + 82, my + 16, 66, WC.text, { font: 'num', literal: true });
            cv.text('°', x0 + 84 + tw, my - 18, 26, WC.text, LB);
            const rx = x0 + 106 + tw;
            cv.text(fit(cv, T.weather(lang(), c.weather_code), x1 - rx, 18, LB), rx, my - 14, 18, WC.text, LB);
            cv.text('max ' + deg(today.temperature_2m_max) + '  min ' + deg(today.temperature_2m_min), rx, my + 8, 15, WC.soft, LB);
            cv.text(tr('Feels like') + ' ' + deg(c.apparent_temperature), rx, my + 28, 14, WC.soft, LB);
            // the next hours, every third
            const hs = hoursAhead(13).filter((x, i) => i > 0 && i % 3 === 0).slice(0, 4), cw = iw / 4, by = y1 - 46;
            cv.fillRect(x0, by - 8, iw, 1.5, WC.line);
            hs.forEach((hr, i) => {
                const x = x0 + cw * i + cw / 2;
                cv.text(hhmm(local(hr.t, st.fc.offset)), x, by + 10, 13, WC.soft, Object.assign({ align: 'center' }, LB));
                icons.draw(cv, hr.weather_code, hr.is_day, x - 15, by + 28, 26);
                cv.text(deg(hr.temperature_2m), x + 15, by + 34, 16, WC.text, Object.assign({ align: 'center' }, LB));
            });
            return cv;
        }
        // exposed for the preview tool (kit/tools/preview_widget.js)
        if (process.env.WEATHER_WIDGET_OUT) {
            const spec = ctx.spec.startWidget || {}, ws = spec.size || [384, 256];
            const png = drawWidget(new ScaledCanvas(ws[0], ws[1], spec.scale || 2), ws[0], ws[1], spec.safe || [0.09, 0.17]).canvas.png();
            require('fs').writeFileSync(process.env.WEATHER_WIDGET_OUT, png);
        }

        if (due(Date.now())) update('start');
        await render();
        log.info('Weather ready (' + (demo ? 'sample data' : st.fc ? 'forecast from ' + new Date(st.fc.at).toISOString() : 'no forecast yet') + ')');
    },
});
