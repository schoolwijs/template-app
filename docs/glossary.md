# Glossary

De apps en de meeste docs zijn in het Nederlands, de code is in het Engels. De tabellen koppelen elk Nederlands woord aan zijn naam in de code.

Elke term heeft één bron:

- **Van het platform.** De rijen zijn kopieën van `docs/GLOSSARY.md` in `schoolwijs/platform`. Dat is de bron. Wil je een rij wijzigen? Maak dan een pull request in het platform en een hier, met dezelfde nieuwe rij. Merge eerst de pull request hier. De CI van het platform controleert of de kopieën gelijk zijn.
- **Van het sjabloon.** Deze termen horen alleen bij het sjabloon. Het platform gebruikt ze niet.

Voeg een rij toe voor elke nieuwe term. Een app die van dit sjabloon start, kan dit bestand houden.

## Van het platform

| Nederlands | Code | Betekenis |
|---|---|---|
| app, minisite | `app` | Een kaart in een bibliotheek: wat een leerkracht als taak geeft en een leerling speelt. Een app draait in een sandbox. Een bundle heeft één app, of één app voor elke variant. |
| bundle | `bundle` | Wat een maker uploadt of een vertrouwde bron uitbrengt: de bestanden en één `schoolwijs.json`. De maker, de bron, de versies en de curatie horen bij de bundle. |
| variant (app), varianten | `variant` | Een app in een bundle met meer dan één app. "De Kaartquiz heeft drie varianten." |
| versie | `version` | Eén upload of release van een bundle. Een versie verandert nooit. |
| maker | `owner` | De leerkracht die de app uploadde. Een app van een vertrouwde bron heeft geen maker. |
| Schoolwijs-bibliotheek | `platformLibrary` | De apps die de platformbeheerders beoordeelden. Elke school kan ze gebruiken. Op de pagina Alle apps staat "Publiek". |
| vaardigheid | `skill` | Wat een app oefent. De beheersing in Resultaten is per vaardigheid. Het label is het leerdoel van de app. Hebben twee apps een vaardigheid met dezelfde sleutel en hetzelfde label, dan is het dezelfde vaardigheid en telt Resultaten ze samen. In `goals` staan de doelcodes van de onderwijsdoelen die de vaardigheid oefent. De Schoolbibliotheek vindt een app via die doelcodes. |
| fouttype | `errorType` | Een soort fout die een app meldt. Ze hoort bij één app. Extra aandacht toont per vaardigheid het fouttype dat het vaakst voorkomt. |
| leerbewijs | `evidence` | Wat een app meldt over de antwoorden van een leerling |
| mijlpaal | `milestone` | Een prestatie die een app één keer beloont. Van een app zonder vaardigheden toont Resultaten de mijlpalen. |
| voorkeuren | `preferences` | Hoe een leerling graag leest en oefent, zoals met grotere letters. |
| gids | `guide` | Wie een leerling zegt wat te doen, of een tip of uitleg geeft. Achter de knop bovenaan antwoordt de gids op vragen over de pagina. Nu is dat de uil. Een app toont de gids met `<sw-guide>`. |
| taak | `assignment` | Iets dat een leerkracht aan leerlingen geeft om te doen, met of zonder app, op een toestel of op papier. Een taak is voor een klas of een deel van de leerlingen, en kan een einddatum hebben. Elke leerling maakt de taak één keer. Geeft de leerkracht de taak een naam, dan ziet de leerling die. |
| keuze | `choice` | Wat een leerkracht in de app zelf koos bij het geven van een taak |
| speler | `Player` | De pagina van het portaal rond een app die draait |
| verkennen | `explore` | In "Probeer zelf" springt een leerkracht naar een deel van een app, zoals een vaardigheid, een niveau of een uitleg. De app biedt de keuzes aan. Verkennen geeft geen leerbewijs en geen XP. |
| lokale speler | `localPlayer` | De speler op je eigen computer, met een fake API: `npm run local-player`. Daarmee speel je de apps in een map, zonder account, database of upload. |
| bridge | `bridge` | De berichten tussen een app en Schoolwijs |
| digibord | `classroom` | De leerkracht toont een app aan de hele klas. Dat geeft geen XP. |
| leerling | `learner` | |
| leerkracht | `teacher` | |
| gast | `guest` | Speelt zonder account |
| onderwijsdoel | `goal` | Een doel dat de Vlaamse overheid per decreet vastlegt. onderwijsdoelen.be publiceert ze allemaal. |
| doelcode | `goal id` | De set en de blok-id van één doel, zoals `lo:l6-2-1-5`. De officiële code van dat doel is `LO 6 · 2.1.5`. |
| doelencatalogus | `goal catalog` | De onderwijsdoelen die een app in `goals` kan zetten. Schoolwijs publiceert ze op `/doelen/llms.txt`. |
| leerdoel, lesdoel | `skills.*.label` | Wat de leerkracht in één les of lessenreeks wil bereiken. Het komt uit leerplandoelen en is geen wettelijke term. In een app heeft het label van een vaardigheid deze rol. |
| finaliteit | `finality` | Doorstroom, dubbele finaliteit of arbeidsmarkt, in de 2de en 3de graad. Een klas heeft er één. Gemengd: een groep met leerlingen van meer dan één finaliteit. De code bewaart dan null. |
| stroom | `stream` | A-stroom of B-stroom, in de 1ste graad. Een klas heeft er één. |
| request | `request` | Een vraag aan een app of aan de modules. Aan een app vraagt Schoolwijs groepen op maat, een PDF om af te drukken, om ingevulde bladen na te kijken, of wat de klas oefent. De app start daarvoor in de modus `teacher`, en antwoordt met `sw.reply` of met een PDF (ADR 0030). Het platform of een module vraagt iets aan alle modules, zoals XP voor een antwoord. Daarop komt geen, één of meer antwoorden (ADR 0033). |
| drilkaartjes | `cards` | Kaartjes om uit te knippen, met de vraag op de voorkant en het antwoord op de achterkant. Een van de twee soorten op de pagina Op papier (ADR 0041). |
| invulblad | `worksheet` | Een blad om in te vullen, met de oplossingen erbij. Iedereen krijgt hetzelfde, op de pagina Op papier of bij een taak op papier (ADR 0041). |
| blad | `sheet` | Eén bladzijde op papier voor één leerling van een taak, met een blokcode. De app maakt het blad, en leest het terug als de leerling het invulde (ADR 0042). |
| nakijken | `marking` | Een app leest wat een leerling op een blad schreef, en zegt bij elk antwoord of het juist, fout, leeg of twijfel is. De leerkracht beslist (ADR 0042). |

## Van het sjabloon

| Nederlands | Code | Betekenis |
|---|---|---|
| opgave | `item` | Eén vraag met haar gegevens, zoals `makeItem` ze maakt. `?opgave=` opent een opgave via haar id (`itemFromId`). |
| vraag | `question` | De tekst die de leerling iets vraagt, boven de bediening (`ui.question`). |
| niveau | `level` | Een stap in moeilijkheid binnen een vaardigheid, van 1 tot `levels`. Na drie juiste antwoorden op rij ga je één niveau omhoog, na twee fouten op rij één niveau omlaag. |
| reeks | `series` | De vragen die een leerling in één keer beantwoordt (`startSeries`). De instelling `aantal` bepaalt hoeveel. |
| tip | `hint` | De hulp bij een vraag: na een eerste fout antwoord, of vóór het antwoord als de leerling erom vraagt (`hintBefore`) |
| tweede kans | `swSecondChance` | Na een eerste fout antwoord blijft de vraag staan, met de tip. De leerling antwoordt opnieuw. |
| uitleg | `explanation` | De tekst die zegt waarom een antwoord juist of fout is |
| voorbeeld | `example` | Een uitgewerkt voorbeeld vóór de vragen (`EXERCISE.example`, `showExample`) |
| scherm | `screen` | Eén beeld van de app: `start`, `voorbeeld`, `vraag`, `tip`, `juist`, `feedback`, `uitleg` of `einde`. `?scherm=` opent er een. |
| beeld | `stage` | Het deel van het oefenscherm met de tekening of de scène. Op het startscherm is dat `startPicture`. |
| paneel | `panel` | Het deel van het oefenscherm met de vraag, de bediening en de feedback |
| indeling | `layout` | Hoe het beeld en het paneel op het scherm staan: `naast`, `gestapeld`, `podium` of `eigen` |
| verdeling | `data-panel` | Hoe breed het paneel naast het beeld is: `wide` of `narrow`. De motor beslist dat één keer per vraag, en de tip en de feedback veranderen het niet. |
| reservering | `reserve` | De ruimte die de motor vrijhoudt voor de tip en de feedback, met onzichtbare kopieën (`.is-reserve`, `.feedback-slot`). Zo houdt het beeld zijn plaats en grootte tijdens één vraag. `data-reserve="off"` betekent dat de motor de ruimte voor een vraag opgaf. |
| plaats voor de kaarten | `room` | De grootte die een bak, een vak en de lade houden voor de kaarten van de antwoorden (optie `answers` van `ui.sort` en `ui.fillIn`). `data-room` is `on` zolang de motor die plaats vrijhoudt, en `off` nadat de motor ze voor een vraag opgaf. |
| vaste tekst | `spokenTexts` | Een tekst in een vreemde taal die de app laat horen, en die vooraf bekend is. `tools/make_speech.mjs` maakt er een mp3 van. |
| tekst voor de stem | `say` | Wat de stem zegt in plaats van de vaste tekst, zodat hij juist klinkt. De leerling ziet dat niet. |
| luisterpagina | `luister.html` | De pagina naast `app/` waarop je elke vaste tekst beluistert. Ze zit niet in de zip. |
| component | `ui` | Een bediening die de motor voor een antwoord bouwt, zoals `ui.choices` of `ui.sort` |
| kaart (in een app) | `card` | Een kaart die een leerling sorteert of invult (`ui.sort`, `ui.fillIn`). Het is niet de loginkaart van het platform. |
| bak | `bin` | Een plaats waar een leerling de kaarten legt in `ui.sort` |
| toeval | `seed` | Een getal dat de willekeurige keuze vastzet, zodat dezelfde vraag terugkomt (`?toeval=`) |
| pakje | `set` | De drilkaartjes van één leerling, met de naam erop. Krijgt iedereen hetzelfde, dan is er één pakje zonder naam. |
| motor | `ENGINE` | Deel 4 van `app/index.html`. De motor laat het oefenen draaien. `tools/upgrade_motor.mjs` vervangt de motor. |
| sleutels | `sw-keys` | De lijst met sleutels die de code gebruikt. Ze moet gelijk zijn aan de sleutels in `schoolwijs.json`. |
| sjabloon | `template-app` | Deze repository. De meeste apps starten ervan. |
| bibliotheek (map) | `libraries/` | De map met de JavaScript-bestanden van andere makers, zoals three.js. Het is geen bibliotheek met apps, zoals de Schoolwijs-bibliotheek van het platform. |
| klas (in de motor) | `class` | De klas die speelt of lesgeeft, uit `sw.context.class`: het leerjaar, de `stream` en de `finality`. De waarde is `null` voor een gast en standalone. De motor zet de optie `klas` van de instellingen `stroom` en `finaliteit` om in de waarde van de klas. |
| markering | `mark` | Het resultaat van een antwoord op een kaart, stuk, item of vak, na het antwoord: een kleur, een rondje met ✓ of ✗, en een streeprand bij een fout antwoord (`mark()`, `.mark-good`, `.mark-wrong`, `.mark-missed`). |
| rondje (✓ of ✗) | `badge` | De kleine ✓ of ✗ op de hoek van een gemarkeerde kaart, een stuk, een item of een vak. Het is een pseudo-element, dus de grootte verandert niet. |
| plek (voor een kaart) | `target` | Een plaats waar een gekozen kaart naartoe kan: een bak, een vak of de lade. De plek licht op na een tik (`is-target`). |
