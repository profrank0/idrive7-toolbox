'use strict';
/**
 * uds.js - read-only scan of every control unit the head unit reaches (kit/runtime/diag.js, UDS over TASU).
 *
 * READ ONLY: the only service this file ever sends is 0x22 ReadDataByIdentifier. ReadOnly wraps the kit's
 * Diag and throws before anything else reaches the car (no 0x2E write, 0x31 routine, 0x10 session, 0x11
 * reset, 0x14 clear, 0x27 security access). kit/tools/test_coding.js checks this file and main.js for it.
 *
 *   1. Units        functional 22 F150 to all units (0xDF): each one that answers, with its SGBD index;
 *                   addresses from ecus.js that did not answer are asked once more, one by one
 *   2. Versions     22 F101 (SVK): the unit's software parts, CAFD (coding data) among them
 *   3. Coding       22 3000..3FFF: the unit's coding blocks. Which ones exist differs per unit and CAFD, so
 *                   they are looked for: in each 0x100 page the first 16 identifiers and every 16th after them,
 *                   then the whole page where one answered (about 500 requests a unit, more where blocks are).
 *                   Found ones are kept, so the next backup reads only those. A unit that answers nothing three
 *                   times in a row is left.
 */
const { ECU } = require('./kit/ecus');

const READ = 0x22;
const hex = (n, w) => Number(n).toString(16).toUpperCase().padStart(w || 2, '0');
const hexBytes = (a) => Array.prototype.map.call(a || [], (b) => hex(b)).join('');

/** The kit's Diag with only 0x22 let through. */
class ReadOnly {
    constructor(diag) { this.diag = diag; }
    _only(sid) { if (sid !== READ) throw new Error('read-only: service 0x' + hex(sid) + ' refused'); }
    functional(sid, data, opts) { this._only(sid); return this.diag.functional(sid, data, opts); }
    physical(target, sid, data, timeoutMs) { this._only(sid); return this.diag.physical(target, sid, data, timeoutMs); }
}

/* ---------- SVK (22 F101) ---------- */
// BMW process classes (E-Sys names)
const CLASS = { 0x01: 'HWEL', 0x02: 'HWAP', 0x03: 'HWFR', 0x04: 'GWTB', 0x05: 'CAFD', 0x06: 'BTLD', 0x07: 'FLSL', 0x08: 'SWFL',
    0x09: 'SWFF', 0x0A: 'SWPF', 0x0B: 'ONPS', 0x0F: 'FAFP', 0x1A: 'TLRT', 0x1B: 'TPRG', 0x1C: 'BLUP', 0x1D: 'FLUP',
    0xA0: 'ENTD', 0xA1: 'NAVD', 0xA2: 'FCFN', 0xC0: 'SWUP', 0xC1: 'SWIP' };

/**
 * The parts listed in an SVK reply (the bytes after 62 F1 01): [{ cls, id, version, name }], name as E-Sys
 * shows it ("CAFD_0000071E_007_014_001"). The header before the entries is 3 to 8 bytes long depending on the
 * unit; the length that makes the count fit, with known classes, wins. [] when nothing fits.
 */
function parseSvk(b) {
    b = Array.prototype.slice.call(b || []);
    for (const head of [4, 7, 8, 3, 5, 6]) {
        for (const at of [2, 1]) {           // where the 2-byte count sits
            if (b.length < head) continue;
            const n = (b[at] << 8) | b[at + 1];
            if (!n || n > 64 || head + n * 8 > b.length) continue;
            const rest = b.length - head - n * 8;
            if (rest !== 0 && rest !== 13 && rest !== 16 && rest > 20) continue;      // a fingerprint may follow
            const out = [];
            let ok = true;
            for (let i = 0; i < n; i++) {
                const e = b.slice(head + i * 8, head + i * 8 + 8), cls = CLASS[e[0]];
                if (!cls) { ok = false; break; }
                const id = hexBytes(e.slice(1, 5)), v = [e[5], e[6], e[7]].map((x) => String(x).padStart(3, '0')).join('_');
                out.push({ cls, id, version: v, name: cls + '_' + id + '_' + v });
            }
            if (ok) return out;
        }
    }
    return [];
}

/** A reply to 22 <did>: { ok: true, data } (bytes after the echo), { nrc } or null (no answer). */
function reply(uds, did) {
    if (!uds) return null;
    if (uds[0] === 0x62 && uds[1] === (did >> 8) && uds[2] === (did & 0xFF)) return { ok: true, data: uds.slice(3) };
    if (uds[0] === 0x7F && uds[1] === READ) return { ok: false, nrc: uds[2] };
    return null;
}

/* ---------- the scan ---------- */
class Scanner {
    /**
     * rd: a ReadOnly; opts.onProgress({ phase, unit, units, done, total, found }); opts.stop() -> true to stop;
     * opts.known: { addr: [dids] } coding identifiers found before (read without looking again)
     */
    constructor(rd, log, opts) {
        this.rd = rd; this.log = log; this.o = opts || {};
        this.timeoutMs = this.o.timeoutMs || 1500;
    }
    _progress(p) { if (this.o.onProgress) try { this.o.onProgress(p); } catch (e) { /* drawing only */ } }
    _stopped() { return !!(this.o.stop && this.o.stop()); }

    /** Every unit that answers 22 F150: [{ addr, name, sgbd }] */
    async units() {
        const found = new Map();
        this._progress({ phase: 'units', done: 0, total: 0 });
        try {
            const m = await this.rd.functional(READ, [0xF1, 0x50], { idleMs: 3000, maxMs: 20000, onReply: (e, n) => this._progress({ phase: 'units', done: n, total: 0 }) });
            m.forEach((uds, addr) => { const r = reply(uds, 0xF150); if (r) found.set(addr, r.ok ? hexBytes(r.data) : ''); });
        } catch (e) { this.log.warn('functional F150: ' + e.message); }
        // the known addresses that kept quiet, one by one (some units don't answer functional requests)
        const rest = Object.keys(ECU).map(Number).filter((a) => !found.has(a));
        for (let i = 0; i < rest.length && !this._stopped(); i++) {
            this._progress({ phase: 'units', done: found.size, total: 0, unit: rest[i] });
            const r = reply(await this.rd.physical(rest[i], READ, [0xF1, 0x50], this.timeoutMs), 0xF150);
            if (r) found.set(rest[i], r.ok ? hexBytes(r.data) : '');
        }
        return Array.from(found.keys()).sort((a, b) => a - b).map((addr) => ({ addr, name: ECU[addr] || 'ECU 0x' + hex(addr), sgbd: found.get(addr) }));
    }

    async svk(addr) {
        const r = reply(await this.rd.physical(addr, READ, [0xF1, 0x01], 4000), 0xF101);
        if (!r) return { parts: [], error: 'no answer' };
        if (!r.ok) return { parts: [], error: 'NRC ' + hex(r.nrc) };
        const parts = parseSvk(r.data);
        return { parts, raw: parts.length ? undefined : hexBytes(r.data) };
    }

    /** The unit's coding blocks: { blocks: { '3000': 'HEX..' }, nrcs: { '31': n }, silent, asked } */
    async coding(addr, known, unitIndex, units) {
        const blocks = {}, nrcs = {};
        let asked = 0, silentRun = 0, silent = false;
        const ask = async (did) => {
            if (silent || this._stopped()) return null;
            asked++;
            const r = reply(await this.rd.physical(addr, READ, [did >> 8, did & 0xFF], this.timeoutMs), did);
            if (!r) { if (++silentRun >= 3) silent = true; return null; }
            silentRun = 0;
            if (r.ok) { blocks[hex(did, 4)] = hexBytes(r.data); return true; }
            nrcs[hex(r.nrc)] = (nrcs[hex(r.nrc)] || 0) + 1;
            return false;
        };
        const report = (total) => this._progress({ phase: 'coding', unit: addr, done: asked, total, units, unitIndex, found: Object.keys(blocks).length });
        if (known && known.length) {
            for (const d of known) { await ask(parseInt(d, 16)); report(known.length); }
            return { blocks, nrcs, silent, asked };
        }
        // probes: the first 16 of each page and every 16th after; a page where one answers is read whole
        for (let page = 0x30; page <= 0x3F && !silent && !this._stopped(); page++) {
            const probes = [];
            for (let lo = 0; lo < 16; lo++) probes.push(lo);
            for (let lo = 16; lo < 256; lo += 16) probes.push(lo);
            let hit = false;
            for (const lo of probes) { if (await ask(page << 8 | lo)) hit = true; report(16 * probes.length); }
            if (!hit) continue;
            for (let lo = 16; lo < 256 && !silent && !this._stopped(); lo++) { if (lo % 16 && await ask(page << 8 | lo)) { /* found */ } report(16 * probes.length); }
        }
        return { blocks, nrcs, silent, asked };
    }

    /** units -> versions -> (optionally) coding; returns a backup { at, units: [...] } */
    async all(withCoding) {
        const t0 = Date.now(), units = await this.units();
        for (let i = 0; i < units.length && !this._stopped(); i++) {
            const u = units[i];
            this._progress({ phase: 'svk', unit: u.addr, done: i, total: units.length });
            const s = await this.svk(u.addr);
            u.parts = s.parts; if (s.error) u.svkError = s.error; if (s.raw) u.svkRaw = s.raw;
            if (withCoding) {
                const c = await this.coding(u.addr, this.o.known && this.o.known[u.addr], i, units.length);
                u.coding = c.blocks; u.nrcs = c.nrcs; u.silent = c.silent; u.asked = c.asked;
            }
        }
        return { at: t0, ms: Date.now() - t0, complete: !this._stopped(), withCoding: !!withCoding, units };
    }
}

/** What changed between two backups: [{ addr, name, kind: 'unit'|'part'|'block', what, before, after }] */
function diff(a, b) {
    const out = [];
    if (!a || !b) return out;
    const by = (bk) => new Map((bk.units || []).map((u) => [u.addr, u]));
    const A = by(a), B = by(b);
    new Set([...A.keys(), ...B.keys()]).forEach((addr) => {
        const x = A.get(addr), y = B.get(addr), name = (y || x).name;
        if (!x || !y) { out.push({ addr, name, kind: 'unit', what: x ? 'gone' : 'new' }); return; }
        const px = new Map((x.parts || []).map((p) => [p.cls + p.id, p.version])), py = new Map((y.parts || []).map((p) => [p.cls + p.id, p.version]));
        new Set([...px.keys(), ...py.keys()]).forEach((k) => { if (px.get(k) !== py.get(k)) out.push({ addr, name, kind: 'part', what: k.slice(0, 4) + '_' + k.slice(4), before: px.get(k) || '-', after: py.get(k) || '-' }); });
        if (x.coding && y.coding) {
            new Set([...Object.keys(x.coding), ...Object.keys(y.coding)]).forEach((d) => {
                const u = x.coding[d], v = y.coding[d];
                if (u === v || u === undefined || v === undefined) return;
                // the bytes that differ, as "byte 12: 0A -> 0B"
                const bytes = [];
                for (let i = 0; i < Math.max(u.length, v.length) / 2; i++) {
                    const p = u.substr(i * 2, 2), q = v.substr(i * 2, 2);
                    if (p !== q) bytes.push('#' + i + ' ' + (p || '--') + '>' + (q || '--'));
                }
                out.push({ addr, name, kind: 'block', what: d, before: u.length / 2 + ' B', after: bytes.slice(0, 6).join(', ') + (bytes.length > 6 ? ' +' + (bytes.length - 6) : '') });
            });
        }
    });
    return out;
}

module.exports = { ReadOnly, Scanner, parseSvk, reply, diff, hex, hexBytes, READ, CLASS };
