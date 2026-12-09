'use strict';
/**
 * feeds.js - fetch and read RSS 2.0 / Atom feeds on the head unit (Node 8, no XML library), over the internet
 * mgu-uplink gives the app (the kit resolves names through the uplink's DNS: kit/runtime/uplink.js).
 *
 *   fetchText(url)           -> Promise<string>   HTTPS (kit/runtime/tls_dates.js: a wrong clock still connects,
 *                                                 every certificate is checked), up to 4 redirects, gzip, at most 3 MB
 *   parse(xml, source)       -> [item]            item = { id, source, title, summary, link, at }
 *   clean(text)              -> string            HTML and entities out, whitespace folded, only letters the
 *                                                 kit's fonts have (others as their plain letter, or left out)
 *   Store(dataDir)           the items kept between starts (data/news.json), newest first
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const https = require('https');
const { URL } = require('url');     // (Node 8: not a global yet)
let tls = null;
try { tls = require('./kit/tls_dates'); } catch (e) { tls = null; }

const UA = 'idrive7-news/1.0 (BMW iDrive 7 head-unit news reader)';
const TIMEOUT_MS = 20000, MAX_BYTES = 3 * 1024 * 1024, MAX_REDIRECTS = 4;

function fetchText(url, hops) {
    hops = hops || 0;
    return new Promise((resolve, reject) => {
        let u;
        try { u = new URL(url); } catch (e) { return reject(new Error('bad address ' + url)); }
        if (u.protocol !== 'https:') return reject(new Error('not https: ' + url));
        const opts = { hostname: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', timeout: TIMEOUT_MS,
            headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*', 'Accept-Encoding': 'gzip' } };
        let done = false;
        const fail = (e) => { if (!done) { done = true; reject(e); } };
        const req = (tls ? tls.request : https.request)(opts, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers && res.headers.location) {
                res.resume && res.resume();
                if (hops >= MAX_REDIRECTS) return fail(new Error('too many redirects'));
                done = true;
                let next;
                try { next = new URL(res.headers.location, url).toString(); } catch (e) { return reject(e); }
                return fetchText(next, hops + 1).then(resolve, reject);
            }
            const chunks = [];
            let size = 0;
            res.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { req.abort(); fail(new Error('feed too big')); } else chunks.push(c); });
            res.on('end', () => {
                if (done) return;
                if (res.statusCode !== 200) return fail(new Error('HTTP ' + res.statusCode));
                let body = Buffer.concat(chunks);
                const enc = res.headers && String(res.headers['content-encoding'] || '').toLowerCase();
                try { if (enc === 'gzip' || (body[0] === 0x1f && body[1] === 0x8b)) body = zlib.gunzipSync(body); } catch (e) { return fail(new Error('bad gzip')); }
                done = true;
                resolve(decode(body, res.headers && res.headers['content-type']));
            });
            res.on('error', fail);
        });
        req.on('error', fail);
        req.on('timeout', () => { req.abort(); fail(new Error('timed out')); });
        req.end();
    });
}

/** UTF-8, unless the header or the XML declaration says ISO-8859-1 / -2 or windows-1250 / -1252. */
function decode(buf, contentType) {
    const head = buf.slice(0, 200).toString('latin1');
    const m = /charset=["']?([\w-]+)/i.exec(contentType || '') || /encoding=["']([\w-]+)/i.exec(head);
    const cs = m ? m[1].toLowerCase() : 'utf-8';
    if (cs === 'iso-8859-1' || cs === 'windows-1252' || cs === 'latin1') return buf.toString('latin1');
    if (cs === 'iso-8859-2' || cs === 'windows-1250') {
        // the Romanian letters of Latin-2 / cp1250; the rest as Latin-1
        const L2 = { 0xaa: 'Ş', 0xba: 'ş', 0xde: 'Ţ', 0xfe: 'ţ', 0xc3: 'Ă', 0xe3: 'ă', 0x8a: 'Š', 0x9a: 'š' };
        let s = '';
        for (let i = 0; i < buf.length; i++) s += L2[buf[i]] || String.fromCharCode(buf[i]);
        return s;
    }
    return buf.toString('utf8');
}

/* ---------- text ---------- */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bdquo: '„', sbquo: '‚', euro: '€', deg: '°', middot: '·', bull: '•', times: '×', copy: '©', reg: '®', trade: '™' };
function entities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === '#') {
            const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            try { return isFinite(n) && n > 0 ? String.fromCodePoint(n) : ''; } catch (err) { return ''; }
        }
        if (Object.prototype.hasOwnProperty.call(NAMED, e.toLowerCase())) return NAMED[e.toLowerCase()];
        // Latin-1 letters by name (&eacute; &ouml; ...): the browser's list is long, the common ones suffice
        const acc = { acute: '\u0301', grave: '\u0300', uml: '\u0308', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };
        const mm = /^([a-z])(acute|grave|uml|circ|tilde|cedil|ring|caron)$/i.exec(e);
        return mm ? (mm[1] + acc[mm[2].toLowerCase()]).normalize('NFC') : m;
    });
}

// what the kit's fonts draw (kit/tools/add_glyphs.py): ASCII, Latin-1, Latin Extended-A, s/t-comma, a few signs
const KEEP = /[\u0020-\u007e\u00a0-\u017f\u0218-\u021b\u2013\u2014\u2018\u2019\u201c\u201d\u201e\u2022\u2026\u20ac\u2039\u203a\u00b0]/;
const SWAP = { '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2015': '—', '\u2032': "'", '\u2033': '"', '\u201a': ',', '\u201b': "'", '\u201f': '"',
    '\u00ad': '', '\u200b': '', '\u200c': '', '\u200d': '', '\ufeff': '', '\u2122': '(TM)', '\u2009': ' ', '\u202f': ' ', '\u2002': ' ', '\u2003': ' ' };

function clean(s) {
    if (s == null) return '';
    s = String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/?(p|div|li|ul|ol|h\d|tr|td|table|blockquote|figure|figcaption)\b[^>]*>/gi, ' ')
        .replace(/<[^>]*>/g, '');             // inline tags (a, b, em, span): no space, "știrii</a>." stays "știrii."
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ');
    s = entities(entities(s));                  // (feeds often escape twice: &amp;quot;)
    s = s.replace(/<br\s*\/?>|<\/?(p|div|li)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '');     // tags that were escaped
    let out = '';
    for (const ch of s.normalize('NFC')) {
        if (Object.prototype.hasOwnProperty.call(SWAP, ch)) { out += SWAP[ch]; continue; }
        if (KEEP.test(ch)) { out += ch; continue; }
        if (/\s/.test(ch)) { out += ' '; continue; }
        const base = ch.normalize('NFD')[0];
        if (base !== ch && KEEP.test(base)) out += base;      // a letter with an accent the fonts lack: the plain letter
        // anything else (emoji, other scripts, symbols): left out
    }
    return out.replace(/\s+/g, ' ').replace(/ ([.,;:!?)\]])/g, '$1').replace(/([(\[„]) /g, '$1').trim();
}

/* ---------- XML ---------- */
function tag(block, names) {
    for (const n of names) {
        const re = new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>', 'i');
        const m = re.exec(block);
        if (m && m[1].trim()) return m[1];
    }
    return '';
}
function attr(block, tagName, name, where) {
    const re = new RegExp('<' + tagName + '\\b([^>]*)/?>', 'gi');
    let m;
    while ((m = re.exec(block))) {
        if (where && !where(m[1])) continue;
        const a = new RegExp('\\b' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(m[1]);
        if (a) return a[1];
    }
    return '';
}

function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

/** The items of an RSS 2.0, RSS 1.0 or Atom feed, newest first. */
function parse(xml, source, now) {
    xml = String(xml || '');
    const out = [];
    const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
    const re = atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi;
    let m;
    while ((m = re.exec(xml)) && out.length < 80) {
        const b = m[0];
        let title = clean(tag(b, ['title']));
        let link = atom ? (attr(b, 'link', 'href', (a) => !/rel\s*=\s*["'](?!alternate)/i.test(a)) || attr(b, 'link', 'href')) : entities(clean(tag(b, ['link'])));
        if (!link) link = clean(tag(b, ['guid', 'id']));
        let summary = clean(tag(b, atom ? ['summary', 'content'] : ['description', 'content:encoded', 'summary']));
        const when = clean(tag(b, atom ? ['published', 'updated'] : ['pubDate', 'dc:date', 'published', 'updated']));
        let at = Date.parse(when);
        if (!isFinite(at)) at = now || Date.now();
        // Google News: "Title - Source" and a summary that is the same headline again
        let src = source.name;
        if (/news\.google\./.test(source.url)) {
            const g = / - ([^-]{2,60})$/.exec(title);
            if (g) { src = g[1].trim(); title = title.slice(0, g.index).trim(); }
            const so = clean(tag(b, ['source']));
            if (so) src = so;
            summary = '';
        }
        if (summary && title && summary.indexOf(title) === 0) summary = summary.slice(title.length).trim();
        if (summary.length > 900) summary = summary.slice(0, 900).replace(/\s+\S*$/, '') + '…';
        if (!title) continue;
        out.push({ id: hash(link || title), source: src, sourceId: source.id, group: source.group, title, summary, link, at });
    }
    return out.sort((a, b) => b.at - a.at);
}

/** The items of every source, kept in data/news.json; at most 60 a source, none older than maxAge. */
class Store {
    constructor(dataDir, log) {
        this.file = dataDir ? path.join(dataDir, 'news.json') : null; this.log = log;
        this.bySource = {}; this.status = {};
        try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.bySource = j.bySource || {}; this.status = j.status || {}; } catch (e) { /* none yet */ }
    }
    put(sourceId, items, now) {
        // keep what the feed no longer lists but was seen lately (a feed of 20 drops them fast)
        const old = this.bySource[sourceId] || [], seen = new Set(items.map((i) => i.id));
        this.bySource[sourceId] = items.concat(old.filter((i) => !seen.has(i.id))).sort((a, b) => b.at - a.at).slice(0, 60);
        this.status[sourceId] = { ok: now, error: null };
    }
    fail(sourceId, error, now) { this.status[sourceId] = Object.assign({}, this.status[sourceId], { error: String(error), failedAt: now }); }
    save() {
        if (!this.file) return;
        try { fs.writeFileSync(this.file + '.tmp', JSON.stringify({ bySource: this.bySource, status: this.status })); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { if (this.log) this.log.warn('save news: ' + e); }
    }
    /** items of these sources, newest first, one per headline (the same story from two feeds once) */
    items(sourceIds, maxAgeMs, now) {
        const t0 = (now || Date.now()) - maxAgeMs, seen = new Set(), out = [];
        sourceIds.forEach((id) => (this.bySource[id] || []).forEach((i) => { if (i.at >= t0) out.push(i); }));
        out.sort((a, b) => b.at - a.at);
        return out.filter((i) => { const k = i.title.toLowerCase(); if (seen.has(k) || seen.has(i.id)) return false; seen.add(k); seen.add(i.id); return true; });
    }
    lastOk() { return Object.keys(this.status).reduce((m, k) => Math.max(m, this.status[k].ok || 0), 0); }
}

module.exports = { fetchText, parse, clean, decode, Store, hash };
