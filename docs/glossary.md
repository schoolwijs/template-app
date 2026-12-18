# Glossary

The apps and most docs are in Dutch, the code is in English. This table has the word for each thing in both.

Each term has one source:

- **From the platform.** The rows are copies of `docs/glossary.md` in `schoolwijs/platform`, which is the source. To change one, make a pull request in the platform and one here with the same new row. Merge the pull request here first. The CI of the platform checks that the copies are equal.
- **Of the template.** These terms belong to the template only. The platform does not use them.

Add a row for each new term. An app that starts from this template can keep this file.

## From the platform

| Dutch | Code | Meaning |
|---|---|---|
| app, minisite | `app` | A card in a library: what a teacher assigns and a learner plays. It runs in a sandbox. A bundle has one app, or one app for each variant. |
| bundle | `bundle` | What a maker uploads or a vertrouwde bron releases: the files and one `schoolwijs.json`. The maker, the source, the versies and the curation belong to the bundle. |
| variant (app), varianten | `variant` | An app in a bundle with more than one app. "De Kaartquiz heeft drie varianten." |
| versie | `version` | One upload or release of a bundle. It never changes. |
| maker | `owner` | The teacher who uploaded the app. An app of a vertrouwde bron has no maker. |
| Schoolwijs-bibliotheek | `platformLibrary` | The apps that the platformbeheerders reviewed. Every school can use them. Alle apps says "Publiek". |
| vaardigheid | `skill` | What an app practises. Mastery in Resultaten is per vaardigheid. Its label is the leerdoel of the app. In `goals`, it has the doelcodes of the onderwijsdoelen that it practises. The Schoolbibliotheek finds an app through those doelcodes. |
| fouttype | `errorType` | A kind of mistake that an app reports. Resultaten shows the most frequent ones. |
| leerbewijs | `evidence` | What an app reports about the answers of a learner |
| mijlpaal | `milestone` | An achievement that an app rewards once |
| voorkeuren | `preferences` | How a learner likes to practise, such as with larger letters |
| taak | `assignment` | An app with settings and an end date, for a class or some of its learners. A teacher gives it. Each learner does it once. |
| keuze | `choice` | What a teacher chose in the app itself when they assign it |
| speler | `Player` | The page of the portal around a running app |
| verkennen | `explore` | In "Probeer zelf", a teacher jumps to a part of an app, such as a skill, a level or an explanation. The app offers the choices. Exploring gives no evidence and no XP. |
| nepspeler | `localPlayer` | The speler on your own computer, on a fake API: `npm run local-player`. It plays the apps in a folder without an account, a database or an upload. |
| bridge | `bridge` | The messages between an app and Schoolwijs |
| digibord | `classroom` | The teacher shows an app to the whole class. It gives no XP. |
| leerling | `learner` | |
| leerkracht | `teacher` | |
| gast | `guest` | Plays without an account |
| onderwijsdoel | `goal` | A goal that the Flemish government sets by decree. onderwijsdoelen.be publishes all of them. |
| doelcode | `goal id` | The set and the block ID of one goal, such as `lo:l6-2-1-5`. The official code of that goal is `LO 6 · 2.1.5`. |
| doelencatalogus | `goal catalog` | The onderwijsdoelen that an app can put in `goals`. Schoolwijs publishes them on `/doelen/llms.txt`. |
| leerdoel, lesdoel | `skills.*.label` | What the teacher wants to reach in one lesson or series. It comes from leerplandoelen and is not a legal term. In an app, the label of a skill has this role. |
| finaliteit | `finality` | Doorstroom, dubbele finaliteit or arbeidsmarkt, in the 2de and 3de graad. A class has one. Gemengd: a group with learners of more finaliteiten. The code stores null. |
| stroom | `stream` | A-stroom or B-stroom, in the 1ste graad. A class has one. |

## Of the template

| Dutch | Code | Meaning |
|---|---|---|
| opgave | `item` | One question with its data, as `makeItem` makes it. `?opgave=` opens one by its id (`itemFromId`). |
| vraag | `question` | The text that asks the learner something, above the controls (`ui.question`). |
| niveau | `level` | A step of difficulty inside a vaardigheid, from 1 to `levels`. Two correct answers in a row go up one level. |
| reeks | `series` | The questions that a learner answers in one go (`startSeries`). The setting `aantal` sets how many. |
| tip | `hint` | The help after a first wrong answer |
| tweede kans | `swSecondChance` | After a first wrong answer the question stays, with the tip. The learner answers again. |
| uitleg | `explanation` | The text that tells why an answer is right or wrong |
| voorbeeld | `example` | A worked example before the questions (`EXERCISE.example`, `showExample`) |
| scherm | `screen` | One view of the app: `start`, `voorbeeld`, `vraag`, `tip`, `juist`, `feedback`, `uitleg` or `einde`. `?scherm=` opens one. |
| beeld | `stage` | The part of the practice screen with the drawing or the scene. On the start screen it is `startPicture`. |
| paneel | `panel` | The part of the practice screen with the question, the controls and the feedback |
| indeling | `layout` | How the stage and the panel sit on the screen: `naast`, `gestapeld`, `podium` or `eigen` |
| verdeling | `data-panel` | How wide the panel is next to the stage: `wide` or `narrow`. The engine decides it once for each question, and the hint and the feedback do not change it. |
| reservering | `reserve` | The space that the engine keeps for the hint and the feedback, with invisible copies (`.is-reserve`, `.feedback-slot`). So the stage keeps its place and size during one question. `data-reserve="off"` means the engine gave it up for a question. |
| plaats voor de kaarten | `room` | The size that a bin, a slot and the tray keep for the cards of the answers (option `answers` of `ui.sort` and `ui.fillIn`). `data-room` is `on` while the engine keeps it, and `off` after the engine gave it up for a question. |
| component | `ui` | A control that the engine builds for an answer, such as `ui.choices` or `ui.sort` |
| kaart (in een app) | `card` | A card that a learner sorts or fills in (`ui.sort`, `ui.fillIn`). It is not the loginkaart of the platform. |
| bak | `bin` | A place where a learner puts the cards in `ui.sort` |
| toeval | `seed` | A number that fixes the random choice, so the same question comes back (`?toeval=`) |
| motor | `ENGINE` | Part 4 of `app/index.html`. It runs the practice. `tools/upgrade_motor.mjs` replaces it. |
| sleutels | `sw-keys` | The list of keys that the code uses. It must be equal to the keys in `schoolwijs.json`. |
| sjabloon | `template-app` | This repository. Most apps start from it. |
| bibliotheek (map) | `libraries/` | The folder with the JavaScript files of other makers, such as three.js. It is no library of apps, such as the Schoolwijs-bibliotheek of the platform. |
| klas (in de motor) | `class` | The class that plays or teaches, from `sw.context.class`: the grade, the `stream` and the `finality`. It is `null` for a guest and standalone. The engine turns the option `klas` of the settings `stroom` and `finaliteit` into the value of the class. |
| markering | `mark` | The result of an answer on a card, piece, item or slot, after the answer: a color, a ✓ or ✗ badge, and a dashed border for a wrong one (`mark()`, `.mark-good`, `.mark-wrong`, `.mark-missed`). |
| rondje (✓ of ✗) | `badge` | The small ✓ or ✗ on the corner of a marked card, piece, item or slot. It is a pseudo-element, so the size does not change. |
| plek (voor een kaart) | `target` | A place where a chosen card can go: a bin, a slot or the tray. It lights up after a tap (`is-target`). |
