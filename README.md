# Toolbox - News and Weather (more to come)

[Română](#toolbox---news-and-weather-more-to-come) · [English](#english)

Aplicații pentru head unit-ul BMW iDrive 7 (MGU), instalate din [MGU Store](https://github.com/robertnisipeanu/mgu-store), fiecare cu widget pe ecranul principal:

- **Vremea**: prognoza meteo pentru locul unde se află mașina (GPS).
- **Știri**: ultimele știri din presa românească și internațională (RSS).
- **Coding**: ce versiuni și ce coding are fiecare modul al mașinii, ca backup cu dată. **Doar citire.**
- **Confort**: scaunele din față din ecranul iDrive, cu butoane mari: reglaj, 3 memorii pe scaun, încălzire și încălzire automată când e frig.

| | |
|---|---|
| ![Acum](docs/screenshots/acum.png) | ![Pe ore](docs/screenshots/pe-ore.png) |
| ![7 zile](docs/screenshots/7-zile.png) | ![Widget](docs/screenshots/widget.png) |

| | |
|---|---|
| ![Știri: lista](docs/screenshots/stiri-lista.png) | ![Știri: articol](docs/screenshots/stiri-articol.png) |
| ![Știri: widget](docs/screenshots/stiri-widget.png) | |
| ![Coding: module](docs/screenshots/coding-module.png) | ![Coding: backup-uri](docs/screenshots/coding-backup.png) |
| ![Confort: șofer](docs/screenshots/confort-sofer.png) | ![Confort: pasager](docs/screenshots/confort-pasager.png) |

Capturile sunt făcute pe PC, cu date demo.

## Vremea

### Ce face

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

### Setări

| Setare | Valori |
|---|---|
| Limbă / Language | Română (implicit), English |
| Locație / Location | GPS mașină (implicit) sau unul din 13 orașe |
| Fără GPS: oraș / No GPS: city | orașul folosit până la primul fix GPS (implicit București) |
| Actualizare la / Update every | 15, 30 (implicit) sau 60 min; plus imediat ce mașina s-a deplasat peste 8 km |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

## Știri

### Ce face

| Ecran | Conținut |
|---|---|
| **Listă** | titlurile cele mai noi, cu sursa și vechimea; file pentru Toate, România, Auto & Tech, Internațional, Sport (doar grupurile cu surse active) |
| **Articol** | titlul, rezumatul din fluxul RSS și un **cod QR** cu linkul, ca să citești articolul complet pe telefon |
| **Widget** | cele mai noi titluri, câte 3, care se schimbă la câteva secunde |

- **Navigare:** atingi un titlu ca să-l deschizi, glisezi sau rotești controller-ul ca să derulezi lista. Butoanele sunt *Categoria următoare*, *Știrea următoare*, *Deschide/Înapoi* și *Setări*.
- **Sursele** sunt fluxuri RSS/Atom publice (`apps/fa_news/sources.js`) și fiecare se pornește sau se oprește din Setări:
  - **România:** Digi24, HotNews, News.ro, G4Media, Libertatea, RFI România, Rador (oprită implicit)
  - **Auto & Tech:** știri auto și tech prin Google News (doar titluri), iDevice.ro
  - **Internațional (EN):** BBC News, The Guardian, Reuters (prin Google News), Al Jazeera, NPR (oprită implicit)
  - **Sport:** GSP, Sport.ro, Antena Sport, BBC Sport (oprită implicit)
- **Diacriticele** se afișează corect, la fel și literele accentuate din nume străine (é, ö, č, ł…). Emoji și alte alfabete sunt omise.
- **Fără internet** rămân afișate știrile salvate, cu vechimea lor.

### Setări

| Setare | Valori |
|---|---|
| Limbă / Language | Română (implicit), English |
| Actualizare la / Update every | 10, 15 (implicit), 30 sau 60 min |
| Știri din ultimele / News from the last | 12, 24 (implicit) sau 48 h |
| Sursă / Source: … | fiecare sursă, pornită sau oprită |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

## Coding (doar citire)

Citește prin head unit, fără adaptor OBD, toate modulele care răspund la diagnoză. **Nu scrie nimic în mașină:** codul trimite doar cereri UDS `0x22` (citire), iar orice altă cerere e refuzată înainte să plece spre mașină. Testele verifică asta.

| Pagină | Conținut |
|---|---|
| **Module** | fiecare modul care a răspuns: adresa, numele, indexul SGBD, versiunea CAFD (datele de coding) și câte blocuri de coding s-au citit |
| **Modul** | piesele de software ale modulului (SVK: HWEL, BTLD, SWFL, CAFD…) și blocurile de coding, în hex |
| **Backup-uri** | backup-urile salvate (ultimele 30) și ce s-a schimbat față de backup-ul anterior: o versiune, un octet dintr-un bloc |

- **Citește versiunile** (cam un minut): găsește modulele (`22 F150`, întâi la toate deodată, apoi unul câte unul pentru cele care n-au răspuns) și le citește versiunile (`22 F101`).
- **Citește coding-ul** (durează mai mult prima dată): caută blocurile de coding în intervalul `3000`–`3FFF` al fiecărui modul. Blocurile găsite sunt reținute, așa că următoarele backup-uri citesc doar blocurile acelea și sunt rapide.
- **Doar cu mașina parcată** (sub 3 km/h). Dacă mașina pornește, citirea se oprește. Butonul apăsat din nou o oprește oricând.
- **Unde se salvează:** backup-urile rămân pe head unit, în folderul de date al aplicației (`backups/backup-<timp>.json`).

**De confirmat pe mașină:** nu știm încă dacă modulele G30 răspund la citirea blocurilor de coding în sesiunea implicită de diagnoză. Aplicația nu deschide altă sesiune, pentru că rămâne strict la citire. Un modul care cere altă sesiune apare cu „cere sesiune”. Versiunile (CAFD) se citesc oricum.

## Confort (scaune și încălzire)

Scaunele din față, comandate din ecranul iDrive prin head unit (diagnoza modulelor de scaun, fără adaptor). Fiecare scaun are tabul lui, **Șofer** și **Pasager**, ca butoanele să fie mari și ușor de nimerit cu degetul. Al treilea tab e **Setări**.

- **Reglaj:** față/spate, înălțime, spătar, înclinarea șezutului și tetiera, fiecare cu două butoane mari. **Ține apăsat** și scaunul se mișcă; ridici degetul și se oprește. Apare doar ce motoare are scaunul (aplicația le citește din modul). Cu butonul rotativ iDrive, o apăsare înseamnă un pas scurt.
- **STOP** oprește orice mișcare, și pe cea spre o memorie.
- **Memorii M1, M2, M3** pentru fiecare scaun: apeși **Salvează**, apoi M1/M2/M3. O apăsare pe M duce scaunul în poziția salvată, întâi spătarul, apoi restul. Memoriile se păstrează pe head unit.
- **Încălzire:** Oprit, 1, 2, 3, cu temperatura șezutului și a spătarului. Modulul uită nivelul pus prin diagnoză după vreo două minute, așa că aplicația îl rescrie o dată pe minut cât timp e pornit. Dacă apeși butonul de încălzire din mașină, aplicația lasă nivelul ales acolo.
- **Încălzire automată** (din Setări, separat pentru șofer și pasager): o dată pe drum, în primele minute după ce mașina e gata de plecare, dacă afară e mai frig decât pragul ales: nivelul ales, pentru câte minute alegi. Pornește singură cu mașina, fără să deschizi aplicația. Nu pornește cu motorul oprit.

**Siguranță:**
- Scaunul **șoferului se mișcă doar cu mașina oprită** (sub 3 km/h). Dacă mașina pornește, mișcarea se oprește. Fără semnalul de viteză, scaunul nu se mișcă deloc.
- Scaunul **pasagerului** se poate regla în mers doar dacă activezi asta în Setări (implicit nu).
- Orice mișcare se termină cu o comandă de oprire: când ridici degetul, când nu mai vine reînnoirea (de exemplu, ecranul s-a închis), la capătul cursei, după 25 de secunde, la STOP. Butoanele scaunului din mașină funcționează în continuare și au prioritate.
- Încălzirea folosește doar nivelurile 0–3. Testul de ieșire de atelier (254) nu e trimis niciodată.

**Setări:** limbă, încălzire automată șofer/pasager, pragul de temperatură, nivelul și durata, scaunul pasagerului în mers, viteza motoarelor și **Inversează** pentru fiecare axă (dacă un buton mișcă scaunul invers decât scrie pe el).

**De confirmat pe mașină:** modulele de scaun ale mașinii (SM2, adresele `0x6D` și `0x6E`, CAFD `00002259`/`0000225A`) sunt din aceeași familie ca cele pentru care sunt cunoscute comenzile (FAS_G11/BFS_G11), dar n-am încercat încă pe G30. Dacă un buton mișcă invers, folosește **Inversează** pentru axa respectivă.

Cereri trimise: `22 F150`, `22 D700` (ce motoare și ce încălzire are scaunul), `22 D702` (pozițiile), `10 03`/`10 01` (sesiunea pentru motoare), `2E D708` (motor pornit/oprit), `22 D714` și `2E D714` (încălzirea). Comenzile sunt cele găsite de IterioDev (Seats) și NamelsMissing (Heating Comfort); codul e scris de la zero.

## Cerințe

- BMW cu iDrive 7 (MGU, `ID7`) și MGU Store instalat.
- **`mgu-uplink`** din Store (pentru Vremea și Știri; Coding și Confort nu au nevoie de internet), cu mașina conectată la internet (Wi-Fi, telefon pe USB, stick LTE). Aplicațiile declară `"mguInternet": true`, deci Store-ul îi dă acces prin uplink.
- Din sursa `cauliflowermossgrape/idrive7-apps`: rendererul `idrive7-renderd` și `mgu-inputgate`. Store-ul le instalează singur ca dependențe, dacă sursa e adăugată.

## Instalare

1. În mașină: **MGU Store → Settings → Add source** și scrie `profrank0/idrive7-toolbox`.
2. Alege ramura **main** (sau **Tags**, după ce repo-ul are tag-uri `x.y.z`).
3. Instalează aplicațiile pe care le vrei (**Vremea**, **Știri**, **Coding**); apar toate din aceeași sursă. Store-ul construiește aplicațiile direct pe head unit (`mgu-repo.json`, `kit/tools/build.py`), cu SDK-ul BMW luat dintr-o aplicație de pe mașină. Repository-ul nu conține cod BMW.
4. Pentru widget: pe ecranul principal al iDrive, adaugă widget-ul **Vremea** sau **Știri** din lista de widget-uri, la mărimea mare.

Interfețele GPS și temperatura exterioară sunt marcate `_optional`. Pe un firmware care nu le are, aplicația se instalează oricum și folosește orașul din Setări.

## Dezvoltare

```sh
npm i acorn                                   # doar pentru verificarea de sintaxă Node 8 din teste
node kit/tools/test_weather.js                # Vremea: GPS, parsare, cereri (stub), texte, fonturi, simboluri, Node 8
node kit/tools/test_news.js                   # Știri: RSS/Atom/Google News, curățare text, redirect, gzip, stocare, Node 8
node kit/tools/test_coding.js                 # Coding: doar 0x22, găsirea modulelor, SVK, blocuri, oprire, diferențe (mașină simulată)
mkdir -p oap-sdk && echo 'module.exports={}' > oap-sdk/index.js && echo '{"name":"oap-sdk","version":"0.0.0"}' > oap-sdk/package.json
python3 kit/tools/build.py                    # toate aplicațiile -> dist/<id>@<ver>.tgz (cu SDK-ul stub: doar pentru preview)
node kit/tools/preview.js dist/fa_weather preview wait=2 render BTN_PAGE render BTN_PAGE render
node kit/tools/preview.js dist/fa_weather preview-en --set language=en wait=2 render
```

Pe PC aplicațiile afișează date demo. Cu `WEATHER_LIVE=1` / `NEWS_LIVE=1` încearcă rețeaua reală.

| Fișier | Rol |
|---|---|
| `apps/fa_weather/main.js` | paginile, widget-ul, logica de actualizare |
| `apps/fa_weather/gps.js` | decodarea poziției de la navigație |
| `apps/fa_weather/weather.js` | Open-Meteo, Nominatim, cache |
| `apps/fa_weather/icons.js` | simbolurile meteo, desenate vectorial |
| `apps/fa_weather/texts.js` | textele RO/EN și codurile WMO |
| `apps/fa_news/main.js` | Știri: lista, articolul cu QR, widget-ul, actualizarea |
| `apps/fa_news/feeds.js` | descărcare (redirect, gzip), citire RSS/Atom, curățarea textului, stocare |
| `apps/fa_news/sources.js` | lista surselor |
| `apps/fa_coding/uds.js` | Coding: paza „doar citire”, scanarea, citirea SVK, căutarea blocurilor, diferențele |
| `apps/fa_coding/main.js` | Coding: paginile și backup-urile |
| `kit/` | kit-ul de aplicații din idrive7-apps, varianta cu internet din idrive7-system-monitor, plus literele românești și celelalte litere latine cu diacritice adăugate în fonturi (`kit/tools/add_glyphs.py`) |

## Limite cunoscute

- **Netestat încă pe mașină.** Interfața GPS e cea folosită de bmw-hud-nav pe iDrive 7, dar structura exactă a datelor poate varia între firmware-uri. Decodorul caută latitudinea și longitudinea oriunde în structură. Dacă nu merge, log-ul aplicației (`data/fa_weather.log`) spune de ce, de exemplu `gps currentLocation: ...`.
- Celulele widget-ului (layout-ul Drive Recorder) sunt cele din eDrive; pe alte modele imaginea poate fi decupată altfel.
- Widget-ul mic (1×) nu afișează imaginea; aceasta e o limită a layout-ului BMW.
- Știri: adresele G4Media, Libertatea și iDevice.ro sunt adresele standard `/feed` și n-au fost verificate. O sursă care nu răspunde e sărită și apare în log. Rezumatul e cel pe care îl pune site-ul în RSS; pentru articolul complet folosește codul QR.

## Licențe și mulțumiri

- Codul aplicației: GPL-3.0-or-later (`LICENSE`).
- `kit/`: MIT, © cauliflowermossgrape și contribuitorii ([idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps)), cu `uplink.js`, `tls_dates.js`, `certs.js` din [idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) (`LICENSE.MIT`).
- Confort: comenzile pentru scaune după [Seats](https://github.com/IterioDev/car-apps) de IterioDev (doar ca sursă de informații, fără cod preluat) și pentru încălzire după [Heating Comfort](https://github.com/NamelsMissing/mgu-apps) de NamelsMissing (GPL-3.0, `docs/sgbd-seat-heating.md`).
- `kit/runtime/hmi_widgets.js` (citește layout-urile de widget ale HMI-ului) e de la [arefahmad/idrive7-apps](https://github.com/arefahmad/idrive7-apps), licență MIT.
- Decodarea GPS urmează `car_gps_stub.js` din [bmw-hud-nav](https://github.com/bigfu-99/bmw-hud-nav) (MIT).
- Fonturile Ubuntu: Ubuntu Font Licence (`kit/runtime/fonts/UFL-Ubuntu.txt`).
- Date meteo: [Open-Meteo.com](https://open-meteo.com), CC BY 4.0, gratuit pentru uz necomercial. Nume de locuri: © contribuitorii OpenStreetMap, ODbL.
- Știrile aparțin publicațiilor care le-au publicat; aplicația afișează doar ce oferă fluxurile lor RSS publice, cu sursa, și trimite la articolul original.

Proiect independent, fără legătură cu BMW. Folosire pe propriul risc.

---

## English

Apps for the BMW iDrive 7 head unit (MGU), installed from the [MGU Store](https://github.com/robertnisipeanu/mgu-store), each with a home-screen widget:

- **Vremea** (Weather): the forecast for wherever the car is (GPS).
- **Știri** (News): the latest headlines from the Romanian and international press (RSS).
- **Coding**: what software and coding every control unit of the car has, as dated backups. **Read only.**
- **Confort** (Comfort): the front seats from the iDrive screen with large buttons: adjustment, 3 memories per seat, seat heating, and automatic heating when it is cold.

The screenshots above were taken on a PC, with demo data.

### Vremea (Weather)

#### What it does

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

#### Settings

| Setting | Values |
|---|---|
| Limbă / Language | Română (default), English |
| Locație / Location | Car GPS (default) or one of 13 cities |
| Fără GPS: oraș / No GPS: city | the city used until the first GPS fix (default București) |
| Actualizare la / Update every | 15, 30 (default) or 60 min; also at once when the car has moved more than 8 km |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

### Știri (News)

#### What it does

| Screen | Contents |
|---|---|
| **List** | the newest headlines, with their source and age; tabs for All, Romania, Auto & Tech, World, Sport (only the groups with a source turned on) |
| **Story** | the title, the summary from the RSS feed, and a **QR code** of the link, to read the whole story on your phone |
| **Widget** | the newest headlines, three at a time, turning every few seconds |

- **Navigation:** tap a headline to open it; swipe, or turn the controller, to scroll the list. The buttons are *Next category*, *Next story*, *Open/Back* and *Settings*.
- **Sources** are public RSS/Atom feeds (`apps/fa_news/sources.js`), each turned on or off in Settings:
  - **Romania:** Digi24, HotNews, News.ro, G4Media, Libertatea, RFI România, Rador (off by default)
  - **Auto & Tech:** car and tech news through Google News (headlines only), iDevice.ro
  - **World (EN):** BBC News, The Guardian, Reuters (through Google News), Al Jazeera, NPR (off by default)
  - **Sport:** GSP, Sport.ro, Antena Sport, BBC Sport (off by default)
- **Diacritics** show correctly, as do the accented letters of foreign names (é, ö, č, ł…). Emoji and other scripts are left out.
- **Without internet** the saved headlines stay on screen, with their age.

#### Settings

| Setting | Values |
|---|---|
| Limbă / Language | Română (default), English |
| Actualizare la / Update every | 10, 15 (default), 30 or 60 min |
| Știri din ultimele / News from the last | 12, 24 (default) or 48 h |
| Sursă / Source: … | each source, on or off |
| Temă / Colour theme | M Tricolour, M Red, Ice White, Night Amber |

### Coding (read only)

Reads, through the head unit and with no OBD adapter, every control unit that answers diagnostics. **It writes nothing to the car:** the code sends only UDS `0x22` (read) requests, and any other request is refused before it leaves for the car. The tests check this.

| Page | Contents |
|---|---|
| **Units** | every unit that answered: address, name, SGBD index, CAFD version (coding data) and how many coding blocks were read |
| **Unit** | the unit's software parts (SVK: HWEL, BTLD, SWFL, CAFD…) and its coding blocks, in hex |
| **Backups** | the saved backups (the last 30) and what changed since the backup before: a version, a byte of a block |

- **Read versions** (about a minute): finds the units (`22 F150`, first to all at once, then one by one for those that didn't answer) and reads their versions (`22 F101`).
- **Read coding** (longer the first time): looks for the coding blocks in each unit's `3000`–`3FFF` range. The blocks found are remembered, so later backups read only those blocks and are quick.
- **Parked only** (under 3 km/h). If the car moves, reading stops. Pressing the button again stops it at any time.
- **Where it saves:** the backups stay on the head unit, in the app's data folder (`backups/backup-<time>.json`).

**To be confirmed in the car:** we don't know yet whether the G30's units answer coding-block reads in the default diagnostic session. The app opens no other session, because it stays strictly read-only. A unit that asks for another session shows "needs a session". The versions (CAFD) are read either way.

### Confort (seats and heating)

The front seats, controlled from the iDrive screen through the head unit (diagnostics of the seat modules, no adapter). Each seat has its own tab, **Șofer** (Driver) and **Pasager** (Passenger), so the buttons can be large and easy to hit with a finger. The third tab is **Settings**.

![Confort in English](docs/screenshots/confort-en.png)

- **Adjustment:** fore/aft, height, backrest, cushion tilt and headrest, each with two large buttons. **Hold** and the seat moves; lift your finger and it stops. Only the motors the seat has are shown (the app reads them from the module). With the iDrive controller, a press is a short step.
- **STOP** stops any move, the one to a memory too.
- **Memories M1, M2, M3** for each seat: press **Save**, then M1/M2/M3. A press on M takes the seat to the saved position, the backrest first, then the rest. The memories are kept on the head unit.
- **Heating:** Off, 1, 2, 3, with the cushion and backrest temperatures. The module forgets a level set by diagnostics after about two minutes, so the app writes it again once a minute while it is on. If you press the seat-heating button in the car, the app leaves the level chosen there.
- **Automatic heating** (in Settings, separately for driver and passenger): once per drive, in the first minutes after the car is ready to drive, if it is colder outside than the chosen threshold: the chosen level, for the chosen minutes. It starts by itself with the car, without opening the app. It does not start with the engine off.

**Safety:**
- The **driver's seat moves only standing** (under 3 km/h). If the car starts moving, the move stops. Without the speed signal, the seat does not move at all.
- The **passenger's** seat can be adjusted while driving only if you turn that on in Settings (off by default).
- Every move ends with a stop command: when you lift your finger, when the renewal stops coming (for example, the screen closed), at the end of travel, after 25 seconds, on STOP. The car's own seat switches keep working and take priority.
- Heating uses only levels 0–3. The workshop output test (254) is never sent.

**Settings:** language, automatic heating driver/passenger, the temperature threshold, level and duration, the passenger's seat while driving, motor speed and **Reverse** for each axis (if a button moves the seat the opposite way to its label).

**To be confirmed in the car:** the car's seat modules (SM2, addresses `0x6D` and `0x6E`, CAFD `00002259`/`0000225A`) belong to the same family as the ones the commands are known for (FAS_G11/BFS_G11), but this hasn't been tried on a G30 yet. If a button moves the wrong way, use **Reverse** for that axis.

Requests sent: `22 F150`, `22 D700` (which motors and heating the seat has), `22 D702` (positions), `10 03`/`10 01` (the session for the motors), `2E D708` (motor on/off), `22 D714` and `2E D714` (heating). The commands are the ones found by IterioDev (Seats) and NamelsMissing (Heating Comfort); the code is written from scratch.

### Requirements

- A BMW with iDrive 7 (MGU, `ID7`) and the MGU Store installed.
- **`mgu-uplink`** from the Store (for Vremea and Știri; Coding and Confort need no internet), with the car connected to the internet (Wi-Fi, a phone over USB, an LTE stick). The apps declare `"mguInternet": true`, so the Store gives it access through the uplink.
- From the `cauliflowermossgrape/idrive7-apps` source: the renderer `idrive7-renderd` and `mgu-inputgate`. The Store installs them by itself as requirements, as long as that source is added.

### Install

1. In the car: **MGU Store → Settings → Add source** and type `profrank0/idrive7-toolbox`.
2. Pick the **main** branch (or **Tags** once the repository has `x.y.z` tags).
3. Install the apps you want (**Vremea**, **Știri**, **Coding**); they all come from the same source. The Store builds the apps on the head unit itself (`mgu-repo.json`, `kit/tools/build.py`), with BMW's SDK taken from an app already on the car. This repository contains no BMW code.
4. For the widget: on the iDrive home screen, add the **Vremea** or **Știri** widget from the widget list, in the large size.

The GPS and outside-temperature interfaces are marked `_optional`. On firmware that lacks them, the app still installs and uses the city from Settings.

### Development

```sh
npm i acorn                                   # only for the Node 8 syntax check in the tests
node kit/tools/test_weather.js                # Vremea: GPS, parsing, requests (stubbed), texts, fonts, symbols, Node 8
node kit/tools/test_news.js                   # Știri: RSS/Atom/Google News, text cleaning, redirects, gzip, store, Node 8
node kit/tools/test_coding.js                 # Coding: 0x22 only, finding units, SVK, blocks, stopping, diffs (simulated car)
mkdir -p oap-sdk && echo 'module.exports={}' > oap-sdk/index.js && echo '{"name":"oap-sdk","version":"0.0.0"}' > oap-sdk/package.json
python3 kit/tools/build.py                    # every app -> dist/<id>@<ver>.tgz (with the stub SDK: for the preview only)
node kit/tools/preview.js dist/fa_weather preview wait=2 render BTN_PAGE render BTN_PAGE render
node kit/tools/preview.js dist/fa_weather preview-en --set language=en wait=2 render
```

On a PC the apps show demo data. With `WEATHER_LIVE=1` / `NEWS_LIVE=1` they try the real network.

| File | Role |
|---|---|
| `apps/fa_weather/main.js` | the pages, the widget, the update logic |
| `apps/fa_weather/gps.js` | decoding the position from the navigation |
| `apps/fa_weather/weather.js` | Open-Meteo, Nominatim, cache |
| `apps/fa_weather/icons.js` | the weather symbols, drawn as vectors |
| `apps/fa_weather/texts.js` | the RO/EN texts and the WMO codes |
| `apps/fa_news/main.js` | News: the list, the story with its QR code, the widget, the updates |
| `apps/fa_news/feeds.js` | fetching (redirects, gzip), reading RSS/Atom, cleaning the text, the store |
| `apps/fa_news/sources.js` | the list of sources |
| `apps/fa_coding/uds.js` | Coding: the read-only guard, the scan, reading the SVK, looking for blocks, the diffs |
| `apps/fa_coding/main.js` | Coding: the pages and the backups |
| `kit/` | the app kit from idrive7-apps, in the internet-enabled version from idrive7-system-monitor, plus the Romanian and other accented Latin letters added to the fonts (`kit/tools/add_glyphs.py`) |

### Known limits

- **Not yet tested in a car.** The GPS interface is the one bmw-hud-nav uses on iDrive 7, but the exact shape of the data may vary between firmware versions. The decoder looks for the latitude and longitude anywhere in the structure. If it doesn't work, the app's log (`data/fa_weather.log`) says why, for example `gps currentLocation: ...`.
- The widget's cells (the Drive Recorder layout) are the ones eDrive uses; on other models the picture may be cropped differently.
- The small (1×) widget doesn't show the picture; that is a limit of BMW's layout.
- News: the G4Media, Libertatea and iDevice.ro addresses are the standard `/feed` addresses and have not been checked. A source that doesn't answer is skipped and logged. The summary is the one the site puts in its RSS; for the whole story, use the QR code.

### Licences and credits

- The app's code: GPL-3.0-or-later (`LICENSE`).
- `kit/`: MIT, © cauliflowermossgrape and contributors ([idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps)), with `uplink.js`, `tls_dates.js`, `certs.js` from [idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) (`LICENSE.MIT`).
- Confort: the seat commands after IterioDev's [Seats](https://github.com/IterioDev/car-apps) (as a source of information only, no code taken) and the heating after NamelsMissing's [Heating Comfort](https://github.com/NamelsMissing/mgu-apps) (GPL-3.0, `docs/sgbd-seat-heating.md`).
- `kit/runtime/hmi_widgets.js` (reads the HMI's widget layouts) is from [arefahmad/idrive7-apps](https://github.com/arefahmad/idrive7-apps), MIT License.
- The GPS decoding follows `car_gps_stub.js` from [bmw-hud-nav](https://github.com/bigfu-99/bmw-hud-nav) (MIT).
- The Ubuntu fonts: Ubuntu Font Licence (`kit/runtime/fonts/UFL-Ubuntu.txt`).
- Weather data: [Open-Meteo.com](https://open-meteo.com), CC BY 4.0, free for non-commercial use. Place names: © OpenStreetMap contributors, ODbL.
- The news belongs to the publications that published it; the app shows only what their public RSS feeds offer, with the source, and links to the original story.

An independent project, not affiliated with BMW. Use at your own risk.
