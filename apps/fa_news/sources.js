'use strict';
/**
 * sources.js - the news sources: each one's RSS / Atom feed, its group and whether it is on at first.
 * Every feed address was checked in December 2026 (feeder.co's directory lists it as working), except
 * those marked "unchecked" (the site's usual WordPress /feed address; one that fails is skipped and logged).
 *
 * Settings: "src_<id>" (bool) turns a source on or off; the groups are the pages (tabs) of the app.
 * Google News (news.google.com/rss/search) stands in where a site has no feed of its own (Reuters, the
 * Romanian car and tech press): headlines with their source, no summary.
 */
const GROUPS = ['ro', 'autotech', 'world', 'sport'];

const SOURCES = [
    // Romania, general news
    { id: 'digi24', name: 'Digi24', group: 'ro', url: 'https://www.digi24.ro/rss' },
    { id: 'hotnews', name: 'HotNews', group: 'ro', url: 'https://hotnews.ro/feed' },
    { id: 'newsro', name: 'News.ro', group: 'ro', url: 'https://www.news.ro/rss' },
    { id: 'g4media', name: 'G4Media', group: 'ro', url: 'https://www.g4media.ro/feed', unchecked: true },
    { id: 'libertatea', name: 'Libertatea', group: 'ro', url: 'https://www.libertatea.ro/feed', unchecked: true },
    { id: 'rfiro', name: 'RFI România', group: 'ro', url: 'https://www.rfi.fr/ro/rss' },
    { id: 'rador', name: 'Rador', group: 'ro', url: 'https://www.rador.ro/feed/', on: false },
    // Romania, cars and technology
    { id: 'gn_auto', name: 'Auto (Google News)', group: 'autotech',
        url: 'https://news.google.com/rss/search?q=auto+OR+ma%C8%99ini+OR+BMW+when:2d&hl=ro&gl=RO&ceid=RO:ro' },
    { id: 'gn_tech', name: 'Tech (Google News)', group: 'autotech',
        url: 'https://news.google.com/rss/search?q=tehnologie+OR+smartphone+OR+IT+when:2d&hl=ro&gl=RO&ceid=RO:ro' },
    { id: 'idevice', name: 'iDevice.ro', group: 'autotech', url: 'https://www.idevice.ro/feed/', unchecked: true },
    // world, in English
    { id: 'bbc', name: 'BBC News', group: 'world', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
    { id: 'guardian', name: 'The Guardian', group: 'world', url: 'https://www.theguardian.com/world/rss' },
    { id: 'reuters', name: 'Reuters', group: 'world',
        url: 'https://news.google.com/rss/search?q=when:24h+site:reuters.com&ceid=US:en&hl=en-US&gl=US' },
    { id: 'aljazeera', name: 'Al Jazeera', group: 'world', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
    { id: 'npr', name: 'NPR', group: 'world', url: 'https://www.npr.org/rss/rss.php?id=1001', on: false },
    // sport
    { id: 'gsp', name: 'GSP', group: 'sport', url: 'https://www.gsp.ro/rss.xml' },
    { id: 'sportro', name: 'Sport.ro', group: 'sport', url: 'https://www.sport.ro/rss' },
    { id: 'antenasport', name: 'Antena Sport', group: 'sport', url: 'https://as.ro/feed' },
    { id: 'bbcsport', name: 'BBC Sport', group: 'sport', url: 'https://feeds.bbci.co.uk/sport/rss.xml', on: false },
];

module.exports = { GROUPS, SOURCES, byId: (id) => SOURCES.find((s) => s.id === id) };
