<p align="center">
  <a href="https://aijacob.github.io/chartcrime/"><img src="https://raw.githubusercontent.com/aijacob/chartcrime/main/assets/logo.svg" width="340" alt="chartcrime"></a>
</p>

<h1 align="center">Misleading chart checker for PowerPoint, Excel and Word</h1>

<p align="center"><b>Is your chart lying?</b> chartcrime finds truncated axes, tilted pies and graphs that exaggerate,<br>measures by how much, and saves an honest copy.</p>

<p align="center">
  <a href="https://aijacob.github.io/chartcrime/"><img src="https://img.shields.io/badge/check_a_file_now-ff7a2e?style=for-the-badge" alt="Check a file now"></a>
  <a href="#what-it-catches"><img src="https://img.shields.io/badge/see_what_it_catches-2f5d50?style=for-the-badge" alt="See what it catches"></a>
</p>

<p align="center">
  <a href="https://github.com/aijacob/chartcrime/actions/workflows/ci.yml"><img src="https://github.com/aijacob/chartcrime/actions/workflows/ci.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="https://github.com/aijacob/chartcrime/releases/latest"><img src="https://img.shields.io/github/v/release/aijacob/chartcrime?color=2f5d50" alt="Latest release"></a>
  <a href="https://github.com/aijacob/chartcrime/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f5d50" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/runtime_dependencies-0-2f5d50" alt="No runtime dependencies">
  <img src="https://img.shields.io/badge/uploads-none-2f5d50" alt="Nothing is uploaded">
</p>

<p align="center">
  <a href="#try-it">Try it</a> &nbsp;|&nbsp;
  <a href="#what-it-catches">What it catches</a> &nbsp;|&nbsp;
  <a href="#fix-a-misleading-chart">Fix a chart</a> &nbsp;|&nbsp;
  <a href="#command-line">Command line</a> &nbsp;|&nbsp;
  <a href="#github-action">GitHub Action</a> &nbsp;|&nbsp;
  <a href="#agent-skill">Agent skill</a> &nbsp;|&nbsp;
  <a href="#questions">Questions</a>
</p>

![Three bars standing in a police line-up. As PowerPoint draws them, Old Port at 96% is six times as tall as Harbour Co at 91%. By the numbers they are nearly the same height.](https://raw.githubusercontent.com/aijacob/chartcrime/main/assets/demo.gif)

**chartcrime is a free, open source tool that checks charts and graphs for misleading design.** It reads the charts inside PowerPoint, Excel and Word files, compares how each one is drawn with its own numbers, and tells you what is exaggerated and by how much. Then it saves an honest copy.

- **Works on real files:** `.pptx`, `.xlsx`, `.docx` and their macro and template versions
- **21 checks**, 7 of them with a repair that never changes a number
- **Geometry, not AI**, so the same file always gets the same answer
- **Private:** your file never leaves your device, and there is nothing to sign up for

## One in ten bar charts has a truncated axis, and mostly nobody did it on purpose

A truncated y-axis starts above zero, so a small difference looks huge. Leave the axis on automatic, and PowerPoint and Excel start it above zero whenever the values are close together. A small lead turns into a landslide, and you never chose it.

chartcrime was run over 1,350 charts from 119 public GitHub projects:

| What was counted | Result |
| --- | --- |
| Bar charts | 820 |
| Bar charts that do not start at zero | 79 (9.6%) |
| Of those, cut by Office itself | 74 |
| How much longer the longest bar looked next to the shortest, in the middle case | 6 times |

It works on readers. In [five studies from 2021](https://doi.org/10.1016/j.jarmac.2020.10.002), 83.5% of people saw the difference between truncated bars as bigger than it was, and teaching them about it first did not make the effect go away.

## Try it

**In your browser:** [aijacob.github.io/chartcrime](https://aijacob.github.io/chartcrime/). Drop in a file, or click one of the samples. Nothing is uploaded: the page is one HTML file whose own security policy blocks every connection. Save it and it works without internet.

**In a terminal:**

```bash
npx github:aijacob/chartcrime deck.pptx
```

```text
deck.pptx  guilty: 5 crimes in 5 charts

  slide 1  Old Port has the happiest customers, column chart
  ✗ Bars that do not start at zero
    Office starts this axis at about 90% by itself, because the values are close together.
    "Old Port" (96%) is 5.5% more than "Harbour Co" (91%), but its bar is drawn 6 times as tall.
      drawn  █████
             ████████████████████████████████
      real   ██████████████████████████████
             ████████████████████████████████
```

![The results page. Guilty: 4 of 5 charts. The first chart is shown as it is drawn and by the numbers.](https://raw.githubusercontent.com/aijacob/chartcrime/main/assets/results.png)

## What it catches

![Six charts, each as it is drawn and by the numbers: a 3-D pie that adds up to 128%, uneven years, a pie that includes its total, stacked lines, an upside-down axis and a typed label.](https://raw.githubusercontent.com/aijacob/chartcrime/main/assets/catches.png)

| Problem | How it misleads | Repaired |
| --- | --- | :---: |
| **Truncated axis** | Bars or areas start above zero, set by hand or by Office, so a small lead looks like a landslide | Yes |
| **3-D pie, bar and cone charts** | The tilt makes front slices look bigger than back ones | Yes |
| **Pie chart over or under 100%** | 52% is drawn as 41% of the circle | |
| **Total as a slice** | The total row slipped into the pie, so every real slice is half its size. Negative slices are caught too | |
| **Stacked line chart** | Lines are added on top of each other, so 80 is drawn at 1,200 | Yes |
| **Inverted axis** | The scale runs upside down, so a fall looks like growth | Yes |
| **Reversed timeline** | The newest year is on the left, so growth looks like decline | |
| **Uneven time intervals** | Ten years take as much room as one | |
| **Wrong data label** | Somebody typed 1,920 on a bar that is 1,402 | |
| **Outdated chart** | The slide shows other numbers than its own data sheet | |
| **Dual axis chart** | Two scales for one unit, so the same height means different things | Same chart type only |
| **Bubble chart sized by width** | 4 times as much covers 16 times the area | Yes |
| **Clipped values** | The largest value runs off the end of the axis | Yes |
| **Logarithmic scale** | Bars lose their meaning, and lines need a note that says so | |
| **Hidden or missing rows** | The chart skips hidden rows, or newer rows right below its range | |
| **Mismatched small multiples** | Look-alike charts on one slide with different scales | |

There are three levels. A **crime** gives a different picture than its numbers, and the finding says by how much. **Suspicious** means a reader could easily get the wrong idea, but there may be a good reason. **Tips** are small things, shown with `--tips`.

It knows the usual exceptions: rankings may run upside down, an index may be measured from 100, a line may be zoomed in, charts in Arabic and Hebrew may run from right to left, and half a speedometer is invisible on purpose.

## Fix a misleading chart

```bash
npx github:aijacob/chartcrime deck.pptx --fix   # writes deck-honest.pptx
```

The copy changes how a chart is drawn and never what it says. Every number, label, colour and slide stays, parts of the file that need no repair are copied byte for byte, and your original is not touched.

What is left over needs you, because the data or the wording has to change. Slices that make 128% could mean people gave more than one answer (use bars) or that a number is wrong (fix it). No tool can know which.

## Who it is for

- **Anyone who presents numbers:** a check before the deck goes to the board, the client or the class
- **Marketing and sales:** campaign reports and dashboards full of close percentages
- **Analysts and finance teams:** monthly packs that are copied from last month
- **Teachers and students:** real examples of how charts mislead, with the maths
- **Journalists and reviewers:** a second look at somebody else's slides
- **People who make charts with code or AI:** python-pptx, openpyxl and XlsxWriter leave the axis on automatic unless you set it

## Command line

Needs Node 20.12 or newer. There is nothing else to install. The examples below run it straight from this repository.

```bash
npx github:aijacob/chartcrime deck.pptx report.docx           # check some files
npx github:aijacob/chartcrime ./reports                       # check a folder
npx github:aijacob/chartcrime deck.pptx --report check.html   # every chart next to its honest version
```

| Option | What it does |
| --- | --- |
| `--fix` | Save an honest copy next to each file |
| `--report <file>` | Save one page with all pictures, safe to email |
| `--tips` | Show small things too |
| `--strict` | Also fail on suspicious charts |
| `--ignore three-d,two-scales` | Skip some checks. `--list` shows all 21 |
| `--fail-on never` | Report, but always exit with 0 |
| `--json` | Output for scripts |

It exits with 0 when nothing is misleading, 1 when something is, and 2 when a file or a chart could not be read. Newer chart types that are not supported give a warning.

<details>
<summary>Use it from JavaScript</summary>

```bash
npm install github:aijacob/chartcrime
```

```js
import { readFile, writeFile } from 'node:fs/promises';
import { check, fix } from 'chartcrime';

const bytes = new Uint8Array(await readFile('deck.pptx'));
const report = check(bytes, { name: 'deck.pptx', draw: true });
report.status;   // 'crime', 'suspicious', 'clean', 'incomplete', 'no-charts' or 'blocked'
for (const c of report.charts) console.log(c.where, c.title, c.findings, c.before, c.after); // before and after are SVG

const copy = await fix(bytes);
if (copy.bytes) await writeFile('deck-honest.pptx', copy.bytes);
```

</details>

## GitHub Action

```yaml
- uses: actions/checkout@v7
- uses: aijacob/chartcrime@v1.0.0
  with:
    path: docs reports
```

Or before every commit, with [pre-commit](https://pre-commit.com):

```yaml
- repo: https://github.com/aijacob/chartcrime
  rev: v1.0.0
  hooks:
    - id: chartcrime
```

## Agent skill

AI assistants make a lot of slides now, and the libraries they use leave the axis on automatic. This makes a coding agent check its charts before it hands them over.

```bash
npx skills add aijacob/chartcrime
```

## How it was tested

- **On real files:** 6,818 different public Office files with 1,920 different charts, including the test files of Apache POI, LibreOffice, XlsxWriter and python-pptx, and dashboards people had put on GitHub. False alarms found this way were fixed.
- **On repairs:** 485 charts in 240 of those files were repaired and checked against the official Office Open XML schema. None became less valid, and nothing outside the repaired charts changed.
- **On hostile files:** it was attacked before release with files made to hang it, hide a chart, take over a terminal, give orders to a build log, write outside its folder or run code in the web page. What worked was fixed and has a test. See [SECURITY.md](https://github.com/aijacob/chartcrime/blob/main/SECURITY.md).
- **On broken files:** more than 10,000 randomly damaged files do not crash it.
- **64 tests** and a browser test that clicks through the page.

You can repeat the survey on any folder with `node scripts/survey.mjs <folder> --list`.

## What it cannot do

- It compares a chart with its own numbers. It cannot tell whether the numbers are true.
- It cannot read pictures of charts, PDFs, or old `.ppt`, `.xls` and `.doc` files. It says so instead of calling them fine.
- Waterfall, treemap, funnel, map and other newer Office charts are listed as not checked.
- Office does not store where an automatic axis starts. chartcrime works it out with the [rule Excel uses](https://peltiertech.com/how-excel-calculates-automatic-chart-axis-limits/), so the exact starting value is an estimate. That is why it says "about".
- The pictures are redrawn from the data. They show the shape of your chart, not its styling.
- A sample of 60 repaired files was opened in LibreOffice, none in Microsoft Office yet. If something looks off in your version, please [open an issue](https://github.com/aijacob/chartcrime/issues).

## Questions

### How do I check if a chart is misleading?

Open the [web app](https://aijacob.github.io/chartcrime/) and choose the PowerPoint, Excel or Word file it is in. Every chart that does not match its own numbers is shown next to an honest version, with the difference measured.

### What is a truncated axis?

An axis that does not start at zero. In a bar chart the length of the bar is the message, so cutting off the bottom changes the message: 96% against 91% can look 6 times as large.

### Why does my Excel or PowerPoint chart not start at zero?

If the axis is on automatic and the smallest value is at least five sixths of the largest, Office starts the axis above zero by itself.

### How do I make the y-axis start at zero in Excel or PowerPoint?

Right-click the axis, choose Format Axis and set Minimum to 0. To do it for every chart in a file at once, run chartcrime with `--fix` or use the "Save an honest copy" button in the web app.

### Is it always wrong when an axis does not start at zero?

No. Bars and areas need a zero, because their length is the message. A line shows change, so it can start anywhere, as long as readers notice.

### What makes a graph misleading?

Mostly one of five things: an axis that does not start at zero, 3-D effects, a pie that does not add up to 100%, time steps of different length drawn at the same distance, or two scales in one picture. chartcrime checks for all of them.

### What is wrong with 3-D pie charts?

The tilt squashes the slices at the back, and the rim adds colour to the ones at the front. The same number looks bigger at the bottom of the pie than at the top.

### What is a lie factor?

Edward Tufte's name for how much a chart exaggerates: the size of the effect in the picture divided by the size of the effect in the data. chartcrime reports the same idea in plain words, "5.5% more, but drawn 6 times as tall".

### Does it work with Google Sheets, LibreOffice or WPS files?

Yes, once they are saved as `.xlsx`, `.pptx` or `.docx`. The test files included charts saved by Google Sheets, LibreOffice, ONLYOFFICE and WPS. Every program picks its own automatic axis, so chartcrime shows the chart as Microsoft Office would draw it.

### Can it check a chart in a PDF or a screenshot?

No. Those only hold a picture of the chart, and guessing numbers from a picture is unreliable. Check the file the chart was made in.

### Is my presentation uploaded anywhere?

No. The web app runs inside the page on your device, and the page is blocked from making any connection. The command line tool makes no network requests either.

### Is there something similar?

For charts made in code there is [vega-lite-linter](https://github.com/idvxlab/vega-lite-linter). For screenshots of charts, [Misviz](https://github.com/UKPLab/acl2026-misviz) is research on detecting misleading ones with AI models. chartcrime reads the real charts inside Office files, so it works with exact numbers and can repair them.

## Contributing

```bash
npm install
npm test
npm run build    # writes docs/index.html, the whole web app in one file
```

The best bug report is an innocent chart it accused, or a guilty one it missed. See [CONTRIBUTING.md](https://github.com/aijacob/chartcrime/blob/main/CONTRIBUTING.md).

If it saved you from an awkward question in a meeting, a star helps other people find it.

## Licence

[MIT](https://github.com/aijacob/chartcrime/blob/main/LICENSE), free for personal and commercial use. Made by [Athul Iyju Jacob](https://athuliyjujacob.com). The font is Overpass, under the SIL Open Font License. The companies in the samples are made up.
