'use strict';
/**
 * weather.js - the forecast from Open-Meteo (open-meteo.com: free, no account, no key; data CC BY 4.0)
 * and the place's name from OpenStreetMap's Nominatim, over the internet mgu-uplink gives the app
 * (package.json "mguInternet": the kit resolves names through the uplink's DNS, kit/runtime/uplink.js).
 * HTTPS through kit/runtime/tls_dates.js: a head unit whose clock is off still connects, every
 * certificate is checked all the same. Node 8.
 *
 *   fetchForecast(lat, lon, { lang }) -> Promise<forecast>     (parse() below for its shape)
 *   placeName(lat, lon, lang)         -> Promise<string|null>
 *   Cache(dataDir)                     the last forecast and the place names, kept between starts
 *
 * Times come as Unix seconds plus the place's UTC offset, so days and hours are the place's own,
 * whatever time zone the head unit's clock is set to.
 */
const fs = require('fs');
const path = require('path');
let tls = null;
try { tls = require('./kit/tls_dates'); } catch (e) { tls = null; }
const https = require('https');
const { URL } = require('url');     // (Node 8: not a global yet)

const UA = 'idrive7-weather/1.0 (BMW iDrive 7 head-unit weather app)';
const TIMEOUT_MS = 20000;

function getJson(url, headers) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const opts = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', timeout: TIMEOUT_MS,
            headers: Object.assign({ 'User-Agent': UA, Accept: 'application/json' }, headers || {}) };
        let done = false;
        const fail = (e) => { if (!done) { done = true; reject(e); } };
        const req = (tls ? tls.request : https.request)(opts, (res) => {
            const chunks = [];
            let size = 0;
            res.on('data', (c) => { size += c.length; if (size > 2 * 1024 * 1024) { req.abort(); fail(new Error('answer too big')); } else chunks.push(c); });
            res.on('end', () => {
                if (done) return;
                const body = Buffer.concat(chunks).toString('utf8');
                if (res.statusCode !== 200) { done = true; return reject(new Error('HTTP ' + res.statusCode + ' ' + body.slice(0, 160))); }
                try { done = true; resolve(JSON.parse(body)); } catch (e) { reject(new Error('bad JSON: ' + e.message)); }
            });
            res.on('error', fail);
        });
        req.on('error', fail);
        req.on('timeout', () => { req.abort(); fail(new Error('timed out')); });
        req.end();
    });
}

const CURRENT = ['temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'is_day', 'precipitation', 'weather_code',
    'cloud_cover', 'pressure_msl', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'];
const HOURLY = ['temperature_2m', 'precipitation_probability', 'precipitation', 'weather_code', 'is_day'];
const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'sunrise', 'sunset', 'uv_index_max',
    'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max'];

function forecastUrl(lat, lon) {
    const r = (x) => (Math.round(x * 100) / 100).toFixed(2);      // about 1 km: the model grid is coarser anyway
    return 'https://api.open-meteo.com/v1/forecast?latitude=' + r(lat) + '&longitude=' + r(lon) +
        '&current=' + CURRENT.join(',') + '&hourly=' + HOURLY.join(',') + '&daily=' + DAILY.join(',') +
        '&timezone=auto&timeformat=unixtime&forecast_days=7&wind_speed_unit=kmh';
}

/** Open-Meteo's answer -> { at, lat, lon, offset, tz, current, hourly: [..], daily: [..] }. */
function parse(j, now) {
    const cols = (block, names) => {
        const b = j[block] || {}, t = b.time || [];
        return t.map((time, i) => {
            const o = { t: time };
            names.forEach((n) => { o[n] = b[n] ? b[n][i] : null; });
            return o;
        });
    };
    const c = j.current || {};
    const cur = { t: c.time };
    CURRENT.forEach((n) => { cur[n] = c[n] != null ? c[n] : null; });
    return {
        at: now || Date.now(), lat: j.latitude, lon: j.longitude, elevation: j.elevation,
        offset: j.utc_offset_seconds || 0, tz: j.timezone || '',
        current: cur, hourly: cols('hourly', HOURLY), daily: cols('daily', DAILY),
    };
}

function fetchForecast(lat, lon) {
    return getJson(forecastUrl(lat, lon)).then((j) => {
        if (j.error) throw new Error(j.reason || 'Open-Meteo error');
        return parse(j);
    });
}

/** The town (or village, municipality) at a position, in the app's language; null if none. */
function placeName(lat, lon, lang) {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=' +
        lat.toFixed(3) + '&lon=' + lon.toFixed(3) + '&accept-language=' + (lang === 'en' ? 'en' : 'ro');
    return getJson(url).then((j) => {
        const a = (j && j.address) || {};
        return a.city || a.town || a.village || a.municipality || a.suburb || a.county || (j && j.name) || null;
    });
}

/** Distance in km between two positions (haversine). */
function km(a, b) {
    if (!a || !b) return Infinity;
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** The last forecast and the place names looked up, in data/forecast.json and data/places.json. */
class Cache {
    constructor(dataDir, log) {
        this.dir = dataDir; this.log = log;
        this.forecast = this._read('forecast.json');
        this.places = this._read('places.json') || [];
    }
    _read(f) { try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch (e) { return null; } }
    _write(f, v) {
        if (!this.dir) return;
        try { const p = path.join(this.dir, f); fs.writeFileSync(p + '.tmp', JSON.stringify(v)); fs.renameSync(p + '.tmp', p); } catch (e) { if (this.log) this.log.warn('save ' + f + ': ' + e); }
    }
    setForecast(fc) { this.forecast = fc; this._write('forecast.json', fc); }
    /** A name already looked up within 2 km of here, in this language. */
    place(pos, lang) { const p = this.places.find((x) => x.lang === lang && km(x, pos) < 2); return p ? p.name : null; }
    addPlace(pos, lang, name) {
        this.places = [{ lat: Math.round(pos.lat * 1000) / 1000, lon: Math.round(pos.lon * 1000) / 1000, lang, name }]
            .concat(this.places.filter((x) => !(x.lang === lang && km(x, pos) < 2))).slice(0, 40);
        this._write('places.json', this.places);
    }
}

module.exports = { fetchForecast, placeName, parse, forecastUrl, km, Cache, getJson };
