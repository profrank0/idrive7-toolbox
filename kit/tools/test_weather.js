'use strict';
/**
 * test_weather.js - checks for apps/fa_weather without a car or the internet:
 * the GPS decoding, Open-Meteo's answer parsed, the place cache, the texts in both languages,
 * the weather symbols drawn for every code, and that the app's code parses as the head unit's
 * Node 8 can run it (ES2018 at most: no optional chaining, no "catch {}" without a name).
 *
 *   node kit/tools/test_weather.js            (needs: npm i acorn, for the Node 8 check; skipped without it)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'fa_weather');
// the app requires './kit/...' as it is laid out in the package: point that at kit/runtime
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
    if (req.startsWith('./kit/') && parent && parent.filename && parent.filename.startsWith(APP)) {
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent, ...rest);
    }
    return origResolve.call(this, req, parent, ...rest);
};

let fails = 0, n = 0;
function ok(cond, what) { n++; if (!cond) { fails++; console.log('  FAIL ' + what); } }
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

/* ---------- gps.js ---------- */
console.log('gps decode');
const { decode, Gps } = require(path.join(APP, 'gps.js'));
let d = decode({ latitude: 44.4268, longitude: 26.1025, coordinatesValid: true, heading: 90 }, 'currentLocation');
ok(near(d.lat, 44.4268) && near(d.lon, 26.1025), 'flat currentLocation');
d = decode({ position: { wgs84Coordinate: { latitude: 45.1, longitude: 25.2 } }, coordinatesValid: true }, 'currentLocation');
ok(near(d.lat, 45.1) && near(d.lon, 25.2), 'nested currentLocation');
d = decode({ latitude: 444268000, longitude: 261025000 }, 'currentLocation');
ok(near(d.lat, 44.4268) && near(d.lon, 26.1025), 'scaled 1e7');
ok(decode({ latitude: 44, longitude: 26, coordinatesValid: false }, 'currentLocation').error, 'invalid flag refused');
ok(decode({ latitude: 0, longitude: 0 }, 'currentLocation').error === 'zero', '0,0 refused');
ok(decode({ fixType: 'NO_FIX', position: { latitude: 44, longitude: 26 } }, 'rawPositionData').error === 'no fix', 'no fix refused');
d = decode({ fixType: 'FIX_3D', position: { latitude: 46.77, longitude: 23.62 } }, 'rawPositionData');
ok(near(d.lat, 46.77), 'rawPositionData 3D fix');
ok(decode(null, 'currentLocation').error === 'empty', 'empty');
ok(decode({ entrancePoints: [{ latitude: 1, longitude: 2 }] }, 'currentLocation').error === 'no coordinates', 'arrays are not searched');

console.log('gps class');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fa_weather-'));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };
let g = new Gps(null, quiet, tmp);
ok(g.fix() === null, 'no fix at first');
g._sample('currentLocation', { latitude: 44.43, longitude: 26.1 });
ok(g.fix() && g.fix().source === 'currentLocation' && g.live(), 'live fix from currentLocation');
g._sample('rawPositionData', { fixType: 3, position: { latitude: 50, longitude: 10 } });
ok(near(g.fix().lat, 44.43), 'backup ignored while the primary is fresh');
const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'last-position.json'), 'utf8'));
ok(saved.lat === 44.43 && saved.lon === 26.1, 'position saved (rounded)');
g = new Gps(null, quiet, tmp);
ok(g.fix() && g.fix().source === 'saved' && !g.live(), 'saved position after a restart, not live');

/* ---------- weather.js ---------- */
console.log('weather');
const W8 = require(path.join(APP, 'weather.js'));
const url = W8.forecastUrl(44.42681, 26.10251);
ok(/latitude=44\.43&longitude=26\.10/.test(url), 'position rounded to 0.01 in the URL');
['current=', 'hourly=', 'daily=', 'timeformat=unixtime', 'timezone=auto', 'forecast_days=7', 'wind_gusts_10m', 'precipitation_probability_max']
    .forEach((p) => ok(url.indexOf(p) >= 0, 'URL has ' + p));
const answer = {
    latitude: 44.4375, longitude: 26.125, utc_offset_seconds: 7200, timezone: 'Europe/Bucharest', elevation: 80,
    current: { time: 1765270800, temperature_2m: 3.1, weather_code: 61, is_day: 1, wind_speed_10m: 11.2, wind_direction_10m: 200 },
    hourly: { time: [1765270800, 1765274400], temperature_2m: [3.1, 3.6], weather_code: [61, 63], precipitation_probability: [60, 75], is_day: [1, 1] },
    daily: { time: [1765231200], temperature_2m_max: [5.2], temperature_2m_min: [-1.4], sunrise: [1765258080], sunset: [1765293720], weather_code: [63] },
};
const fc = W8.parse(answer, 1000);
ok(fc.at === 1000 && fc.offset === 7200 && fc.tz === 'Europe/Bucharest', 'parse: header');
ok(fc.current.temperature_2m === 3.1 && fc.current.weather_code === 61 && fc.current.pressure_msl === null, 'parse: current (missing = null)');
ok(fc.hourly.length === 2 && fc.hourly[1].precipitation_probability === 75 && fc.hourly[1].precipitation === null, 'parse: hourly');
ok(fc.daily.length === 1 && fc.daily[0].temperature_2m_min === -1.4 && fc.daily[0].sunrise === 1765258080, 'parse: daily');
ok(near(W8.km({ lat: 44.4268, lon: 26.1025 }, { lat: 46.7712, lon: 23.6236 }), 324, 5), 'km Bucharest - Cluj about 324');
const cache = new W8.Cache(tmp, quiet);
cache.addPlace({ lat: 44.43, lon: 26.1 }, 'ro', 'București');
ok(cache.place({ lat: 44.435, lon: 26.105 }, 'ro') === 'București', 'place found within 2 km');
ok(cache.place({ lat: 44.43, lon: 26.1 }, 'en') === null, 'place per language');
ok(cache.place({ lat: 44.6, lon: 26.1 }, 'ro') === null, 'not 19 km away');
cache.setForecast(fc);
ok(new W8.Cache(tmp, quiet).forecast.current.temperature_2m === 3.1, 'forecast kept between starts');

/* ---------- the requests, answered by a stub (no internet here) ---------- */
async function requests() {
    console.log('requests');
    const tlsMod = require(path.join(ROOT, 'kit', 'runtime', 'tls_dates.js'));
    const { EventEmitter } = require('events');
    const real = tlsMod.request, seen = [];
    const reply = (status, body) => (opts, cb) => {
        seen.push(opts);
        const req = new EventEmitter();
        req.end = () => setImmediate(() => {
            const res = new EventEmitter(); res.statusCode = status; cb(res);
            res.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))); res.emit('end');
        });
        req.abort = () => {};
        return req;
    };
    tlsMod.request = reply(200, answer);
    const f = await W8.fetchForecast(44.43, 26.1);
    ok(f.current.temperature_2m === 3.1 && f.daily.length === 1, 'fetchForecast parses the answer');
    ok(seen[0].hostname === 'api.open-meteo.com' && seen[0].port === 443 && /^\/v1\/forecast\?/.test(seen[0].path), 'asks api.open-meteo.com over HTTPS');
    ok(/idrive7-weather/.test(seen[0].headers['User-Agent']), 'sends a User-Agent');
    tlsMod.request = reply(200, { address: { town: 'Berceni', county: 'Ilfov' } });
    ok(await W8.placeName(44.31, 26.18, 'ro') === 'Berceni', 'placeName: town');
    ok(/accept-language=ro/.test(seen[1].path) && seen[1].hostname === 'nominatim.openstreetmap.org', 'placeName asks Nominatim in the language');
    tlsMod.request = reply(400, { error: true, reason: 'bad' });
    let err = null; try { await W8.fetchForecast(1, 2); } catch (e) { err = e; }
    ok(err && /HTTP 400/.test(err.message), 'an HTTP error is an error');
    tlsMod.request = reply(200, 'not json');
    err = null; try { await W8.fetchForecast(1, 2); } catch (e) { err = e; }
    ok(err && /bad JSON/.test(err.message), 'bad JSON is an error');
    tlsMod.request = real;
}

/* ---------- texts.js ---------- */
console.log('texts');
const T = require(path.join(APP, 'texts.js'));
ok(T.tr('ro', 'Feels like') === 'Se simte ca' && T.tr('en', 'Feels like') === 'Feels like', 'tr');
ok(T.weather('ro', 95) === 'Furtună' && T.weather('en', 0) === 'Clear sky', 'weather words');
ok(T.compass('ro', 270) === 'V' && T.compass('en', 315) === 'NW' && T.compass('ro', 359) === 'N', 'compass');
ok(T.day('ro', 6) === 'Sâmbătă' && T.dayShort('en', 1) === 'Mon', 'days');
// every string main.js asks for has a Romanian text
const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
const asked = new Set();
main.replace(/\btr\('([^']+)'\)/g, (m, s) => asked.add(s));
['Now', 'Hourly', '7 days'].forEach((s) => asked.add(s));
asked.forEach((s) => ok(Object.prototype.hasOwnProperty.call(T.RO, s), 'Romanian text for "' + s + '"'));
// and the fonts have every letter of them
const fonts = ['label', 'bold'].map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'kit', 'runtime', 'fonts', f + '.json'), 'utf8')));
const letters = new Set();
Object.keys(T.RO).forEach((k) => { for (const ch of T.RO[k]) letters.add(ch); });
Object.keys(T.WMO).forEach((k) => { for (const ch of T.WMO[k][1]) letters.add(ch); });
['Duminică', 'Marți', 'Sâmbătă', 'București', 'Iași', 'Timișoara', 'Constanța', 'Brașov', 'Galați', 'Ploiești', 'Pitești', 'ACUM', 'PE ORE', '7 ZILE']
    .forEach((w) => { for (const ch of w) letters.add(ch); });
fonts.forEach((f) => f.sizes.filter((s) => s.glyphs[String('q'.codePointAt(0))]).forEach((s) => {
    letters.forEach((ch) => ok(s.glyphs[String(ch.codePointAt(0))], f.family + ' ' + s.size + ' has "' + ch + '"'));
}));

/* ---------- icons.js: every code draws on both canvases ---------- */
console.log('icons');
const icons = require(path.join(APP, 'icons.js'));
const { Canvas, ScaledCanvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas.js'));
const codes = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99, null, 7];
[new Canvas(200, 200), new ScaledCanvas(100, 100, 2)].forEach((cv) => codes.forEach((c) => [0, 1].forEach((day) => {
    let err = null;
    try { cv.clear([0, 0, 0, 0]); icons.draw(cv, c, day, 50, 50, 80); } catch (e) { err = e; }
    ok(!err, 'icon ' + c + (day ? ' day' : ' night') + (err ? ': ' + err.message : ''));
})));
ok(icons.kind(0, 0) === 'moon' && icons.kind(0, 1) === 'sun' && icons.kind(95, 1) === 'storm', 'kinds');
// the GPU recorder has quad, circle, line, roundRect: icons.js must use nothing else
const src = fs.readFileSync(path.join(APP, 'icons.js'), 'utf8');
ok(!/cv\.(convex|triangle|stroke)\(/.test(src), 'icons use only calls the GPU recorder has');

/* ---------- Node 8 ---------- */
console.log('node 8 syntax');
let acorn = null;
try { acorn = require('acorn'); } catch (e) { console.log('  (acorn not installed: skipped)'); }
if (acorn) {
    fs.readdirSync(APP).filter((f) => f.endsWith('.js')).forEach((f) => {
        let err = null;
        try { acorn.parse(fs.readFileSync(path.join(APP, f), 'utf8'), { ecmaVersion: 2018, sourceType: 'script' }); } catch (e) { err = e; }
        ok(!err, f + ' parses as ES2018' + (err ? ': ' + err.message : ''));
    });
    // and no globals or methods Node 8 lacks (URL is fine once required from 'url')
    fs.readdirSync(APP).filter((f) => f.endsWith('.js')).forEach((f) => {
        const s = fs.readFileSync(path.join(APP, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        ok(!/\bnew URL\(/.test(s) || /require\('url'\)/.test(s), f + ': URL required from url');
        ok(!/\b(URLSearchParams|fetch\(|globalThis|structuredClone|Object\.fromEntries)|\.(flat|flatMap|matchAll)\(|\.at\(-/.test(s), f + ': no API newer than Node 8');
    });
}

requests().catch((e) => ok(false, 'requests: ' + e.stack)).then(() => {
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
});
