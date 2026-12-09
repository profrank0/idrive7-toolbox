'use strict';
/** texts.js - the app's words in Romanian and English (setting "language", switched at once). */

const RO = {
    'All': 'Toate',
    'Romania': 'România',
    'Auto & Tech': 'Auto & Tech',
    'World': 'Internațional',
    'Sport': 'Sport',
    'Next category': 'Categoria următoare',
    'Next story': 'Știrea următoare',
    'Open': 'Deschide',
    'Back': 'Înapoi',
    'Settings': 'Setări',
    'Refresh': 'Actualizează',
    'Updating...': 'Se actualizează...',
    'Updated': 'Actualizat',
    'No news yet': 'Încă nu există știri',
    'No news in this category': 'Nicio știre în această categorie',
    'Turn sources on in Settings': 'Activează surse din Setări',
    'Waiting for internet...': 'Se așteaptă internetul...',
    'No internet: showing the saved news': 'Fără internet: știrile salvate',
    'Install mgu-uplink and connect the car to the internet': 'Instalează mgu-uplink și conectează mașina la internet',
    'Scan to read the full story on your phone': 'Scanează pentru articolul complet pe telefon',
    'No summary in the feed': 'Fluxul nu are rezumat pentru această știre',
    'just now': 'chiar acum',
    'ago': 'în urmă',
    'stories': 'știri',
    'sources failed': 'surse nu au răspuns',
    'Demo data': 'Date demo',
};

const GROUP_NAMES = { all: 'All', ro: 'Romania', autotech: 'Auto & Tech', world: 'World', sport: 'Sport' };

const lang = (l) => (l === 'en' ? 'en' : 'ro');
function tr(l, s) { return lang(l) === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s; }

/** "5 min", "3 h", "2 days" ago, in the language. */
function age(l, at, now) {
    const m = Math.max(0, Math.round(((now || Date.now()) - at) / 60e3));
    if (m < 1) return tr(l, 'just now');
    const v = m < 60 ? m + ' min' : m < 48 * 60 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + (lang(l) === 'ro' ? ' zile' : ' days');
    return lang(l) === 'ro' ? 'acum ' + v : v + ' ' + tr(l, 'ago');
}

module.exports = { tr, age, RO, GROUP_NAMES };
