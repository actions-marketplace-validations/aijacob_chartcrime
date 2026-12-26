---
name: chartcrime
description: Check that the charts in a PowerPoint, Excel or Word file are not misleading (cut axes, 3-D pies, slices over 100%, wrong labels). Use after making or editing any file with charts, or when asked whether a chart is honest.
---

# chartcrime

It compares how each chart is drawn with the chart's own numbers. Geometry, not judgement, so the same file always gets the same answer.

## Run it

```bash
npx --yes github:aijacob/chartcrime <file or folder> --json
```

Each file has a `status`:

- `crime`: a chart gives a different picture than its numbers, and the finding says by how much.
- `suspicious`: a reader could easily get the wrong idea, but there may be a good reason.
- `clean`: nothing misleading found. This says nothing about whether the numbers are true.
- `incomplete`: nothing found, but some charts could not be read. `notes` says which. Say so.
- `no-charts`: there are no charts, or they are pictures. Say that, not "the charts are fine".
- `blocked`: the file could not be read. Never describe it as checked.

Each finding has `title`, `text` (the measurement), `fix` and `fixable`. `charts[].where` says which slide or sheet.

## Then

- **In a file you made:** fix the chart in the code that made it, then run the check again. A bar chart from python-pptx, openpyxl or XlsxWriter needs its axis minimum set to 0, because Office cuts the axis by itself when the values are close together.
- **In the user's file:** list what was found, with the numbers. Repair it only when they ask: `npx --yes github:aijacob/chartcrime <file> --fix` writes `<name>-honest.<ext>` next to it and leaves the original alone.
- What `--fix` leaves over needs a decision about data or wording, for example slices that add up to 128%. Say what the options are and let the user choose.
- Bars need a zero, lines do not. Do not "fix" a zoomed line chart unless asked.

## Limits

It cannot read pictures of charts, PDFs, old .ppt, .xls and .doc files, or the newer waterfall, treemap, funnel and map charts.
