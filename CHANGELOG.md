# Changelog

## Unreleased

- The licence is now Apache 2.0 instead of MIT, with a NOTICE file that credits Athul Iyju Jacob. Versions already released stay under MIT.

## 1.1.0

- New check: missing values that a line draws as zero, for example the months still to come. The repair leaves a gap instead. Text in a cell that is drawn as zero is found too.
- Bars that hang from the far end of the axis, so the biggest number gets the shortest bar, are now found and repaired.
- Time that runs from right to left can now be repaired. The numbers stay on their side of the chart.
- A repair that brings up another problem, for example a cut axis behind a 3-D effect, now repairs that one too.
- Fewer false alarms: an axis that ends far above the values is no longer said to be cut, and percent signs that are only text are read correctly.
- Files saved as zip64, which some .NET and Java programs do for every file, can be read.
- Saving an honest copy works in Safari when the page was saved to disk first, and the page also works where a browser does not allow a background worker.
- Extreme numbers no longer break the pictures, and a file named twice is checked once.

## 1.0.0

First release: web app, command line tool, GitHub Action, pre-commit hook and agent skill. 21 checks for charts in PowerPoint, Excel and Word files, seven of them with a repair.
