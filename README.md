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
| `tools/` | De controles en de upgrade van de motor, met hun tests in `tools/tests/` |
| `.github/workflows/schoolwijs.yml` | Controleert de app bij elke push, en maakt een release bij elke push naar main |
| `.github/workflows/sjabloon.yml` | Test de tools, enkel in `schoolwijs/template-app` |
| `AGENTS.md` | De regels voor AI-agents die aan het sjabloon zelf werken. Haal het weg in je app, of zet er de regels van je app in. |

## Wat je aanpast

`app/index.html` heeft vier delen:

1. De terugval voor de stijl van Schoolwijs. Niet aanpassen.
2. De lay-out, met het blok `SJABLOON-COMPONENTEN`. Zet je eigen CSS in blok 2b, met een eigen prefix voor je klassen, zoals `.bl-strook`. Daar geef je de app ook een eigen gezicht (zie [Lay-out en eigen gezicht](#lay-out-en-eigen-gezicht)). De demo heeft er een: laat het weg voor de stijl van Schoolwijs.
3. `OEFENING`: de leerstof en de vragen. Dit blok vervang je.
4. De motor. Niet aanpassen. Is iets een verbetering voor elke app, stel het dan voor in deze repository.

Pas ook aan:

- het blok `sw-sleutels` in `index.html`: elke sleutel die je code gebruikt;
- `app/schoolwijs.json`: dezelfde sleutels, met `id`, `title`, `summary`, de leerjaren, de vakken en de doelcodes van de onderwijsdoelen (zie https://www.schoolwijs.be/doelen/llms.txt);
- `app/cover.svg`: de afbeelding op de kaart in de bibliotheek, 960 × 540, zonder tekst;
- de varianten, of haal ze weg (zie [Varianten](#varianten)).

Begin een eigen naam in deel 3 niet met `sw`. Gebruik ook geen `$`, `html`, `ui`, `state`, `ms`, `rnd`, `ctx` of `log` als naam: die zijn van de motor.

### `OEFENING`

| Veld | Wat |
| - | - |
| `titel`, `eyebrow`, `intro`, `startBeeld()` | Het startscherm bij vrij oefenen. Houd `intro` kort: op een gsm moet de knop Start zichtbaar blijven. |
| `keuzes`, `standaard` | De keuzes op het startscherm: `[{ setting, label, meervoud?, opties: [{ value, label }] }]`. `setting` is een sleutel uit `settings`. |
| `skills`, `niveaus`, `skillLabel(s)` | De vaardigheden in de volgorde van de leerlijn, het aantal niveaus en de labels |
| `layout`, `vraagBoven` | Niet verplicht: de lay-out (zie [Lay-out en eigen gezicht](#lay-out-en-eigen-gezicht)), en de vraag boven het beeld op een smal scherm |
| `kop` | Niet verplicht: `{ titel, vaardigheid, niveau, voortgang }`. Met `false` verdwijnt een deel uit de kop; een functie toont het anders, bv. `niveau: (n, max) => '★'.repeat(n)` of `voortgang: (nr, aantal) => …`. Een schermlezer hoort altijd "Vraag 3 van 10" en "niveau 2 van 3". |
| `taal`, `snelleInstap` | Niet verplicht: de taal om voor te lezen (standaard `'nl-BE'`), en de snelle instap aan of uit (standaard aan) |
| `voorbeeld(skill, niveau, inst)` | `{ stage, html, na? }` met een uitgewerkt voorbeeld, of `null`. Toon ook hoe de bediening werkt. |
| `maakItem(skill, niveau, rnd, inst)` | Een nieuwe vraag `{ id, skill, niveau, … }`. Gebruik `rnd()`, nooit `Math.random()`: zo geven de testmodi telkens dezelfde vragen. |
| `itemVanId(id)` | Dezelfde vraag uit haar `id`, voor de herhaling in een volgende sessie. Zet alles in het `id`, hoogstens 64 tekens. |
| `toon(item, { stage, paneel, ui, antwoord, tip, vorige, … })` | Toont de vraag. Roep `antwoord(respons)` op met tekst: het overzicht van de leerkracht toont die. `ui.sorteer`, `ui.verbind` en `ui.invullen` geven een object aan `klaar`: maak er tekst van, bv. `'a=even b=oneven'`. Een object of niets meldt de motor als fout. Bij de tweede kans geef je `vorige` mee als `start` aan de component. |
| `beoordeel(item, respons)` | Zonder DOM: `{ correct \| score, errorType?, uitleg, titel?, tip?, lezen? }`. Geef bij een fout altijd uitleg, en liefst een tip die het antwoord niet verklapt. Met `lezen: true` toont de motor de uitleg ook na een juist antwoord, met Volgende; met `lezen: 'eerst'` enkel de eerste 2 keer per vaardigheid en niveau; met `lezen: false` nooit. `lezen` wint van `naJuist`. |
| `naJuist` | Niet verplicht: `'lezen'` toont na elk juist antwoord de uitleg, met Volgende; `'eerst'` doet dat de eerste 2 keer per vaardigheid en niveau, en gaat daarna zelf verder. Standaard toont de motor kort ✓ Juist! en gaat hij zelf verder (zie [Wat de motor doet](#wat-de-motor-doet)). Kies `'eerst'` als een leerling juist kan gokken (bv. bij twee keuzes) en de regel toch moet lezen, en `'lezen'` als de uitleg van een juist antwoord altijd iets nieuws leert. |
| `naAntwoord(item, respons, oordeel, { stage, paneel, ui, juist, el, klas, metTip })` | Niet verplicht: toon de oplossing in het beeld na het laatste antwoord. Met `ui` gebruik je daar ook de componenten, bv. `ui.spreek`. |
| `naTip(item, respons, oordeel, { stage, paneel, ui, klas, tip, vorige })` | Niet verplicht: na de eerste fout, op de tweede kans. De vraag staat er dan opnieuw, met de tip en het vorige antwoord. Duid bv. het foute stuk aan in het beeld. Het beeld blijft bruikbaar: vergrendel het niet. |
| `juistAntwoord(item)`, `foutAntwoord(item)` | Voor de automatische test. Het foute antwoord is de fout die leerlingen het vaakst maken. |
| `mijlpalen` | `[{ id, check(stats) }]`, 2 tot 5. Elke leerling kan de eerste halen. |
| `eindeTekst(stats)`, `kiesSkill(…)` | Niet verplicht: tekst op het eindscherm, en een eigen keuze van de volgende vaardigheid |
| `varianten` | Niet verplicht: per `id` van een variant in `schoolwijs.json` de velden van `OEFENING` die de variant vervangt (zie [Varianten](#varianten)) |

### Varianten

De demo is één bundle met twee varianten: getallen tot 100 en getallen tot 1000. Elke variant is een eigen app in de bibliotheek van Schoolwijs, met een eigen kaart, eigen vaardigheden en eigen resultaten. Lees in "Eén bundle, meer apps" in [llms.txt](https://www.schoolwijs.be/llms.txt) wanneer je varianten kiest.

In `schoolwijs.json` staat elke variant in `variants`, met een eigen `id`. De demo toont de velden die een variant vervangt:

- `title`, `summary` en `grades`: een eigen titel, samenvatting en leerjaar;
- `skills`, `milestones` en `settings`: eigen vaardigheden, en daarom ook eigen mijlpalen en keuzes;
- `cover`: getallen tot 1000 heeft `cover-1000.svg`. Getallen tot 100 neemt `cover.svg` van de bundle.

`subjects`, `errorTypes` en de andere velden bovenaan gelden voor elke variant.

In `index.html` staat in `OEFENING.varianten` per `id` wat de variant in de app vervangt. In de demo zijn dat `titel`, `intro`, `startBeeld`, `keuzes`, `standaard` en `skills`. Een eigen veld kan ook: de demo zet het grootste getal per niveau in `bereik`.

- De motor kiest de variant die Schoolwijs geeft. Zonder Schoolwijs kiest `?variant=<id>` in de URL de variant. Zonder variant speelt de eerste.
- Een `id` die niet in `OEFENING.varianten` staat, meldt de motor als fout.
- Geef een variant in `OEFENING.varianten` dezelfde vaardigheden als in `schoolwijs.json`. Schoolwijs weigert een antwoord bij een andere vaardigheid. `check_app.mjs` meldt het verschil.
- Zet in `sw-sleutels` de sleutels van alle varianten samen.

Heeft je app geen varianten?

- Zet in `schoolwijs.json` de velden van één variant bovenaan, en haal `variants` weg.
- Haal `varianten` en de functie `variant` weg uit `index.html`. Dan gelden de velden van `OEFENING` zelf.
- Haal `cover-1000.svg` weg.

### Componenten (`ui.`)

Elke component werkt met de muis, met een vinger en met het toetsenbord. Een component met een knop Controleer toont die knop pas als het antwoord volledig is. Tot dan staat op die plaats een status die zegt wat nog ontbreekt, zoals "Nog 2 kaarten te leggen". De rij houdt de hoogte van de knop, zodat niets verspringt. `knopIn` is de plaats van Controleer: standaard vlak onder de component, met `knopIn: paneel` in het paneel. `start` toont een eerder antwoord: geef bij de tweede kans `vorige` mee.

| Component | Gebruik |
| - | - |
| `vraag(el, tekst, sub?, { taal }?)` | De vraag. Met voorlezen aan staat er een luidspreker voor. |
| `opdracht(stage, tekst)` | Een korte opdracht op het beeld: wat de leerling doet |
| `keuzes(el, opties, kies, { start }?)` | Meerkeuze, ook met de toetsen 1 tot 9. Met `start` (geef `vorige` mee bij de tweede kans) krijgt de vorige keuze een ✗ en is ze niet meer te kiezen. |
| `invoer(el, { label, inputmode, placeholder }, kies)` | Een open antwoord |
| `aantik(el, { stukken, klaar, min, aantal, meervoud, knopIn, start })` | Stukken aantikken. Controleer verschijnt vanaf `min` stukken (standaard 1). De status telt: "2 aangetikt". Geef je `aantal` (hoeveel er te vinden zijn), dan zegt ze "Nog 1 te vinden". |
| `verbind(el, { links, rechts, klaar, knopIn, start })` | Verbinden met een lijn, of eerst links en dan rechts tikken. Een element is `{ id, html, label? }`: `label` is wat een schermlezer zegt, bv. bij een tekening. |
| `sorteer(el, { kaarten, bakken, klaar, opVerandering, knopIn, start, rijen, pas })` | Kaarten in bakken sorteren. `opVerandering(stand)` krijgt na elke zet de stand `{ kaartId: bakId }`, bv. om het beeld mee te laten bewegen; `stand()` geeft ze ook. Een kaart `{ id, html, vast: true }` schuift niet: ze blijft waar `start` ze legt, of in de lade, bv. als voorbeeld, en telt niet mee als nog te sorteren. Met `rijen: true` staan de bakken op een gsm onder elkaar, de naam links en de kaarten rechts: dat werkt beter dan drie smalle kolommen. Past het geheel niet, dan wordt het kleiner, zoals met `pasIn`, maar de letters niet kleiner dan 0,85 rem. Met `pas: false` zet je dat uit. |
| `ordenen(el, kaarten, klaar, { start, knopIn })` | Een volgorde leggen |
| `invullen(el, { sjabloon, kaarten, vakLabels, klaar, klasse, knopIn, start })` | Kaarten in de open vakken van een formule of zin slepen of tikken. `sjabloon` is HTML met `{naam}` voor elk vak, bv. `'y = {a} · x + {b}'`. Een kaart is `{ id, html, label?, meermaals?, klasse? }`; met `meermaals` blijft ze liggen en sleept de leerling een kopie (bv. een + of −). `klasse` geeft elke kaart een eigen klasse (bv. `'bl-woord'`), ook een kopie. `klaar` krijgt `{ vak: kaartId }`. |
| `schuif(el, { min, max, stap, waarde, nulInMidden, label, eenheid, klaar, knopIn, start })` | Een schuifregelaar met een grote knop en de pijltjestoetsen. `klaar` krijgt een getal; `markeer(isJuist, juist)` toont daarna ook de juiste plaats. |
| `stapper(el, { waarde, min, max, stap, label, eenheid, typen, klaar, knopIn, start })` | Een getal kiezen met − en +, of typen (met `typen: true`, ook met een komma) |
| `pasIn(el, { minLetter })` | Laat `el` passen in het beeld: past het niet, dan maakt de motor eerst de witruimte in `el` kleiner (`gap` en `padding`, tot 30 %), en pas dan `el` zelf. Hij past opnieuw als het scherm draait, als de feedback eronder komt en als de inhoud van `el` verandert. Tekst wordt nooit kleiner dan `minLetter` rem (standaard 0,85); enkel zichtbare tekst telt. Met `letters: '.kaart, .bak-titel'` tellen enkel die elementen voor die ondergrens. |
| `sleep(container, { bron, doel, plaats })` | Een eigen sleepoefening, met interact.js |
| `controleerKnop(el, tekst?)` | Een knop Controleer met status voor een eigen interactie: `const { knop, status } = ui.controleerKnop(paneel)`. Met `knop.disabled = true` is de knop weg en staat de status op zijn plaats: zeg daar wat ontbreekt. Is het antwoord volledig, zet dan `knop.disabled = false` en `status('')`. Schrijf geen "Klaar? Controleer.": de knop zegt genoeg. |
| `scene3d(el, { achtergrond, draaien })` | Een 3D-scène met three.js. Zonder WebGL geeft ze `null`: toon dan een tekening in SVG. |
| `luister(el, tekst, { taal, label })`, `spreek(tekst, taal)` | Een luisteroefening met de stem van de browser |
| `kanSpreken(taal?)` | `true` als de browser een stem heeft voor die taal (standaard `OEFENING.taal`) en het geluid niet uit staat. Toon een eigen luidspreker enkel dan. |

`verbind`, `sorteer`, `aantik`, `ordenen`, `invullen`, `schuif` en `stapper` hebben ook `alleenLezen: true`: dan tonen ze `start`, zonder Controleren, en reageren ze niet. Gebruik dat in een uitgewerkt voorbeeld, in `voorbeeld(…).na`.

De demo in `app/` gebruikt de meeste componenten, elk in een eigen vaardigheid. Kijk daar eerst.

## Lay-out en eigen gezicht

Elke app kiest een eigen vorm en een eigen stijl. Dit blijft voor elke app hetzelfde, want het zijn regels van Schoolwijs:

- alles past zonder scrollen op 1920 × 870, 1366 × 550, 1024 × 610, 768 × 870 en 390 × 670, ook met de leesvoorkeur groot;
- de vraag, het antwoord, de feedback en de knop Volgende zijn samen zichtbaar;
- maten staan in `rem`, en op het digibord is alles 1,5× groter;
- de knoppen staan vlak bij het werk: Controleer onder de bediening (zolang het antwoord niet volledig is, staat daar de status), Volgende in de feedback, onder de tekst, en Ik snap het onder het voorbeeld. Enter en spatie gaan verder: de focus staat op de knop.

### De lay-out

Kies met `OEFENING.layout`. Een functie `(skill, item) => …` kiest per vaardigheid, zoals in de demo, maar wissel enkel als een vaardigheid echt een andere vorm vraagt.

```text
naast (standaard)        gestapeld                 podium                    eigen
┌──────────┬───────┐     ┌──────────────────┐      ┌──────────────────┐      wat je wil,
│          │ vraag │     │ vraag            │      │ scène            │      in blok 2b
│  beeld   │ antw. │     ├──────────────────┤      │         ┌──────┐ │
│          │ knop  │     │ beeld            │      │ inhoud  │vraag │ │
│          │       │     ├─────────┬────────┤      │         │knop  │ │
└──────────┴───────┘     │antw.    │feedb.  │      │         └──────┘ │
                         │knop     │knop    │      └──────────────────┘
                         └─────────┴────────┘
```

| `layout` | Wat | Goed voor |
| - | - | - |
| `'naast'` | Beeld links, paneel rechts. Smal: het beeld boven, het paneel eronder. Met `vraagBoven: true` staat de vraag op een smal scherm boven het beeld. | Een tekening met een vraag |
| `'gestapeld'` | De vraag over de hele breedte bovenaan, het beeld breed in het midden, en het antwoord, de feedback en de knop onderaan naast elkaar. Smal: alles onder elkaar, de vraag boven het beeld. | Een tijdlijn, een getallenas, een kaart, een brede tabel |
| `'podium'` | Het beeld is een scène over het hele vlak, zonder kaartrand. Het paneel is een zwevende kaart rechts, in het midden van de hoogte, naast de inhoud van het beeld (smal: onderaan). De inhoud van het beeld blijft naast of boven de kaart. Laat die inhoud de scène vullen: grote tegels, ruime rijen. Kleine inhoud midden in een grote scène laat lege wanden, en die meldt de checker. | Een lab, een spel, een proef |
| `'eigen'` | Enkel de basis van deel 2 (twee kolommen): de rest zet je zelf in blok 2b. De motor heeft enkel `#stage` en `#paneel` nodig. | Een spelbord met meer panelen |

De motor zet `data-layout` op `main.app` en `#oefen`. Zo kan je CSS in blok 2b per lay-out iets anders doen, bv. `#oefen[data-layout='podium'] .bl-boot { … }`. In `gestapeld` krijgt het paneel `display: contents`: zijn kinderen komen in het rooster van `#oefen`. `.vraag`, `.vraag-sub` en `.tip-kader` komen boven, `.feedback` (met Volgende) rechts onderaan, `.voorbeeld` onderaan met Ik snap het eronder, en al de rest links onderaan, onder elkaar: de bediening, met Controleer eronder.

De motor zet ook `data-fase` op `#oefen` en `main.app`. Zo toon je per fase iets anders, zonder `:has()`:

| `data-fase` | Wanneer |
| - | - |
| `voorbeeld` | Het uitgewerkte voorbeeld |
| `vraag` | De vraag |
| `juist` | Juist bij de eerste poging: de korte bevestiging, voor de motor zelf verdergaat |
| `tip` | De tweede kans: de vraag opnieuw, met de tip en het vorige antwoord |
| `feedback` | De feedback na het laatste antwoord |
| `start`, `einde` | Het startscherm en het eindscherm (enkel op `main.app`) |

```css
#oefen[data-fase='feedback'] .bl-hulplijn { display: none; }
```

Test een andere lay-out zonder de code aan te passen met `layout=` in de adresbalk, bv. `index.html?layout=gestapeld`.

### Het eigen gezicht

Zet deze variabelen op `:root` in blok 2b. Wat je weglaat, blijft de stijl van Schoolwijs. Ze winnen ook van `theme.css` in Schoolwijs.

| Variabele | Waarvoor |
| - | - |
| `--app-achtergrond` | De pagina. Mag een verloop zijn. |
| `--app-scene` | Het beeld in de lay-out `podium`. Mag een verloop of een afbeelding zijn. |
| `--app-venster`, `--app-venster-ruimte` | De achtergrond van het hele oefenvlak in de lay-out `gestapeld`, ook onder de onderste rij (standaard geen), en de ruimte erbinnen, bv. `.6rem .8rem` |
| `--app-kaart`, `--app-rand`, `--app-hoek`, `--app-schaduw` | Kaarten, tegels, vakken en bakken |
| `--app-accent`, `--app-accent-inkt` | Knoppen, wat gekozen is, de focusring; en de tekst op het accent |
| `--app-inkt`, `--app-gedempt` | De tekst, en de uitleg onder de vraag |
| `--app-zacht` | Een zachte achtergrond: pillen, een gekozen tegel |
| `--app-font-kop`, `--app-font` | De letters van titels, knoppen en tegels, en van de tekst. Met de leesvoorkeur dyslexie wint Verdana. |

```css
:root {
  --app-achtergrond: linear-gradient(170deg, #f1efff, #fbf6ee);
  --app-accent: #4836b0;
  --app-inkt: #221d44;
  --app-hoek: 1.25rem;
}
```

- Tekst staat op kaarten en tegels: houd `--app-kaart` licht en `--app-inkt` donker. Een donkere `--app-scene` kan wel. Houd `--app-achtergrond` licht: de kop staat erop, en in `gestapeld` ook de vraag.
- Controleer het contrast: minstens 4,5 : 1 voor tekst, ook wit op `--app-accent`.
- Juist blijft groen en fout rood-oranje. Die kleuren pas je niet aan.

## Wat de motor doet

- Na 2 juiste antwoorden op rij gaat het niveau van een vaardigheid omhoog, na 2 fouten op rij omlaag. Na 3 juiste antwoorden op het hoogste niveau beheerst de leerling de vaardigheid.
- Een vaardigheid zonder voorgeschiedenis stijgt na elk juist antwoord, tot de eerste fout.
- Op een nieuw niveau toont de motor eerst het uitgewerkte voorbeeld. Tijdens de snelle instap doet hij dat enkel op niveau 1.
- Juist bij de eerste poging: de motor toont kort ✓ Juist! (met een nieuw niveau erbij), en gaat na 1 s zelf naar de volgende vraag (met een nieuw niveau na 2,2 s). Een klik, tik of toets gaat meteen verder, en komt niet bij de volgende vraag terecht. De uitleg van een juist antwoord toont hij dan niet, tenzij de app dat vraagt (`naJuist`, `oordeel.lezen`): altijd (`'lezen'`), of de eerste 2 keer per vaardigheid en niveau (`'eerst'`). Die keren telt de motor in het leerlingmodel, zodat het ook in een volgende sessie geldt; in preview telt hij niet, dus daar ziet de leerkracht de uitleg telkens. In de klas gaat hij nooit zelf verder: de leerkracht kiest het tempo. Juist pas na de tip: de uitleg en Volgende, want de leerling had hulp nodig. Een schermlezer hoort "Juist!".
- Bij een eerste fout blijft de vraag staan: de tip komt onder de vraag, en het vorige antwoord blijft liggen (`vorige`, als `start` van de component). De leerling antwoordt meteen opnieuw, zonder klik op Probeer opnieuw: een andere tegel, of de kaarten verleggen en opnieuw Controleer. Een gekozen tegel krijgt een ✗ en is niet meer te kiezen. Pas na de tweede poging toont de motor de uitleg. Het tweede antwoord gaat naar Schoolwijs met `hints: 1`.
- Een foute vraag komt terug na 3 andere vragen, hoogstens 2 keer. In de volgende sessie komt ze vooraan.
- Een nieuwe vaardigheid krijgt eerst een eigen blok. Kan de leerling ze apart, dan mengt de motor de vaardigheden, de zwakste eerst.
- Elke gekozen vaardigheid komt in een reeks ongeveer 2 keer aan bod (1 keer als er minder dan 2 vragen per vaardigheid zijn). Zijn er nog net genoeg vragen om dat te halen, dan krijgt de eerste vaardigheid in de leerlijn die er nog te weinig had de volgende vraag, ook als ze nog niet vrij was. Zo blijft de volgorde van de leerlijn, en komt ook een latere vaardigheid aan bod. Met 10 vragen en 5 vaardigheden krijgt elke vaardigheid zo 2 vragen.
- De motor bewaart per leerling het niveau van elke vaardigheid, met `sw.storage`.
- Op het startscherm staat de versie van de app klein in de hoek. Ze komt uit `sw.context.app.version`.
- In de lay-out `naast` krijgt het beeld op een breed scherm twee derde en het paneel een derde als de leerling op het beeld antwoordt. Zo staat het paneel tijdens de vraag niet bijna leeg. Toont het paneel een bediening (`ui.keuzes`, `ui.ordenen`, een invoerveld …), een voorbeeld of feedback, dan krijgen ze elk de helft. Geef een eigen bediening in het paneel de klasse `paneel-breed`. In `podium` wordt de zwevende kaart dan breder.
- Na het laatste antwoord reageert het beeld niet meer, tot de volgende vraag (bij de tip wel, voor de tweede kans). Een `<canvas>`, bv. 3D, blijft draaibaar. Een element met de klasse `sw-blijft-actief` blijft ook bruikbaar, bv. een knop om een geluid opnieuw af te spelen. Moet het hele beeld bruikbaar blijven, haal dan in `naAntwoord` de klasse weg: `stage.classList.remove('is-vergrendeld')`.
- De tip na een eerste fout is `.tip-kader`, onder de vraag. De feedback na het laatste antwoord is `.feedback.is-eind`.
- Voorlezen en `ui.luister` gebruiken een stem voor de taal (`nl-BE`, anders een andere `nl`-stem). Is er geen stem, of staat het geluid uit, dan toont de motor geen luidspreker en toont `ui.luister` de tekst.
- Controleer staat vlak onder de bediening, niet ver weg rechtsonder. Zolang het antwoord niet volledig is, staat er geen knop maar een status die zegt wat ontbreekt. Volgende staat in de feedback, vlak onder de tekst, en Ik snap het vlak onder het voorbeeld. De focus staat op die knop: Enter of spatie gaat verder. Met het toetsenbord gaat de focus bij een nieuwe vraag en bij de tweede kans naar de eerste bediening.
- De focusring is dun en in de accentkleur, en verschijnt enkel als de leerling het toetsenbord gebruikt.
- Op een gsm verdwijnt na het antwoord en bij de tweede kans de uitleg onder de vraag (`.vraag-sub`), zodat de feedback en de tip passen. Het startscherm is er compacter, zodat twee groepen keuzes en Start passen.
- De maten die bepalen of een scherm past, beslist de motor, ook in Schoolwijs: de titel van het startscherm, de ruimte in een kaart, de hoogte van knoppen en tegels, invoervelden, pillen en de regelafstand, en 1,5× op het digibord, ook met de leesvoorkeur groot. De speler laadt `theme.css`, dat ze anders zette dan de checker (die `theme.css` niet heeft): een startscherm paste dan in de checker, maar niet in Schoolwijs. De kleuren en de letters komen wel uit `theme.css`: daar zijn het Nunito en DM Sans, in de checker de letters van de computer. Laat dus wat marge.
- Eigen letters, zoals een OFL-font in `vendor/`, laadt de motor bij de start. Hij wacht er hoogstens 1,5 s op voor hij meet of alles past, en meet opnieuw als er later nog letters binnenkomen. Een eigen wachtlus op `document.fonts` in deel 3 is niet nodig.
- De leesvoorkeur groot maakt alles 1,25× groter, zoals `theme.css`; op het digibord 1,5×. Past een scherm dan niet, of wordt het beeld op een smal scherm (of in `gestapeld`) kleiner dan 28 % van de hoogte, dan maakt de motor de letters stap voor stap kleiner, tot de gewone grootte. Met de leesvoorkeur dyslexie (bredere letters en meer ruimte) doet hij hetzelfde, van de gewone grootte tot 0,9×. Op het digibord (1,5×, met elke leesvoorkeur) gaat het tot 1,35×. "Past niet" is: iets valt buiten het scherm of wordt afgeknipt, of een kaart, bak, vak of knop valt buiten zijn container of ligt over een andere, of de inhoud van de kaart op het startscherm komt tegen haar rand.

### Verkennen

Een leerkracht die de app probeert, krijgt in de balk van Schoolwijs de knop **Verkennen**. Daarmee kiest de leerkracht een vaardigheid, een niveau en een scherm, zonder een reeks te spelen. De motor regelt dat zelf:

- Bij de start, en bij elke nieuwe vraag of elk nieuw voorbeeld, biedt de motor met `sw.explore.offer` drie dimensies aan: `skill` (met de korte naam uit `skillLabel`), `niveau` (1 tot `niveaus`) en `toon` (`voorbeeld`, `vraag`, `tip`, `uitleg`, `juist`), telkens met in `value` wat de leerling nu ziet, en de knop "Andere vraag". Heeft de app geen `voorbeeld`, dan valt Voorbeeld weg; met één niveau valt Niveau weg.
- Bij het event `explore` springt de motor met `swVerken` naar de keuze, zonder herladen. Wijzigt alleen het scherm, dan blijft het dezelfde vraag; "Andere vraag" maakt een nieuwe.
- De keuze-instellingen uit `schoolwijs.json` (zoals stroom of voorlezen) toont Schoolwijs zelf. Kiest de leerkracht er een, dan start de app opnieuw met die instelling.

`swVerken({ skill, niveau, toon, nieuw, item })` springt naar die vaardigheid en dat niveau, en toont `vraag`, `voorbeeld`, `tip` (de tweede kans na een fout antwoord), `uitleg` (de feedback na twee fouten) of `juist` (het juiste antwoord, met de feedback). Met `nieuw: false` komt dezelfde vraag terug, met `item` een bepaalde vraag.

Tijdens het verkennen stuurt de motor niets naar Schoolwijs (geen antwoorden, voortgang, mijlpalen of einde), blijft het leerlingmodel hetzelfde en gaat hij niet zelf verder. Schoolwijs negeert na de eerste keuze ook zelf het leerbewijs. Volgende toont een nieuwe vraag van dezelfde vaardigheid. `swVerken(null)` zet de leerling terug waar hij was. Zonder Schoolwijs test je het met `?verken=1`, dat de functie op `window.__swVerken` zet. `data-sw-matrix` op `<html>` zegt wat er te kiezen valt: de vaardigheden met hun naam, het aantal niveaus, de niveaus met een voorbeeld, de lay-outs en de schermen.

Een extra dimensie voor alle apps, bijvoorbeeld een context, komt in de motor (`swBiedVerkennen` en `swVerken`): Schoolwijs toont elke dimensie die een app aanbiedt, tot zes. Pas de motor niet aan in één app.

## Controleren

Controleer de app met de checker van het sjabloon. Daarvoor heb je Node 22 of later en Google Chrome nodig:

```sh
node tools/check_app.mjs app
```

`check_app.mjs` doet het volgende:

- het haalt `check.mjs` op van Schoolwijs en voert daarmee dezelfde controles uit als de upload, ook die van de doelcodes. Met `SW_CHECK_MJS=<pad>` gebruikt het een `check.mjs` op je computer;
- het controleert de sleutels, de cover, de digibord-media query en of de app zonder Schoolwijs werkt;
- het opent de app op 1920 × 870, 1366 × 550, 1024 × 610, 768 × 870 en 390 × 670 pixels. Het meldt alles wat niet past, wat afgeknipt is en elke fout in de console. Het meldt ook een kaart, bak, vak of knop die buiten haar container valt of een andere bedekt, zoals kaarten die over de bakken schuiven. Delen van een svg-tekening mogen tegen of over elkaar liggen;
- het volgt de lay-out van elke vaardigheid. Bij `gestapeld` is het beeld minstens 28 % van de hoogte. Bij `podium` overlappen beeld en paneel niet;
- het meldt een groot leeg vlak in `#oefen`, waar niets te zien is: een wand van minstens een kwart van de breedte en de helft van de hoogte, zoals een lege wand boven de kaart in `podium`, of een rechthoek van minstens 40 % van `#oefen`. Te zien is tekst, een bediening, een afbeelding of canvas, een svg-tekening, en elk vlak met een achtergrond, rand of schaduw: de lege onderkant van een witte kaart telt dus niet, en buiten `podium` ook niets in een `#oefen` met een eigen achtergrond (een venster). De ruimte boven en onder een kaart in het midden telt niet, een lage band boven en onder inhoud in het midden ook niet, en de korte bevestiging na een juist antwoord ook niet;
- het doet dat voor elke vaardigheid, elk niveau, het voorbeeld, de vraag, het scherm na een juist antwoord, de feedback en de uitleg. Heeft de vraag een tip, dan is de feedback na een eerste fout de tweede kans: de vraag opnieuw, met de tip en het vorige antwoord. De meldingen noemen dat scherm "tweede kans";
- het beantwoordt de vraag bij feedback en uitleg zoals een leerling: de component toont het antwoord als `start`, en de test tikt op Controleer, of op de tegel. Zo test ook de omzetting naar tekst mee. Zonder `start` of Controleer gaat het antwoord rechtstreeks naar de motor;
- het speelt een hele reeks en controleert dat de app `evidence.complete` één keer oproept. Die reeks antwoordt rechtstreeks, zonder de bediening;
- het vergelijkt de vaardigheden die de app toont met die in het manifest. Een vaardigheid die niet in het manifest staat, is een fout: Schoolwijs weigert haar antwoorden. Een vaardigheid in het manifest die de app nooit toont, is een waarschuwing;
- het zet schermafdrukken in `.check/` en een nieuwe `schermafdruk.png` in de hoofdmap.

Heeft `schoolwijs.json` varianten (zie [Varianten](#varianten)), dan controleert `check_app.mjs` elke variant apart:

- het manifest van elke variant: de velden van de bundle, met de velden van de variant erover;
- de cover van elke variant;
- de sleutels in de code: samen met die van alle varianten;
- de test in Chrome, met `?variant=<id>` in de URL, en de vaardigheden die de variant toont. De schermafdrukken komen in `.check-<id>/`, en `schermafdruk.png` is die van de eerste variant. De test duurt per variant even lang.

Achter elk probleem staat de query om het na te spelen, zoals `[shot=feedback&skill=ordenen&niveau=3&item=o3-21-17-543-635-910]`. Maak er een schermafdruk mee (zie verder).

| Optie | Wat het doet |
| - | - |
| `--lees large` of `--lees dyslexia` | test met die leesvoorkeur |
| `--geluid-uit` | test zonder geluid |
| `--set <instelling>=<waarde>` | test met die instelling, bv. `--set stroom=b`. Herhaal de optie voor meer instellingen |
| `--layout <naam>` | test met die lay-out: `naast`, `gestapeld`, `podium` of `eigen` |
| `--items <bestand>` | test ook de items in het bestand, één `id` per regel, als vraag, juist, feedback en uitleg op de 5 formaten. Neem bv. de zwaarste items van elk niveau |
| `--alle` | toont alle problemen, niet enkel de eerste 12 |
| `--statisch` | slaat Chrome over |

Een onbekende optie, een map die niet bestaat of een map zonder `schoolwijs.json` geeft een fout, en de checker stopt (exitcode 2). Schrijf een optie en haar waarde als twee woorden: in zsh geeft `"--lees large"` uit een variabele één woord door.

Met `--lees`, `--geluid-uit`, `--set` of `--layout` komen de schermafdrukken in een eigen map, zoals `.check-large/`, en blijft `schermafdruk.png` zoals hij was.

Met de omgevingsvariabele `SW_QUERY` komt een parameter bij elke meting, bv. `SW_QUERY=seed=7` voor andere vragen.

De test gebruikt één Chrome en meet 4 schermen tegelijk. Kies een ander aantal met `SW_PARALLEL`, bv. `SW_PARALLEL=2`. Elk scherm wordt opnieuw geladen, met lege storage.

Een eigen schermafdruk maak je zo:

```sh
node tools/browser_check.mjs --foto app/index.html "shot=vraag&skill=ordenen&niveau=3" gsm vraag.png
```

| Parameter | Waarden |
| - | - |
| `shot` | `start`, `voorbeeld`, `vraag`, `juist` (na een juist antwoord: de korte bevestiging, of met `lezen` de feedback; in de testmodi gaat de motor niet zelf verder), `feedback` (na een eerste fout: de tweede kans, of zonder tip de feedback; `tweede` is hetzelfde), `uitleg` (de feedback na de tweede kans), `einde`, `autoplay` |
| `skill`, `niveau` | Een vaardigheid en een niveau |
| `item` | Het `id` van één vraag |
| `seed` | Een getal voor de toevalsgenerator. Zonder `seed` tonen de testmodi altijd dezelfde vragen (12345); met een ander getal andere, bv. `seed=7` |
| `set.<setting>` | Een instelling, zoals `set.voorlezen=true` |
| `lees`, `geluid` | Een voorkeur van de leerling: `lees=large` of `lees=dyslexia`, en `geluid=uit` |
| `layout` | `naast`, `gestapeld`, `podium` of `eigen` |
| `verken` | `verken=1` zet `swVerken` op `window.__swVerken`, om het verkennen te testen (zie [Verkennen](#verkennen)) |
| `klik` | Een CSS-selector. Het script klikt erop met de muis nadat het scherm klaar is, en wacht kort. Herhaal `klik` voor meer klikken, in volgorde. Schrijf `&` als `%26` |
| formaat | `digibord`, `chromebook`, `ipad-liggend`, `ipad-staand`, `gsm` of `BxH` |

Met `klik` maak je een schermafdruk na de eerste stap van een vraag:

```sh
node tools/browser_check.mjs --foto app/index.html "shot=vraag&skill=sorteren&niveau=2&klik=.kaart&klik=.bak" gsm stap.png
```

Veel schermafdrukken maak je in één keer met `--fotos`. Zet in een bestand per regel de query, het formaat en het bestand, gescheiden door een tab:

```sh
node tools/browser_check.mjs --fotos app/index.html fotos.txt
```

Het script schrijft het resultaat als JSON, met per schermafdruk de meting: `geknipt` (buiten het scherm of afgeknipt), `bedekt` (buiten de container of over een ander element) en `layoutFouten` (de regels van de lay-out).

Test ook zelf: slepen, tikken en het toetsenbord. De automatische test antwoordt zonder de bediening.

## Opladen in Schoolwijs

Pak de inhoud van `app/` in als zip, en laad die op bij "Mijn apps" in Schoolwijs.

Staat de app op GitHub, dan doet de workflow dat voor jou. Hij roept de gedeelde workflow van `schoolwijs/.github` op:

- Bij elke push controleert hij de app met `check.mjs` van Schoolwijs. De fouten staan bij de run in het tabblad Actions.
- Daarna test hij elk scherm in Chrome met `tools/check_app.mjs`. Een scherm dat niet past, maakt de run rood, maar de release blijft.
- Bij elke push naar `main` maakt hij een release `v<nummer>` met `<id>.zip`. `<id>` is de `id` bovenaan in `schoolwijs.json`, ook als de app varianten heeft. Is de repository publiek, dan downloadt iedereen die zip zonder aanmelden, ook via `https://github.com/<eigenaar>/<repository>/releases/latest/download/<id>.zip`.
- Is de repository een vertrouwde bron van Schoolwijs, dan staat elke release meteen live. Een beheerder voegt ze toe bij Beheer, "Vertrouwde bronnen". Een vertrouwde bron is publiek.

## Een nieuwe versie van het sjabloon

Haal de nieuwste versie op en zet de motor in je app:

```sh
git clone https://github.com/schoolwijs/template-app ../template-app
node tools/upgrade_motor.mjs ../template-app/app app
```

Het script vervangt deel 4 en het blok `SJABLOON-COMPONENTEN`. De rest van je app blijft zoals ze was, ook de lay-out: zonder `OEFENING.layout` is dat `naast`. Een kopie van het origineel staat in `.check/index.voor-upgrade.html`. Controleer de app daarna opnieuw.

## Het sjabloon zelf aanpassen

Het sjabloon is een hero template: de demo toont elke functie die een app kan gebruiken, en toont ze goed. Een nieuwe functie komt dus ook in de demo en in deze README. De regels staan in `AGENTS.md`.

Pas je de motor, de componenten of de tools aan, test dan de tools:

```sh
node --test 'tools/tests/*.test.mjs'
```

De tests werken op een kopie van `app/`. Zonder Chrome slaan ze de tests in de browser over. Bij elke push draait `sjabloon.yml` ze in Chrome.

Een wijziging die ook Schoolwijs of de gedeelde workflow raakt, zoals een veld in het manifest: lees eerst "Other repositories" in `AGENTS.md` van `schoolwijs/platform`. Daar staat waar elke regel staat en in welke volgorde de pull requests gaan.

## Licentie

Het sjabloon valt onder [CC BY-NC 4.0](LICENSE). three.js en interact.js hebben de MIT-licentie: zie `bibliotheken/LICENTIES.txt`.
