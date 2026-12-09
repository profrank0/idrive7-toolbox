'use strict';
/**
 * gps.js - the car's own position, from the navigation's SOME/IP interface
 * de.bmw.infotainment.navigation.positioning.Positioning (instance Main_Instance):
 *
 *   currentLocation   the navigation's position (WGS-84 latitude / longitude in degrees, coordinatesValid)
 *   rawPositionData   the GNSS receiver's (fixType, position); used when the first is missing or stale
 *
 * The interface and its fields are the ones bmw-hud-nav reads on iDrive 7 (github.com/bigfu-99/bmw-hud-nav,
 * MIT); the decoding below follows its car_gps_stub.js: the structs may arrive flat or nested
 * (position / coordinate / location ...), so the latitude and longitude are looked for at any depth.
 *
 *   const gps = new Gps(ctx.signals, log, dataDir);
 *   gps.start();
 *   gps.fix()   -> { lat, lon, at, source } | null    the newest good position (also the last one saved)
 *   gps.live()  -> true while the car keeps sending good positions
 *
 * The newest position is saved in data/last-position.json (rounded to about 100 m, at most once a minute),
 * so the forecast is for the right place again right after a restart, before the car has a fix.
 * Nothing leaves the car but that rounded position, sent to the weather and place-name services.
 */
const fs = require('fs');
const path = require('path');

const IFACE = 'de.bmw.infotainment.navigation.positioning.Positioning';
const INSTANCE = 'Main_Instance';
const PRIMARY = 'currentLocation', BACKUP = 'rawPositionData';
const STALE_MS = 10 * 1000;            // the navigation sends about once a second; older than this = no live fix
const SAVE_MS = 60 * 1000;
const NEST = ['position', 'coordinate', 'coordinates', 'wgs84', 'wgs84Coordinate', 'wgs84Coordinate3D', 'Wgs84Coordinate3D',
    'location', 'geoLocation', 'GeoLocation', 'baseLocation', 'BaseLocation', 'guidableLocation', 'GuidableLocation',
    'value', '_value', 'data', 'payload'];

function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'object' && v.value != null) v = v.value;
    const n = Number(v);
    return isFinite(n) ? n : null;
}
function boolish(v) {
    if (v === true || v === false) return v;
    if (v === 1 || v === '1' || v === 'true') return true;
    if (v === 0 || v === '0' || v === 'false') return false;
    return null;
}

/** { lat, lon, valid } found anywhere in a struct (arrays are skipped: entrance points, boxes). */
function findLatLon(o, depth) {
    if (!o || typeof o !== 'object' || Array.isArray(o) || Buffer.isBuffer(o) || depth > 8) return null;
    let valid = boolish(o.coordinatesValid);
    if (valid == null) valid = boolish(o.valid);
    const lat = num(o.latitude != null ? o.latitude : o.lat), lon = num(o.longitude != null ? o.longitude : o.lon);
    if (lat != null && lon != null) return { lat, lon, valid };
    const keys = NEST.concat(Object.keys(o).filter((k) => NEST.indexOf(k) < 0));
    for (const k of keys) {
        const hit = findLatLon(o[k], depth + 1);
        if (hit) { if (hit.valid == null) hit.valid = valid; return hit; }
    }
    return null;
}

/** Degrees as the schema says; scaled integers (1e7 .. 1e5) and radians are recognised too. */
function toDegrees(lat, lon) {
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        for (const k of [1e7, 1e6, 1e5, 3600000]) {
            const a = lat / k, b = lon / k;
            if (Math.abs(a) <= 90 && Math.abs(b) <= 180 && (Math.abs(a) >= 1 || Math.abs(b) >= 1)) return [a, b];
        }
        return null;
    }
    return [lat, lon];
}

function fixType(o) {
    const v = o && o.fixType;
    if (v == null) return null;
    if (typeof v === 'string') { const s = v.toUpperCase(); if (s === 'NO_FIX' || s === 'NONE') return 0; return num(v) == null ? 2 : num(v); }
    return num(v);
}

/** One sample of either field -> { lat, lon } or { error }. */
function decode(value, field) {
    if (value == null || typeof value !== 'object') return { error: 'empty' };
    if (field === BACKUP && fixType(value) === 0) return { error: 'no fix' };
    const hit = findLatLon(value, 0);
    if (!hit) return { error: 'no coordinates' };
    if (hit.valid === false) return { error: 'coordinatesValid=false' };
    const d = toDegrees(hit.lat, hit.lon);
    if (!d) return { error: 'out of range' };
    if (d[0] === 0 && d[1] === 0) return { error: 'zero' };
    return { lat: d[0], lon: d[1] };
}

class Gps {
    constructor(signals, log, dataDir) {
        this.signals = signals; this.log = log;
        this.file = dataDir ? path.join(dataDir, 'last-position.json') : null;
        this.last = null; this.lastAt = { [PRIMARY]: 0, [BACKUP]: 0 };
        this.savedAt = 0; this.error = null; this.available = false; this.logged = {};
        this.listeners = [];
        try { const s = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (isFinite(s.lat) && isFinite(s.lon)) this.last = { lat: s.lat, lon: s.lon, at: s.at || 0, source: 'saved' }; } catch (e) { /* none yet */ }
    }
    onFix(fn) { this.listeners.push(fn); }
    async start() {
        if (!this.signals || !this.signals.watch) { this.error = 'no SOME/IP'; return; }
        const handlers = {};
        [PRIMARY, BACKUP].forEach((f) => { handlers[f] = (v) => this._sample(f, v); });
        const sub = await this.signals.watch(IFACE, INSTANCE, handlers, this.log, { pollMs: 15000 });
        this.sub = sub;
        if (sub.error) { this.error = sub.error; this.log.warn('gps: ' + sub.error); }
    }
    _sample(field, v) {
        const d = decode(v, field), now = Date.now();
        if (d.error) {
            // say why once per field and reason, not every second
            if (!this.logged[field + d.error]) { this.logged[field + d.error] = true; this.log.info('gps ' + field + ': ' + d.error); }
            return;
        }
        // the backup only while the primary is quiet
        if (field === BACKUP && now - this.lastAt[PRIMARY] < STALE_MS) { this.lastAt[BACKUP] = now; return; }
        this.lastAt[field] = now;
        const first = !this.last || this.last.source === 'saved';
        this.last = { lat: d.lat, lon: d.lon, at: now, source: field };
        if (first) this.log.info('gps: first fix from ' + field);
        if (now - this.savedAt > SAVE_MS) this._save();
        this.listeners.forEach((fn) => { try { fn(this.last); } catch (e) { this.log.error('gps listener', e); } });
    }
    _save() {
        if (!this.file || !this.last) return;
        this.savedAt = Date.now();
        // about 100 m is plenty for the weather, and keeps the exact place off the disk
        const r = (x) => Math.round(x * 1000) / 1000;
        try {
            fs.writeFileSync(this.file + '.tmp', JSON.stringify({ lat: r(this.last.lat), lon: r(this.last.lon), at: this.last.at }));
            fs.renameSync(this.file + '.tmp', this.file);
        } catch (e) { this.log.warn('gps save: ' + e); }
    }
    /** The newest good position, live or saved; null when there has never been one. */
    fix() { return this.last; }
    live() { const now = Date.now(); return now - this.lastAt[PRIMARY] < STALE_MS || now - this.lastAt[BACKUP] < STALE_MS; }
}

module.exports = { Gps, decode, IFACE, INSTANCE };
