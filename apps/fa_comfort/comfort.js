'use strict';
/**
 * comfort.js - what the app does with the seats, with or without its screen: the two seats (seats.js), their
 * memories, the seat heating it holds and renews, automatic heating in the cold, and the rules for moving
 * (the driver's seat only standing, the passenger's while driving only when allowed in the settings).
 *
 * Seat heating set by diagnosis lasts about two minutes in the module: a level the app set is written again
 * every minute while the app holds it. The app lets go of it as soon as the seat reports another level (someone
 * pressed the seat-heating button in the car), when it is switched off here, or when an automatic heating's
 * time is over (then it is switched off).
 *
 * Automatic heating (settings): once per drive, in its first minutes after the car is ready to drive
 * (VehicleCondition 8 / 10 - never with the engine off), when it is colder outside than the threshold and the
 * seat is not heating already: the chosen level for the chosen minutes, per seat.
 */
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const { Seat, AXES } = require('./seats');

const RENEW_MS = 60000, HEAT_POLL_MS = 15000, AUTO_WINDOW_MS = 10 * 60000, HOLD_MAX_MS = 25000;
const SIDES = ['driver', 'passenger'];

class Comfort extends EventEmitter {
    /** o = { signals, log, settings, dataDir, demo, diag (a Diag or the demo's FakeDiag), now } */
    constructor(o) {
        super();
        this.o = o; this.log = o.log; this.settings = o.settings;
        this.speed = null; this.outside = null; this.vc = null; this.vcAt = 0;
        this.ready = false; this.readyAt = 0; this.autoDone = {};
        this.hold = {};                   // per side: { level, setAt, until, auto }
        this.held = null;                 // the axis a finger holds: { side, axis, dir, since, timer }
        this.file = path.join(o.dataDir || '.', 'memories.json');
        this.mem = this._load();
        this.seats = {};
        this.status = {};
        this.timers = [];
    }
    now() { return this.o.now ? this.o.now() : Date.now(); }
    _changed() { this.emit('change'); }

    async init() {
        const o = this.o;
        if (!o.diag) {
            const { Diag } = require('./kit/diag');
            o.diag = await new Diag(o.signals, this.log).init();
            o.diag.quiet = true; o.diag.busyLog = false;
        }
        const opts = { allowed: (s) => this.allowed(s).ok, pwm: () => Number(this.settings.get('motor_speed')) || 100, onChange: () => this._changed() };
        SIDES.forEach((s) => { this.seats[s] = new Seat(o.diag, s, this.log, opts); });
        if (!o.demo && o.signals && o.signals.watch) this._watch();
        if (o.demo) { this.speed = 0; this.outside = 3; this.vc = 10; this._ready(true); }
        this._probe().catch((e) => this.log.error('probe', e));
        this.timers.push(setInterval(() => this._heatTick().catch((e) => this.log.error('heat', e)), HEAT_POLL_MS));
        return this;
    }
    stop() { this.timers.forEach(clearInterval); this.release(); SIDES.forEach((s) => this.seats[s] && this.seats[s].stopAll('app closed').catch(() => {})); }

    _watch() {
        const sg = this.o.signals, log = this.log;
        sg.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2: (v) => {
                const r = v && v.speedVehicleCentreOfGravity;
                this.speed = typeof r === 'number' && r !== 65535 ? r * 0.015625 : null;
                // moving: the driver's seat stops (seats.js asks allowed() every step too)
                if (!this.allowed('driver').ok && this.seats.driver && (this.seats.driver.moving || this.seats.driver.recalling)) this.seats.driver.stopAll('car moving').catch(() => {});
                if (!this.allowed('passenger').ok && this.seats.passenger && (this.seats.passenger.moving || this.seats.passenger.recalling)) this.seats.passenger.stopAll('car moving').catch(() => {});
            },
        }, log).catch(() => {});
        sg.watch('de.bmw.infrastructure.EnvironmentalInformation', '1', {
            ExteriorTemperature: (v) => { const r = v && v.temperatureExterior; this.outside = typeof r === 'number' && r !== 255 ? r * 0.5 - 40 : null; this._auto(); },
        }, log).catch(() => {});
        sg.watch('de.bmw.infrastructure.VehicleCondition', '1', {
            VehicleCondition: (v) => {
                const raw = v && v.statusConditionVehicle;
                const named = { WOHNEN: 5, PRUEFEN_ANALYSE_DIAGNOSE: 7, FAHRBEREITSCHAFT_HERSTELLEN: 8, FAHREN: 10, FAHRBEREITSCHAFT_BEENDEN: 12 };
                const n = typeof raw === 'string' && named[raw.toUpperCase()] !== undefined ? named[raw.toUpperCase()] : Number(raw);
                this.vc = Number.isInteger(n) ? n : null; this.vcAt = this.now();
                this._ready(n === 8 || n === 10, n >= 1 && n <= 5);
            },
        }, log).catch(() => {});
    }
    /** drive-ready now (on) / off for sure (off): a new drive starts at off -> on */
    _ready(on, off) {
        if (on && !this.ready) { this.ready = true; this.readyAt = this.now(); this.autoDone = {}; this.log.info('drive-ready'); this._auto(); }
        else if (off && this.ready) { this.ready = false; this.log.info('vehicle off'); }
        this._changed();
    }

    /** The seat modules sleep for a moment after the car wakes: ask again a few times. */
    async _probe() {
        for (let i = 0; i < 8; i++) {
            const left = SIDES.filter((s) => this.seats[s].found !== true);
            if (!left.length) break;
            for (const s of left) await this.seats[s].probe();
            if (SIDES.every((s) => this.seats[s].found === true)) break;
            await new Promise((r) => setTimeout(r, 4000));
        }
        this._auto();
        this._changed();
    }

    /* ---------- moving ---------- */
    allowed(side) {
        const moving = this.speed === null ? null : this.speed >= 3;
        if (side === 'passenger') {
            if (moving === false || this.settings.get('passenger_driving')) return { ok: true };
            return { ok: false, why: moving === null ? 'speed unknown' : 'moving passenger' };
        }
        if (moving === false) return { ok: true };
        return { ok: false, why: moving === null ? 'speed unknown' : 'moving driver' };
    }
    /** "plus" of the motor for the button's direction (+1 forward / up), the setting may turn an axis round */
    _dir(axis, dir) { return this.settings.get('inv_' + axis) ? -dir : dir; }

    /** A finger on a move button: the seat moves until release() (or HOLD_MAX_MS). */
    press(side, axis, dir) {
        this.release();
        const seat = this.seats[side];
        if (!seat) return;
        seat.recalling = null;
        const d = this._dir(axis, dir);
        const h = { side, axis, dir, since: this.now(), started: false };
        // renewed while it runs; once the seat stopped it by itself (end of travel, time, the car moving) the
        // finger has to lift and press again
        h.timer = setInterval(() => {
            if (this.held !== h || !h.started) return;
            if (this.now() - h.since > HOLD_MAX_MS || !seat.moving || seat.moving.axis !== axis) { this.release(); return; }
            seat.jog(axis, d).catch(() => {});
        }, 300);
        this.held = h;
        seat.jog(axis, d).then((ok) => { if (this.held === h) { if (ok) h.started = true; else this.release(); } }, () => this.release());
        this._changed();
    }
    release() {
        const h = this.held;
        if (!h) return;
        this.held = null;
        clearInterval(h.timer);
        const seat = this.seats[h.side];
        if (seat && seat.moving && seat.moving.axis === h.axis) seat.stop('released').catch(() => {});
        this._changed();
    }
    /** The controller's press on a move button: a short nudge. */
    nudge(side, axis, dir) {
        const seat = this.seats[side];
        if (seat) { seat.recalling = null; seat.jog(axis, this._dir(axis, dir), 700).catch(() => {}); }
    }
    stopSeat(side) { this.release(); const s = this.seats[side]; if (s) return s.stopAll('stop button'); }

    /* ---------- memories ---------- */
    _load() { try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { return { driver: {}, passenger: {} }; } }
    _save() {
        try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.mem)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { this.log.warn('memories: ' + e); }
    }
    memory(side, n) { return (this.mem[side] || {})[n] || null; }
    async saveMemory(side, n) {
        const seat = this.seats[side];
        const p = seat && await seat.readPositions();
        if (!p || !Object.keys(p).length) return false;
        this.mem[side] = this.mem[side] || {};
        this.mem[side][n] = Object.assign({ at: Date.now() }, p);
        this._save();
        this._changed();
        return true;
    }
    async recall(side, n) {
        const seat = this.seats[side], m = this.memory(side, n);
        if (!seat || !m) return false;
        if (seat.recalling) { await seat.stopAll('recall stopped'); return false; }
        const a = this.allowed(side);
        if (!a.ok) { seat._fail(a.why); return false; }
        this.release();
        this.status[side] = { recall: n };
        this._changed();
        const target = {};
        AXES.forEach((x) => { if (m[x] !== undefined) target[x] = m[x]; });
        const ok = await seat.recall(target);
        this.status[side] = ok ? { recalled: n, at: this.now() } : null;
        this._changed();
        return ok;
    }

    /* ---------- seat heating ---------- */
    heatLevel(side) { const s = this.seats[side]; return s && s.heat ? s.heat.level : null; }
    async setHeat(side, level, o) {
        const seat = this.seats[side];
        if (!seat || !seat.found) return false;
        o = o || {};
        const ok = await seat.setHeat(level);
        if (!ok) return false;
        if (level > 0) this.hold[side] = { level, setAt: this.now(), until: o.minutes ? this.now() + o.minutes * 60000 : null, auto: !!o.auto };
        else delete this.hold[side];
        this.log.info(side + ' heating ' + level + (o.auto ? ' (auto, ' + o.minutes + ' min)' : ''));
        this._changed();
        return true;
    }
    async _heatTick() {
        for (const side of SIDES) {
            const seat = this.seats[side];
            if (!seat || seat.found !== true || seat.moving) continue;
            const h = this.hold[side], now = this.now();
            const cur = await seat.readHeat();
            if (!h) continue;
            if (h.until && now >= h.until) { this.log.info(side + ' automatic heating over'); delete this.hold[side]; await seat.setHeat(0); continue; }
            // someone changed it in the car: theirs now
            if (cur && cur.level !== null && cur.level !== h.level && now - h.setAt > 5000) { this.log.info(side + ' heating changed in the car (' + cur.level + '): let go'); delete this.hold[side]; continue; }
            if (now - h.setAt >= RENEW_MS - HEAT_POLL_MS / 2) { if (await seat.setHeat(h.level)) h.setAt = now; }
        }
        this._auto();
        this._changed();
    }
    _auto() {
        if (!this.ready || this.outside === null || this.now() - this.readyAt > AUTO_WINDOW_MS) return;
        SIDES.forEach((side) => {
            if (this.autoDone[side] || !this.settings.get('heat_auto_' + side)) return;
            const seat = this.seats[side];
            if (!seat || seat.found !== true || !seat.heat) return;          // asked again once the seat answers
            this.autoDone[side] = true;
            const lim = Number(this.settings.get('heat_temp')), lvl = Number(this.settings.get('heat_level')) || 2;
            if (!(this.outside <= lim)) { this.log.info(side + ' auto heating: ' + this.outside + ' C is not below ' + lim); return; }
            if (seat.heat.level > 0) { this.log.info(side + ' auto heating: already heating'); return; }
            this.setHeat(side, lvl, { auto: true, minutes: Number(this.settings.get('heat_minutes')) || 15 }).catch(() => {});
        });
    }
}

module.exports = { Comfort, SIDES, RENEW_MS, HOLD_MAX_MS };
