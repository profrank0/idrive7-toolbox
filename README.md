# Vremea · Weather for BMW iDrive 7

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

1. Pune acest repository pe GitHub, public sau privat cu token în Store.
2. În mașină: **MGU Store → Settings → Add source** și scrie `<user>/<repo>`. Alege ramura (`main`) sau **Tags** dacă pui tag-uri `x.y.z`.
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

**English:** a weather app for the BMW iDrive 7 head unit (MGU), installed from the MGU Store. It shows the weather now, the next 24 hours and 7 days, plus a home-screen widget. The position comes from the car's GPS (`navigation.positioning.Positioning`) or from a city you choose. The forecast comes from Open-Meteo over `mgu-uplink`. Language is Romanian or English, switched in Settings. Add this repository as a source in the Store and install **Vremea**.
