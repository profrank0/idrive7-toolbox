'use strict';
/**
 * test_news.js - checks for apps/fa_news without a car or the internet: RSS 2.0, Atom and Google News
 * feeds parsed, text cleaned to what the fonts draw, redirects and gzip (stubbed requests), the store,
 * line wrapping, the texts, the source list, and Node 8 syntax (needs: npm i acorn; skipped without it).
 *
 *   node kit/tools/test_news.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Module = require('module');
const { EventEmitter } = require('events');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, 'apps', 'fa_news');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
    if (req.startsWith('./kit/') && parent && parent.filename && parent.filename.startsWith(APP)) {
        return origResolve.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent, ...rest);
    }
    return origResolve.call(this, req, parent, ...rest);
};

let fails = 0, n = 0;
function ok(cond, what) { n++; if (!cond) { fails++; console.log('  FAIL ' + what); } }

const F = require(path.join(APP, 'feeds.js'));
const { SOURCES, GROUPS } = require(path.join(APP, 'sources.js'));
const T = require(path.join(APP, 'texts.js'));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/* ---------- clean ---------- */
console.log('clean');
ok(F.clean('<p>Ana &amp; Ion</p>') === 'Ana & Ion', 'tags and &amp;');
ok(F.clean('&lt;b&gt;bold&lt;/b&gt; text') === 'bold text', 'escaped tags removed');
ok(F.clean('<![CDATA[Știri <b>azi</b>]]>') === 'Știri azi', 'CDATA');
ok(F.clean('Mihai &#8222;citat&#8221; &#x219;i') === 'Mihai „citat” și', 'numeric entities');
ok(F.clean('caf&eacute; M&uuml;ller') === 'café Müller', 'named accented entities');
ok(F.clean('&amp;quot;dublu&amp;quot;') === '"dublu"', 'escaped twice');
ok(F.clean('Gol! ⚽🔥 Victorie') === 'Gol! Victorie', 'emoji left out');
ok(F.clean('Łódź – Kraków') === 'Łódź – Kraków', 'Latin Extended-A kept');
ok(F.clean('Nguyễn') === 'Nguyen', 'Vietnamese accents to plain letters');
ok(F.clean('Москва Moscow') === 'Moscow', 'other scripts left out');
ok(F.clean('a­b​c') === 'abc', 'soft hyphen and zero-width out');
ok(F.clean('  multe\n\n   spații\t') === 'multe spații', 'whitespace folded');
ok(F.clean('ş ţ Ş Ţ') === 'ş ţ Ş Ţ', 'cedilla forms kept');

/* ---------- fonts have every character clean() keeps ---------- */
console.log('fonts');
const keep = [];
for (let c = 0x20; c < 0x7f; c++) keep.push(c);
for (let c = 0xa0; c < 0x180; c++) if (F.clean(String.fromCharCode(c)) === String.fromCharCode(c)) keep.push(c);
[0x218, 0x219, 0x21a, 0x21b, 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x201e, 0x2022, 0x2026, 0x20ac, 0x2039, 0x203a, 0xb0].forEach((c) => keep.push(c));
['label', 'bold'].forEach((fam) => {
    const f = JSON.parse(fs.readFileSync(path.join(ROOT, 'kit', 'runtime', 'fonts', fam + '.json'), 'utf8'));
    f.sizes.filter((s) => s.glyphs['113']).forEach((s) => {
        const missing = keep.filter((c) => !s.glyphs[String(c)] && /\S/.test(String.fromCharCode(c)) && c !== 0xa0 && c !== 0xad);
        ok(!missing.length, fam + ' ' + s.size + ' has every kept character' + (missing.length ? ' (missing ' + missing.map((c) => String.fromCharCode(c)).join('') + ')' : ''));
    });
});

/* ---------- parse ---------- */
console.log('parse');
const src = { id: 'x', name: 'Sursa X', group: 'ro', url: 'https://x.ro/feed' };
const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>X</title>
<item><title><![CDATA[Titlu cu „ghilimele” &amp; diacritice: ăâîșț]]></title><link>https://x.ro/a?id=1&amp;b=2</link>
<description><![CDATA[<p>Titlu cu „ghilimele” &amp; diacritice: ăâîșț</p><p>Rezumatul <a href="#">știrii</a>.</p><img src="x.jpg"/>]]></description>
<pubDate>Tue, 09 Dec 2026 08:30:00 +0200</pubDate></item>
<item><title>Mai veche</title><link>https://x.ro/b</link><pubDate>Mon, 08 Dec 2026 08:30:00 +0200</pubDate></item>
<item><title></title><link>https://x.ro/empty</link></item>
</channel></rss>`;
let items = F.parse(rss, src, 0);
ok(items.length === 2, 'two items (an untitled one dropped)');
ok(items[0].title === 'Titlu cu „ghilimele” & diacritice: ăâîșț', 'title');
ok(items[0].summary === 'Rezumatul știrii.', 'summary without HTML and without the repeated title: ' + items[0].summary);
ok(items[0].link === 'https://x.ro/a?id=1&b=2', 'link with &amp;');
ok(items[0].at === Date.parse('2026-12-09T06:30:00Z'), 'pubDate');
ok(items[0].at > items[1].at, 'newest first');
ok(items[0].source === 'Sursa X' && items[0].group === 'ro' && items[0].sourceId === 'x', 'source fields');

const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
<entry><title type="html">Atom &amp;amp; entry</title><link rel="self" href="https://a.org/self"/><link rel="alternate" href="https://a.org/story"/>
<summary>Short &lt;em&gt;summary&lt;/em&gt;</summary><updated>2026-12-09T07:00:00Z</updated></entry></feed>`;
items = F.parse(atom, { id: 'a', name: 'A', group: 'world', url: 'https://a.org/atom' }, 0);
ok(items.length === 1 && items[0].title === 'Atom & entry', 'Atom title');
ok(items[0].link === 'https://a.org/story', 'Atom alternate link, not self');
ok(items[0].summary === 'Short summary', 'Atom summary');
ok(items[0].at === Date.parse('2026-12-09T07:00:00Z'), 'Atom date');

const gn = `<rss><channel><item><title>Noul model electric ajunge în România - Automarket</title><link>https://news.google.com/rss/articles/abc</link>
<description>&lt;a href="x"&gt;Noul model electric ajunge în România&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font&gt;Automarket&lt;/font&gt;</description>
<pubDate>Tue, 09 Dec 2026 06:00:00 GMT</pubDate><source url="https://www.automarket.ro">Automarket.ro</source></item></channel></rss>`;
items = F.parse(gn, SOURCES.find((s) => s.id === 'gn_auto'), 0);
ok(items.length === 1 && items[0].title === 'Noul model electric ajunge în România', 'Google News: title without " - Source"');
ok(items[0].source === 'Automarket.ro', 'Google News: the real source');
ok(items[0].summary === '', 'Google News: no summary (it only repeats the title)');

items = F.parse('<rss><channel><item><title>Fără dată</title><link>https://x.ro/c</link></item></channel></rss>', src, 12345);
ok(items[0].at === 12345, 'no date: when it was read');
const long = 'cuvânt '.repeat(300);
items = F.parse('<rss><item><title>T</title><description>' + long + '</description></item></rss>', src, 0);
ok(items[0].summary.length <= 905 && /…$/.test(items[0].summary), 'long summary cut at a word, with …');
ok(F.parse('not xml at all', src).length === 0 && F.parse('', src).length === 0 && F.parse(null, src).length === 0, 'junk parses to nothing');

/* ---------- decode ---------- */
console.log('decode');
ok(F.decode(Buffer.from('<?xml version="1.0" encoding="utf-8"?>ăș', 'utf8')).endsWith('ăș'), 'UTF-8');
ok(F.decode(Buffer.from([0x3c, 0x3f, 0x78, 0x6d, 0x6c, 0x20, 0x65, 0x6e, 0x63, 0x6f, 0x64, 0x69, 0x6e, 0x67, 0x3d, 0x22, 0x69, 0x73, 0x6f, 0x2d, 0x38, 0x38, 0x35, 0x39, 0x2d, 0x32, 0x22, 0x3f, 0x3e, 0xba, 0xe3])).endsWith('şă'), 'ISO-8859-2 Romanian letters');
ok(F.decode(Buffer.from([0xe9]), 'text/xml; charset=ISO-8859-1') === 'é', 'Latin-1 from the header');

/* ---------- store ---------- */
console.log('store');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fa_news-'));
const now = Date.parse('2026-12-09T10:00:00Z');
let store = new F.Store(tmp, quiet);
const mk = (id, title, h, sid) => ({ id, title, at: now - h * 3600e3, sourceId: sid || 'a', source: 'A', group: 'ro', summary: '', link: '' });
store.put('a', [mk('1', 'Unu', 1), mk('2', 'Doi', 30)], now);
store.put('b', [mk('3', 'UNU', 2, 'b'), mk('4', 'Patru', 3, 'b')], now);
let got = store.items(['a', 'b'], 24 * 3600e3, now);
ok(got.map((i) => i.id).join(',') === '1,4', 'newest first, older than 24 h out, the same headline once: ' + got.map((i) => i.id).join(','));
store.put('a', [mk('5', 'Cinci', 0.5)], now);
ok(store.items(['a'], 48 * 3600e3, now).map((i) => i.id).join(',') === '5,1,2', 'items the feed dropped are kept');
store.fail('b', 'HTTP 500', now);
ok(store.status.b.error === 'HTTP 500' && store.status.b.ok === now, 'a failure keeps the last good time');
store.save();
store = new F.Store(tmp, quiet);
ok(store.items(['a'], 48 * 3600e3, now).length === 3 && store.lastOk() === now, 'kept between starts');

/* ---------- fetchText: redirects, gzip, errors (stubbed) ---------- */
async function requests() {
    console.log('requests');
    const tlsMod = require(path.join(ROOT, 'kit', 'runtime', 'tls_dates.js'));
    const real = tlsMod.request, seen = [];
    const answers = {};
    tlsMod.request = (opts, cb) => {
        seen.push(opts);
        const a = answers[opts.hostname + opts.path] || { status: 404, body: '' };
        const req = new EventEmitter();
        req.end = () => setImmediate(() => {
            const res = new EventEmitter(); res.statusCode = a.status; res.headers = a.headers || {}; res.resume = () => {};
            cb(res);
            if (a.status >= 300 && a.status < 400) return;
            res.emit('data', Buffer.isBuffer(a.body) ? a.body : Buffer.from(a.body)); res.emit('end');
        });
        req.abort = () => {};
        return req;
    };
    answers['x.ro/feed'] = { status: 301, headers: { location: '/feed/' } };
    answers['x.ro/feed/'] = { status: 302, headers: { location: 'https://www.x.ro/rss' } };
    answers['www.x.ro/rss'] = { status: 200, headers: { 'content-encoding': 'gzip' }, body: zlib.gzipSync(Buffer.from(rss)) };
    const text = await F.fetchText('https://x.ro/feed');
    ok(F.parse(text, src).length === 2, 'two redirects (relative and absolute), gzip');
    ok(/gzip/.test(seen[0].headers['Accept-Encoding']) && /idrive7-news/.test(seen[0].headers['User-Agent']), 'asks for gzip, sends a User-Agent');
    answers['loop.ro/a'] = { status: 302, headers: { location: 'https://loop.ro/a' } };
    let err = null; try { await F.fetchText('https://loop.ro/a'); } catch (e) { err = e; }
    ok(err && /redirects/.test(err.message), 'a redirect loop stops');
    err = null; try { await F.fetchText('https://none.ro/x'); } catch (e) { err = e; }
    ok(err && /HTTP 404/.test(err.message), 'HTTP errors are errors');
    err = null; try { await F.fetchText('http://plain.ro/x'); } catch (e) { err = e; }
    ok(err && /not https/.test(err.message), 'only https');
    tlsMod.request = real;
}

/* ---------- sources, texts, wrap ---------- */
console.log('sources and texts');
ok(new Set(SOURCES.map((s) => s.id)).size === SOURCES.length, 'source ids are unique');
SOURCES.forEach((s) => ok(/^https:\/\//.test(s.url) && GROUPS.indexOf(s.group) >= 0, s.id + ': https and a known group'));
GROUPS.forEach((g) => ok(SOURCES.some((s) => s.group === g && s.on !== false), g + ': a source on by default'));
const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
SOURCES.forEach((s) => ok(app.settings.some((x) => x.key === 'src_' + s.id && x.default === (s.on !== false)), s.id + ': its setting in app.json'));
ok(app.internet === true && app.startWidget && app.loggingId === 'OAFN', 'app.json: internet, widget, own logging id');
const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
const asked = new Set();
main.replace(/\btr\('([^']+)'\)/g, (m, s) => asked.add(s));
Object.keys(T.GROUP_NAMES).forEach((k) => asked.add(T.GROUP_NAMES[k]));
asked.forEach((s) => ok(Object.prototype.hasOwnProperty.call(T.RO, s), 'Romanian text for "' + s + '"'));
ok(T.age('ro', 0, 5 * 60e3) === 'acum 5 min' && T.age('en', 0, 3 * 3600e3) === '3 h ago' && T.age('ro', 0, 3 * 86400e3) === 'acum 3 zile', 'age');

// wrap(), taken out of main.js and run on a real canvas
const { Canvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas.js'));
const wrapSrc = main.slice(main.indexOf('function wrap('), main.indexOf('\nmgu.run('));
const wrap = new Function(wrapSrc + '\nreturn wrap;')();
const cv = new Canvas(10, 10), o = { literal: true, font: 'bold' };
let lines = wrap(cv, 'unu doi trei', 2000, 27, o, 2);
ok(lines.length === 1 && lines[0] === 'unu doi trei', 'wrap: fits on one line');
lines = wrap(cv, 'cuvânt '.repeat(60), 400, 27, o, 2);
ok(lines.length === 2 && /…$/.test(lines[1]) && lines.every((l) => cv.textWidth(l, 27, o) <= 400), 'wrap: two lines, the last cut with …');
lines = wrap(cv, 'x'.repeat(200), 300, 27, o, 2);
ok(lines.length === 1 && cv.textWidth(lines[0], 27, o) <= 300 && /…$/.test(lines[0]), 'wrap: a word too long is cut');
lines = wrap(cv, 'unu doi', 60, 27, o, 3);
ok(lines.join(' ') === 'unu doi' && lines.every((l) => !/…/.test(l)), 'wrap: exactly filled, no …');
ok(wrap(cv, '', 300, 27, o, 2).length === 0, 'wrap: nothing for nothing');

/* ---------- Node 8 ---------- */
console.log('node 8 syntax');
let acorn = null;
try { acorn = require('acorn'); } catch (e) { console.log('  (acorn not installed: skipped)'); }
fs.readdirSync(APP).filter((f) => f.endsWith('.js')).forEach((f) => {
    const s = fs.readFileSync(path.join(APP, f), 'utf8');
    if (acorn) {
        let err = null;
        try { acorn.parse(s, { ecmaVersion: 2018, sourceType: 'script' }); } catch (e) { err = e; }
        ok(!err, f + ' parses as ES2018' + (err ? ': ' + err.message : ''));
    }
    const code = s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    ok(!/\bnew URL\(/.test(code) || /require\('url'\)/.test(code), f + ': URL required from url');
    ok(!/\b(URLSearchParams|fetch\(|globalThis|structuredClone|Object\.fromEntries)|\.(flat|flatMap|matchAll|replaceAll)\(|\.at\(-/.test(code), f + ': no API newer than Node 8');
});

requests().catch((e) => ok(false, 'requests: ' + e.stack)).then(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
    process.exit(fails ? 1 : 0);
});
