'use strict';
/**
 * seats.js - the front seat modules (SM2: driver 0x6D, passenger 0x6E) through the head unit's diagnostic link
 * (kit/runtime/diag.js): their motors, positions and seat heating. Written for this app.
 *
 * The requests are BMW's workshop jobs of these modules (diagnostic descriptions FAS_G11 / BFS_G11, the same for
 * both seats). Which ones to use we learned from IterioDev's Seats (github.com/IterioDev/car-apps, studied, no code
 * taken) and NamelsMissing's Heating Comfort (github.com/NamelsMissing/mgu-apps, docs/sgbd-seat-heating.md):
 *
 *   22 F150                    the SGBD index (identifies the module)
 *   22 D7 00                   CONFIG_HW, a byte per function: bytes 0..4 the motors (0 none, 1 motor, 2 motor and
 *                              position sensor) fore/aft SLV, height SHV, backrest LNV, tilt SNV, headrest KHV;
 *                              byte 15 the seat heating (0 none, 1 one circuit, 2 two)
 *   22 D7 02                   the position sensors: a 16-bit count per axis, same order (8192..57344 = valid)
 *   10 03 / 10 01              extended / default session: the motor job wants the extended one
 *   2E D7 08 <m> <a> <pwm>     MOTOR: m 0..4 as above, a 0 stop / 1 plus / 2 minus, pwm % (0 with stop)
 *   22 D7 14                   SITZHEIZUNG: byte 0 the level 0..3 (255 invalid), 1 cushion degC, 3 backrest degC
 *   2E D7 14 <l> 0 0 0 0 0 0   SITZHEIZUNG: level l 0..3 (never 254: that is a workshop output test)
 *
 * Safety: every move ends with a stop - when its holder lets go or stops renewing it (JOG_MS), at the axis' end
 * (the position stands still), at the move's time limit, on stopAll(), and when allowed() says no (the driver's
 * seat while the car moves). The seat's own switches still work over all of this.
 */
const AXES = ['SLV', 'SHV', 'LNV', 'SNV', 'KHV'];
const RECALL_ORDER = ['LNV', 'SLV', 'SHV', 'SNV', 'KHV'];         // the backrest first, then the seat
const ADDR = { driver: 0x6D, passenger: 0x6E };
const TICK_MS = 250, RESEND_MS = 500, JOG_MS = 900, IDLE_MS = 3000, LIMIT_MS = 20000;
const STALL_MS = 800, STALL_COUNTS = 12, TOL = 25;
const TRY_MS = 2500;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (b, i) => (b[i] << 8) | b[i + 1];

function parsePositions(data) {
    const out = {};
    AXES.forEach((a, i) => {
        if (!data || data.length < i * 2 + 2) return;
        const v = u16(data, i * 2);
        if (v >= 8192 && v <= 57344) out[a] = v;
    });
    return out;
}
function parseConfig(data) {
    const motors = {};
    AXES.forEach((a, i) => { const v = data && data[i]; if (v === 1 || v === 2) motors[a] = v; });
    const h = data && data.length > 15 ? data[15] : null;
    return { motors, heating: h === 1 || h === 2 ? h : h === 0 ? 0 : null };
}
function parseHeat(data) {
    if (!data || !data.length) return null;
    const level = data[0] <= 3 ? data[0] : null;
    const t = (b) => (b === undefined || b === 0x80 ? null : (b > 127 ? b - 256 : b));
    return { level, cushion: t(data[1]), backrest: t(data[3]) };
}

class Seat {
    /**
     * diag: kit Diag (physical()); side: 'driver' | 'passenger'; opts.allowed() -> true when this seat may move now;
     * opts.pwm() -> motor speed %; opts.onChange() after anything visible changed
     */
    constructor(diag, side, log, opts) {
        this.diag = diag; this.side = side; this.addr = ADDR[side]; this.log = log; this.o = opts || {};
        this.found = null;               // null not asked, false no answer, true answered
        this.sgbd = null; this.motors = {}; this.heatType = null;
        this.pos = {}; this.posAt = 0; this.heat = null; this.heatAt = 0;
        this.ext = false; this.lastWrite = 0;
        this.moving = null;              // { axis, dir, until, started, lastPos, lastMoveAt, kind }
        this.error = null; this.errorAt = 0;
        this.recalling = null;
        this._timer = null;
    }
    _changed() { if (this.o.onChange) try { this.o.onChange(); } catch (e) { /* drawing only */ } }
    _fail(why) { this.error = why; this.errorAt = Date.now(); this.log.warn(this.side + ': ' + why); this._changed(); }

    async _req(sid, data, ms) {
        const u = await this.diag.physical(this.addr, sid, data, ms || TRY_MS);
        if (!u) return { ok: false, why: 'no answer' };
        if (u[0] === 0x7F) return { ok: false, nrc: u[2], why: 'NRC ' + u[2].toString(16).toUpperCase() };
        return { ok: true, data: u.slice(sid === 0x22 || sid === 0x2E ? 3 : 2) };
    }

    /** Who is there and what it has. */
    async probe() {
        const id = await this._req(0x22, [0xF1, 0x50]);
        if (!id.ok && id.why === 'no answer') { this.found = false; this._changed(); return this; }
        this.found = true;
        if (id.ok) this.sgbd = Array.from(id.data).map((b) => ('0' + b.toString(16)).slice(-2)).join('').toUpperCase();
        const cfg = await this._req(0x22, [0xD7, 0x00]);
        if (cfg.ok) { const c = parseConfig(cfg.data); this.motors = c.motors; this.heatType = c.heating; }
        await this.readPositions();
        await this.readHeat();
        // a seat whose CONFIG_HW lists no motor but gives positions: the axes that read are there
        if (!Object.keys(this.motors).length) Object.keys(this.pos).forEach((a) => { this.motors[a] = 2; });
        this.log.info(this.side + ': SGBD ' + this.sgbd + ', motors ' + JSON.stringify(this.motors) + ', heating ' + this.heatType);
        this._changed();
        return this;
    }
    async readPositions() {
        const r = await this._req(0x22, [0xD7, 0x02], 1500);
        if (r.ok) { this.pos = parsePositions(r.data); this.posAt = Date.now(); }
        return r.ok ? this.pos : null;
    }
    async readHeat() {
        const r = await this._req(0x22, [0xD7, 0x14], 1500);
        if (r.ok) { this.heat = parseHeat(r.data); this.heatAt = Date.now(); }
        return r.ok ? this.heat : null;
    }

    /* ---------- heating ---------- */
    async setHeat(level) {
        if (!(level >= 0 && level <= 3)) throw new Error('level ' + level);
        const r = await this._req(0x2E, [0xD7, 0x14, level, 0, 0, 0, 0, 0, 0]);
        if (!r.ok) { this._fail('heating ' + level + ': ' + r.why); return false; }
        await sleep(300);
        await this.readHeat();
        this._changed();
        return true;
    }

    /* ---------- motors ---------- */
    async _session() {
        if (this.ext) return true;
        const r = await this._req(0x10, [0x03]);
        if (!r.ok) { this._fail('extended session: ' + r.why); return false; }
        this.ext = true;
        return true;
    }
    async _motor(axis, action) {
        const m = AXES.indexOf(axis), pwm = action ? Math.max(20, Math.min(100, (this.o.pwm && this.o.pwm()) || 100)) : 0;
        this.lastWrite = Date.now();
        let r = await this._req(0x2E, [0xD7, 0x08, m, action, pwm]);
        // refused for its session (the session timed out): once more in a new one
        if (!r.ok && [0x7F, 0x7E, 0x31].indexOf(r.nrc) >= 0) { this.ext = false; if (await this._session()) r = await this._req(0x2E, [0xD7, 0x08, m, action, pwm]); }
        return r;
    }
    _ensureTimer() {
        if (this._timer) return;
        this._timer = setInterval(() => this._tick().catch((e) => this.log.error('seat tick', e)), TICK_MS);
    }
    async _tick() {
        const mv = this.moving, now = Date.now();
        if (!mv) {
            // idle a while in the extended session: back to the default one
            if (this.ext && now - this.lastWrite > IDLE_MS && !this.recalling) {
                this.ext = false;
                this._req(0x10, [0x01], 1500).catch(() => {});
            }
            if (!this.ext && !this.recalling) { clearInterval(this._timer); this._timer = null; }
            return;
        }
        if (this._ticking) return;
        this._ticking = true;
        try {
            const why = !this.allowedNow() ? 'not allowed now' : now > mv.until ? (mv.kind === 'jog' ? 'released' : 'time') : now - mv.started > LIMIT_MS ? 'time limit' : null;
            if (why) { await this.stop(why); return; }
            const p = await this.readPositions();
            if (p && p[mv.axis] !== undefined) {
                if (mv.lastPos === undefined || Math.abs(p[mv.axis] - mv.lastPos) > STALL_COUNTS) { mv.lastPos = p[mv.axis]; mv.lastMoveAt = now; }
                else if (now - mv.lastMoveAt > STALL_MS && now - mv.started > STALL_MS) { await this.stop('end of travel'); return; }
                if (mv.onPos) mv.onPos(p[mv.axis]);
            }
            if (this.moving && now - mv.sent >= RESEND_MS) { mv.sent = now; await this._motor(mv.axis, mv.dir > 0 ? 1 : 2); }
            this._changed();
        } finally { this._ticking = false; }
    }
    allowedNow() { return !this.o.allowed || this.o.allowed(this.side); }

    /** Start (or keep going) a move of axis in dir (+1 / -1) for JOG_MS more; renew it to keep moving. */
    async jog(axis, dir, ms) {
        if (!this.motors[axis]) return false;
        if (!this.allowedNow()) { this._fail('the car is moving: the driver\'s seat moves only standing'); return false; }
        const now = Date.now(), mv = this.moving;
        if (mv && mv.axis === axis && mv.dir === dir) { mv.until = now + (ms || JOG_MS); return true; }
        if (mv) await this.stop('other move');
        if (!await this._session()) return false;
        const r = await this._motor(axis, dir > 0 ? 1 : 2);
        if (!r.ok) { this._fail(axis + ': ' + r.why); return false; }
        this.error = null;
        this.moving = { axis, dir, until: Date.now() + (ms || JOG_MS), started: Date.now(), sent: Date.now(), kind: 'jog' };
        this._ensureTimer();
        this._changed();
        return true;
    }
    /** Stop whatever moves (twice when the first stop is not acknowledged). */
    async stop(why) {
        const mv = this.moving;
        if (!mv) return;
        this.moving = null;
        this.lastStop = { axis: mv.axis, dir: mv.dir, why, at: Date.now() };
        let r = await this._motor(mv.axis, 0);
        if (!r.ok) r = await this._motor(mv.axis, 0);
        if (!r.ok) this._fail('STOP not acknowledged: ' + r.why);
        if (why && why !== 'released' && why !== 'other move' && why !== 'recall') this.log.info(this.side + ' ' + mv.axis + ' stopped: ' + why);
        if (mv.done) mv.done(why);
        this._changed();
    }
    async stopAll(why) { this.recalling = null; await this.stop(why || 'stop'); }

    /** Move to a saved position: axis by axis, the backrest first. Resolves true when every axis got there. */
    async recall(target) {
        if (!target) return false;
        const token = {};
        this.recalling = token;
        this._ensureTimer();
        let all = true;
        try {
            for (const axis of RECALL_ORDER) {
                if (this.recalling !== token) return false;
                if (!this.motors[axis] || target[axis] === undefined) continue;
                if (!await this._recallAxis(axis, target[axis], token)) all = false;
            }
        } finally { if (this.recalling === token) this.recalling = null; this._changed(); }
        return all;
    }
    async _recallAxis(axis, goal, token) {
        this.sign = this.sign || {}; this.speed = this.speed || {};
        for (let attempt = 0; attempt < 6 && this.recalling === token; attempt++) {
            const p = await this.readPositions();
            if (!p || p[axis] === undefined) return false;
            const diff = goal - p[axis];
            if (Math.abs(diff) <= TOL) return true;
            // which way "plus" moves this axis is learned on its first move; until then plus = counts up
            const sign = this.sign[axis] || 1, dir = Math.sign(diff) * sign, start = p[axis];
            const v = this.speed[axis];                         // counts per ms, once measured
            if (v && Math.abs(diff) < v * 1200) {
                // close: one pulse as long as the distance needs (a run with ticks would overshoot)
                await this._pulse(axis, dir, Math.max(40, Math.abs(diff) / v - 60));
                await sleep(200);
                continue;
            }
            await new Promise((resolve) => {
                this.jog(axis, dir, LIMIT_MS).then((ok) => {
                    if (!ok || !this.moving) return resolve();
                    const mv = this.moving;
                    let prev = start, prevAt = Date.now();
                    mv.kind = 'recall';
                    mv.done = () => resolve();
                    mv.onPos = (pos) => {
                        if (this.recalling !== token) { this.stop('recall').catch(() => {}); return; }
                        const now = Date.now(), moved = pos - start;
                        if (pos !== prev && now > prevAt) { this.speed[axis] = Math.abs(pos - prev) / (now - prevAt); prev = pos; prevAt = now; }
                        if (Math.abs(moved) > STALL_COUNTS * 2) {
                            if (Math.sign(moved) !== Math.sign(diff)) { this.sign[axis] = -sign; this.stop('recall').catch(() => {}); return; }
                            this.sign[axis] = sign;
                        }
                        // stop ahead of the goal by what the seat runs on until the next look (and the stop) lands
                        const left = (goal - pos) * Math.sign(diff), runOn = (this.speed[axis] || 0) * (TICK_MS + 150);
                        if (left <= Math.max(TOL, runOn)) this.stop('recall').catch(() => {});
                    };
                }, () => resolve());
            });
            await sleep(250);
        }
        const p = await this.readPositions();
        return !!(p && p[axis] !== undefined && Math.abs(goal - p[axis]) <= TOL * 2);
    }
    /** Run axis for ms, then stop (the fine steps of a recall). */
    async _pulse(axis, dir, ms) {
        if (!this.allowedNow() || !await this._session()) return false;
        const r = await this._motor(axis, dir > 0 ? 1 : 2);
        if (!r.ok) { this._fail(axis + ': ' + r.why); return false; }
        await sleep(ms);
        let s = await this._motor(axis, 0);
        if (!s.ok) s = await this._motor(axis, 0);
        if (!s.ok) this._fail('STOP not acknowledged: ' + s.why);
        return true;
    }
}

module.exports = { Seat, AXES, ADDR, parsePositions, parseConfig, parseHeat, RECALL_ORDER, JOG_MS };
