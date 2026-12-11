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

## Other rules

Follow `AGENTS.md` of `schoolwijs/platform` for commits, language and style. Its section "Other repositories" tells how a change of the platform reaches this repository.
