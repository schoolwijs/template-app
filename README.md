# Schoolwijs-sjabloon voor apps

Met dit sjabloon maak je een oefenapp voor [Schoolwijs](https://www.schoolwijs.be). De motor in het sjabloon regelt het adaptieve oefenen, de feedback, de herhaling en wat de app aan Schoolwijs meldt. Jij schrijft enkel de leerstof en de vragen.

![De demo van het sjabloon op een Chromebook](screenshot.png)

De regels voor een Schoolwijs-app staan in https://www.schoolwijs.be/llms.txt. Geef die tekst ook aan een AI-assistent die je helpt.

## Starten

- Op GitHub: klik op "Use this template". Of gebruik de GitHub CLI:

  ```sh
  gh repo create mijn-app --template schoolwijs/template-app --private --clone
  ```

  Maak je de repository in de org `schoolwijs`? Volg dan de naamgeving in het [org-profiel](https://github.com/schoolwijs/.github/blob/main/profile/README.md).

- Zonder GitHub: download https://github.com/schoolwijs/template-app/archive/refs/heads/main.zip.

Open daarna `app/index.html` in de browser. De demo werkt ook zonder Schoolwijs.

Wil je eerst een afgewerkte app zien? Kijk dan naar de Tafeltrainer in [`app-rekentrainer`](https://github.com/schoolwijs/app-rekentrainer), de uitgewerkte Hero App. Ze is op dit sjabloon gebouwd en toont hoe een volledige app met tests, README en release eruitziet.

## Wat erin zit

| Map of bestand | Inhoud |
| - | - |
| `app/` | De app. Deze map pak je in als zip voor Schoolwijs. |
| `libraries/` | three.js, interact.js en pdf-lib. Kopieer naar `app/vendor/` wat je app nodig heeft, en zet de licentie in `app/vendor/LICENTIES.txt`. |
| `tools/` | De controles en de upgrade van de motor, met hun tests in `tools/tests/` |
| `docs/glossary.md` | De Nederlandse woorden met hun namen in de code, ook die van het platform |
| `.github/workflows/schoolwijs.yml` | Controleert de app bij elke push, en maakt een release bij elke push naar main |
| `.github/workflows/template.yml` | Test de tools, enkel in `schoolwijs/template-app` |
| `AGENTS.md` | De regels voor AI-agents die aan het sjabloon zelf werken. Haal het weg in je app, of zet er de regels van je app in. |

## Wat je aanpast

`app/index.html` heeft vier delen:

1. De fallback voor de stijl van Schoolwijs. Niet aanpassen.
2. De lay-out, met het blok `TEMPLATE-COMPONENTS`. Zet je eigen CSS in blok 2b, met een eigen prefix voor je klassen, zoals `.bl-strook`. Daar geef je de app ook een eigen gezicht (zie [Lay-out en eigen gezicht](#lay-out-en-eigen-gezicht)). De demo heeft er een: laat het weg voor de stijl van Schoolwijs.
3. `EXERCISE`: de leerstof en de vragen. Dit blok vervang je.
4. De motor. Niet aanpassen. Is iets een verbetering voor elke app, stel het dan voor in deze repository.

Pas ook aan:

- het blok `sw-keys` in `index.html`: elke sleutel die je code gebruikt;
- `app/schoolwijs.json`: dezelfde sleutels, met `id`, `title`, `summary`, de leerjaren, de vakken en de doelcodes van de onderwijsdoelen (zie https://www.schoolwijs.be/doelen/llms.txt);
- `app/cover.svg`: de afbeelding op de kaart in de bibliotheek, 960 × 540, zonder tekst;
- de varianten, of haal ze weg (zie [Varianten](#varianten)).

Begin een eigen naam in deel 3 niet met `sw`. Gebruik ook geen `$`, `html`, `ui`, `state`, `ms`, `rnd`, `ctx` of `log` als naam: die zijn van de motor.

### `EXERCISE`

| Veld | Wat |
| - | - |
| `title`, `eyebrow`, `intro`, `startPicture()` | Het startscherm bij vrij oefenen. Houd `intro` kort: op een gsm moet de knop Start zichtbaar blijven. |
| `choices`, `defaults` | De keuzes op het startscherm: `[{ setting, label, multiple?, options: [{ value, label, picture? }] }]`. `setting` is een sleutel uit `settings`. `picture` is een kleine svg voor de naam, zoals in de demo. Doe dat zeker in een app voor het 1ste leerjaar: die leerling leest nog niet goed (zie [Het startscherm](#het-startscherm)). |
| `gradeDefaults` | Optioneel: per leerjaar de keuzes die dan aanstaan, zoals `{ 3: { skills: ['ordenen'] } }`. Gebruik dit als een onderdeel te moeilijk is voor een leerjaar van de app. De leerling kan het onderdeel nog aanzetten. Koos de leerkracht zelf iets, in een taak, een live sessie of bij het uitproberen, dan telt die keuze. Een gast krijgt `defaults`. |
| `skills`, `levels`, `skillLabel(s)` | De vaardigheden in de volgorde van de leerlijn, het aantal niveaus en de labels |
| `layout`, `questionOnTop` | Niet verplicht: de lay-out (zie [Lay-out en eigen gezicht](#lay-out-en-eigen-gezicht)), en de vraag boven het beeld op een smal scherm |
| `header` | Niet verplicht: `{ title, skill, progress }`. Met `false` verdwijnt een deel uit de kop. `progress` kan ook een functie zijn die een andere tekst geeft, zoals in de demo: "3 van 10" in de plaats van "3 / 10". Een schermlezer hoort dan "Vraag 3 van 10". De speler van Schoolwijs toont zelf een balk met de vragen die klaar zijn. Daar laat de motor `progress` weg, want een tweede teller loopt één vraag voor. Je ziet `progress` dus enkel bij een gast en zonder Schoolwijs. Het niveau staat niet in de kop. |
| `language` | Niet verplicht: de taal om voor te lezen (standaard `'nl-BE'`) |
| `example(skill, level, inst)` | `{ stage, html, after?, item? }` met een uitgewerkt voorbeeld, of `null`. Toont het voorbeeld een opgave die ook in de reeks kan komen? Geef dan haar `id` als `item`. De reeks slaat ze over, want de leerling zag het antwoord al. Toon ook hoe de bediening werkt. Geef voor een hoger niveau een ander voorbeeld, of `null` als dat niveau niets nieuws vraagt. |
| `makeItem(skill, level, rnd, inst)` | Een nieuwe vraag `{ id, skill, level, … }`. Gebruik `rnd()`, nooit `Math.random()`: zo geven de testmodi telkens dezelfde vragen. |
| `itemFromId(id)` | Dezelfde vraag uit haar `id`, voor de herhaling in een volgende sessie. Zet alles in het `id`, hoogstens 64 tekens. Vragen twee verschillende `id`'s hetzelfde, zoals dezelfde hoofdstad met andere foute keuzes? Geef de vraag dan ook een `key` die zegt wat ze vraagt. De reeks stelt ze dan maar één keer. In de demo hebben 3 en 7, en 7 en 3, dezelfde `key`. Doe hetzelfde als enkel de volgorde van de kaarten verschilt. `check_app.mjs` waarschuwt als die `key` ontbreekt. |
| `show(item, { stage, panel, ui, answer, hint, previous, … })` | Toont de vraag. Roep `answer(response)` op met tekst: het overzicht van de leerkracht toont die. De motor haalt er HTML-tags uit. Een `<` of `>` die geen tag is, zoals in `1 < 27 < 32`, blijft staan. `ui.sort`, `ui.connect` en `ui.fillIn` geven een object aan `done`: maak er tekst van, bv. `'a=even b=oneven'`. Een object of niets meldt de motor als fout. Bij de tweede kans geef je `previous` mee als `start` aan de component. |
| `assess(item, response)` | Zonder DOM: `{ correct \| score, errorType?, explanation, title?, hint?, read?, helped?, shown? }`. Geef bij een fout altijd uitleg, en liefst een tip die het antwoord niet verklapt. Met `read: true` toont de motor de uitleg ook na een juist antwoord, met Volgende; met `read: 'first'` enkel de eerste 2 keer per vaardigheid en niveau; met `read: false` nooit. `read` wint van `afterCorrect`. Vroeg de leerling hulp in de app, bv. met een knop "Toon de eerste stap"? Geef dan `helped: true`. Het antwoord telt als juist en geeft XP, maar telt niet mee voor het niveau en voor "Je beheerst". Toont de leerkracht op het digibord zelf het antwoord? Geef dan `shown: true`. Dan telt er geen antwoord mee, en de resultaatkaart toont geen score. |
| `masteredItems` | Niet verplicht: zoveel verschillende vragen moet de leerling juist hebben voor hij een vaardigheid beheerst, over alle reeksen samen. Een fout haalt de vraag er weer af. Gebruik dit in een app met één niveau: daar komen 3 juiste antwoorden op rij te vlug. De Tafeltrainer vraagt 8 van de 10 sommen van een tafel. |
| `masteredText(skill)` | Niet verplicht: de melding als de leerling een vaardigheid beheerst. Standaard is dat "Je beheerst …!" met `skillLabel`. Gebruik dit als die zin niet goed klinkt, zoals "Je kent de tafel van 4!". |
| `afterCorrect` | Niet verplicht: `'read'` toont na elk juist antwoord de uitleg, met Volgende; `'first'` doet dat de eerste 2 keer per vaardigheid en niveau, en gaat daarna zelf verder. Standaard toont de motor kort ✓ Juist! en gaat hij zelf verder (zie [Wat de motor doet](#wat-de-motor-doet)). Kies `'first'` als een leerling juist kan gokken (bv. bij twee keuzes) en de regel toch moet lezen, en `'read'` als de uitleg van een juist antwoord altijd iets nieuws leert. |
| `retry` | Niet verplicht: `{ max }`, hoe vaak een foute vraag terugkomt in de reeks (standaard 2). |
| `afterAnswer(item, response, verdict, { stage, panel, ui, correct, el, classroom, withHint })` | Niet verplicht: toon de oplossing in het beeld na het laatste antwoord. Met `ui` gebruik je daar ook de componenten, bv. `ui.speak`. |
| `spokenTexts()` | Niet verplicht: de vaste teksten die de app in een vreemde taal laat horen, per taal. `tools/make_speech.mjs` maakt er mp3's van (zie [Een vreemde taal laten horen](#een-vreemde-taal-laten-horen)). |
| `afterHint(item, response, verdict, { stage, panel, ui, classroom, hint, previous })` | Niet verplicht: na de eerste fout, op de tweede kans. De vraag staat er dan opnieuw, met de tip en het vorige antwoord. Duid bv. het foute stuk aan in het beeld. Het beeld blijft bruikbaar: vergrendel het niet. |
| `hintBefore(item)` | Niet verplicht: een tip die de leerling kan vragen vóór het antwoord. Zeg hoe je begint, en verklap het antwoord niet. Onder Controleer staat dan de knop Tip? met de uil (zie [Wat de motor doet](#wat-de-motor-doet)). De tip na een fout gaat over die fout, en komt uit `assess`. |
| `correctAnswer(item)`, `wrongAnswer(item)` | Voor de automatische test. Het foute antwoord is de fout die leerlingen het vaakst maken. |
| `milestones` | `[{ id, check(stats) }]`, 2 tot 5. Elke leerling kan de eerste halen. |
| `endText(stats)`, `chooseSkill(…)` | Niet verplicht: tekst op de resultaatkaart (zie [Het einde van een reeks](#het-einde-van-een-reeks)), en een eigen keuze van de volgende vaardigheid. Zeg in `endText` wat de leerling nu kan oefenen, en niet de score. `stats.answered` is het aantal antwoorden, dus 0 als de leerkracht elk antwoord toonde. |
| `print`, `marking({ … })` | Niet verplicht: vragen op papier, en een blad dat de app nakijkt (zie [Op papier](#op-papier)) |
| `variants` | Niet verplicht: per `id` van een variant in `schoolwijs.json` de velden van `EXERCISE` die de variant vervangt (zie [Varianten](#varianten)) |

### Het startscherm

- Bij een keuze met `multiple` staan bij het begin vaak meer onderdelen aan. De eerste tik kiest dan enkel dat onderdeel: een leerling tikt op wat hij wil oefenen. Een volgende tik zet een onderdeel aan of uit, en het laatste blijft aan. Een ✓ toont wat aan staat. "Alles" zet alles weer aan.
- Met de instelling `voorlezen` staat er een luidspreker bij de tekst en bij elke keuze. Heeft de leerling zelf de voorkeur voor voorlezen, dan leest één luidspreker de tekst en de keuzes voor.
- In een taak en op het digibord is er geen startscherm: de reeks begint meteen.

### Het einde van een reeks

Na de laatste vraag toont Schoolwijs de resultaatkaart. De motor maakt geen eigen eindscherm, maar geeft aan `sw.complete()` wat op de kaart komt:

- de score. Op het digibord is er geen score;
- de tekst van `endText`. De kaart toont gewone tekst: een `<p>` wordt een alinea en een `<ul>` een opsomming. Schuine tekst (`<i>`, `<em>`) en woorden in een andere taal (`lang`) komen tussen ‘ ’. Een tekening valt weg, dus zeg in woorden wat de leerling moet weten;
- het niveau van elke vaardigheid, met bolletjes en een ster;
- de kleur `--app-accent`, voor de lijn en de bolletjes op de kaart.

Kiest de leerling "Verder spelen", dan sluit de kaart en begint meteen een nieuwe reeks, met dezelfde keuze en de niveaus van daarnet. Je app start dan niet opnieuw. Schoolwijs meldt dat met `sw.on('continue', …)`, en de motor luistert daarnaar. Onder de kaart staat ook een knop "Nog een reeks", voor een speler die dat niet meldt. Telt je app zelf iets per reeks, zoals de soorten fouten voor `endText`? Zet dat in `endText` weer op nul: de motor roept die functie één keer op per reeks. In een taak komt er geen nieuwe reeks, want een leerling maakt een taak één keer.

Soms komt er geen kaart. De motor toont de score, de tekst en de niveaus dan zelf:

- in een live sessie, want de klas gaat samen verder;
- zonder Schoolwijs, zoals in de testmodi;
- als Schoolwijs de reeks niet kon bewaren. Er staat dan ook een knop "Klaar", die de app sluit.

De motor kiest de titel eerlijk naar de score: lof pas vanaf 8 op 10. Bij 0 juist staat er "Dit lukte nog niet".

### Varianten

De demo is één bundle met twee varianten: getallen tot 100 en getallen tot 1000. Elke variant is een eigen app in de bibliotheek van Schoolwijs, met een eigen kaart, eigen vaardigheden en eigen resultaten. Lees in "Eén bundle, meer apps" in [llms.txt](https://www.schoolwijs.be/llms.txt) wanneer je varianten kiest.

In `schoolwijs.json` staat elke variant in `variants`, met een eigen `id`. De demo toont de velden die een variant vervangt:

- `title`, `summary` en `grades`: een eigen titel, samenvatting en leerjaar;
- `skills`, `milestones` en `settings`: eigen vaardigheden, en daarom ook eigen mijlpalen en keuzes;
- `cover`: getallen tot 1000 heeft `cover-1000.svg`. Getallen tot 100 neemt `cover.svg` van de bundle.

`subjects`, `errorTypes` en de andere velden bovenaan gelden voor elke variant.

In `index.html` staat in `EXERCISE.variants` per `id` wat de variant in de app vervangt. In de demo zijn dat `title`, `intro`, `startPicture`, `choices`, `defaults` en `skills`. Een eigen veld kan ook: de demo zet het grootste getal per niveau in `range`.

- De motor kiest de variant die Schoolwijs geeft. Zonder Schoolwijs kiest `?variant=<id>` in de URL de variant. Zonder variant speelt de eerste.
- Een `id` die niet in `EXERCISE.variants` staat, meldt de motor als fout.
- Geef een variant in `EXERCISE.variants` dezelfde vaardigheden als in `schoolwijs.json`. Schoolwijs weigert een antwoord bij een andere vaardigheid. `check_app.mjs` meldt het verschil.
- Zet in `sw-keys` de sleutels van alle varianten samen.

Heeft je app geen varianten?

- Zet in `schoolwijs.json` de velden van één variant bovenaan, en haal `variants` weg.
- Haal `variants` en de functie `variant` weg uit `index.html`. Dan gelden de velden van `EXERCISE` zelf.
- Haal `cover-1000.svg` weg.

### Stroom en finaliteit uit de klas

In het secundair hangt de leerstof soms af van de stroom (A of B, in het 1ste en 2de jaar) of van de finaliteit (in het 3de tot 6de jaar). Schoolwijs kent die van de klas, in `sw.context.class`. Vraag ze dus niet aan de leerling. Zie `llms.txt` bij `sw.context`.

Geef de app de instelling `stroom`, `finaliteit` of allebei, met de optie `klas` als eerste optie en als standaardwaarde:

```json
"settings": {
  "stroom": {
    "type": "choice",
    "label": "Stroom",
    "options": [
      { "value": "klas", "label": "Zoals de klas" },
      { "value": "a", "label": "A-stroom" },
      { "value": "b", "label": "B-stroom" }
    ],
    "default": "klas"
  },
  "finaliteit": {
    "type": "choice",
    "label": "Finaliteit",
    "options": [
      { "value": "klas", "label": "Zoals de klas" },
      { "value": "doorstroom", "label": "Doorstroom" },
      { "value": "dubbel", "label": "Dubbele finaliteit" },
      { "value": "arbeidsmarkt", "label": "Arbeidsmarkt" }
    ],
    "default": "klas"
  }
}
```

`check.mjs` van Schoolwijs aanvaardt `klas` als standaardwaarde. Zo kiest de leerkracht in de opdracht de klas of een eigen waarde, en blijft een eigen keuze altijd een eigen keuze, ook als ze gelijk is aan de waarde van de klas.

De motor zet `klas` om in de waarde van de klas:

| Instelling | Waarden | Waarde van de klas |
| - | - | - |
| `stroom` | `a`, `b` | `sw.context.class.stream` (`"A"` of `"B"`), in kleine letters |
| `finaliteit` | `doorstroom`, `dubbel`, `arbeidsmarkt` | `sw.context.class.finality` |

Zo gebruik je ze:

- Zet de instelling in `sw-keys`. Zet in `EXERCISE.defaults` een echte waarde, zoals `stroom: 'a'` en `finaliteit: 'doorstroom'`. Dat is de waarde als de klas er geen heeft: een gast, `standalone`, een gemengde groep of een leerjaar zonder stroom of finaliteit (`null`). Een `klas` in `EXERCISE.defaults` meldt de motor als fout.
- De app krijgt de omgezette waarde en ziet `klas` nooit. Lees ze in deel 3: `makeItem(skill, level, rnd, inst)` krijgt `inst.stroom` en `inst.finaliteit`, en `show` en `assess` krijgen ze in `settings`. Code zoals `settings.finaliteit === 'dubbel'` blijft dus werken.
- Elke andere waarde is wat de leerkracht koos. De motor laat ze zoals ze is.
- Heeft de app een keuze op het startscherm (`choices`), dan staat de waarde van de klas er al aan.
- Test met `instelling.stroom=b` in de URL of met `--set stroom=b` van de checker. Dat wint van de klas. Met `instelling.stroom=klas` test je de omzetting.

### Componenten (`ui.`)

Elke component werkt met de muis, met een vinger en met het toetsenbord. Een component met een knop Controleer toont die knop pas als het antwoord volledig is. Tot dan staat op die plaats een status die zegt wat nog ontbreekt, zoals "Nog 2 kaarten te leggen". De rij houdt de hoogte van de knop, zodat niets verspringt. `buttonIn` is de plaats van Controleer: standaard vlak onder de component, met `buttonIn: panel` in het paneel. `start` toont een eerder antwoord: geef bij de tweede kans `previous` mee.

| Component | Gebruik |
| - | - |
| `question(el, text, sub?, { language }?)` | De vraag. Met voorlezen aan staat er een luidspreker voor. |
| `task(stage, text)` | Een korte opdracht op het beeld: wat de leerling doet |
| `choices(el, options, choose, { start }?)` | Meerkeuze, ook met de toetsen 1 tot 9. Met `start` (geef `previous` mee bij de tweede kans) krijgt de vorige keuze een ✗ en is ze niet meer te kiezen. |
| `input(el, { label, inputmode, placeholder }, choose)` | Een open antwoord |
| `tap(el, { pieces, done, min, count, unit, multiple, buttonIn, start })` | Stukken aantikken. Controleer verschijnt vanaf `min` stukken. Zonder `min` is dat `count` (hoeveel er te vinden zijn), en zonder `count` is het 1. De status telt neutraal en verklapt geen antwoord: "2 aangetikt", of met `count` "1 van 2 aangetikt". Met `unit: 'woorden'` komt het woord erbij: "1 van 2 woorden aangetikt". Onder `min` zegt de status "Nog 1 aan te tikken". |
| `connect(el, { left, right, done, buttonIn, start })` | Verbinden met een lijn, of eerst links en dan rechts tikken. Na de eerste tik lichten de items van de andere kolom op, en de status zegt wat de leerling nu doet: "Tik nu rechts iets aan." Een tik op een item met een lijn haalt die lijn weg: het item is dan niet gekozen. Staan er links en rechts evenveel items, dan zijn de rijen even hoog. Een element is `{ id, html, label? }`: `label` is wat een schermlezer zegt, bv. bij een tekening. Geeft `{ pairs, mark }`. |
| `sort(el, { cards, bins, done, onChange, buttonIn, start, answers, rows, fit })` | Kaarten in bakken sorteren. Geef in `answers` het juiste antwoord en een typisch fout antwoord mee, dan groeien de bakken niet (zie [Het beeld blijft staan](#het-beeld-blijft-staan)). `onChange(placement)` krijgt na elke zet de stand `{ cardId: binId }`, bv. om het beeld mee te laten bewegen; `placement()` geeft ze ook. Een kaart `{ id, html, fixed: true }` schuift niet: ze blijft waar `start` ze legt, of in de lade, bv. als voorbeeld, en telt niet mee als nog te sorteren. Tikt de leerling een kaart aan, dan lichten de bakken op en zegt de status "Tik nu een bak aan." Met `rows: true` staan de bakken op een gsm onder elkaar, de naam links en de kaarten rechts: dat werkt beter dan drie smalle kolommen. Past het geheel niet, dan wordt het kleiner, zoals met `fitIn`, maar de letters niet kleiner dan 0,85 rem. Met `fit: false` zet je dat uit. `sort` geeft ook `fit()`, zoals `fitIn`: roep het op als je de inhoud verandert, zodat het geheel opnieuw past. |
| `order(el, cards, done, { start, buttonIn })` | Een volgorde leggen. Tikt de leerling een kaart aan, dan lichten de vakken op en zegt de status "Tik nu een vak aan." Geeft het element, met `mark(isCorrect)` (zie [Het antwoord nakijken met `mark`](#het-antwoord-nakijken-met-mark)). |
| `fillIn(el, { template, cards, slotLabels, slotWord, done, cssClass, buttonIn, start, answers })` | Kaarten in de open vakken van een formule of zin slepen of tikken. Met `answers` groeien de vakken niet, zoals bij `sort`. Tikt de leerling een kaart aan, dan lichten de vakken op en zegt de status "Tik nu een vak aan." `slotLabels` (`{ vak: 'tekst' }`) zijn de namen voor een schermlezer en staan klein in een leeg vak: houd ze kort, want een lange naam wordt afgekapt. `slotWord` is het woord in de status "Nog 2 vakken leeg": `['gat', 'gaten']`, of één woord voor allebei. `template` is HTML met `{naam}` voor elk vak, bv. `'y = {a} · x + {b}'`. Een kaart is `{ id, html, label?, repeatable?, cssClass? }`; met `repeatable` blijft ze liggen en sleept de leerling een kopie (bv. een + of −). `cssClass` geeft elke kaart een eigen klasse (bv. `'bl-woord'`), ook een kopie. `done` krijgt `{ vak: cardId }`. |
| `slider(el, { min, max, step, value, zeroInMiddle, label, unit, done, buttonIn, start })` | Een schuifregelaar met een grote knop en de pijltjestoetsen. `done` krijgt een getal; `mark(isCorrect, correct)` toont daarna ook de juiste plaats. |
| `stepper(el, { value, min, max, step, label, unit, typing, done, buttonIn, start })` | Een getal kiezen met − en +, of typen (met `typing: true`, ook met een komma) |
| `fitIn(el, { minLetter })` | Laat `el` passen in het beeld: past het niet, dan maakt de motor eerst de witruimte in `el` kleiner (`gap` en `padding`, tot 30 %), en pas dan `el` zelf. Hij past opnieuw als het scherm draait, als de letters groter of kleiner worden, als de feedback eronder komt en als de inhoud van `el` verandert. Dat gebeurt in een eigen frame, zodat de browser geen "ResizeObserver loop"-fout meldt. Wat te groot blijft, begint bovenaan en links van het beeld en wordt niet aan twee kanten afgeknipt (`justify-content: safe center`). Tekst wordt nooit kleiner dan `minLetter` rem (standaard 0,85); enkel zichtbare tekst telt. Met `letters: '.card, .bin-title'` tellen enkel die elementen voor die ondergrens. |
| `drag(container, { source, target, place, onChoose })` | Een eigen sleepoefening, met interact.js. Na een tik op een element krijgen de doelen waar het heen kan de klasse `is-target` (een rand, achtergrond en schaduw: geen andere grootte), en `onChoose(element)` meldt het gekozen element, of `null`. Geeft `{ clear() }`. |
| `checkButton(el, text?)` | Een knop Controleer met status voor een eigen interactie: `const { button, status } = ui.checkButton(panel)`. Met `button.disabled = true` is de knop weg en staat de status op zijn plaats: zeg daar wat ontbreekt. Is het antwoord volledig, zet dan `button.disabled = false` en `status('')`. Schrijf geen "Klaar? Controleer.": de knop zegt genoeg. |
| `scene3d(el, { background, rotate })` | Een 3D-scène met three.js. Zonder WebGL geeft ze `null`: toon dan een tekening in SVG. |
| `listen(el, text, { language, label })`, `speak(text, language)` | Een luisteroefening, of een tekst laten horen. De motor speelt de mp3 van de app, en anders de stem van de browser. `speak` geeft `false` als dat niet kan. |
| `canSpeak(language?, text?)` | `true` als het geluid niet uit staat, en de app mp3's heeft of de browser een stem heeft voor die taal (standaard `EXERCISE.language`). Met `text` vraag je het voor die ene tekst. Toon een eigen luidspreker enkel dan. |

#### Het antwoord nakijken met `mark`

Roep `mark(isCorrect)` van de component op in `afterAnswer`, om te tonen wat juist en fout was. `sort` krijgt `isCorrect(cardId, binId)`, `connect` `isCorrect(leftId, rightId)`, `tap` `isCorrect(pieceId)`, `fillIn` `isCorrect(slot, cardId)` en `order` `isCorrect(slotIndex, cardText)`. Bij `order` is `slotIndex` het nummer van het vak, vanaf 0, en `cardText` de tekst van de kaart in dat vak. Een leeg vak telt niet mee.

Een kleur alleen volstaat niet voor wie kleuren slecht ziet. Elke gemarkeerde kaart, elk stuk, item of vak (bij `order` het vak) krijgt daarom ook:

- een ✓ of ✗ in een rondje op de hoek;
- een streeprand bij een fout antwoord, even dik als de gewone rand;
- het resultaat in de naam voor een schermlezer: "7, juist" of "7, fout".

Bij `tap` krijgt een stuk dat de leerling miste een holle ✓, een streeprand en de naam "3, gemist". Bij `connect` staat het rondje op beide items van een lijn. De klassen zijn `mark-good`, `mark-wrong` en `mark-missed`. Het rondje is een pseudo-element met `position: absolute`: de kaart, het stuk, het item of het vak verandert niet van grootte, en het beeld blijft staan. De demo doet dit in `afterAnswer`, bij `ordenen`, `koppelen`, `sorteren` en `aantikken`.

`connect`, `sort`, `tap`, `order`, `fillIn`, `slider` en `stepper` hebben ook `readOnly: true`: dan tonen ze `start`, zonder Controleren, en reageren ze niet. Gebruik dat in een uitgewerkt voorbeeld, in `example(…).after`.

De demo in `app/` gebruikt de meeste componenten, elk in een eigen vaardigheid. Kijk daar eerst.

## Lay-out en eigen gezicht

Elke app kiest een eigen vorm en een eigen stijl. Dit blijft voor elke app hetzelfde, want het zijn regels van Schoolwijs:

- alles past zonder scrollen op 1920 × 870, 1366 × 550, 1024 × 610, 768 × 870 en 390 × 670, ook met de leesvoorkeur groot;
- de vraag, het antwoord, de feedback en de knop Volgende zijn samen zichtbaar;
- het beeld blijft tijdens één vraag op dezelfde plaats, even groot, en de letters blijven even groot: van de vraag tot de feedback (zie [Het beeld blijft staan](#het-beeld-blijft-staan));
- maten staan in `rem`, en op het digibord is alles 1,5× groter;
- de knoppen staan vlak bij het werk: Controleer onder de bediening (zolang het antwoord niet volledig is, staat daar de status), Volgende in de feedback, onder de tekst, en Ik snap het onder het voorbeeld. Enter en spatie gaan verder: de focus staat op de knop.

### De lay-out

Kies met `EXERCISE.layout`. Een functie `(skill, item) => …` kiest per vaardigheid, zoals in de demo, maar wissel enkel als een vaardigheid echt een andere vorm vraagt.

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
| `'naast'` | Beeld links, paneel rechts. Smal: het beeld boven, het paneel eronder. Met `questionOnTop: true` staat de vraag op een smal scherm boven het beeld. | Een tekening met een vraag |
| `'gestapeld'` | De vraag over de hele breedte bovenaan, het beeld breed in het midden, en het antwoord, de feedback en de knop onderaan naast elkaar. Smal: alles onder elkaar, de vraag boven het beeld. | Een tijdlijn, een getallenas, een kaart, een brede tabel |
| `'podium'` | Het beeld is een scène over het hele vlak, zonder kaartrand. Het paneel is een zwevende kaart rechts, in het midden van de hoogte, naast de inhoud van het beeld (smal: onderaan). De inhoud van het beeld blijft naast of boven de kaart. Laat die inhoud de scène vullen: grote tegels, ruime rijen. Kleine inhoud midden in een grote scène laat lege wanden, en die meldt de checker. | Een lab, een spel, een proef |
| `'eigen'` | Enkel de basis van deel 2 (twee kolommen): de rest zet je zelf in blok 2b. De motor heeft enkel `#stage` en `#panel` nodig. | Een spelbord met meer panelen |

De motor zet `data-layout` op `main.app` en `#practice`. Zo kan je CSS in blok 2b per lay-out iets anders doen, bv. `#practice[data-layout='podium'] .bl-boot { … }`. In `gestapeld` krijgt het paneel `display: contents`: zijn kinderen komen in het rooster van `#practice`. `.question` en `.question-sub` komen boven. `.hint-box` (de tip) en `.feedback-slot` (de feedback met Volgende) komen rechts onderaan, in dezelfde cel: ze delen één ruimte (zie [Het beeld blijft staan](#het-beeld-blijft-staan)). Onder 800 px staat de tip bovenaan, onder de vraag. `.example` onderaan met Ik snap het eronder, en al de rest links onderaan, onder elkaar: de bediening, met Controleer eronder.

De motor zet ook `data-phase` op `#practice` en `main.app`. Zo toon je per fase iets anders, zonder `:has()`:

| `data-phase` | Wanneer |
| - | - |
| `voorbeeld` | Het uitgewerkte voorbeeld |
| `vraag` | De vraag |
| `juist` | Juist bij de eerste poging: de korte bevestiging, voor de motor zelf verdergaat |
| `tip` | De tweede kans: de vraag opnieuw, met de tip en het vorige antwoord |
| `feedback` | De feedback na het laatste antwoord |
| `start`, `einde` | Het startscherm en het eindscherm (enkel op `main.app`) |

```css
#practice[data-phase='feedback'] .bl-hulplijn { visibility: hidden; }
```

Gebruik `visibility: hidden` en niet `display: none` voor wat na het antwoord niet meer nodig is en op het beeld staat: een element dat verdwijnt, verschuift de rest van het beeld.

Test een andere lay-out zonder de code aan te passen met `indeling=` in de adresbalk, bv. `index.html?indeling=gestapeld`.

### Het beeld blijft staan

Het beeld (`#stage`) blijft tijdens één vraag op dezelfde plaats en even groot: in de vraag, in de korte bevestiging na een juist antwoord (`juist`), in de tweede kans (`tip`) en in de feedback. Ook de letters blijven even groot. Daarvoor beslist de motor drie dingen één keer, als de vraag verschijnt:

1. **De verdeling tussen beeld en paneel.** De motor zet `data-panel` op `#practice`: `wide` als het paneel een bediening heeft (`ui.choices`, `ui.order`, een invoerveld …) of een element met de klasse `panel-wide`, anders `narrow`. De tip en de feedback veranderen die verdeling niet. In `naast` krijgt het beeld bij `narrow` twee derde en bij `wide` de helft. In `podium` is de kaart bij `wide` breder. In `gestapeld` krijgt de feedback bij `narrow` de volle breedte. Het voorbeeld heeft een eigen verdeling (`wide`).
2. **De ruimte voor wat na het antwoord komt.** De motor roept `assess(item, wrongAnswer(item))` op, en bij een juist antwoord met uitleg ook `assess(item, correctAnswer(item))`. Daarmee zet hij onzichtbare kopieën in het paneel: een tipvak (`.hint-box.is-reserve`, als de opgave een tip heeft) en een `.feedback-slot` met de feedback (`.feedback-reserve`). De echte feedback komt in het `.feedback-slot`, over de kopieën. Controleer en de feedback delen de ruimte: na het antwoord is Controleer niet meer nodig, en de feedback neemt zijn plaats.
3. **De grootte van de letters.** De motor meet het scherm met die onzichtbare kopieën erin. De grootte past dus bij de zwaarste toestand van de vraag. Na het antwoord blijft die grootte. Ze wordt hoogstens nog kleiner, als de echte feedback zwaarder is dan de kopie.

**Een tekening op een smal scherm.** Onder 800 px staat het beeld boven het paneel, en neemt de vrijgehouden ruimte hoogte weg van de tekening. Is het beeld daardoor klein (minder dan 45 % van de hoogte), en wordt de tekening zonder die ruimte duidelijk groter? Dan krijgt ze die plaats tot de leerling antwoordt (`data-reserve="off"`). Daarna is ze zo groot als met de vrijgehouden ruimte.

**De tip en de feedback delen één ruimte.** Vanaf 800 px breed staan de tip en de feedback nooit samen op het scherm. Daarom reserveert de motor voor beide één ruimte, zo hoog als de zwaarste van de twee. Onder 800 px verandert er niets: de tip staat dan onder de vraag, en de reservering telt beide op. Een eigen CSS-regel die `.hint-box.is-reserve` verbergt, is niet meer nodig.

- `naast` en `podium`: de echte tip staat onder de vraag, in de tweede kans. De onzichtbare kopie van de tip zit in het `.feedback-slot`, in dezelfde cel als de kopie van de feedback. In de tweede kans neemt de tip de plaats van het slot in, en Controleer blijft staan. De bediening in het paneel schuift dan een stukje naar beneden. Het beeld blijft staan. Na het antwoord verdwijnt de tip, en de feedback komt in het slot.
- `gestapeld`: de tip staat onderaan, in de kolom met de uitleg. Daar komt later de feedback. De rij met de tip bovenaan vervalt, dus het beeld is hoger. Heeft het paneel geen bediening (`data-panel="narrow"`), dan staat de tip rechts naast Controleer en niet erover.
- `eigen`: de motor deelt niets. Zorg zelf dat het beeld blijft staan.

**Van vraag tot vraag.** In `gestapeld` hangt de hoogte van het beeld af van de vraag en van haar uitleg. Eén regel uitleg meer maakt het beeld lager. Heeft een vraag meer plaats nodig, dan houdt het beeld die kleinere plaats ook bij de volgende vragen. Zo springt het niet bij elke vraag. De motor doet dat vanaf 800 px. Hij doet het niet als het beeld boven of onder meer dan 3,2 rem zou verliezen, of als de inhoud er niet in past. Hou de uitleg van al je vaardigheden dus ongeveer even lang.

Wat na het antwoord verdwijnt (de opdracht op het beeld, Controleer, de tip en een lege lade), blijft op zijn plaats en is enkel onzichtbaar (`visibility: hidden`).

Past de vraag niet met die reservering, ook niet met de kleinste letters die de leesvoorkeur toestaat, dan geeft de motor ze voor die vraag op (`data-reserve="off"` op `#practice`). Vanaf 800 px probeert hij dan vooraf de tip en de feedback uit. Hij kiest de grootste letters waarmee de vraag, de tip en de feedback elk apart passen. Zo blijven het beeld en de letters toch even groot. Enkel als de feedback ook met de kleinste letters niet past, is er nog een probleem: de checker meldt dat. Op een smal scherm kiest de motor de letters voor de vraag alleen. Het beeld verandert daar wel als de feedback komt, en de checker meldt dat als waarschuwing.

Wat dit voor je app betekent:

- `assess` en `wrongAnswer` moeten voor elke opgave kloppen, geen DOM aanraken en geen fout geven. De motor roept ze op als de vraag verschijnt.
- Een bediening mag niet groter of kleiner worden als de leerling antwoordt. Een vak in `ui.order` heeft de grootte van de langste kaart, en de lade blijft even hoog als wanneer alle kaarten erin liggen. Doe dat ook met eigen vakken en laden.
- Geef `ui.sort` en `ui.fillIn` in `answers` het juiste antwoord en een typisch fout antwoord, in de vorm van `start`: `answers: [item.correct, this.wrongAnswer(item)].map(pairs)`. De motor meet vooraf hoeveel plaats hun kaarten nodig hebben. De bakken, de vakken en de lade houden dan hun maat, van de vraag tot de feedback. Staat de component in een eigen `ui.fitIn`, dan telt die plaats daar mee. Op een smal scherm waar de feedback niet past, vervalt die plaats ook. Op een breder scherm vervalt ze pas als de vraag of de feedback er niet mee past (`data-room="off"`). De demo doet dit bij `sorteren`.
- CSS in blok 2b met `:has(.feedback)` werkt niet meer zoals vroeger: de motor zet het `.feedback-slot` al vanaf de vraag in het paneel. Gebruik `#practice[data-phase='feedback']`. Een regel op `.panel > .feedback` wordt `.panel > .feedback-slot`.
- `data-panel` vervangt de regels `:has(.choices-grid, …)` voor de verdeling. Geef een eigen bediening in het paneel de klasse `panel-wide`.

### Het eigen gezicht

Zet deze variabelen op `:root` in blok 2b. Wat je weglaat, blijft de stijl van Schoolwijs. Ze winnen ook van `theme.css` in Schoolwijs.

| Variabele | Waarvoor |
| - | - |
| `--app-background` | De pagina. Mag een verloop zijn. |
| `--app-scene` | Het beeld in de lay-out `podium`. Mag een verloop of een afbeelding zijn. |
| `--app-window`, `--app-window-space` | De achtergrond van het hele oefenvlak in de lay-out `gestapeld`, ook onder de onderste rij (standaard geen), en de ruimte erbinnen, bv. `.6rem .8rem` |
| `--app-card`, `--app-border`, `--app-corner`, `--app-shadow` | Kaarten, tegels, vakken en bakken |
| `--app-accent`, `--app-accent-ink` | Knoppen, wat gekozen is, de focusring; en de tekst op het accent |
| `--app-ink`, `--app-muted` | De tekst, en de uitleg onder de vraag |
| `--app-soft` | Een zachte achtergrond: pillen, een gekozen tegel |
| `--app-chosen`, `--app-chosen-soft` | Wat de leerling koos: de ring om een gekozen kaart, stuk of item, en de rand en de achtergrond van een aangetikt stuk (`ui.tap`). Na een tik op een kaart krijgen de plekken waar ze naartoe kan ook die rand. Standaard het goud van Schoolwijs. |
| `--app-font-header`, `--app-font` | De letters van titels, knoppen en tegels, en van de tekst. Met de leesvoorkeur dyslexie wint Verdana. |

```css
:root {
  --app-background: linear-gradient(170deg, #f1efff, #fbf6ee);
  --app-accent: #4836b0;
  --app-ink: #221d44;
  --app-corner: 1.25rem;
}
```

- Tekst staat op kaarten en tegels: houd `--app-card` licht en `--app-ink` donker. Een donkere `--app-scene` kan wel. Houd `--app-background` licht: de kop staat erop, en in `gestapeld` ook de vraag.
- Controleer het contrast: minstens 4,5 : 1 voor tekst, ook wit op `--app-accent`.
- Juist blijft groen en fout rood-oranje. Die kleuren pas je niet aan.

## Wat de motor doet

- Na 3 juiste antwoorden op rij gaat het niveau van een vaardigheid omhoog, na 2 fouten op rij omlaag. Na 3 juiste antwoorden op het hoogste niveau beheerst de leerling de vaardigheid, of met `masteredItems` pas na zoveel verschillende vragen.
- Tijdens de reeks ziet de leerling het niveau niet. Elke vaardigheid heeft een eigen niveau, dus het zou op en neer springen. De resultaatkaart toont het met bolletjes (op niveau 2 van 3 zijn er twee vol), met een ★ als de leerling de vaardigheid beheerst.
- Bij een nieuwe vaardigheid toont de motor eerst het uitgewerkte voorbeeld. Op een hoger niveau toont hij het voorbeeld van dat niveau enkel na een fout op dat niveau. Het komt net voor een vraag van die vaardigheid en dat niveau, en elk voorbeeld komt één keer.
- Juist bij de eerste poging: de motor toont kort ✓ Juist!, en gaat na 1 s zelf naar de volgende vraag. Beheerst de leerling de vaardigheid nu, dan staat dat erbij, en wacht de motor 2,2 s. Een klik, tik of toets gaat meteen verder, en komt niet bij de volgende vraag terecht. De uitleg van een juist antwoord toont hij dan niet, tenzij de app dat vraagt (`afterCorrect`, `verdict.read`): altijd (`'read'`), of de eerste 2 keer per vaardigheid en niveau (`'first'`). Die keren telt de motor in het leerlingmodel, zodat het ook in een volgende sessie geldt; in preview telt hij niet, dus daar ziet de leerkracht de uitleg telkens. In de klas gaat hij nooit zelf verder: de leerkracht kiest het tempo. Juist pas na de tip: de uitleg en Volgende, want de leerling had hulp nodig. Een schermlezer hoort "Juist!".
- Bij een eerste fout blijft de vraag staan: de tip komt onder de vraag, en het vorige antwoord blijft liggen (`previous`, als `start` van de component). De leerling antwoordt meteen opnieuw, zonder klik op Probeer opnieuw: een andere tegel, of de kaarten verleggen en opnieuw Controleer. Een gekozen tegel krijgt een ✗ en is niet meer te kiezen. Pas na de tweede poging toont de motor de uitleg. Het tweede antwoord gaat naar Schoolwijs met `hints: 1`.
- Heeft een vraag een tip vóór het antwoord (`hintBefore`), dan opent de leerling die met de knop Tip?. De tip neemt de ruimte die de motor vrijhoudt voor de feedback, dus niets verspringt. Met voorlezen aan staat er een luidspreker bij. Het antwoord gaat dan ook naar Schoolwijs met `hints: 1`, en telt niet mee voor het niveau en voor "Je beheerst". Bij de tweede kans staat er enkel de tip over de fout. Zonder Schoolwijs is er geen knop: de tip staat er meteen.
- Een reeks heeft precies `aantal` vragen. Een foute vraag komt terug na 3 andere vragen, hoogstens 2 keer, in de plaats van een nieuwe vraag. Is de reeks al gedaan? Dan komt ze vooraan in de volgende reeks met die vaardigheid. Boven de vraag staat dan "Deze vraag krijg je nog eens". Met `retry` kies je een ander aantal keren.
- Een vraag komt niet toevallig opnieuw. Pas als alle vragen van de gekozen vaardigheden op hun niveau gesteld zijn, begint de motor opnieuw met de oudste. Een reeks van 20 over één tafel stelt zonder fouten dus elke som twee keer.
- De score is het aantal vragen dat de leerling juist had zonder tweede kans, op `aantal`. Een herhaling telt mee zoals elke andere vraag: wie één fout maakt en ze bij de herhaling juist heeft, krijgt 9 op 10.
- Een nieuwe vaardigheid krijgt eerst een eigen blok. Kan de leerling ze apart, dan mengt de motor de vaardigheden, de zwakste eerst.
- Elke gekozen vaardigheid komt in een reeks ongeveer 2 keer aan bod (1 keer als er minder dan 2 vragen per vaardigheid zijn). Zijn er nog net genoeg vragen om dat te halen, dan krijgt de eerste vaardigheid in de leerlijn die er nog te weinig had de volgende vraag, ook als ze nog niet vrij was. Zo blijft de volgorde van de leerlijn, en komt ook een latere vaardigheid aan bod. Met 10 vragen en 5 vaardigheden krijgt elke vaardigheid zo 2 vragen.
- De motor bewaart per leerling het niveau van elke vaardigheid, met `sw.storage`. In preview blijft dat bewaard tot de leerkracht de app sluit of een instelling wijzigt.
- Bij elke vraag zegt de motor met `sw.item` welke opgave op het scherm staat. Meldt de app een fout, dan ziet het team van Schoolwijs die id. Met `?scherm=vraag&opgave=<id>` open je dezelfde opgave. Zet dus geen naam of antwoord van een leerling in een id.
- Geeft `assess` een fout, dan meldt de motor die aan Schoolwijs. De leerling ziet "Er ging iets mis" en kan verder. De vraag telt niet mee, en er komt een andere in de plaats. Gebeurt het bij de tweede kans, dan telt de eerste fout wel.
- Op het startscherm staat de versie van de app klein in de hoek. Ze komt uit `sw.context.app.version`.
- In de lay-out `naast` krijgt het beeld op een breed scherm twee derde en het paneel een derde als de leerling op het beeld antwoordt (`data-panel="narrow"`). Zo staat het paneel tijdens de vraag niet bijna leeg. Heeft het paneel een bediening (`ui.choices`, `ui.order`, een invoerveld …), dan krijgen ze elk de helft (`data-panel="wide"`). Het voorbeeld krijgt ook de helft. Geef een eigen bediening in het paneel de klasse `panel-wide`. In `podium` wordt de zwevende kaart dan breder. De verdeling blijft gelijk van de vraag tot de feedback.
- Na het laatste antwoord reageert het beeld niet meer, tot de volgende vraag (bij de tip wel, voor de tweede kans). Een `<canvas>`, bv. 3D, blijft draaibaar. Een element met de klasse `sw-stays-active` blijft ook bruikbaar, bv. een knop om een geluid opnieuw af te spelen. Moet het hele beeld bruikbaar blijven, haal dan in `afterAnswer` de klasse weg: `stage.classList.remove('is-locked')`.
- De tip na een eerste fout is `.hint-box`, onder de vraag. De tip vóór het antwoord is `.hint-box.is-early`. Het zijn elementen `<sw-guide>`: Schoolwijs tekent er de uil in en houdt daar links plaats voor. Je app kiest de kleur, de rand en de letters, en de grootte van de uil met `--sw-guide-size`. De feedback na het laatste antwoord is `.feedback.is-final`.
- Voorlezen, `ui.listen` en `ui.speak` zoeken eerst een mp3 in de app, en dan een stem van de browser voor de taal (`nl-BE`, anders een andere `nl`-stem). Is er geen van beide, of staat het geluid uit, dan toont de motor geen luidspreker en toont `ui.listen` de tekst.
- Een browser laat pas geluid toe na een tik in de app. Weigert hij een geluid dat vanzelf start, dan tikt de leerling op de luidspreker.
- In het Nederlands zegt de motor `×` en `·` als "maal", `:` tussen getallen als "gedeeld door", en `+`, `−` en `=` als "plus", "min" en "is". Een stem leest `×` anders als de letter "x". Schrijf dus gewoon `3 × 7` in de vraag.
- Controleer staat vlak onder de bediening, niet ver weg rechtsonder. Zolang het antwoord niet volledig is, staat er geen knop maar een status die zegt wat ontbreekt. Volgende staat in de feedback, vlak onder de tekst, en Ik snap het vlak onder het voorbeeld. De focus staat op die knop: Enter of spatie gaat verder. Met het toetsenbord gaat de focus bij een nieuwe vraag en bij de tweede kans naar de eerste bediening.
- De focusring is dun en in de accentkleur, en verschijnt enkel als de leerling met Tab of de pijltjes werkt.
- De maten die bepalen of een scherm past, beslist de motor, ook in Schoolwijs: de titel van het startscherm, de ruimte in een kaart, de hoogte van knoppen en tegels, invoervelden, pillen en de regelafstand, en 1,5× op het digibord, ook met de leesvoorkeur groot. De speler laadt `theme.css`, dat ze anders zette dan de checker (die `theme.css` niet heeft): een startscherm paste dan in de checker, maar niet in Schoolwijs. De kleuren en de letters komen wel uit `theme.css`: daar zijn het Nunito en DM Sans, in de checker de letters van de computer. Laat dus wat marge.
- Eigen letters, zoals een OFL-font in `vendor/`, laadt de motor bij de start. Hij wacht er hoogstens 1,5 s op voor hij meet of alles past, en meet opnieuw als er later nog letters binnenkomen. Een eigen wachtlus op `document.fonts` in deel 3 is niet nodig.
- De leesvoorkeur groot maakt alles 1,25× groter, zoals `theme.css`; op het digibord 1,5×. Past een scherm dan niet, of wordt het beeld op een smal scherm (of in `gestapeld`) kleiner dan 28 % van de hoogte, of neemt in `gestapeld` vanaf 800 px de onderste rij de helft van het vlak of meer (dan blijft er een grote lege wand naast de bediening, tot de tip en de feedback komen), dan maakt de motor de letters stap voor stap kleiner, tot de gewone grootte. Hij meet dat één keer per vraag, voor de zwaarste toestand (met de gereserveerde ruimte voor de tip en de feedback), en houdt die grootte tot de volgende vraag. Met de leesvoorkeur dyslexie (bredere letters en meer ruimte) doet hij hetzelfde, van de gewone grootte tot 0,9×. Op het digibord (1,5×, met elke leesvoorkeur) gaat het tot 1,35×. "Past niet" is: iets valt buiten het scherm of wordt afgeknipt, of een kaart, bak, vak of knop valt buiten zijn container of ligt over een andere, of de inhoud van de kaart op het startscherm komt tegen haar rand.

### Een vreemde taal laten horen

De stem van de browser klinkt op elk toestel anders, en soms is er geen. Laat een app Frans of Engels horen, geef haar dan mp3's. Zet de vaste teksten in `EXERCISE.spokenTexts()`, per taal:

```js
spokenTexts: () => ({ 'fr-FR': ['le chat', { text: 'le t-shirt', say: 'le tee-shirt' }] }),
```

`text` is wat je aan `ui.listen` of `ui.speak` geeft. `say` is wat de stem zegt in plaats van `text`, voor een woord dat fout klinkt. Laad de mp3's in `index.html`, voor het script van de app:

```html
<script src="./speech/speech.js"></script>
```

Maak dan de mp3's. De eerste keer haalt de tool de stemmen van [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) en hun pakketten op. Samen nemen ze ongeveer 650 MB in op je schijf.

```sh
node tools/make_speech.mjs app
```

- De tool maakt enkel de mp3's die ontbreken, en verwijdert de mp3's van teksten die weg zijn. Draai ze dus opnieuw na elke wijziging aan een tekst.
- Er is een Franse stem en een Britse. Voor een andere taal, ook voor Nederlands, gebruikt de app de stem van de browser.
- De tool maakt ook `luister.html`, naast `app/`. Luister daar naar elke tekst, en vink aan wat fout klinkt. Bewaar de pagina mee in de repository, zo kan iedereen meeluisteren.
- Een kort, los woord klinkt soms fout. Zet er dan een punt achter: `say: 'le lit.'`. Helpt dat niet, laat de stem dan een zin zeggen, met het woord tussen haken: `say: 'Voici un mot français. [sept].'`. Enkel het woord komt in de mp3.
- `speech/LICENTIES.txt` noemt de bron van de stemmen. Dat bestand hoort in de zip.
- Schoolwijs neemt hoogstens 500 bestanden per app aan. De tool stopt als het er meer worden.

In de demo hoor je in de uitleg van `koppelen` een getal in het Frans.

### Verkennen

Een leerkracht die de app probeert, krijgt in de balk van Schoolwijs de knop **Verkennen**. Daarmee kiest de leerkracht een vaardigheid, een niveau en een scherm, zonder een reeks te spelen. De motor regelt dat zelf:

- Bij de start, en bij elke nieuwe vraag of elk nieuw voorbeeld, biedt de motor met `sw.explore.offer` drie dimensies aan: `skill` (met de korte naam uit `skillLabel`), `niveau` (1 tot `levels`) en `toon` (`voorbeeld`, `vraag`, `tip`, `uitleg`, `juist`), telkens met in `value` wat de leerling nu ziet, en de knop "Andere vraag". Heeft de app geen `example`, dan valt Voorbeeld weg; met één niveau valt Niveau weg.
- Bij het event `explore` springt de motor met `swExplore` naar de keuze, zonder herladen. Wijzigt alleen het scherm, dan blijft het dezelfde vraag; "Andere vraag" maakt een nieuwe.
- De keuze-instellingen uit `schoolwijs.json` (zoals stroom of voorlezen) toont Schoolwijs zelf. Kiest de leerkracht er een, dan start de app opnieuw met die instelling.

`swExplore({ skill, level, screen, fresh, item })` springt naar die vaardigheid en dat niveau, en toont `vraag`, `voorbeeld`, `tip` (de tweede kans na een fout antwoord), `uitleg` (de feedback na twee fouten) of `juist` (het juiste antwoord, met de feedback). Met `fresh: false` komt dezelfde vraag terug, met `item` een bepaalde vraag.

Tijdens het verkennen stuurt de motor niets naar Schoolwijs (geen antwoorden, voortgang, mijlpalen of einde), blijft het leerlingmodel hetzelfde en gaat hij niet zelf verder. Schoolwijs negeert na de eerste keuze ook zelf het leerbewijs. Volgende toont een nieuwe vraag van dezelfde vaardigheid. `swExplore(null)` zet de leerling terug waar hij was. Zonder Schoolwijs test je het met `?verken=1`, dat de functie op `window.__swExplore` zet. `data-sw-matrix` op `<html>` zegt wat er te kiezen valt: de vaardigheden met hun naam, het aantal niveaus, de niveaus met een voorbeeld, de lay-outs en de schermen.

Een extra dimensie voor alle apps, bijvoorbeeld een context, komt in de motor (`swOfferExplore` en `swExplore`): Schoolwijs toont elke dimensie die een app aanbiedt, tot zes. Pas de motor niet aan in één app.

### Op papier

Een klas kan je vragen ook op papier maken. De motor maakt twee soorten PDF's: drilkaartjes, met het antwoord op de achterkant, en een invulblad met de oplossingen erbij. Je app geeft enkel de vragen.

1. Kopieer `libraries/pdf-lib.min.js` naar `app/vendor/`, en laad het bovenaan `index.html`, zoals in de demo. Zet de licentie in `app/vendor/LICENTIES.txt`.
2. Geef `EXERCISE.print`, met minstens `makeItems`. In de demo staat het onderaan `EXERCISE`.
3. Zet `"requests": ["print"]` in `schoolwijs.json`. Schoolwijs toont dan de knop "Op papier" op de pagina van de app.
4. Telt een instelling niet op papier? Zet er dan `"onPaper": false` bij. Schoolwijs vraagt ze dan niet, en de app krijgt de standaardwaarde. In de demo is dat zo bij het aantal vragen en bij voorlezen.

| Veld van `print` | Wat |
| - | - |
| `makeItems(settings, { count, kind, preset, rnd, scores })` | Geeft precies `count` vragen: `[{ front, back }]`. `front` is de vraag en `back` het antwoord, als korte tekst. `kind` is `'cards'` of `'worksheet'`, en `preset` de schikking op het blad, zoals `'5x9'`. Gebruik `rnd()`, nooit `Math.random()`. Over `scores` lees je hieronder. |
| `describe(settings)` | Niet verplicht: de keuzes in woorden, zoals "Tafel van 3". Die tekst staat bovenaan het blad. |
| `pdfTitle` | Niet verplicht: de titel op het blad. Standaard is dat `EXERCISE.title`. |
| `filename(settings, kind)` | Niet verplicht: de naam van het bestand |
| `worksheetPreset` | Niet verplicht: `'2x15'` (30 vragen op een invulblad) of `'3x15'` (45). Standaard is dat `'2x15'`. Kies `'3x15'` enkel bij korte vragen. |

**Schoolwijs vraagt de PDF.** Een leerkracht of een gast kiest in Schoolwijs wat er op papier komt. Schoolwijs start je app dan met de request `print`, zonder ze te tonen. De motor maakt meteen de PDF, en je hebt daar geen code voor nodig. Lukt het niet, dan meldt de motor de fout en sluit hij de app. Schoolwijs zegt dan dat het niet lukte.

**Elke leerling apart.** Zet je ook `"results"` in `uses`, dan kan een leerkracht voor elke leerling andere kaartjes vragen. De motor roept `makeItems` dan op voor elke leerling, en zet de naam op elk blad. `scores` heeft per `id` van een vraag de laatste vijf scores van die leerling, de oudste eerst: `{ 'v2-46-42': [0, 1] }`. Kies daarmee wat de leerling nog moeilijk vindt. In de demo is elke tweede vraag er een die de vorige keer fout was. Krijgt iedereen hetzelfde, dan is er geen `scores`.

De app heeft zelf geen knop om af te drukken. Wie iets wil afdrukken, gebruikt de knop "Op papier" van Schoolwijs.

#### Een blad dat de app nakijkt

Je app kan ook voor elke leerling een blad maken, en het nakijken op een foto. Schoolwijs zoekt het blad op de foto, en leest van welke taak het is. Je app zegt van wie het blad is, en wat er juist en fout is. De demo toont de twee functies die je daarvoor schrijft: de leerling kleurt er een vakje bij elke vraag.

Zet daarvoor `"requests": ["print", "marking"]` en `"results"` in `uses` in `schoolwijs.json`. Schoolwijs geeft enkel bladen aan een app die het team goedkeurde.

`print.sheet({ … })` tekent één blad op een lege A4-pagina. Ze geeft een tekst van hoogstens 170 keer `0` of `1`, waarmee `marking` de vragen terugvindt. De motor zet die in de code op het blad.

| Argument | Wat |
| - | - |
| `page`, `PDFLib` | De pagina en de bibliotheek van pdf-lib. pdf-lib rekent in punten van onderaan: `x * 72 / 25.4` en `(297 - y) * 72 / 25.4` voor een plaats in mm van linksboven. |
| `fonts` | `{ regular, bold }`, het lettertype Helvetica |
| `learner` | `{ id, alias, scores, … }`: de leerling uit `classmates`, met de scores zoals bij `makeItems` |
| `className`, `settings`, `rnd` | De naam van de klas, de instellingen van de taak, en het toeval van dit blad |
| `drawName({ x, y, width, size?, font?, color? })` | Zet de naam van de leerling op het blad. Past die niet in `width`, dan wordt hij kleiner. Een naam met letters die Helvetica niet heeft, zoals de Ł, komt er als afbeelding. Wacht erop met `await`. |
| `drawBrand({ x, y, height })` | Zet het logo van Schoolwijs op het blad |
| `pdfText(text)` | Laat uit een tekst de tekens weg die Helvetica niet heeft. Zonder die functie mislukt de PDF bij zo'n teken. |

Houd deze plaatsen wit, want daar komt de code van Schoolwijs:

- 10 mm rond de hoeken (14, 14), (196, 14), (196, 283) en (14, 283), in mm van linksboven;
- de strook van y = 262 tot y = 281, tussen de twee onderste hoeken.

`marking({ image, pixelAt, data, settings, classmates })` leest één blad. Ze geeft `{ learner, answers }`, of `null` als de app dit blad niet kan nakijken. Ze mag `async` zijn, en heeft 20 seconden.

| Argument | Wat |
| - | - |
| `image` | De foto, als `ImageData` |
| `pixelAt(x, y)` | De plaats `[px, py]` op de foto van een punt op het blad, in mm van linksboven. Rond ze af voor je een pixel leest. |
| `data` | De 170 tekens uit de code: wat `print.sheet` gaf, met nullen erachter |
| `settings`, `classmates` | De instellingen van de taak, en de leerlingen die ze kregen |

- `learner` is de `id` van de leerling, of `null` als de app niet weet van wie het blad is.
- `answers` heeft hoogstens 100 antwoorden: `{ item, skills, prompt, expected, verdict, response?, errorType?, area }`. `prompt` is de vraag, in hoogstens 40 tekens. `verdict` is `'correct'`, `'wrong'`, `'empty'` of `'unsure'`. `response` en `errorType` zijn er enkel bij `'wrong'`.
- `area` is `{ x, y, w, h }` in mm. Schoolwijs toont dat stuk van de foto aan de leerkracht. Bij `'unsure'` beslist de leerkracht.
- Zet in `data` alles wat de vragen vastlegt, zoals een startgetal. Reken niet op `scores`: die veranderen tussen het afdrukken en het nakijken.
- Zet er ook iets in waaraan je een blad van een vorige versie van je app herkent. De demo bewaart een controlegetal van de vragen, en geeft `null` als het niet klopt.
- Mislukt één blad, dan meldt de motor de fout en gaat hij verder met het volgende.

## Controleren

Controleer de app met de checker van het sjabloon. Daarvoor heb je Node 22 of later en Google Chrome nodig:

```sh
node tools/check_app.mjs app
```

`check_app.mjs` doet het volgende:

- het haalt `check.mjs` op van Schoolwijs en voert daarmee dezelfde controles uit als de upload, ook die van de doelcodes. Met `SW_CHECK_MJS=<pad>` gebruikt het een `check.mjs` op je computer;
- het controleert de sleutels, de cover, de digibord-media query en of de app zonder Schoolwijs werkt. Het meldt ook een accolade te veel of te weinig in de CSS;
- het opent de app op 1920 × 870, 1366 × 550, 1024 × 610, 768 × 870 en 390 × 670 pixels. Het meldt alles wat niet past, wat afgeknipt is en elke fout in de console. Het meldt ook een kaart, bak, vak of knop die buiten haar container valt of een andere bedekt, zoals kaarten die over de bakken schuiven. Delen van een svg-tekening mogen tegen of over elkaar liggen;
- het meldt tekst die buiten een svg-tekening valt. Letters onder 8 px in een tekening zijn een waarschuwing;
- het tikt op Start, want de andere schermen openen zonder startscherm. Staat een `id` uit de tekening ook in het verborgen startscherm, dan valt een kleur of patroon met `url(#id)` weg, en is dat een fout;
- het vergelijkt van elke opgave het beeld in de vraag met het beeld na een juist antwoord, in de tweede kans en in de uitleg (het voorbeeld niet): de plaats en de grootte van `#stage`, en de grootte van de letters. Meer dan 2 px verschil, of andere letters, is een fout. Op een smal scherm (kleiner dan 800 px) is het een waarschuwing als de motor de reservering voor die vraag opgaf (`data-reserve="off"`), want dan past de feedback anders niet;
- het volgt de lay-out van elke vaardigheid. Bij `gestapeld` is het beeld minstens 28 % van de hoogte. Bij `podium` overlappen beeld en paneel niet;
- het meldt een groot leeg vlak in `#practice`, waar niets te zien is: een wand van minstens een kwart van de breedte en de helft van de hoogte, zoals een lege wand boven de kaart in `podium`, of een rechthoek van minstens 40 % van `#practice`. Te zien is tekst, een bediening, een afbeelding of canvas, een svg-tekening, en elk vlak met een achtergrond, rand of schaduw. De plaats die de motor vrijhoudt voor de tip en de feedback (`.feedback-slot`) telt ook als gevuld. De lege onderkant van een witte kaart telt niet, en buiten `podium` ook niets in een `#practice` met een eigen achtergrond (een venster). De ruimte boven en onder een kaart in het midden telt niet, een lage band boven en onder inhoud in het midden ook niet, en de korte bevestiging na een juist antwoord ook niet;
- het doet dat voor elke vaardigheid, elk niveau, het voorbeeld, de vraag, het scherm na een juist antwoord, de feedback en de uitleg. Heeft de vraag een tip, dan is de feedback na een eerste fout de tweede kans: de vraag opnieuw, met de tip en het vorige antwoord. De meldingen noemen dat scherm "tweede kans";
- het beantwoordt de vraag bij feedback en uitleg zoals een leerling: de component toont het antwoord als `start`, en de test tikt op Controleer, of op de tegel. Zo test ook de omzetting naar tekst mee. Zonder `start` of Controleer gaat het antwoord rechtstreeks naar de motor;
- het speelt een hele reeks en controleert dat de app `sw.complete` één keer oproept. Die reeks antwoordt rechtstreeks, zonder de bediening;
- het zoekt per vaardigheid en niveau twee opgaven die hetzelfde vragen, met de kaarten in een andere volgorde, en zonder dezelfde `key`. Dat is een waarschuwing;
- het vergelijkt de vaardigheden die de app toont met die in het manifest. Een vaardigheid die niet in het manifest staat, is een fout: Schoolwijs weigert haar antwoorden. Een vaardigheid in het manifest die de app nooit toont, is een waarschuwing;
- het controleert of elke tekst in `spokenTexts()` een mp3 heeft. Laat de app op een van de schermen een tekst horen die niet in die lijst staat, dan is dat ook een fout;
- het zet schermafdrukken in `.check/` en een nieuwe `screenshot.png` in de hoofdmap.

Heeft `schoolwijs.json` varianten (zie [Varianten](#varianten)), dan controleert `check_app.mjs` elke variant apart:

- het manifest van elke variant: de velden van de bundle, met de velden van de variant erover;
- de cover van elke variant;
- de sleutels in de code: samen met die van alle varianten;
- de test in Chrome, met `?variant=<id>` in de URL, en de vaardigheden die de variant toont. De schermafdrukken komen in `.check-<id>/`, en `screenshot.png` is die van de eerste variant. De test duurt per variant even lang.

Achter elk probleem staat de query om het na te spelen, zoals `[scherm=feedback&vaardigheid=ordenen&niveau=3&opgave=o3-21-17-543-635-910]`. Maak er een schermafdruk mee (zie verder).

| Optie | Wat het doet |
| - | - |
| `--lees large` of `--lees dyslexia` | test met die leesvoorkeur |
| `--modus digibord` | test zoals op het digibord. De app krijgt de modus `classroom` van Schoolwijs: de uitleg komt ook na een juist antwoord. De checker meet enkel op het formaat `digibord` |
| `--geluid-uit` | test zonder geluid |
| `--set <instelling>=<waarde>` | test met die instelling, bv. `--set stroom=b`. Herhaal de optie voor meer instellingen |
| `--layout <naam>` | test met die lay-out: `naast`, `gestapeld`, `podium` of `eigen` |
| `--items <bestand>` | test ook de items in het bestand, één `id` per regel, als vraag, juist, feedback en uitleg op de 5 formaten. Neem bv. de zwaarste items van elk niveau |
| `--alle` | toont alle problemen, niet enkel de eerste 12 |
| `--statisch` | slaat Chrome over |

Een onbekende optie, een map die niet bestaat of een map zonder `schoolwijs.json` geeft een fout, en de checker stopt (exitcode 2). Schrijf een optie en haar waarde als twee woorden: in zsh geeft `"--lees large"` uit een variabele één woord door.

Met `--lees`, `--modus`, `--geluid-uit`, `--set` of `--layout` komen de schermafdrukken in een eigen map, zoals `.check-large/`, en blijft `screenshot.png` zoals hij was.

De checker geeft de app de `theme.css` van Schoolwijs met de lettertypes, zoals de speler dat doet. Zo meet elke computer met dezelfde letters. Zonder internet zet je `SW_THEME=<map>` op een map met `theme.css` en `fonts/`. Voor de leesvoorkeur dyslexie gebruikt de checker een vrij lettertype met de breedte van Verdana, want Linux heeft Verdana niet (`tools/fonts/`).

Met de omgevingsvariabele `SW_QUERY` komt een parameter bij elke meting, bv. `SW_QUERY=toeval=7` voor andere vragen. Met `SW_MODE=classroom` opent ook `browser_check.mjs` de app zoals op het digibord.

De test gebruikt één Chrome en meet 4 schermen tegelijk. Kies een ander aantal met `SW_PARALLEL`, bv. `SW_PARALLEL=2`. Elk scherm wordt opnieuw geladen, met lege storage, op elk formaat apart: de motor kiest de letters als de vraag verschijnt.

Een eigen schermafdruk maak je zo:

```sh
node tools/browser_check.mjs --foto app/index.html "scherm=vraag&vaardigheid=ordenen&niveau=3" gsm vraag.png
```

| Parameter | Waarden |
| - | - |
| `scherm` | `start`, `voorbeeld`, `vraag`, `juist` (na een juist antwoord: de korte bevestiging, of met `read` de feedback; in de testmodi gaat de motor niet zelf verder), `feedback` (na een eerste fout: de tweede kans, of zonder tip de feedback; `tweede` is hetzelfde), `uitleg` (de feedback na de tweede kans), `einde`, `automatisch` |
| `vaardigheid`, `niveau` | Een vaardigheid en een niveau |
| `opgave` | Het `id` van één vraag |
| `toeval` | Een getal voor de toevalsgenerator. Zonder `toeval` tonen de testmodi altijd dezelfde vragen (12345); met een ander getal andere, bv. `toeval=7` |
| `instelling.<setting>` | Een instelling, zoals `instelling.voorlezen=true` |
| `lees`, `geluid` | Een voorkeur van de leerling: `lees=large` of `lees=dyslexia`, en `geluid=uit` |
| `indeling` | `naast`, `gestapeld`, `podium` of `eigen` |
| `verken` | `verken=1` zet `swExplore` op `window.__swExplore`, om het verkennen te testen (zie [Verkennen](#verkennen)) |
| `klik` | Een CSS-selector. Het script klikt erop met de muis nadat het scherm klaar is, en wacht kort. Herhaal `klik` voor meer klikken, in volgorde. Schrijf `&` als `%26` |
| formaat | `digibord`, `chromebook`, `ipad-liggend`, `ipad-staand`, `gsm` of `BxH` |

Met `klik` maak je een schermafdruk na de eerste stap van een vraag:

```sh
node tools/browser_check.mjs --foto app/index.html "scherm=vraag&vaardigheid=sorteren&niveau=2&klik=.card&klik=.bin" gsm stap.png
```

Veel schermafdrukken maak je in één keer met `--fotos`. Zet in een bestand per regel de query, het formaat en het bestand, gescheiden door een tab:

```sh
node tools/browser_check.mjs --fotos app/index.html fotos.txt
```

Het script schrijft het resultaat als JSON, met per schermafdruk de meting: `clipped` (buiten het scherm of afgeknipt), `covered` (buiten de container of over een ander element) en `layoutErrors` (de regels van de lay-out).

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

Het script vervangt deel 4 en het blok `TEMPLATE-COMPONENTS`. De rest van je app blijft zoals ze was, ook de lay-out: zonder `EXERCISE.layout` is dat `naast`. Een kopie van het origineel staat in `.check/index.before-upgrade.html`. Het script toont ook de versie van de motor, bv. `motor 1 → 2`. In je app staat die in `SW_ENGINE_VERSION`, bovenaan deel 4. Controleer de app daarna opnieuw.

## Het sjabloon zelf aanpassen

Het sjabloon is een hero template: de demo toont elke functie die een app kan gebruiken, en toont ze goed. Een nieuwe functie komt dus ook in de demo en in deze README. De regels staan in `AGENTS.md`.

Pas je de motor, de componenten of de tools aan, test dan de tools:

```sh
node --test 'tools/tests/*.test.mjs'
```

De tests werken op een kopie van `app/`. Zonder Chrome slaan ze de tests in de browser over. Bij elke push draait `template.yml` ze in Chrome.

Een wijziging die ook Schoolwijs of de gedeelde workflow raakt, zoals een veld in het manifest: lees eerst "Other repositories" in `AGENTS.md` van `schoolwijs/platform`. Daar staat waar elke regel staat en in welke volgorde de pull requests gaan.

## Licentie

Het sjabloon valt onder [CC BY-NC 4.0](LICENSE). three.js en interact.js hebben de MIT-licentie: zie `libraries/LICENTIES.txt`.
