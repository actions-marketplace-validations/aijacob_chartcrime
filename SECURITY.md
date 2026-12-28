# Security

chartcrime opens files from other people, so it treats every one as hostile. It has no runtime dependencies, runs no macros or code from a file, follows no links in it and makes no network requests.

What that means in practice, with tests in `test/attacks.test.js` and `test/browser`:

- **Time and memory:** every file is read once from start to end, and unpacked size, parts, series and points are limited.
- **Hiding:** a chart that cannot be read is reported and never counted as clean. Two parts with one name, or two indexes that disagree, are refused, because programs differ about which one counts.
- **Terminals and build logs:** control codes and GitHub workflow commands in labels and file names are made harmless.
- **Writing:** copies and reports never replace a file unless you ask with `--force`, are never written through a shortcut, and keep the permissions of the original.
- **The web page:** text from a file is never treated as markup, and the page cannot load or send anything.

If you find a file that makes it hang, crash, use far too much memory or run anything, please report it privately: use **Report a vulnerability** under the Security tab, or write to aijacob@oldport.ae. Please don't open a public issue for it.

Only the latest release gets fixes.
