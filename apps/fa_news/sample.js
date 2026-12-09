'use strict';
/**
 * sample.js - made-up headlines for the PC preview and the emulator (no car, no internet there). Never used
 * on the car; the app marks them "Demo". Invented text only: no real story, person or quote.
 */
const S = [
    ['digi24', 'Digi24', 'ro', 'Lucrări de modernizare pe un bulevard din Capitală: traficul este deviat timp de două săptămâni', 'Primăria anunță că lucrările încep luni dimineață. Șoferii sunt sfătuiți să folosească rutele ocolitoare semnalizate, iar transportul public circulă pe trasee modificate.'],
    ['hotnews', 'HotNews', 'ro', 'Prognoza pentru weekend: ninsori slabe în nord, temperaturi peste medie în sud', 'Meteorologii estimează că valul de aer rece se va retrage spre finalul săptămânii viitoare.'],
    ['newsro', 'News.ro', 'ro', 'Un nou parc de baterii pentru energie solară intră în funcțiune în județul Ilfov', 'Proiectul poate stoca energia produsă ziua de panourile fotovoltaice și o livrează seara, în orele de consum maxim.'],
    ['rfiro', 'RFI România', 'ro', 'Analiză: cum se schimbă piața muncii pentru tinerii absolvenți', 'Tot mai mulți tineri aleg programul flexibil în locul unui salariu mai mare, arată un studiu recent.'],
    ['gn_auto', 'Auto (Google News)', 'autotech', 'Noua generație de SUV electric primește autonomie de peste 600 km', ''],
    ['gn_tech', 'Tech (Google News)', 'autotech', 'Actualizare de software aduce funcții noi pentru telefoanele din gama de mijloc', ''],
    ['idevice', 'iDevice.ro', 'autotech', 'Cum activezi modul de economisire a bateriei pe telefon înainte de un drum lung', 'Câteva setări simple pot prelungi autonomia cu câteva ore, mai ales când navigația rulează în fundal.'],
    ['bbc', 'BBC News', 'world', 'Leaders meet for climate talks as new emissions targets are discussed', 'Delegates are expected to agree a timetable for the next round of commitments before the end of the week.'],
    ['guardian', 'The Guardian', 'world', 'Night trains make a comeback across Europe as demand for rail travel grows', 'Operators are adding routes and sleeper carriages, citing strong bookings for the winter season.'],
    ['reuters', 'Reuters', 'world', 'Markets steady ahead of central bank decision', ''],
    ['aljazeera', 'Al Jazeera', 'world', 'Aid convoys reach remote villages after weeks of heavy snowfall', 'Local officials said roads were cleared overnight to let the lorries through.'],
    ['gsp', 'GSP', 'sport', 'Derby-ul etapei se joacă duminică seară: ce echipe de start se anunță', 'Antrenorii au câteva absențe importante, iar meciul este decisiv pentru primul loc.'],
    ['sportro', 'Sport.ro', 'sport', 'Tenis: o jucătoare din România avansează în turul doi la un turneu WTA', 'Meciul a durat aproape două ore și s-a decis într-un tiebreak strâns.'],
    ['antenasport', 'Antena Sport', 'sport', 'Handbal: echipa națională își anunță lotul pentru meciurile de calificare', ''],
    ['digi24', 'Digi24', 'ro', 'Program prelungit la ghișeele de pașapoarte în perioada sărbătorilor', 'Programul extins se aplică în toate județele până la sfârșitul lunii.'],
    ['bbc', 'BBC News', 'world', 'Scientists map the deepest part of the ocean floor in record detail', 'The new survey used autonomous vessels and took more than a year to complete.'],
];

function items(now) {
    now = now || Date.now();
    return S.map((s, i) => ({ id: 'demo' + i, sourceId: s[0], source: s[1], group: s[2], title: s[3], summary: s[4],
        link: 'https://example.com/demo-' + i, at: now - (i * 23 + 4) * 60e3 }));
}

module.exports = { items };
