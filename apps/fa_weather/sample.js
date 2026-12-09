'use strict';
/**
 * sample.js - a made-up forecast in Open-Meteo's shape (weather.js parse()), for the PC preview and the
 * emulator, where there is no car and usually no internet. Never used on the car. Marked "Demo" on screen.
 */
const { parse } = require('./weather');

function forecast() {
    const now = Math.floor(Date.now() / 1000), offset = 7200;           // Bucharest in winter
    const hour0 = Math.floor((now + offset) / 3600) * 3600 - offset;    // this hour, local
    const day0 = Math.floor((now + offset) / 86400) * 86400 - offset;    // local midnight
    const hourly = { time: [], temperature_2m: [], precipitation_probability: [], precipitation: [], weather_code: [], is_day: [] };
    const codes = [2, 2, 3, 3, 61, 63, 61, 3, 2, 1, 0, 0];
    for (let i = -6; i < 7 * 24; i++) {
        const t = hour0 + i * 3600, h = ((t + offset) / 3600) % 24;
        hourly.time.push(t);
        hourly.temperature_2m.push(Math.round((4 + 5 * Math.sin((h - 9) / 24 * 2 * Math.PI) + Math.sin(i / 17)) * 10) / 10);
        const c = codes[Math.floor(((i + 6) % 48) / 4)];
        hourly.weather_code.push(c);
        hourly.precipitation_probability.push(c >= 61 ? 70 + (i % 3) * 8 : c === 3 ? 25 : 5);
        hourly.precipitation.push(c >= 61 ? 0.6 : 0);
        hourly.is_day.push(h >= 8 && h < 17 ? 1 : 0);
    }
    const daily = { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], sunrise: [], sunset: [],
        uv_index_max: [], precipitation_sum: [], precipitation_probability_max: [], wind_speed_10m_max: [] };
    const dc = [3, 63, 71, 2, 0, 80, 95];
    for (let d = 0; d < 7; d++) {
        const t = day0 + d * 86400;
        daily.time.push(t);
        daily.weather_code.push(dc[d]);
        daily.temperature_2m_max.push([8, 6, 1, 4, 7, 9, 12][d]);
        daily.temperature_2m_min.push([1, 2, -4, -3, 0, 3, 5][d]);
        daily.sunrise.push(t + 7 * 3600 + 48 * 60);
        daily.sunset.push(t + 16 * 3600 + 42 * 60);
        daily.uv_index_max.push([1.1, 0.6, 0.9, 1.4, 1.5, 1.0, 0.8][d]);
        daily.precipitation_sum.push([0.2, 6.4, 3.1, 0, 0, 2.2, 8.5][d]);
        daily.precipitation_probability_max.push([30, 85, 70, 10, 5, 55, 80][d]);
        daily.wind_speed_10m_max.push([14, 22, 31, 12, 9, 18, 35][d]);
    }
    return parse({
        latitude: 44.43, longitude: 26.1, elevation: 79, utc_offset_seconds: offset, timezone: 'Europe/Bucharest',
        current: { time: now, temperature_2m: 6.4, relative_humidity_2m: 81, apparent_temperature: 3.2, is_day: 1, precipitation: 0,
            weather_code: 2, cloud_cover: 64, pressure_msl: 1017.3, wind_speed_10m: 13.5, wind_direction_10m: 305, wind_gusts_10m: 27.4 },
        hourly, daily,
    }, Date.now() - 4 * 60e3);
}

module.exports = { forecast };
