# Security

chartcrime opens files from other people, so it treats every one as hostile. It has no runtime dependencies, runs no macros or code from a file, follows no links in it and makes no network requests. The web page's own security policy blocks all connections. There are limits on unpacked size and number of parts, control characters are removed from the chart text it prints, and shortcuts inside a folder are not followed.

If you find a file that makes it hang, crash, use far too much memory or run anything, please report it privately: use **Report a vulnerability** under the Security tab, or write to aijacob@oldport.ae. Please don't open a public issue for it.

Only the latest release gets fixes.
