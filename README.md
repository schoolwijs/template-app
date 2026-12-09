# Schoolwijs-sjabloon voor apps

Met dit sjabloon maak je een oefenapp voor [Schoolwijs](https://www.schoolwijs.be). De motor in het sjabloon regelt het adaptieve oefenen, de feedback, de herhaling en wat de app aan Schoolwijs meldt. Jij schrijft enkel de leerstof en de vragen.

![De demo van het sjabloon op een Chromebook](schermafdruk.png)

De regels voor een Schoolwijs-app staan in https://www.schoolwijs.be/llms.txt. Geef die tekst ook aan een AI-assistent die je helpt.

## Starten

- Op GitHub: klik op "Use this template". Of gebruik de GitHub CLI:

  ```sh
  gh repo create mijn-app --template schoolwijs/template-app --private --clone
  ```

  Maak je de repository in de org `schoolwijs`? Volg dan de naamgeving in het [org-profiel](https://github.com/schoolwijs/.github/blob/main/profile/README.md).

- Zonder GitHub: download https://github.com/schoolwijs/template-app/archive/refs/heads/main.zip.

Open daarna `app/index.html` in de browser. De demo werkt ook zonder Schoolwijs.

## Wat erin zit

| Map of bestand | Inhoud |
| - | - |
| `app/` | De app. Deze map pak je in als zip voor Schoolwijs. |
| `bibliotheken/` | three.js en interact.js. Kopieer naar `app/vendor/` wat je app nodig heeft, en zet de licentie in `app/vendor/LICENTIES.txt`. |
| `tools/` | De controles en de upgrade van de motor |
| `.github/workflows/schoolwijs.yml` | Maakt bij elke push een zip, en bij een tag een release |

## Wat je aanpast

`app/index.html` heeft vier delen:

1. De terugval voor de stijl van Schoolwijs. Niet aanpassen.
2. De lay-out, met het blok `SJABLOON-COMPONENTEN`. Zet je eigen CSS in blok 2b, met een eigen prefix voor je klassen, zoals `.bl-strook`.
3. `OEFENING`: de leerstof en de vragen. Dit blok vervang je.
4. De motor. Niet aanpassen. Is iets een verbetering voor elke app, stel het dan voor in deze repository.

Pas ook aan:

- het blok `sw-sleutels` in `index.html`: elke sleutel die je code gebruikt;
- `app/schoolwijs.json`: dezelfde sleutels, met `id`, `title`, `summary`, de leerjaren, de vakken en de doelcodes van de onderwijsdoelen (zie https://www.schoolwijs.be/doelen/llms.txt);
- `app/cover.svg`: de afbeelding op de kaart in de bibliotheek, 960 × 540, zonder tekst.

Begin een eigen naam in deel 3 niet met `sw`. Gebruik ook geen `$`, `html`, `ui`, `state`, `ms`, `rnd`, `ctx` of `log` als naam: die zijn van de motor.

### `OEFENING`

| Veld | Wat |
| - | - |
| `titel`, `eyebrow`, `intro`, `startBeeld()` | Het startscherm bij vrij oefenen. Houd `intro` kort: op een gsm moet de knop Start zichtbaar blijven. |
| `keuzes`, `standaard` | De keuzes op het startscherm: `[{ setting, label, meervoud?, opties: [{ value, label }] }]`. `setting` is een sleutel uit `settings`. |
| `skills`, `niveaus`, `skillLabel(s)` | De vaardigheden in de volgorde van de leerlijn, het aantal niveaus en de labels |
| `taal`, `snelleInstap` | Niet verplicht: de taal om voor te lezen (standaard `'nl-BE'`), en de snelle instap aan of uit (standaard aan) |
| `voorbeeld(skill, niveau, inst)` | `{ stage, html, na? }` met een uitgewerkt voorbeeld, of `null`. Toon ook hoe de bediening werkt. |
| `maakItem(skill, niveau, rnd, inst)` | Een nieuwe vraag `{ id, skill, niveau, … }`. Gebruik `rnd()`, nooit `Math.random()`: zo geven de testmodi telkens dezelfde vragen. |
| `itemVanId(id)` | Dezelfde vraag uit haar `id`, voor de herhaling in een volgende sessie. Zet alles in het `id`, hoogstens 64 tekens. |
| `toon(item, { stage, paneel, ui, antwoord, tip, vorige, … })` | Toont de vraag. Roep `antwoord(respons)` op met tekst. Bij de tweede kans geef je `vorige` mee als `start` aan de component. |
| `beoordeel(item, respons)` | Zonder DOM: `{ correct \| score, errorType?, uitleg, titel?, tip? }`. Geef bij een fout altijd uitleg, en liefst een tip die het antwoord niet verklapt. |
| `naAntwoord(item, respons, oordeel, { stage, paneel, juist, el, klas })` | Niet verplicht: toon de oplossing in het beeld na het laatste antwoord |
| `juistAntwoord(item)`, `foutAntwoord(item)` | Voor de automatische test. Het foute antwoord is de fout die leerlingen het vaakst maken. |
| `mijlpalen` | `[{ id, check(stats) }]`, 2 tot 5. Elke leerling kan de eerste halen. |
| `eindeTekst(stats)`, `kiesSkill(…)` | Niet verplicht: tekst op het eindscherm, en een eigen keuze van de volgende vaardigheid |

### Componenten (`ui.`)

Elke component werkt met de muis, met een vinger en met het toetsenbord. Een component met een knop Controleren zegt in een status wat nog ontbreekt.

| Component | Gebruik |
| - | - |
| `vraag(el, tekst, sub?, { taal }?)` | De vraag. Met voorlezen aan staat er een luidspreker voor. |
| `opdracht(stage, tekst)` | Een korte opdracht op het beeld: wat de leerling doet |
| `keuzes(el, opties, kies)` | Meerkeuze, ook met de toetsen 1 tot 9 |
| `invoer(el, { label, inputmode, placeholder }, kies)` | Een open antwoord |
| `aantik(el, { stukken, klaar, min, meervoud, knopIn, start })` | Stukken aantikken |
| `verbind(el, { links, rechts, klaar, knopIn, start })` | Verbinden met een lijn, of eerst links en dan rechts tikken |
| `sorteer(el, { kaarten, bakken, klaar, knopIn, start })` | Kaarten in bakken sorteren |
| `ordenen(el, kaarten, klaar, { start })` | Een volgorde leggen |
| `sleep(container, { bron, doel, plaats })` | Een eigen sleepoefening, met interact.js |
| `controleerKnop(el, tekst?)` | Een knop Controleren voor een eigen interactie |
| `scene3d(el, { achtergrond, draaien })` | Een 3D-scène met three.js. Zonder WebGL geeft ze `null`: toon dan een tekening in SVG. |
| `luister(el, tekst, { taal, label })`, `spreek(tekst, taal)` | Een luisteroefening met de stem van de browser |

De demo in `app/` gebruikt elke component in een eigen vaardigheid. Kijk daar eerst.

## Wat de motor doet

- Na 2 juiste antwoorden op rij gaat het niveau van een vaardigheid omhoog, na 2 fouten op rij omlaag. Na 3 juiste antwoorden op het hoogste niveau beheerst de leerling de vaardigheid.
- Een vaardigheid zonder voorgeschiedenis stijgt na elk juist antwoord, tot de eerste fout.
- Op een nieuw niveau toont de motor eerst het uitgewerkte voorbeeld. Tijdens de snelle instap doet hij dat enkel op niveau 1.
- Bij een eerste fout toont de motor de tip en geeft hij een tweede kans. Pas daarna toont hij de uitleg. Het tweede antwoord gaat naar Schoolwijs met `hints: 1`.
- Een foute vraag komt terug na 3 andere vragen, hoogstens 2 keer. In de volgende sessie komt ze vooraan.
- Een nieuwe vaardigheid krijgt eerst een eigen blok. Kan de leerling ze apart, dan mengt de motor de vaardigheden, de zwakste eerst.
- De motor bewaart per leerling het niveau van elke vaardigheid, met `sw.storage`.
- Op het startscherm staat de versie van de app klein in de hoek. Ze komt uit `sw.context.app.version`.
- Op een breed scherm krijgt het beeld twee derde en het paneel een derde als de leerling op het beeld antwoordt. Zo staat het paneel tijdens de vraag niet bijna leeg. Toont het paneel een bediening (`ui.keuzes`, `ui.ordenen`, een invoerveld …), een voorbeeld of feedback, dan krijgen ze elk de helft. Geef een eigen bediening in het paneel de klasse `paneel-breed`.
- Voorlezen en `ui.luister` gebruiken een stem voor de taal (`nl-BE`, anders een andere `nl`-stem). Is er geen stem, of staat het geluid uit, dan toont de motor geen luidspreker en toont `ui.luister` de tekst.
- Controleer staat op een breed scherm rechtsonder in het paneel, waar daarna ook Probeer opnieuw en Volgende komen.
- De leesvoorkeur groot maakt alles 1,25× groter, zoals `theme.css`; op het digibord 1,5×. Past een scherm dan niet, of wordt het beeld op een smal scherm kleiner dan 28 % van de hoogte, dan maakt de motor de letters stap voor stap kleiner, tot de gewone grootte.

## Controleren

Controleer de app met het script van Schoolwijs. Het voert dezelfde controles uit als de upload, ook die van de doelcodes:

```sh
curl -fsSO https://www.schoolwijs.be/_sdk/check.mjs
node check.mjs app
```

Test daarna de app in Chrome op de 5 schermformaten. Daarvoor heb je Python 3, Node 22 of later en Google Chrome nodig:

```sh
python3 -I tools/check_app.py app
```

`check_app.py` doet het volgende:

- het controleert het manifest, de sleutels, de functies die niet werken in Schoolwijs en de cover;
- het opent de app op 1920 × 870, 1366 × 550, 1024 × 610, 768 × 870 en 390 × 670 pixels. Het meldt alles wat niet past, wat afgeknipt is en elke fout in de console;
- het doet dat voor elke vaardigheid, elk niveau, het voorbeeld, de vraag, de feedback en de uitleg;
- het speelt een hele reeks en controleert dat de app `evidence.complete` één keer oproept;
- met `--lees large` (of `dyslexia`) doet het dat met die leesvoorkeur, en met `--geluid-uit` zonder geluid. De schermafdrukken komen dan in `.check-large/` of `.check-geluid-uit/`;
- het zet schermafdrukken in `.check/` en een nieuwe `schermafdruk.png` in de hoofdmap.

Gebruik `--statisch` om Chrome over te slaan.

Een eigen schermafdruk maak je zo:

```sh
node tools/browser_check.mjs --foto app/index.html "shot=vraag&skill=ordenen&niveau=3" gsm vraag.png
```

| Parameter | Waarden |
| - | - |
| `shot` | `start`, `voorbeeld`, `vraag`, `feedback`, `uitleg`, `einde`, `autoplay` |
| `skill`, `niveau` | Een vaardigheid en een niveau |
| `item` | Het `id` van één vraag |
| `set.<setting>` | Een instelling, zoals `set.voorlezen=true` |
| `lees`, `geluid` | Een voorkeur van de leerling: `lees=large` of `lees=dyslexia`, en `geluid=uit` |
| formaat | `digibord`, `chromebook`, `ipad-liggend`, `ipad-staand`, `gsm` of `BxH` |

Test ook zelf: slepen, tikken en het toetsenbord. De automatische test antwoordt zonder de bediening.

## Opladen in Schoolwijs

Pak de inhoud van `app/` in als zip, en laad die op bij "Mijn apps" in Schoolwijs.

Staat de app op GitHub, dan doet de workflow dat voor jou:

- Na elke push staat de zip bij de run in het tabblad Actions, onder Artifacts. Je moet aangemeld zijn om ze te downloaden, en ze verdwijnt na 90 dagen.
- Maak een tag zoals `v1` en push die (`git tag v1`, dan `git push --tags`). De workflow maakt dan een release met `<id>.zip`. Is de repository publiek, dan downloadt iedereen die zip zonder aanmelden, ook via `https://github.com/<eigenaar>/<repository>/releases/latest/download/<id>.zip`. Is ze privé, dan moet je aangemeld zijn en toegang hebben.

## Een nieuwe versie van het sjabloon

Haal de nieuwste versie op en zet de motor in je app:

```sh
git clone https://github.com/schoolwijs/template-app ../template-app
python3 -I tools/upgrade_motor.py ../template-app/app app
```

Het script vervangt deel 4 en het blok `SJABLOON-COMPONENTEN`. De rest van je app blijft zoals ze was. Een kopie van het origineel staat in `.check/index.voor-upgrade.html`. Controleer de app daarna opnieuw.

## Licentie

Het sjabloon valt onder [CC BY-NC 4.0](LICENSE). three.js en interact.js hebben de MIT-licentie: zie `bibliotheken/LICENTIES.txt`.
