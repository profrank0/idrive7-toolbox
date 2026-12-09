'use strict';
/**
 * test_coding.js - checks for apps/fa_coding on a simulated car (no head unit needed):
 * the read-only guard, finding the units, reading SVK and coding blocks, stopping, the diff,
 * and that the app's code asks for nothing but UDS 0x22. Node 8 syntax too (npm i acorn; skipped without).
 *
 *   node kit/tools/test_coding.js
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'fa_coding');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
    if (req.startsWith('./kit/') && parent && parent.filename && parent.filename.startsWith(APP)) {
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent, ...rest);
    }
    return origResolve.call(this, req, parent, ...rest);
};

let fails = 0, n = 0;
function ok(cond, what) { n++; if (!cond) { fails++; console.log('  FAIL ' + what); } }
const U = require(path.join(APP, 'uds.js'));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/* ---------- a simulated car ---------- */
// unit -> { f150, svk: bytes, blocks: { did: bytes }, functional: bool, silent: bool, nrc: default NRC for 22 }
function svkBytes(parts, head) {
    const b = (head || [0x01, 0x00]).concat([0, parts.length]);
    parts.forEach((p) => b.push(p[0], (p[1] >>> 24) & 255, (p[1] >>> 16) & 255, (p[1] >>> 8) & 255, p[1] & 255, p[2], p[3], p[4]));
    return b;
}
const CAR = {
    0x10: { f150: [0x00, 0x0A, 0x12], svk: svkBytes([[1, 0x1A2B, 1, 2, 3], [5, 0x111, 10, 2, 1]]), blocks: { 0x3000: [1, 2, 3], 0x3001: [4], 0x3050: [9, 9] }, functional: true },
    0x40: { f150: [0x00, 0x0C, 0x56], svk: svkBytes([[5, 0x333, 12, 3, 2], [8, 0x3C4D, 7, 8, 9]]), blocks: { 0x3000: [0xFF], 0x3200: [1], 0x3210: [2], 0x37FE: [5] }, functional: true },
    0x29: { f150: [0x00, 0x0F, 0xBC], svk: svkBytes([[5, 0x666, 2, 2, 2]]), blocks: {}, functional: false, nrc: 0x7F },
    0x63: { f150: [0x00, 0x0E, 0x9A], svk: [0x01, 0x00, 0x00], blocks: {}, functional: true, silentCoding: true },
};
function fakeDiag() {
    const sent = [];
    const answer = (addr, sid, data) => {
        const u = CAR[addr];
        if (!u) return null;
        const did = (data[0] << 8) | data[1];
        if (did === 0xF150) return [0x62, 0xF1, 0x50].concat(u.f150);
        if (did === 0xF101) return [0x62, 0xF1, 0x01].concat(u.svk);
        if (u.silentCoding) return null;
        if (u.blocks[did]) return [0x62, data[0], data[1]].concat(u.blocks[did]);
        return [0x7F, 0x22, u.nrc || 0x31];
    };
    return {
        sent,
        async functional(sid, data) {
            sent.push(['F', sid, data]);
            const m = new Map();
            Object.keys(CAR).forEach((a) => { if (CAR[a].functional) m.set(Number(a), answer(Number(a), sid, data)); });
            return m;
        },
        async physical(target, sid, data) { sent.push(['P', target, sid, data]); return answer(target, sid, data); },
    };
}

async function main() {
    /* ---------- guard ---------- */
    console.log('read-only guard');
    const d0 = fakeDiag(), rd = new U.ReadOnly(d0);
    for (const sid of [0x2E, 0x31, 0x10, 0x11, 0x14, 0x27, 0x2F, 0x3D, 0x34, 0x19]) {
        let err = null;
        try { await rd.physical(0x40, sid, [0x30, 0x00, 1]); } catch (e) { err = e; }
        ok(err && /read-only/.test(err.message), 'physical 0x' + U.hex(sid) + ' refused');
        err = null;
        try { await rd.functional(sid, [0]); } catch (e) { err = e; }
        ok(err && /read-only/.test(err.message), 'functional 0x' + U.hex(sid) + ' refused');
    }
    ok(d0.sent.length === 0, 'nothing refused reached the transport');

    /* ---------- SVK ---------- */
    console.log('svk');
    let parts = U.parseSvk(svkBytes([[1, 0x1A2B, 1, 2, 3], [5, 0x71E, 7, 14, 1]]));
    ok(parts.length === 2 && parts[1].name === 'CAFD_0000071E_007_014_001' && parts[0].cls === 'HWEL', 'plain header: ' + JSON.stringify(parts.map((p) => p.name)));
    parts = U.parseSvk(svkBytes([[6, 0xABC, 1, 0, 0], [8, 0xDEF, 2, 3, 4]], [0x01, 0x01]).concat(new Array(13).fill(0xAA)));
    ok(parts.length === 2 && parts[0].cls === 'BTLD' && parts[1].name === 'SWFL_00000DEF_002_003_004', 'with a 13-byte fingerprint after');
    parts = U.parseSvk([0x01, 0x00, 0x00, 0x01, 0x20, 0x26, 0x12].concat([5, 0, 0, 0x01, 0x23, 1, 2, 3]));
    ok(parts.length === 1 && parts[0].name === 'CAFD_00000123_001_002_003', '7-byte header (with a date)');
    ok(U.parseSvk([0x01, 0x00, 0x00, 0x02, 0x99, 0, 0, 0, 0, 0, 0, 0]).length === 0, 'unknown process class: nothing');
    ok(U.parseSvk([]).length === 0 && U.parseSvk(null).length === 0, 'empty');

    /* ---------- a whole scan ---------- */
    console.log('scan');
    const d = fakeDiag(), progress = [];
    const sc = new U.Scanner(new U.ReadOnly(d), quiet, { onProgress: (p) => progress.push(p.phase), timeoutMs: 10 });
    const bk = await sc.all(true);
    const by = (a) => bk.units.find((u) => u.addr === a);
    ok(bk.complete && bk.withCoding, 'complete, with coding');
    ok(bk.units.map((u) => u.addr).join(',') === [0x10, 0x29, 0x40, 0x63].join(','), 'every unit found (0x29 only physically): ' + bk.units.map((u) => U.hex(u.addr)).join(','));
    ok(by(0x10).sgbd === '000A12' && by(0x10).name === 'BDC gateway', 'SGBD index and name');
    ok(by(0x10).parts.some((p) => p.name === 'CAFD_00000111_010_002_001'), 'CAFD read');
    ok(JSON.stringify(by(0x10).coding) === JSON.stringify({ 3000: '010203', 3001: '04', 3050: '0909' }), 'BDC gateway blocks: ' + JSON.stringify(by(0x10).coding));
    ok(Object.keys(by(0x40).coding).sort().join(',') === '3000,3200,3210', 'blocks in other pages, after a gap: ' + Object.keys(by(0x40).coding).join(','));
    ok(!by(0x40).coding['37FE'], '37FE: not a probe and nothing else in its page: not found (known limit)');
    ok(by(0x29).nrcs['7F'] > 0 && !Object.keys(by(0x29).coding).length, 'a unit refusing in the default session: counted');
    ok(by(0x63).silent && by(0x63).asked === 3, 'a silent unit is left after 3 tries');
    ok(by(0x63).parts.length === 0, 'an empty SVK');
    ok(d.sent.every((s) => (s[0] === 'F' ? s[1] : s[2]) === 0x22), 'only 0x22 was ever sent');
    ok(progress.indexOf('units') >= 0 && progress.indexOf('svk') >= 0 && progress.indexOf('coding') >= 0, 'progress reported');
    const asked40 = d.sent.filter((s) => s[0] === 'P' && s[1] === 0x40 && s[3][0] >= 0x30 && s[3][0] <= 0x3F).length;
    ok(asked40 < 16 * 31 + 2 * 225 + 10, 'the search stays small: ' + asked40 + ' requests for 0x40');

    // known identifiers: read only those
    const d2 = fakeDiag();
    const bk2 = await new U.Scanner(new U.ReadOnly(d2), quiet, { known: { 0x10: ['3000', '3001', '3050'] }, timeoutMs: 10 }).all(true);
    const asked10 = d2.sent.filter((s) => s[0] === 'P' && s[1] === 0x10 && s[3][0] >= 0x30 && s[3][0] <= 0x3F).length;
    ok(asked10 === 3 && Object.keys(bk2.units.find((u) => u.addr === 0x10).coding).length === 3, 'known blocks: 3 requests, 3 blocks');

    // stop
    let calls = 0;
    const d3 = fakeDiag();
    const bk3 = await new U.Scanner(new U.ReadOnly(d3), quiet, { stop: () => ++calls > 40, timeoutMs: 10 }).all(true);
    ok(!bk3.complete, 'a stopped scan says so');

    /* ---------- diff ---------- */
    console.log('diff');
    const b2 = JSON.parse(JSON.stringify(bk));
    b2.units.find((u) => u.addr === 0x10).coding['3000'] = '010303';
    b2.units.find((u) => u.addr === 0x40).parts[0].version = '012_003_003';
    b2.units = b2.units.filter((u) => u.addr !== 0x63);
    const df = U.diff(bk, b2);
    ok(df.some((c) => c.kind === 'block' && c.what === '3000' && /#1 02>03/.test(c.after)), 'a changed byte');
    ok(df.some((c) => c.kind === 'part' && c.before === '012_003_002' && c.after === '012_003_003'), 'a changed version');
    ok(df.some((c) => c.kind === 'unit' && c.what === 'gone' && c.addr === 0x63), 'a unit gone');
    ok(U.diff(bk, bk).length === 0, 'no change, no diff');

    /* ---------- the code itself: 0x22 only ---------- */
    console.log('read only, in the code');
    ['uds.js', 'main.js'].forEach((f) => {
        const s = fs.readFileSync(path.join(APP, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        ok(!/\.(physical|functional)\(\s*[^,]+,\s*0x(?!22)[0-9a-f]{2}\b/i.test(s) && !/\.(functional)\(\s*0x(?!22)/i.test(s), f + ': no request with another service');
        ok(!/\bsend\(/.test(s), f + ': never sends raw');
        if (f === 'main.js') ok(/new U\.ReadOnly\(diag\)/.test(s) && !/new U\.Scanner\(diag/.test(s), 'main.js scans through ReadOnly');
    });

    /* ---------- texts, Node 8 ---------- */
    console.log('texts and node 8');
    const T = require(path.join(APP, 'texts.js'));
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    const asked = new Set();
    main.replace(/\btr\('([^']+)'\)/g, (m, s) => asked.add(s));
    ['Units', 'Unit', 'Backups', 'block', 'blocks'].forEach((s) => asked.add(s));
    asked.forEach((s) => ok(Object.prototype.hasOwnProperty.call(T.RO, s), 'Romanian text for "' + s + '"'));
    let acorn = null;
    try { acorn = require('acorn'); } catch (e) { console.log('  (acorn not installed: skipped)'); }
    if (acorn) fs.readdirSync(APP).filter((f) => f.endsWith('.js')).forEach((f) => {
        let err = null;
        try { acorn.parse(fs.readFileSync(path.join(APP, f), 'utf8'), { ecmaVersion: 2018, sourceType: 'script' }); } catch (e) { err = e; }
        ok(!err, f + ' parses as ES2018' + (err ? ': ' + err.message : ''));
    });
}

main().catch((e) => ok(false, 'crash: ' + e.stack)).then(() => {
    console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
    process.exit(fails ? 1 : 0);
});
