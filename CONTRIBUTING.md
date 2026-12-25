# Contributing to chartcrime

Bug reports, fixes, docs and new checks are all welcome.

- For a bug, open an issue with the chart type, the numbers in it, what you expected and what happened. Issues are public, so a small file with made-up numbers is better than a private one.
- For a new check or a larger change, open an issue first so we can agree on the approach.
- Small fixes can go straight to a pull request.

## Setup

```sh
git clone https://github.com/aijacob/chartcrime
cd chartcrime
npm install
npm test
npm run build   # after changes in src/ or web/, so docs/index.html stays in step
```

The commands work the same in PowerShell, Command Prompt, macOS and Linux shells.

## Changing a check

An innocent chart that gets accused costs more trust than a guilty one that gets away. Before you loosen or tighten a rule, run it over files you did not make and look at every finding:

```sh
node scripts/survey.mjs <folder> --list
```

## Pull requests

Keep each one to a single change, with a test, and update the README and CHANGELOG.md if users will notice it.
