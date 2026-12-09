'use strict';
/** texts.js - the app's words in Romanian and English (setting "language", switched at once). */
const { ECU } = require('./kit/ecus');

const RO = {
    'Units': 'Module', 'Unit': 'Modul', 'Backups': 'Backup-uri', 'Backup': 'Backup', 'units': 'module', 'blocks': 'blocuri', 'block': 'bloc',
    'Addr': 'Adresă', 'Coding': 'Coding', 'Coding blocks': 'Blocuri de coding',
    'Read versions': 'Citește versiunile', 'Read coding': 'Citește coding-ul', 'Next unit': 'Modulul următor',
    'Next page': 'Pagina următoare', 'Settings': 'Setări', 'READ ONLY': 'DOAR CITIRE', 'Demo data': 'Date demo',
    'Reading...': 'Citire...', 'Looking for units': 'Caut modulele', 'Reading versions': 'Citesc versiunile',
    'Reading coding': 'Citesc coding-ul',
    'Only reading: nothing is written to the car. Press again to stop.': 'Doar citire: nu se scrie nimic în mașină. Apasă din nou ca să oprești.',
    'No backup yet': 'Încă nu există niciun backup',
    'Press "Read versions" (about a minute) or "Read coding" (longer)': 'Apasă „Citește versiunile” (cam un minut) sau „Citește coding-ul” (durează mai mult)',
    'Park the car to read': 'Parchează mașina ca să citești',
    'Stopped: the car moved': 'Oprit: mașina a pornit', 'Stopped': 'Oprit', 'No unit answered': 'Niciun modul nu a răspuns',
    'no answer': 'fără răspuns', 'needs a session': 'cere sesiune', 'locked': 'blocat',
    'Versions not readable': 'Versiunile nu se pot citi',
    'Not read: press "Read coding"': 'Necitit: apasă „Citește coding-ul”',
    'The unit did not answer': 'Modulul nu a răspuns',
    'No coding block answered in the default session': 'Niciun bloc de coding nu a răspuns în sesiunea implicită',
    'Saved on the head unit:': 'Salvate pe head unit:',
    'Changes since the backup before': 'Ce s-a schimbat față de backup-ul anterior',
    'Two backups are needed to compare': 'Pentru comparație e nevoie de două backup-uri',
    'Nothing changed': 'Nu s-a schimbat nimic', 'new unit': 'modul nou', 'unit gone': 'modul dispărut', 'more': 'altele',
};
const lang = (l) => (l === 'en' ? 'en' : 'ro');
function tr(l, s) { return lang(l) === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s; }
const p2 = (n) => ('0' + n).slice(-2);
function date(ms) { const d = new Date(ms); return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
function unitName(addr) { return ECU[addr] || null; }

module.exports = { tr, date, unitName, RO };
