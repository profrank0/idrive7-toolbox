'use strict';
/**
 * texts.js - the app's words in Romanian and English, switched at run time by the "language" setting.
 *
 *   const T = require('./texts');
 *   T.tr('ro', 'Feels like')           -> 'Se simte ca'
 *   T.weather('en', 61)                -> 'Light rain'
 *   T.day('ro', 0), T.dayShort('ro', 0) -> 'Duminică', 'Dum'
 *
 * Every string the app draws goes through here; the kit's own i18n (fixed at build time) stays English,
 * so the canvas is told to draw these as they are ({ literal: true }).
 */

const RO = {
    'Now': 'Acum',
    'Hourly': 'Pe ore',
    '7 days': '7 zile',
    'Feels like': 'Se simte ca',
    'Humidity': 'Umiditate',
    'Wind': 'Vânt',
    'Gusts': 'Rafale',
    'Precipitation': 'Precipitații',
    'Pressure': 'Presiune',
    'UV index': 'Indice UV',
    'Sunrise': 'Răsărit',
    'Sunset': 'Apus',
    'Cloud cover': 'Nori',
    'Today': 'Azi',
    'Tomorrow': 'Mâine',
    'Updated': 'Actualizat',
    'Updating...': 'Se actualizează...',
    'Waiting for internet...': 'Se așteaptă internetul...',
    'No internet: showing the last forecast': 'Fără internet: ultima prognoză salvată',
    'No internet yet': 'Încă nu există internet',
    'No forecast yet': 'Încă nu există prognoză',
    'Install mgu-uplink and connect the car to the internet': 'Instalează mgu-uplink și conectează mașina la internet',
    'Car GPS': 'GPS mașină',
    'NO INTERNET': 'FĂRĂ INTERNET',
    'Weather': 'Vremea',
    'no internet': 'fără internet',
    'Last GPS position': 'Ultima poziție GPS',
    'Fixed city': 'Oraș fix',
    'Searching for GPS...': 'Se caută GPS...',
    'no GPS fix, using': 'fără GPS, folosesc',
    'Refresh': 'Actualizează',
    'Next page': 'Pagina următoare',
    'Settings': 'Setări',
    'Temperature': 'Temperatură',
    'Chance of rain': 'Șanse de ploaie',
    'Next 24 hours': 'Următoarele 24 de ore',
    'min': 'min',
    'max': 'max',
    'Outside (car)': 'Afară (mașină)',
    'Data: Open-Meteo.com (CC BY 4.0)': 'Date: Open-Meteo.com (CC BY 4.0)',
    'Place names: OpenStreetMap': 'Nume locuri: OpenStreetMap',
    'ago': 'în urmă',
    'just now': 'chiar acum',
    'Demo data': 'Date demo',
};

// WMO weather interpretation codes (Open-Meteo "weather_code")
const WMO = {
    0: ['Clear sky', 'Senin'],
    1: ['Mainly clear', 'Predominant senin'],
    2: ['Partly cloudy', 'Parțial înnorat'],
    3: ['Overcast', 'Înnorat'],
    45: ['Fog', 'Ceață'],
    48: ['Freezing fog', 'Ceață cu chiciură'],
    51: ['Light drizzle', 'Burniță slabă'],
    53: ['Drizzle', 'Burniță'],
    55: ['Heavy drizzle', 'Burniță densă'],
    56: ['Freezing drizzle', 'Burniță care îngheață'],
    57: ['Freezing drizzle', 'Burniță care îngheață'],
    61: ['Light rain', 'Ploaie slabă'],
    63: ['Rain', 'Ploaie'],
    65: ['Heavy rain', 'Ploaie puternică'],
    66: ['Freezing rain', 'Ploaie care îngheață'],
    67: ['Freezing rain', 'Ploaie care îngheață'],
    71: ['Light snow', 'Ninsoare slabă'],
    73: ['Snow', 'Ninsoare'],
    75: ['Heavy snow', 'Ninsoare abundentă'],
    77: ['Snow grains', 'Grăunțe de zăpadă'],
    80: ['Light showers', 'Averse slabe'],
    81: ['Showers', 'Averse'],
    82: ['Violent showers', 'Averse violente'],
    85: ['Snow showers', 'Averse de ninsoare'],
    86: ['Heavy snow showers', 'Averse puternice de ninsoare'],
    95: ['Thunderstorm', 'Furtună'],
    96: ['Thunderstorm, hail', 'Furtună cu grindină'],
    99: ['Thunderstorm, hail', 'Furtună cu grindină'],
};

const DAYS = {
    en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    ro: ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'],
};
const DAYS_SHORT = {
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    ro: ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'],
};
const MONTHS_SHORT = {
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ro: ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'],
};
// compass points, from north clockwise
const COMPASS = {
    en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    ro: ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV'],
};

const lang = (l) => (l === 'en' ? 'en' : 'ro');

function tr(l, s) { return lang(l) === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s; }
function weather(l, code) {
    const w = WMO[code];
    if (!w) return code == null ? '--' : (lang(l) === 'ro' ? 'Cod ' : 'Code ') + code;
    return w[lang(l) === 'ro' ? 1 : 0];
}
function day(l, i) { return DAYS[lang(l)][i]; }
function dayShort(l, i) { return DAYS_SHORT[lang(l)][i]; }
function monthShort(l, i) { return MONTHS_SHORT[lang(l)][i]; }
function compass(l, deg) {
    if (deg == null || !isFinite(deg)) return '';
    return COMPASS[lang(l)][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

module.exports = { tr, weather, day, dayShort, monthShort, compass, RO, WMO };
