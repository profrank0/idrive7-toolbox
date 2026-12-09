'use strict';
/**
 * sample.js - two simulated seat modules (driver 0x6D, passenger 0x6E) answering the requests seats.js makes, for
 * the demo on a PC and for the tests: motors that run while renewed, stop at their ends, position sensors, seat
 * heating that forgets a level set by diagnosis after a while, the extended session timing out.
 */
const AXES = ['SLV', 'SHV', 'LNV', 'SNV', 'KHV'];
const RATE = 900;                  // counts per second at 100 %
const LO = 9000, HI = 56000;

class FakeSeat {
    constructor(addr, o) {
        o = o || {};
        this.addr = addr;
        this.pos = { SLV: 30000, SHV: 22000, LNV: 33000, SNV: 26000, KHV: 40000 };
        this.config = o.config || [2, 2, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2];
        this.invert = o.invert || {};          // axes where "plus" runs the count down
        this.session = 1; this.sessionAt = 0;
        this.motor = null;                     // { axis, dir, pwm, at, last }
        this.heat = 0; this.heatSetAt = 0; this.heatForgetMs = o.heatForgetMs || 120000;
        this.log = [];
        this.now = o.now || (() => Date.now());
    }
    _advance() {
        const m = this.motor;
        if (!m) return;
        const now = this.now();
        // a motor job not renewed for 1.5 s stops (the module's own watchdog)
        const until = Math.min(now, m.last + 1500);
        const dt = Math.max(0, until - m.at) / 1000;
        const sign = (m.dir > 0 ? 1 : -1) * (this.invert[m.axis] ? -1 : 1);
        this.pos[m.axis] = Math.max(LO, Math.min(HI, this.pos[m.axis] + sign * RATE * (m.pwm / 100) * dt));
        m.at = until;
        if (until < now) this.motor = null;
    }
    request(sid, data) {
        const now = this.now();
        this._advance();
        if (this.session === 3 && now - this.sessionAt > 5000) this.session = 1;
        this.log.push([sid].concat(data));
        const id = (data[0] << 8) | data[1];
        const u16 = (v) => [(v >> 8) & 255, v & 255];
        if (sid === 0x10) { this.session = data[0]; this.sessionAt = now; if (data[0] === 1 && this.motor) this.motor = null; return [0x50, data[0], 0, 0x32, 1, 0xF4]; }
        if (sid === 0x22) {
            if (this.session === 3) this.sessionAt = now;
            if (id === 0xF150) return [0x62, 0xF1, 0x50, 0x0F, 0x21, 0xF0];
            if (id === 0xD700) return [0x62, 0xD7, 0x00].concat(this.config);
            if (id === 0xD702) return [0x62, 0xD7, 0x02].concat(...AXES.map((a) => u16(Math.round(this.pos[a]))), u16(0xFFFF), u16(0xFFFF), u16(0xFFFF));
            if (id === 0xD714) {
                if (this.heat && now - this.heatSetAt > this.heatForgetMs) this.heat = 0;
                return [0x62, 0xD7, 0x14, this.heat, this.heat ? 20 + this.heat * 6 : 14, this.heat * 30, this.heat ? 18 + this.heat * 5 : 14, this.heat * 25];
            }
            return [0x7F, 0x22, 0x31];
        }
        if (sid === 0x2E && id === 0xD708) {
            if (this.session !== 3) return [0x7F, 0x2E, 0x7F];
            this.sessionAt = now;
            const axis = AXES[data[2]];
            if (!axis || !this.config[data[2]]) return [0x7F, 0x2E, 0x31];
            if (data[3] === 0) this.motor = null;
            else if (this.motor && this.motor.axis === axis && this.motor.dir === (data[3] === 1 ? 1 : -1)) this.motor.last = now;
            else this.motor = { axis, dir: data[3] === 1 ? 1 : -1, pwm: data[4] || 100, at: now, last: now };
            return [0x6E, 0xD7, 0x08];
        }
        if (sid === 0x2E && id === 0xD714) {
            if (data[2] > 3) return [0x7F, 0x2E, 0x31];
            this.heat = data[2]; this.heatSetAt = now;
            return [0x6E, 0xD7, 0x14];
        }
        return [0x7F, sid, 0x11];
    }
}

/** A Diag stand-in: physical(target, sid, data) answers after a few ms like the car's diagnostic link. */
class FakeDiag {
    constructor(o) {
        o = o || {};
        this.seats = { 0x6D: new FakeSeat(0x6D, o.driver), 0x6E: new FakeSeat(0x6E, o.passenger) };
        this.delay = o.delay === undefined ? 8 : o.delay;
        this.error = null;
    }
    async init() { return this; }
    physical(target, sid, data) {
        const s = this.seats[target];
        return new Promise((r) => setTimeout(() => r(s ? s.request(sid, data || []) : null), this.delay));
    }
}

module.exports = { FakeSeat, FakeDiag };
