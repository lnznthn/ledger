---
name: verify
description: Prove that a change to Ledger is safe to release. Use after any edit to index.html, sw.js, the manifest or apps-script, before a commit, and whenever asked whether Ledger still works.
---

# Verify a change to Ledger

1. After any edit to the script in `index.html`, run `node test/policy.js`. The security policy names the script by its hash, and the app does not start while they differ.
2. Run everything: `node test/run.js`. It needs Node, Playwright, Chrome (or `CHROME_PATH`) and openssl, takes about half a minute, and never contacts the real sheet.
3. It must end with `ALL TESTS PASS`. A failure is a fault in the app until shown otherwise: find the cause before touching a test. Change an expected figure only when the owner asked for that behaviour to change, and work the new figure out by hand from the rows in `test/fake-sheet.js`.
4. If the change adds or alters behaviour, add a check to the matching area of `test/app.test.js` (or `test/scripts.test.js` for `apps-script`). Then break the new behaviour on purpose, run `node test/policy.js`, see that check fail, restore it and run it again. A check never seen to fail proves nothing.
5. If the change can be seen, take a screenshot of the screens it touches on a phone (390 px) and a desktop (1400 px), in light and dark, and look at them. The tests check behaviour, not looks.
6. Follow the release checklist in `ARCHITECTURE.md`.
7. Report what ran, how many checks passed, anything that failed, and what was not covered.

One area alone, by part of its name: `node test/app.test.js bulk`. One part alone: `node test/run.js files`.

## What these tests cannot see

- The real `Code.gs`, which is not in this repository. The fake sheet follows the protocol in `ARCHITECTURE.md`; after a change to the real script, sync a real device once and compare.
- Safari and a real iPhone: the home-screen app, the on-screen keyboard, pull to sync.
- How anything looks.

Test data is made up and uses names such as "Account A". Never put a real name, amount, address or key in a test.
