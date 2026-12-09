'use strict';
/**
 * test_comfort.js - checks for apps/fa_comfort on simulated seat modules (apps/fa_comfort/sample.js): finding the
 * seats, hold-to-move with its stops (release, end of travel, the car moving), memories (also on an axis whose
 * "plus" runs the count down), seat heating held and renewed, let go when changed in the car, automatic heating,
 * and that nothing but the expected requests reaches the modules. Node 8 syntax too (acorn; skipped without).
 *
 *   node kit/tools/test_comfort.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'fa_comfort');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
    if (req.startsWith('./kit/') && parent && parent.filename && parent.filename.startsWith(APP)) {
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent, ...rest);
    }
    return origResolve.call(this, req, parent, ...rest);
};

let fails = 0, n = 0;
function ok(cond, what) { n++; if (!cond) { fails++; console.log('  FAIL ' + what); } else if (process.env.V) console.log('  ok ' + what); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const { FakeDiag } = require(path.join(APP, 'sample.js'));
const { Comfort } = require(path.join(APP, 'comfort.js'));
const S = require(path.join(APP, 'seats.js'));

function settings(over) {
    const v = Object.assign({ motor_speed: 100, passenger_driving: false, heat_auto_driver: true, heat_auto_passenger: false, heat_temp: 5, heat_level: 2, heat_minutes: 15 }, over || {});
    return { get: (k) => v[k], set: (k, x) => { v[k] = x; }, v };
}
async function make(o) {
    o = o || {};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comfort-'));
    const diag = new FakeDiag({ delay: 2, passenger: o.passenger, driver: o.driver });
    let t = 0; const clock = o.clock ? () => Date.now() + t : null;
    const c = new Comfort({ log: quiet, settings: settings(o.settings), dataDir: dir, demo: true, diag, now: clock || undefined });
    await c.init();
    for (let i = 0; i < 100 && !(c.seats.driver.found && c.seats.passenger.found); i++) await sleep(10);
    return { c, diag, dir, skip: (ms) => { t += ms; } };
}

(async () => {
    console.log('parsing');
    ok(JSON.stringify(S.parsePositions([0x75, 0x30, 0x55, 0xF0, 0xFF, 0xFF, 0x10, 0x00, 0xE0, 0x00])) === JSON.stringify({ SLV: 30000, SHV: 22000, KHV: 57344 }), 'positions: valid range only');
    const cfg = S.parseConfig([2, 2, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
    ok(cfg.motors.SLV === 2 && cfg.motors.LNV === 1 && !cfg.motors.SNV && cfg.heating === 2, 'CONFIG_HW: motors and heating');
    const h = S.parseHeat([2, 30, 60, 0xF6, 40]);
    ok(h.level === 2 && h.cushion === 30 && h.backrest === -10, 'heating read: level and signed temperatures');
    ok(S.parseHeat([255]).level === null, 'heating read: 255 = invalid');

    console.log('finding the seats');
    let { c, diag } = await make({ passenger: { config: [2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } });
    const d = c.seats.driver, p = c.seats.passenger;
    ok(d.found === true && d.sgbd === '0F21F0', 'driver found, SGBD index');
    ok(Object.keys(d.motors).length === 5 && d.heatType === 2, 'driver: 5 motors, heating');
    ok(!p.motors.SNV && !p.motors.KHV && p.motors.SHV, 'passenger: only its motors');
    ok(d.heat && d.heat.level === 0, 'heating level read at start');

    console.log('hold to move');
    const fake = diag.seats[0x6D];
    const before = fake.pos.SLV;
    c.press('driver', 'SLV', 1);
    await sleep(700);
    ok(fake.session === 3, 'extended session for the motor');
    ok(fake.motor && fake.motor.axis === 'SLV' && fake.motor.dir === 1, 'motor runs plus');
    c.release();
    await sleep(80);
    ok(!fake.motor, 'released: stopped at once');
    ok(fake.pos.SLV > before + 200, 'it moved (' + Math.round(fake.pos.SLV - before) + ')');
    const stops = fake.log.filter((r) => r[0] === 0x2E && r[1] === 0xD7 && r[2] === 0x08 && r[4] === 0);
    ok(stops.length >= 1 && stops[stops.length - 1][5] === 0, 'STOP sent with pwm 0');
    await sleep(3600);
    ok(fake.session === 1, 'back to the default session when idle');

    console.log('a lost release still stops');
    c.press('driver', 'SHV', 1);
    await sleep(300);
    clearInterval(c.held.timer); c.held.timer = null;    // as if the screen stopped sending anything
    await sleep(1400);
    ok(!fake.motor || fake.motor.last < Date.now() - 900, 'not renewed: the move ends (JOG_MS)');
    ok(!d.moving, 'seat no longer moving');
    c.held = null;

    console.log('end of travel');
    fake.pos.SHV = 55800;
    c.press('driver', 'SHV', 1);
    await sleep(2200);
    ok(!d.moving && !fake.motor, 'stopped at the end (stall)');
    ok(!c.held, 'the held button lets go too (no restart against the end)');
    c.release();

    console.log('the car moves');
    c.speed = 40;
    ok(!c.allowed('driver').ok && c.allowed('driver').why === 'moving driver', 'driver: not while driving');
    ok(!c.allowed('passenger').ok, 'passenger: not while driving by default');
    c.settings.set('passenger_driving', true);
    ok(c.allowed('passenger').ok, 'passenger: allowed by the setting');
    const n0 = fake.log.length;
    c.press('driver', 'SLV', 1); await sleep(300); c.release();
    ok(!fake.log.slice(n0).some((r) => r[0] === 0x2E && r[2] === 0x08 && r[4] !== 0), 'driver: no motor request while driving');
    c.speed = 0;
    c.press('driver', 'SLV', -1); await sleep(500);
    c.speed = 30; await sleep(400);
    ok(!d.moving && !fake.motor, 'driver: a move stops when the car starts moving');
    c.speed = 0; c.release();
    c.speed = null;
    ok(!c.allowed('driver').ok && c.allowed('driver').why === 'speed unknown', 'speed unknown: driver does not move');
    c.speed = 0;

    console.log('memories');
    fake.pos = { SLV: 20000, SHV: 30000, LNV: 25000, SNV: 30000, KHV: 35000 };
    ok(await c.saveMemory('driver', 1), 'M1 saved');
    ok(c.memory('driver', 1).SLV === 20000, 'M1 has the positions');
    ok(fs.existsSync(c.file), 'memories on disk');
    fake.pos = { SLV: 32000, SHV: 21000, LNV: 33000, SNV: 30000, KHV: 35000 };
    fake.invert = { SHV: true };                                  // plus runs this one down
    const order = [];
    const fl = fake.log.length;
    const t0 = Date.now();
    const done = await c.recall('driver', 1);
    fake.log.slice(fl).forEach((r) => { if (r[0] === 0x2E && r[2] === 0x08 && r[4]) { const a = S.AXES[r[3]]; if (order[order.length - 1] !== a) order.push(a); } });
    ok(done, 'recall reached M1 (' + (Date.now() - t0) + ' ms)');
    ok(Math.abs(fake.pos.SLV - 20000) <= 50 && Math.abs(fake.pos.SHV - 30000) <= 50 && Math.abs(fake.pos.LNV - 25000) <= 50, 'positions within tolerance: ' + JSON.stringify(fake.pos));
    ok(order[0] === 'LNV', 'backrest first: ' + order.join(','));
    ok(d.sign && d.sign.SHV === -1, 'learned that plus runs the height down');
    ok(!fake.motor, 'nothing runs after the recall');
    // stopping a recall
    fake.pos.SLV = 50000;
    const r2 = c.recall('driver', 1);
    await sleep(500);
    await c.stopSeat('driver');
    ok((await r2) === false && !fake.motor, 'STOP ends a recall');
    // persisted
    const c2 = new Comfort({ log: quiet, settings: settings(), dataDir: path.dirname(c.file), demo: true, diag: new FakeDiag({ delay: 1 }) });
    ok(c2.memory('driver', 1) && c2.memory('driver', 1).SLV === 20000, 'memories read back from disk');

    console.log('seat heating');
    ok(await c.setHeat('driver', 3), 'level 3 set');
    ok(fake.heat === 3 && c.hold.driver && c.hold.driver.level === 3, 'module heats, the app holds it');
    const req = fake.log.filter((r) => r[0] === 0x2E && r[1] === 0xD7 && r[2] === 0x14);
    ok(req.every((r) => r[3] <= 3 && r.length === 10), 'D714 writes: level 0..3, 7 bytes');
    // renewal: a minute later it is written again
    c.hold.driver.setAt -= 60000;
    const w0 = fake.log.filter((r) => r[0] === 0x2E && r[2] === 0x14).length;
    await c._heatTick();
    ok(fake.log.filter((r) => r[0] === 0x2E && r[2] === 0x14).length === w0 + 1 && c.hold.driver, 'renewed after a minute');
    // changed in the car: let go
    fake.heat = 1; c.hold.driver.setAt -= 10000;
    await c._heatTick();
    ok(!c.hold.driver, 'button pressed in the car: the app lets go');
    ok(fake.heat === 1, '... and does not overwrite it');
    await c.setHeat('driver', 0);
    ok(fake.heat === 0 && !c.hold.driver, 'off: nothing held');

    console.log('automatic heating');
    ({ c, diag } = await make({ settings: { heat_auto_driver: false, heat_auto_passenger: false, heat_temp: 5, heat_level: 2, heat_minutes: 15 } }));
    c.ready = false; c.autoDone = {}; c.vc = null; c.settings.set('heat_auto_driver', true);
    c.outside = 1;
    c._auto();
    await sleep(30);
    ok(diag.seats[0x6D].heat === 0, 'not drive-ready: no automatic heating');
    c._ready(true);
    await sleep(500);
    ok(diag.seats[0x6D].heat === 2 && c.hold.driver && c.hold.driver.auto, 'cold and drive-ready: driver heats at level 2');
    ok(diag.seats[0x6E].heat === 0, 'passenger off in the settings: not heated');
    ok(c.hold.driver.until - Date.now() > 14 * 60000, '15 minutes');
    c.hold.driver.until = Date.now() - 1;
    await c._heatTick();
    ok(diag.seats[0x6D].heat === 0 && !c.hold.driver, 'time over: switched off');
    c._auto(); await sleep(30);
    ok(diag.seats[0x6D].heat === 0, 'once per drive');
    ({ c, diag } = await make({ settings: { heat_auto_driver: false, heat_temp: 5 } }));
    c.settings.set('heat_auto_driver', true);
    c.ready = false; c.autoDone = {}; c.outside = 12; c._ready(true); await sleep(400);
    ok(diag.seats[0x6D].heat === 0, 'warm outside: not heated');

    console.log('never a workshop output test');
    const all = [].concat(diag.seats[0x6D].log, diag.seats[0x6E].log);
    ok(!all.some((r) => r[0] === 0x2E && r[1] === 0xD7 && r[2] === 0x14 && r[3] > 3), 'no D714 level above 3 (254 = AUSGANG_DIREKT)');
    ok(all.every((r) => [0x10, 0x22, 0x2E].indexOf(r[0]) >= 0), 'only sessions, reads and the two writes');
    const src = fs.readdirSync(APP).filter((f) => f.endsWith('.js') && f !== 'sample.js').map((f) => fs.readFileSync(path.join(APP, f), 'utf8')).join('\n');
    ok(!/0x31,\s*\[|0x2F,|0x11,\s*\[|0x14,\s*\[0x/.test(src), 'no routine, IO control, reset or DTC clear in the code');

    console.log('hold targets in the kit (display.js)');
    {
        const { Display } = require(path.join(ROOT, 'kit', 'runtime', 'display.js'));
        const dp = Object.create(Display.prototype);
        const ev = [];
        const f = () => ev.push('tap'); f.hold = true; f.down = () => ev.push('down'); f.up = () => ev.push('up');
        const g = () => ev.push('tap2');
        Object.assign(dp, { own: () => true, place: { scale: 1, ox: 0, oy: 0, h: 600, x: 0 }, barH: () => 0, buttons: () => [], tabs: [],
            pageTargets: [{ x: 100, y: 100, w: 200, h: 90, run: f, key: 'a' }, { x: 400, y: 100, w: 200, h: 90, run: g, key: 'b' }],
            sheet: null, log: quiet, ui: {}, last: null, _repaint() {}, _hmiBar() {}, tickHandlers: [], _layoutChanged() {}, _hit: (l, x, y) => l.findIndex((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) });
        dp._touch(1, 150, 140); ok(ev.join() === 'down', 'finger down on a hold target: down()');
        dp._touch(2, 180, 150); ok(ev.join() === 'down', 'moving on it: still held');
        dp._touch(3, 180, 150); ok(ev.join() === 'down,up', 'finger up: up(), no tap');
        ev.length = 0;
        dp._touch(1, 150, 140); dp._touch(2, 380, 150); ok(ev.join() === 'down,up', 'finger slides off: up()');
        dp._touch(3, 450, 150); ok(ev.join() === 'down,up', '... and lifting over another target does not tap it');
        ev.length = 0;
        dp._touch(1, 150, 140); dp._lost(); ok(ev.join() === 'down,up', 'screen lost while held: up()');
        ev.length = 0;
        dp._touch(1, 450, 140); dp._touch(3, 450, 140); ok(ev.join() === 'tap2', 'ordinary targets still tap');
    }

    console.log('Node 8 syntax');
    let acorn = null;
    try { acorn = require('acorn'); } catch (e) { console.log('  (acorn not installed: skipped)'); }
    if (acorn) fs.readdirSync(APP).filter((f) => f.endsWith('.js')).forEach((f) => {
        let err = null;
        try { acorn.parse(fs.readFileSync(path.join(APP, f), 'utf8'), { ecmaVersion: 2018, sourceType: 'script' }); } catch (e) { err = e; }
        ok(!err, f + ' parses as ES2018' + (err ? ': ' + err.message : ''));
    });
    // the kit's display with the hold targets
    if (acorn) { let err = null; try { acorn.parse(fs.readFileSync(path.join(ROOT, 'kit', 'runtime', 'display.js'), 'utf8'), { ecmaVersion: 2018 }); } catch (e) { err = e; } ok(!err, 'display.js parses'); }

    console.log((fails ? fails + ' of ' + n + ' FAILED' : 'all ' + n + ' passed'));
    process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
