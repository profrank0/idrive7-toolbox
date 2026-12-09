# Vremea · Weather for BMW iDrive 7

[Română](#vremea--weather-for-bmw-idrive-7) · [English](#english)

Prognoza meteo pentru locul unde se află mașina, pe ecranul central și ca widget pe ecranul principal.
Se instalează din [MGU Store](https://github.com/robertnisipeanu/mgu-store).

| | |
|---|---|
| ![Acum](docs/screenshots/acum.png) | ![Pe ore](docs/screenshots/pe-ore.png) |
| ![7 zile](docs/screenshots/7-zile.png) | ![Widget](docs/screenshots/widget.png) |

Capturile sunt făcute pe PC, cu date demo.

## Ce face

| Pagină | Conținut |
|---|---|
| **Acum** | simbol, temperatură, „se simte ca”, max/min azi, umiditate, vânt și rafale, precipitații, presiune, nori, indice UV, șanse de ploaie, răsărit și apus, plus temperatura exterioară citită de la mașină |
| **Pe ore** | următoarele 24 de ore: la fiecare 2 ore simbol, temperatură și șanse de ploaie, apoi graficul orar al temperaturii peste barele cu șanse de ploaie |
| **7 zile** | simbol, max/min, un indicator de interval pe scara săptămânii, șanse și cantitate de ploaie, vântul maxim |
| **Widget** | locul, simbolul, temperatura, descrierea, max/min și următoarele ore, din 3 în 3 |

- **Locația:** GPS-ul mașinii, citit din interfața SOME/IP `de.bmw.infotainment.navigation.positioning.Positioning` (`currentLocation`, cu `rawPositionData` ca rezervă). Fără fix GPS se folosește ultima poziție salvată, apoi orașul ales în Setări. Poți alege și un oraș fix.
- **Datele** vin de la [Open-Meteo](https://open-meteo.com) (gratuit, fără cont și fără cheie, CC BY 4.0), iar numele localității de la [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org).
- **Limba** e română sau engleză și se schimbă din Setări pe loc, inclusiv butoanele.
- **Fără internet** rămâne afișată ultima prognoză, cu vechimea ei, iar aplicația reîncearcă după 1, 2, 5, apoi la fiecare 10 minute.

## Setări

| Setare | Valori |
|---|---|
| Limbă / Language | Română (implicit), English |
| Locație / Location | GPS mașină (implicit) sau unul din 13 orașe |
| Fără GPS: oraș / No GPS: city | orașul folosit până la primul fix GPS (implicit București) |
| Actualizare la / Update every | 15, 30 (implicit) sau 60 min; plus imediat ce mașina s-a deplasat peste 8 km |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

## Cerințe

- BMW cu iDrive 7 (MGU, `ID7`) și MGU Store instalat.
- **`mgu-uplink`** din Store, cu mașina conectată la internet (Wi-Fi, telefon pe USB, stick LTE). Aplicația declară `"mguInternet": true`, deci Store-ul îi dă acces prin uplink.
- Din sursa `cauliflowermossgrape/idrive7-apps`: rendererul `idrive7-renderd` și `mgu-inputgate`. Store-ul le instalează singur ca dependențe, dacă sursa e adăugată.

## Instalare

1. În mașină: **MGU Store → Settings → Add source** și scrie `profrank0/idrive7-weather`.
2. Alege ramura **main** (sau **Tags**, după ce repo-ul are tag-uri `x.y.z`).
3. Instalează **Vremea**. Store-ul construiește aplicația direct pe head unit (`mgu-repo.json`, `kit/tools/build.py`), cu SDK-ul BMW luat dintr-o aplicație de pe mașină. Repository-ul nu conține cod BMW.
4. Pentru widget: pe ecranul principal al iDrive, adaugă widget-ul **Vremea** din lista de widget-uri.

Interfețele GPS și temperatura exterioară sunt marcate `_optional`. Pe un firmware care nu le are, aplicația se instalează oricum și folosește orașul din Setări.

## Dezvoltare

```sh
npm i acorn                                   # doar pentru verificarea de sintaxă Node 8 din teste
node kit/tools/test_weather.js                # GPS, parsare, cereri (stub), texte, fonturi, simboluri, Node 8
mkdir -p oap-sdk && echo 'module.exports={}' > oap-sdk/index.js && echo '{"name":"oap-sdk","version":"0.0.0"}' > oap-sdk/package.json
python3 kit/tools/build.py fa_weather         # dist/fa_weather@<ver>.tgz (cu SDK-ul stub: doar pentru preview)
node kit/tools/preview.js dist/fa_weather preview wait=2 render BTN_PAGE render BTN_PAGE render
node kit/tools/preview.js dist/fa_weather preview-en --set language=en wait=2 render
```

Pe PC aplicația afișează date demo. Cu `WEATHER_LIVE=1` încearcă rețeaua reală.

| Fișier | Rol |
|---|---|
| `apps/fa_weather/main.js` | paginile, widget-ul, logica de actualizare |
| `apps/fa_weather/gps.js` | decodarea poziției de la navigație |
| `apps/fa_weather/weather.js` | Open-Meteo, Nominatim, cache |
| `apps/fa_weather/icons.js` | simbolurile meteo, desenate vectorial |
| `apps/fa_weather/texts.js` | textele RO/EN și codurile WMO |
| `kit/` | kit-ul de aplicații din idrive7-apps, varianta cu internet din idrive7-system-monitor, plus literele românești adăugate în fonturi (`kit/tools/add_romanian_glyphs.py`) |

## Limite cunoscute

- **Netestat încă pe mașină.** Interfața GPS e cea folosită de bmw-hud-nav pe iDrive 7, dar structura exactă a datelor poate varia între firmware-uri. Decodorul caută latitudinea și longitudinea oriunde în structură. Dacă nu merge, log-ul aplicației (`data/fa_weather.log`) spune de ce, de exemplu `gps currentLocation: ...`.
- Celulele widget-ului (layout-ul Drive Recorder) sunt cele din eDrive; pe alte modele imaginea poate fi decupată altfel.
- Widget-ul mic (1×) nu afișează imaginea; aceasta e o limită a layout-ului BMW.

## Licențe și mulțumiri

- Codul aplicației: GPL-3.0-or-later (`LICENSE`).
- `kit/`: MIT, © cauliflowermossgrape și contribuitorii ([idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps)), cu `uplink.js`, `tls_dates.js`, `certs.js` din [idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) (`LICENSE.MIT`).
- Decodarea GPS urmează `car_gps_stub.js` din [bmw-hud-nav](https://github.com/bigfu-99/bmw-hud-nav) (MIT).
- Fonturile Ubuntu: Ubuntu Font Licence (`kit/runtime/fonts/UFL-Ubuntu.txt`).
- Date meteo: [Open-Meteo.com](https://open-meteo.com), CC BY 4.0, gratuit pentru uz necomercial. Nume de locuri: © contribuitorii OpenStreetMap, ODbL.

Proiect independent, fără legătură cu BMW. Folosire pe propriul risc.

---

## English

The weather forecast for wherever the car is, on the central display and as a widget on the home screen.
Installed from the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

The screenshots above were taken on a PC, with demo data.

### What it does

| Page | Contents |
|---|---|
| **Now** (Acum) | symbol, temperature, "feels like", today's high and low, humidity, wind and gusts, precipitation, pressure, cloud cover, UV index, chance of rain, sunrise and sunset, plus the outside temperature read from the car |
| **Hourly** (Pe ore) | the next 24 hours: symbol, temperature and chance of rain every 2 hours, then an hour-by-hour chart of the temperature over bars for the chance of rain |
| **7 days** (7 zile) | symbol, high and low, a range bar on the week's scale, chance and amount of rain, strongest wind |
| **Widget** | the place, symbol, temperature, description, high and low, and the next hours, every 3 hours |

- **Location:** the car's GPS, read from the SOME/IP interface `de.bmw.infotainment.navigation.positioning.Positioning` (`currentLocation`, with `rawPositionData` as a backup). Without a GPS fix it uses the last saved position, then the city chosen in Settings. You can also choose a fixed city.
- **Data** comes from [Open-Meteo](https://open-meteo.com) (free, no account and no key, CC BY 4.0), and the place's name from [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org).
- **Language** is Romanian or English and switches in Settings at once, buttons included.
- **Without internet** the last forecast stays on screen with its age, and the app tries again after 1, 2 and 5 minutes, then every 10 minutes.

### Settings

| Setting | Values |
|---|---|
| Limbă / Language | Română (default), English |
| Locație / Location | Car GPS (default) or one of 13 cities |
| Fără GPS: oraș / No GPS: city | the city used until the first GPS fix (default București) |
| Actualizare la / Update every | 15, 30 (default) or 60 min; also at once when the car has moved more than 8 km |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

### Requirements

- A BMW with iDrive 7 (MGU, `ID7`) and the MGU Store installed.
- **`mgu-uplink`** from the Store, with the car connected to the internet (Wi-Fi, a phone over USB, an LTE stick). The app declares `"mguInternet": true`, so the Store gives it access through the uplink.
- From the `cauliflowermossgrape/idrive7-apps` source: the renderer `idrive7-renderd` and `mgu-inputgate`. The Store installs them by itself as requirements, as long as that source is added.

### Install

1. In the car: **MGU Store → Settings → Add source** and type `profrank0/idrive7-weather`.
2. Pick the **main** branch (or **Tags** once the repository has `x.y.z` tags).
3. Install **Vremea**. The Store builds the app on the head unit itself (`mgu-repo.json`, `kit/tools/build.py`), with BMW's SDK taken from an app already on the car. This repository contains no BMW code.
4. For the widget: on the iDrive home screen, add the **Vremea** widget from the widget list.

The GPS and outside-temperature interfaces are marked `_optional`. On firmware that lacks them, the app still installs and uses the city from Settings.

### Development

```sh
npm i acorn                                   # only for the Node 8 syntax check in the tests
node kit/tools/test_weather.js                # GPS, parsing, requests (stubbed), texts, fonts, symbols, Node 8
mkdir -p oap-sdk && echo 'module.exports={}' > oap-sdk/index.js && echo '{"name":"oap-sdk","version":"0.0.0"}' > oap-sdk/package.json
python3 kit/tools/build.py fa_weather         # dist/fa_weather@<ver>.tgz (with the stub SDK: for the preview only)
node kit/tools/preview.js dist/fa_weather preview wait=2 render BTN_PAGE render BTN_PAGE render
node kit/tools/preview.js dist/fa_weather preview-en --set language=en wait=2 render
```

On a PC the app shows demo data. With `WEATHER_LIVE=1` it tries the real network.

| File | Role |
|---|---|
| `apps/fa_weather/main.js` | the pages, the widget, the update logic |
| `apps/fa_weather/gps.js` | decoding the position from the navigation |
| `apps/fa_weather/weather.js` | Open-Meteo, Nominatim, cache |
| `apps/fa_weather/icons.js` | the weather symbols, drawn as vectors |
| `apps/fa_weather/texts.js` | the RO/EN texts and the WMO codes |
| `kit/` | the app kit from idrive7-apps, in the internet-enabled version from idrive7-system-monitor, plus the Romanian letters added to the fonts (`kit/tools/add_romanian_glyphs.py`) |

### Known limits

- **Not yet tested in a car.** The GPS interface is the one bmw-hud-nav uses on iDrive 7, but the exact shape of the data may vary between firmware versions. The decoder looks for the latitude and longitude anywhere in the structure. If it doesn't work, the app's log (`data/fa_weather.log`) says why, for example `gps currentLocation: ...`.
- The widget's cells (the Drive Recorder layout) are the ones eDrive uses; on other models the picture may be cropped differently.
- The small (1×) widget doesn't show the picture; that is a limit of BMW's layout.

### Licences and credits

- The app's code: GPL-3.0-or-later (`LICENSE`).
- `kit/`: MIT, © cauliflowermossgrape and contributors ([idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps)), with `uplink.js`, `tls_dates.js`, `certs.js` from [idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) (`LICENSE.MIT`).
- The GPS decoding follows `car_gps_stub.js` from [bmw-hud-nav](https://github.com/bigfu-99/bmw-hud-nav) (MIT).
- The Ubuntu fonts: Ubuntu Font Licence (`kit/runtime/fonts/UFL-Ubuntu.txt`).
- Weather data: [Open-Meteo.com](https://open-meteo.com), CC BY 4.0, free for non-commercial use. Place names: © OpenStreetMap contributors, ODbL.

An independent project, not affiliated with BMW. Use at your own risk.
