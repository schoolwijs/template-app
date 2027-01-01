# AGENTS.md

Instructions for AI coding agents (Claude, etc.) that work in `schoolwijs/template-app`.

These instructions are for the template itself. Did you make a repository from the template? Then delete this file, or replace it with the instructions for your app.

## A hero template

The template is a hero template. Its demo app in `app/` shows each feature that a Schoolwijs app can use, and shows it well. Makers learn from the demo and copy from it.

The demo shows:

- each field of `schoolwijs.json`, such as `variants`, `settings` and `milestones`;
- each part of the SDK that an app calls, such as evidence, storage and Verkennen;
- each part of the motor and each component.

When you change the template:

- A new feature for apps is complete only when the demo shows it. Add it to the demo and to the README in the same pull request. For a feature of the platform, make this pull request after the platform change is live.
- Show a feature as a real app uses it. One clear use of each feature is enough.
- Keep the demo an example of good work: clear Dutch texts, a good layout on each screen size, and no errors from `tools/check_app.mjs`.
- Explain each feature in the README, and tell where the demo shows it.

The template is not a finished app. The worked-out Hero App is the Tafeltrainer, in `schoolwijs/app-rekentrainer`. It is built on this template and keeps its own repository. The template shows each feature; the Tafeltrainer shows one finished app.

## Language

- Code is English: identifiers, file and folder names, CSS classes, `localStorage` keys, comments, test names and branch names. The motor is `ENGINE` in code, as in the part marker `4. ENGINE`.
  - Comments and test names use the English name of a term in `docs/glossary.md`. The first time in each comment or test name, put the Dutch word after it between brackets: `a skill (vaardigheid)`. A search for the Dutch word then also finds the code. When both words are the same, such as `variant`, leave out the brackets.
  - Add a row to `docs/glossary.md` for each new term. Do not change a row "Van het platform" alone: its header tells how.
- Text about the work is Dutch, in *klare taal* (B1). This includes commit descriptions, pull requests, issues, and every comment and review on them. It also covers ADRs, plans, design documents and the glossary. Use the Dutch words of `docs/glossary.md`. In this text, a Dutch word needs no brackets.
- Two kinds of text stay English: text that a tool writes, and the agent files `AGENTS.md` and `.claude/skills/`.
- Do not translate technical jargon in text about the work. Where a Dutch-speaking developer says the English word, write the English word: seed (not *zaad*), fallback (not *terugval*), deploy (not *uitrol*). The end of `docs/GLOSSARY.md` of `schoolwijs/platform` has the rule and more examples. That list is not complete.
  - A term with a row in the glossary keeps its Dutch word.
  - Users see no jargon. Tell them in plain Dutch what happens.
- What users see is Dutch: the texts of the demo, the messages of the tools, the README and all URLs. This includes the URL parameters of the demo, such as `?scherm=`, `?vaardigheid=`, `?niveau=` and `?variant=`.
- Dutch content stays Dutch: the content of the demo, the keys in `schoolwijs.json` and `sw-keys` of a Dutch app, and values that the app shows on screen.

## Style

These rules apply to all copy: code comments, the README, the texts of the demo and the tools, commit messages, pull requests and issues.

- Write English in [ASD-STE100 Simplified Technical English](https://www.asd-ste100.org/). For example: one topic per sentence, at most 20 words in an instruction and 25 in a description, active voice, the same word for the same thing.
- Then use the `humanizer` skill (`.claude/skills/humanizer/SKILL.md` of `schoolwijs/platform`) and the patterns in [Wikipedia: Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) to remove signs of AI writing.
- Write Dutch in *klare taal* (B1 level) with the same rules. Apply the humanizer patterns that also occur in Dutch.

## Toolstack

Node.js is the toolstack of this repository. The tools and their tests are JavaScript modules (`.mjs`) for Node 22 or later. `browser_check.mjs` also uses Google Chrome.

- Write a new tool in Node. Do not add Python, a shell script or another runtime.
- A tool uses no npm packages. Does a tool need one, as the voice of `make_speech.mjs` does? Then put that part in a folder of its own, with a `package.json` and a `package-lock.json`, as in `tools/voice/`. The tool installs the packages itself.

## Other rules

Do you change part 4 or the block `TEMPLATE-COMPONENTS` of `app/index.html`? Then raise `SW_ENGINE_VERSION`, once per pull request, and update `tools/engine-version.json`. A test checks this and gives the new hash.

The motor and the demo app follow the rule for old devices in the section "Regels" of `packages/sdk/guide/llms.md` of `schoolwijs/platform`. `tools/tests/old-safari.test.mjs` checks one part of it.

`docs/architecture/README.md` of `schoolwijs/platform` shows how this template, the apps and the server work together, with a page for each topic. Only the team can open it. Does a component or a field of the motor come, go or get a new name, or does this repository get another task? Then also update the page about it. The section "Architecture pages" in `AGENTS.md` of `platform` has the rules.

Follow `AGENTS.md` of `schoolwijs/platform` for commits, pull requests and issues. Its section "Other repositories" tells how a change of the platform reaches this repository.
