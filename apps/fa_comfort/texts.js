'use strict';
/** texts.js - the app's words in Romanian and English (setting "language", switched at once). */
const RO = {
    'Driver': 'Șofer', 'Passenger': 'Pasager', 'Settings': 'Setări', 'Next tab': 'Tabul următor',
    "Driver's seat": 'Scaunul șoferului', "Passenger's seat": 'Scaunul pasagerului',
    'Seat': 'Scaun', 'Fore / aft': 'Față / spate', 'Height': 'Înălțime', 'Backrest': 'Spătar', 'Tilt': 'Înclinare șezut',
    'Headrest': 'Tetieră', 'FORWARD': 'ÎNAINTE', 'BACK': 'ÎNAPOI', 'UP': 'SUS', 'DOWN': 'JOS',
    'STOP': 'STOP', 'Memory': 'Memorie', 'SAVE': 'SALVEAZĂ', 'Tap M1, M2 or M3 to save': 'Atinge M1, M2 sau M3 ca să salvezi',
    'empty': 'gol', 'Saved': 'Salvat', 'Moving to': 'Merg la', 'Reached': 'Ajuns la', 'Not reached': 'Nu s-a ajuns la',
    'Seat heating': 'Încălzire scaun', 'OFF': 'OPRIT', 'Cushion': 'Șezut', 'Backrest ': 'Spătar ',
    'auto': 'automat', 'min left': 'min rămase', 'held by the app': 'ținut de aplicație',
    'Looking for the seat...': 'Caut scaunul...', 'The seat module does not answer': 'Modulul scaunului nu răspunde',
    'no heating': 'fără încălzire',
    'speed unknown': 'viteza nu e cunoscută', 'moving driver': 'mașina merge: scaunul șoferului se reglează doar oprit',
    'moving passenger': 'mașina merge: activează din Setări reglarea pasagerului în mers',
    'not allowed now': 'nu se poate acum', 'end of travel': 'capăt de cursă', 'Hold to move': 'Ține apăsat ca să miști',
    'Outside': 'Afară', 'Automatic': 'Automat', 'on': 'pornit', 'off': 'oprit',
    'Moving': 'Se mișcă', 'Recall': 'Memorie', 'Heat': 'Încălzire', 'Stop seat': 'Oprește scaunul',
};
const lang = (l) => (l === 'en' ? 'en' : 'ro');
function tr(l, s) { return lang(l) === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s; }
/** a seat's last error in words: NRC / reason codes stay as they are */
function why(l, s) {
    if (!s) return '';
    if (/^(speed unknown|moving driver|moving passenger|not allowed now)$/.test(s)) return tr(l, s);
    if (/the car is moving/.test(s)) return tr(l, 'moving driver');
    return s;
}
module.exports = { tr, why, RO };
