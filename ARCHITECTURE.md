# Ledger: how the app works

Ledger is a single-page web app (PWA) over a finance Google Sheet, installed on a phone's home screen and also opened in a desktop browser, where it shows a dashboard layout (see Layouts). It is local-first: the device keeps the full log, computes every balance itself, and uses the sheet only to download new rows, write new rows, and read a few summary values it cannot derive from the log. This file is the reference for anyone changing the app.

This repository is public and served by GitHub Pages. Keep balances, account numbers, people's names, the spreadsheet ID and the connection key out of this file and out of the code. The owner's names (types, tab labels, the sheet's tab names, figure and line names), thresholds, currency, examples and finance definitions live in the sheet (the Config and Definitions tabs, see The sheet), never here.

## Files and deployment

| File | Role |
| --- | --- |
| `index.html` | The whole app: markup, CSS and one `<script>`. Version is the `VERSION` constant near the top of the script. |
| `sw.js` | Service worker. The page is cached-first with a background refresh (stale-while-revalidate): a launch is served from the cache at once and never waits on the network, the fetch that follows stores the newest copy, and a newer copy takes effect on the next launch. When the stored page differs from the one it replaces, the worker notes the time under `./__changed` (in its own cache) and posts `{type:'update'}` to the open windows, and it answers a `{type:'check'}` from the page by fetching again and replying with the time of the last change (see Updates); with nothing cached yet the page waits for the network. Icons, fonts and the manifest are cache-first, refreshed in the background. Never caches sheet data. On activation it deletes only caches whose names start with `ledger-`, because other apps are served from the same address and keep their own. |
| `manifest.webmanifest`, `icons/` | Home-screen install metadata. |
| `fonts/` | The five font files of the look (Inter 400, 500, 600 and 700, Space Grotesk 700), served with the app so text looks the same offline; all five are in the service worker's offline list. `fonts/README.md` names their source and `fonts/OFL.txt` holds their licence. |
| `apps-script/edits.gs`, `apps-script/allocations.gs` | Two files of the sheet's script: editing a logged row, and the allocation slots. |
| `test/` | The tests; `node test/run.js` runs them all. Not part of the app. |

The back end is a Google Apps Script web app (`Code.gs`) bound to the spreadsheet. Apart from the two files above, its source is **not** in this repo; it lives in the sheet's Apps Script project (Extensions → Apps Script), and changing it needs the owner's Google sign-in. Any change to the script is redeployed through Deploy → Manage deployments → edit → New version, which keeps the `/exec` URL; a new deployment would change it.

### Release checklist

1. Bump `VERSION` in `index.html`.
2. Bump `CACHE` in `sw.js` to the same version (`ledger-vX.Y.Z`). The browser only installs a new service worker when the bytes of `sw.js` change, so skipping this means phones keep the old app.
3. Never commit an empty or truncated `sw.js`. Versions 1.3.1 and 1.8.0 each shipped an empty `sw.js` by accident, breaking offline launch until 1.5.2 and 1.8.1 restored it. Check `test -s sw.js && node --check sw.js` before every commit.
4. Check the script parses, for example `node -e "const h=require('fs').readFileSync('index.html','utf8');new Function(h.slice(h.indexOf('<script>')+8,h.lastIndexOf('</script>')))"`.
5. Check the Look 2 block (see Shared look): this prints `5b641e58832c98cd`, the same value Docket's test run checks. (Team HQ still carries the earlier look and its own hash.)
   `node -e "const h=require('fs').readFileSync('index.html','utf8'),m='/* end look 2 */',a=h.indexOf('/* Look 2'),b=h.indexOf(m)+m.length;console.log(require('crypto').createHash('sha256').update(h.slice(a,b)).digest('hex').slice(0,16))"`
6. Run `node test/policy.js` after any change to the script (see Security policy), then `node test/run.js`; it must end with `ALL TESTS PASS` (it repeats the checks of steps 2 to 5).
7. Commit and push to `main`. The next launch or resume with signal runs the new version.

### Tests

`node test/run.js` runs everything in about half a minute. It needs Node, Playwright, Chrome (or `CHROME_PATH`) and openssl, installs nothing, and never contacts the real sheet: `test/server.js` plays every host the browser asks for.

| File | Checks |
| --- | --- |
| `test/files.test.js` | The files as published: `sw.js` whole, versions in step, the offline list complete, the Look 2 block, nothing loaded from another site |
| `test/scripts.test.js` | `edits.gs` and `allocations.gs`, run unchanged against `test/fake-sheet.js` |
| `test/app.test.js` | The app in Chrome: connecting, balance and report math against figures worked out by hand, adding, waiting and refused entries, editing, bulk import, sync, allocations, two copies, offline launch and updates |

The fake sheet follows the Sync protocol section below, because `Code.gs` is not in this repo: a fault in the real script is outside what the tests can see. So are Safari and a real iPhone. `.claude/skills/verify/SKILL.md` says how to use the tests on a change.

## Layouts

The same `index.html` has two layouts, and `applyLayout()` picks one when the page loads.

- **Phone:** four tabs with a solid bottom tab bar (it minimises to a capsule and an add circle on scroll, see Shared look), in the order `rep`, `bal`, `act`, `add`. Their labels come from the Config tab.
- **Desktop dashboard:** the `pc` class on `<html>`. The `bal`, `rep` and `act` views sit side by side in three columns that scroll independently, and the tab bar is hidden. The add form becomes a centred modal opened from the header button or the N key, and every other sheet (settings, bulk import, row details, allocations) becomes a centred dialog. The queue of entries waiting to reach the sheet moves to the top of the `act` column, and a queue pill in the header (count and state, one tap to the `act` column) stands in for the header's sync text while entries wait.

Auto mode chooses the dashboard when the media query `(hover: hover) and (pointer: fine) and (min-width: 1000px)` matches, and re-checks whenever that query changes. Settings → Layout can force either one (`prefs.layout`: `auto`, `phone` or `pc`).

On the dashboard, `renderView()` renders all three columns, and `switchTab(t)` opens the modal for `add` and otherwise re-renders and briefly highlights that column. Keyboard: N opens the add form, / focuses the search, Enter saves in the modal (Enter on the description takes the top suggestion), Shift+Enter saves and keeps the modal open, Esc closes the top layer.

Each browser keeps its own `localStorage`, so a computer is connected separately in Settings with the same connection code, and its first sync downloads the full log.

### Shared look

Ledger and Docket share Look 2; Team HQ still uses the earlier look. The first rules in `<style>`, from the comment `/* Look 2 … */` to `/* end look 2 */`, are one block of identical text in Ledger and Docket: the five font declarations, the light and dark colour tokens (ground, surface, well, ink, muted, hairlines, accent, the gradient `--grad`, selection, status colours, glass and scrim), the type sizes (11 px micro labels, 12 px labels, 14 px text, 16 px fields and headings, 24 px title, 34 px hero figure), spacing steps, corner radii, the row height `--row` (40 px, 36 px from 900 px), tap sizes, shadows, motion durations and easing (all zero under reduced motion) and the notch tokens `--sat` and `--sab`. Each repo keeps its own copy, and a hash keeps the two identical: step 5 of the release checklist prints the first 16 hex characters of the block's SHA-256, markers included, and Docket's test run asserts the same value. A change to the block is made in both repos in the same round, and the hash in both with it.

A short local `:root` follows the block. It also defines `--ink-2`, 72% ink on the ground (at least 7:1 in both themes), the colour of parts, and `--hair`, the hairline width (1 px; half a CSS pixel from 2 device pixels per CSS pixel up, so a hairline is one device pixel on a 3x iPhone). The bars have no blur and no translucency (see Header and tab bar). It sets `--sans` and `--num` again, after the block, with a metric-matched `Inter Fallback` (local Arial at 107%) ahead of the system font, so the swap to Inter on a cold launch does not move a number. It maps Ledger's own names onto the shared tokens (`--bg`, `--card`, `--in`, `--neg`, `--safe-t`, `--safe-b`; `--card` is the ground, the colour charts leave their gaps and rings in, because lists no longer have a surface), adds layout tokens (`--gut`, the 16 px side gutter that lists bleed out of, 14 px on the desktop dashboard; `--px` and `--px8`, the side padding of the bars, which honours the notch and the 560 px column; `--sbh`, the Save bar height; `--muted-on-well` and `--edge-ui`, the muted text and control-edge colours that keep their contrast on a well; `--hh`, the header height, 44 px, 56 px on the dashboard; `--tb`, the tab bar height, 48 px) and holds the colours only Ledger uses: the chart colours `--c1` to `--c6` and the spending-group colours `--g1` to `--g8`, in both themes. Anything that belongs to Ledger alone goes there, never into the block.

What the rules after it follow:

- **Parts, sums, totals, bottom line.** In every sheet that lists figures (the net cash and net liquid sheets) the same four steps apply with `.kv2` rows: parts (`.sub`) are 14 px/400 in `--ink-2` indented 12 px, a sum (`.sum`, the net liquid line that opens the net cash sheet) is 16 px/600 in full ink, a total (`.tot`, Liquid in the net liquid sheet) is 16 px/700 with a rule above, and the bottom line (`.tot.end`) is 20 px/700 with the 2 px rule. On Reports a sum that cannot hold its name and two figures on one line (`.row.se`, "Net liquid, start to end") puts the figures under its whole label. Parts (account, allocation, report sub-rows, category and source rows) are 14 px/400 in `--ink-2`, indented 12 px, decimals muted. Sums (a group header with its total, the Allocations header, summed Reports headers) are 16 px/600 in full ink. Grand totals ("Total …") are 16 px/700 with a stronger rule above. The bottom line (Net on the balance sheet, the net cash figure in its sheet, the Reports net liquid row) is 20 px/700 with a 2 px rule at 20% ink and 8 px extra space above. Row heights do not change. Activity entries stay full ink 14 px/400; a day header is 14 px/600 with its total 14 px/700. The same steps apply on the desktop. The test run asserts a larger size (on Activity a heavier weight) for every summed header than its parts, and a different colour on Balances and Reports.
- **Explanatory text.** A paragraph is one line at most; the rest sits behind a quiet closed `details` (`more()`, `.more`; its open state is kept in `state.more` only and never stored). Nothing is deleted.
- **Rows shared by Activity and the queue.** `entryRow()` draws both: colour bar, description, the muted "from → to" directly after the description (left-aligned, ellipsis, same line), the signed amount alone at the right edge. A queued row leads its meta with a small status tag (`.tg`).
- **Scroll fade.** While the header and tab bar are collapsed, `body::after` puts a ground-coloured gradient over the bottom edge, and `main` has extra end padding, so the capsule and add circle never sit over the amount column.
- **Motion.** A tab change cross-fades with `fadeIn` (opacity only, at most `--d2`); unfolding a balance-sheet group fades its rows (`.unfold`, `rowfade`). Both are off under reduced motion.
- **Flat lists.** Rows sit directly on the ground, full width, exactly `--row` tall, separated by a 1 px `--line-soft` hairline that starts at the title's left edge (`.row`; a second, 12 px meta line fits inside the same height). `.card` carries no surface, border or radius; it only groups. Exactly one element per screen is elevated: the hero (`.hero`, the gradient card with `--lift`). Nothing else uses the gradient except the add circle and a primary confirm button.
- **Amounts** are right-aligned, tabular, with the decimals in the muted tone and negatives in `--danger`: `amtH(n, opts)` builds the markup, `decH(text)` does the same for an already formatted string.
- **Controls.** The primary button is the gradient, a secondary button a `--well` fill, a quiet button text only; there are no outlined buttons or pills. Chips are 30 px, 12 px/600 on `--well`, and the chosen one takes the selected pair (`--sel`, `--on-sel`); a row of choices (`.tseg`: the add form's type, the edit sheet's type, the settings layout) is a grid of equal chips, the chosen one in the selected pair; chips are 28 px in the desktop columns and stay 30 px in dialogs. Fields are 44 px wells with no border, 16 px text and a 2 px accent ring on focus. Touch targets are 44 px: where the visible control is smaller a `::after` extends the area that takes the tap. `--accent` is for text links, focus and the active state. A quiet button (`.quiet`, `.linkbtn`) is text only, in the accent colour, or in the danger colour for a destructive one. Section labels (`.sl`, `.dayhead`) are 28 px rows of 12 px/600 muted text in sentence case with a count or total at the right; every screen and sheet uses these two classes, and a section label inside a view sits 20 px under what precedes it (16 px under a hero or the figure grid). Rows (`.row`) are exactly `--row` tall with the hairline starting at the title's left edge; the press wash applies only to rows that act on a tap (buttons and links), never to plain display rows. A 3 px by 20 px colour bar at a row's left edge (`.cb`, `.rp-cb`) takes its colour from a class (`sw-g1` to `sw-g8` for spending groups, `sw-c1` to `sw-c6` for chart colours, `sw-in` for incoming money), so the markup carries no inline colour.
- **Sheets and messages.** Sheets are `--surface` with a top radius `--r-xl` and a grab handle (a centred dialog from 900 px). Every sheet opens with the same title row (`.shd`: the title at the left, Close or Cancel as a quiet action at the right, 44 px tall), then an optional status line (`.ssub`, a 6 px dot and 12 px muted text), then its content; label and value lists use `.kv2` rows, field labels `label.label`, and the primary action sits last. Toasts and in-page banners use `--inv`, and a 3 px by 20 px bar at their left edge says whether they are an error or a warning. A banner or toast sits above the tab bar.
- **Picker.** `openPicker({ title, items, value, anchor, onPick, search })` opens one menu for every choice: a bottom sheet list on the phone (44 px rows, a check on the chosen row), a popover under its trigger on the desktop, with keyboard and screen-reader support (listbox, active descendant, type to jump, Esc). An item is `{ value, label, sub }` (`sub` is a muted figure at the right edge of the row) or `{ group: 'Name' }`, a 28 px section label that arrow keys, Home, End and type-to-jump skip. Each row's label sits in its own span, so a long name ends in an ellipsis and the figure keeps its place. With `search: true`, or automatically when there are more than eight choices, a 44 px search field on `--well` (36 px in the popover) sits above the list: it filters the rows as the owner types, hides a group none of whose rows match, and shows "No match" when nothing does; Enter chooses the highlighted row (the first match once the list narrows), and on the phone the field is not focused on open, so the keyboard stays down until it is tapped. `enhanceSelect(select, { label, kind, items })` hides a native select and puts a trigger (`kind` `'field'` or `'chip'`) in its place; the select stays the source of truth, so its change handlers run unchanged, and `syncPicker(select)` refreshes the trigger after a script sets the value. `items`, when given, is a function from the select to the picker's items; the add form's From and To and the edit sheet's source and destination pass `accountItems`, which groups the accounts under the summary tab's section names (the balance sheet's own grouping, each account once, an earmark section only for an account no other section holds), shows each account's balance beside its name, puts an account that is in no section under "Other accounts" and leaves a list with no account (the categories of an outflow) flat. The reports' view choices use the picker with chips as triggers.
- **Header and tab bar (phone).** The bars are solid, with no `backdrop-filter` anywhere in the page: the header (at rest and collapsed) and the tab bar are the opaque ground colour (`--ground`) with a hairline (the header's `::after`, shown once the page has scrolled; the tab bar's top border), the minimised capsule is `--surface` with the float shadow, and rows fade into the ground under the Save bar and the capsule with a gradient. A row passing under a bar is cut at the bar's edge: nothing from the list shows beside or behind the title while the header collapses, and the GPU blurs nothing. The header is one 44 px line: the screen title, the sync state as one unit at the right (12 px text with its 6 px dot after it, beside the settings icon; the text fades when the header collapses and the dot stays), and the settings icon. The tab bar is solid with four labelled tabs; the add tab is a 40 px gradient circle with its badge, except while Add is showing, when it is drawn as the active tab (ink icon and label, no circle, no badge). Until the Config tab has loaded the title reads "Ledger", never the fallback tab label. "Paste multiple rows" is an icon in the header on the phone (`#bulkBtn`) and the "Paste rows" button on the desktop. Scrolling down past about 80 px puts `min` on `<html>`: the header collapses to a 40 px solid bar with a centred 15 px title and the tab bar minimises to a capsule (the active tab) at the bottom left plus a 44 px add circle at the right. Scrolling up about 24 px, reaching the top or tapping the capsule restores both (`chrome` in the script; the handler is passive, reads `scrollY` once and writes in the next frame; the CSS moves things with transform and opacity only). It is off on the desktop dashboard, on the add tab, and in embed mode, where the outer page owns the chrome and the header and tab bar keep their fixed place.
- **Motion.** Tabs cross-fade (`--d2`, no slide), pressed rows and buttons get a `--well` wash or a small scale (`--d1`), sheets use `--d3`. A render skips the DOM when its markup is unchanged (`setHTML`), so a sync that brings nothing new flashes nothing and keeps the scroll position and pressed states. Reduced motion zeroes every duration through the tokens.
- The Reports line chart and the progress bar use `--c1`, Ledger's green. `--edge` is a border colour only, so faint text maps to `--muted`. Focus is visible wherever a keyboard is in use: `:focus-visible` draws a 2 px outline, and the amount and search fields, which sit bare inside a well, show the ring on the well.
- **Modal layer (one routine).** Every sheet, the picker and the desktop add dialog go through `modalOpen()` and `modalClose()`: the layer gets `role=dialog`, `aria-modal` and a label from its heading, everything behind it is `inert`, focus moves in and returns to the control that opened it, Tab wraps inside, and Escape closes the topmost layer (picker, then sheet, then add dialog) on both layouts. `closeSheet(restore)` and `closeAdd(restore)` use it. N and `/` are ignored while a layer is open. The add form carries no dialog role on the phone, where it is a tab. The picker on the phone has a grab handle and a Close button.
- **Tap area and chip state.** One rule gives every small control a centred 44 px hit box (`::after` with `max(100%, var(--tap))`): icon buttons, chips, quiet buttons, the clear button, the stack segments, the queue actions. Chips set their state through `pressed()` (class `on` plus `aria-pressed`); groups of chips are `role=group` with a label. The date chip is one button (`#dateBtn`) with the real date input overlaid and out of the Tab order. The toast is a live region (`status`, or `alert` for an error).
- **Charts** are drawn in CSS pixels at the column's real width (`chartW()`), and redrawn when the width changes, so their text stays 12 px at every width. Reports widths below 44 px per month are inherent at 12 and 18 months.
- **Keyboard (one rule for everything at the bottom).** A single `visualViewport` handler sets three properties on `<html>` while the on-screen keyboard is up (it covers more than 100 px) and removes them when it goes: `--kb`, how much of the screen the keyboard covers; `--vvh`, the height of the visible part; and `--kbo`, `--kb` less the tab bar. Sheets and the picker sit `--kb` up and are at most `--vvh` tall, so they end above the keyboard; the primary button row of a sheet (`.btns`) is sticky at the sheet's bottom, so it stays visible while the fields scroll; and the handler scrolls the focused field of an open sheet to the middle of the visible part (also 300 ms after any focus, for a keyboard that arrives late). On the desktop none of it applies. The Add tab's pinned Save bar and the toast ride `--kbo` as a transform with no transition, so they follow the visual viewport exactly while it scrolls; `sizeSugg()` caps the suggestion list so it ends above the Save bar. Amount fields use `inputmode="decimal"`, the connection code `inputmode="url"`, and the entry fields carry `enterkeyhint`. `parseAmount` reads a lone comma followed by one or two digits (12,50, as a regional keyboard types it) as a decimal point.
- **Scrolling on iPhone.** The scroll chrome clamps `scrollY` to 0..max before it decides anything, so the bounce at the end of a list is never read as scrolling up. Pull to sync (`pullToSync`) listens per touch: only a passive `touchstart` is attached at rest; a touch that starts with the page at the very top adds passive move/end/cancel listeners, and a non-passive `touchmove` that cancels the native drag exists only from the moment a pull is under way until the finger lifts, so scrolling and the system bounce never wait for the page. `html` has `overscroll-behavior-y: none`, sheets and lists `contain`; `touch-action: manipulation` is on every element (the line chart keeps `pan-y`, the scrims `none`), so a double tap never zooms and pinch still does; rows, totals and controls do not select text or show the callout (fields and the note classes stay selectable); `-webkit-text-size-adjust: 100%` keeps landscape text at its size; side insets are honoured by the bars (`--px`, `--px8`, the capsule and add circle) and the page gutters (`main`).
- **Launch and standalone.** The manifest's `background_color` and `theme_color` are the light ground (#FAFAFC). Two `theme-color` metas (with `media`) give #FAFAFC for light and #0B0D12 for dark; a tiny inline `<style>` as the first thing in `<head>` sets the `<html>` background for each colour scheme, so the first frame matches the theme before anything else is parsed; the app-capable metas (`apple-mobile-web-app-capable`, `mobile-web-app-capable`) are present and the status bar style is `default`, so iOS draws the status bar itself on a light or dark ground and `env(safe-area-inset-top)` stays 0 in the installed app (the header's safe-area padding still covers a notch in the browser and in landscape). There are no startup image files. All four Inter weights and Space Grotesk are preloaded.
- **Updates.** The cached page is what opens, so a page the worker stored behind it is not showing yet. The worker tells the open windows (`{type:'update'}`) when the stored page changed, and the app asks it (`{type:'check'}`) every time it comes back to the foreground (`visibilitychange`), because a suspended app misses messages; the worker's answer carries the time of the last change, and the app acts on it only if that is later than its own start. The app then shows a quiet toast, "Update ready" with a Reload button (`#updToast`, 44 px target, nine seconds, back on the next foreground while the update still waits), and also does so when a new `sw.js` finishes installing. It never reloads by itself; Reload is the owner's tap.
- **Layout limits.** The phone bars, the add circle and the Save bar are limited to a 560 px column. A forced Desktop layout needs a window at least 900 px wide. On the desktop the three columns have a true 24 px gap between their contents (`main` pads by 24 px less the gutter; views no longer bleed). The desktop Activity log leaves out queued entries, because the waiting block above it lists them; `.arow` uses `content-visibility: auto`.

### Security policy

A `Content-Security-Policy` meta tag near the top of `index.html` limits what the page can do, as a second wall behind `esc()`:

- **Scripts:** only the page's own script, named by its hash. Code injected through the sheet or a pasted row does not run. Every edit to the script changes the hash, so run `node test/policy.js`, which writes the new one; with a stale hash the app does not start, and the tests fail.
- **Connections:** the app's own site, `script.google.com` and `script.googleusercontent.com` (Apps Script answers from the second). The log cannot be sent anywhere else.
- **Everything else:** fonts, manifest and service worker from the app's own site; images from there or inline; inline styles allowed; forms, plugins, frames and a changed base address refused.

A meta tag cannot stop other sites from framing the page, so the frame guard below stays.

### Framing and copies

Ledger runs on its own or as a frame inside a page from its own site (the Ledger tab in Team HQ). A block at the top of the script walks up the frame chain: a parent from any other site, at any level, or a sandboxed frame that withholds same-site access, empties the page and stops the script before it reads storage. GitHub Pages cannot send the header that forbids framing, so this check stands in for it. Inside a same-site frame `<html>` gets the class `embed`: `--safe-t` and `--safe-b` drop to 0, because the outer page owns the notch and home-bar spacing, and the desktop title is left out (the outer page already names the app), so the status unit starts at the left edge.

Every copy of Ledger in one browser (a tab, the installed app, the frame in Team HQ) reads its state once at boot and writes it whole, so two working copies would lose or double entries. Each copy announces itself on a `BroadcastChannel` named `ledger` when it opens. The copy opened last does the work; an older copy is covered (`covered`) by a full-page layer with a "Use Ledger here" button, and the rest of its page is `inert`. While covered, `store.set` writes nothing and returns false, and `sync`, `flush`, `syncAllocs` and the keyboard handler return at once. "Use Ledger here" reloads the page, which reads the state again and covers the other copy. One exception passes the gate: when a send was under way as the copy was covered, its reply re-reads `ledger.queue`, removes the confirmed ids, marks the rejected ones and writes the queue back; the rest of that reply is ignored, and the working copy's next sync brings it. The newer copy may send an entry that the covered copy's last send already wrote, which is safe because `Code.gs` writes each entry id once. Known limit: an entry opened with Edit from the queue is held only in the form, so covering that copy loses it.

## Screens

Every screen is built by one render function and written with `setHTML`, so a render whose markup is unchanged leaves the DOM alone.

### Reports (`rep`)

`renderReports` writes, top to bottom: one row of period chips (3, 6, 12 or 18 months, `state.repN`; four equal columns, so they fit a 330 px desktop column); the hero (the figure 2 label with "today", the figure, and one line with the average monthly net over the period); then flat blocks under 28 px section labels, each in the same order as before: the cash flow chart with its two view choices as chips that open the picker (`data-rpk`: all flows or the outflow type alone, overlay or adjusted), a legend at 11 px, the selected month's breakdown rows and the per-month averages, the figure 2 line chart with its quarterly averages, the category and source lists, and the asset mix. "Hide details" on the cash flow and line blocks keeps only the chart (`prefs.closed`). The chart's selected month sits on a `--well` highlight. A bar row in the category and source lists is a fixed two-line row (`--row` plus 12 px): the name, a 6 px bar in the group colour and the figure on the first line, the other figures on a muted second line. Group and chart colours come from classes (`sw-*`), set per row from the Config groups (`gcls`); bar widths are set after the render from `data-w`. Amounts use ink for ordinary figures, the ok colour for incoming and the danger colour only for a true negative.

### Activity (`act`)

A 44 px search field (36 px with 14 px text in the desktop column), type chips (All and the types' plural labels) and, when a balance row was tapped, a removable chip for the account filter, then, ending the chip row, one quiet order chip (`#actSort`, a sort glyph and "By date" or "Recent", never the selected fill; it stays at the right edge while the type chips scroll under their fade) that opens the picker titled "Order"; the choice is the device-only `prefs.actSort`. The log is flat one-line rows (`.arow`) under 28 px day labels with the day's outflow total at the right. "By date" (the default) sorts once per render on the parsed entry date, newest day first, most recently added first within a day, so each day appears once; waiting entries sort by their own date and rows with no readable date come last under "No date". "Recently added" is the log in reverse sheet order with a label whenever the date changes between neighbours, so a day can repeat. Both views cap at the newest 400 in their order. A row is the group colour bar, the description, the muted "from → to" on the same line while it fits (it drops when it does not), and the amount: ink for spending, the ok colour for incoming, muted for transfers. Queued entries sit at the top with a "Queued" or "Rejected" tag. While a search is active a result-count label ("N results for …" with the outflow total) stands above the rows, and matches in the description and accounts are highlighted with `--tint` and `--tint-ink`; the clear button empties the field. The footer line (rows shown, size of the log on this device) stays at the end of the list. Tapping a row opens its details.

### Row details and edit sheets

`openRow` shows the status line (a dot and "Row N of the log tab", or "On this phone, not yet in the sheet" for a queued entry), a label and value list (date, type, source, destination, amount), and the actions: "Log again for today" (primary), Edit and "Copy as sheet row" (a secondary pair). `openEdit` shows the amount and date (a 44 px field and our own date trigger over the native date input), the type as a row of chips, the description, source and destination pickers (grouped, with balances), the balance-effect note, warning banners, and "Save changes" (primary); Cancel is the quiet action in the title row. Both sheets keep their ids and handlers.

### Add (`add`)

The add form is built by `renderAddForm`. On the phone it is a tab: banner strips (32 px) for the blank-rows warning and "accounts not loaded yet"; the hero holding the amount being typed (the real `<input id="amt">`, 34 px Space Grotesk on the gradient, the currency sign from the Config tab, and the source balance line under it); the type chips; the description field with its suggestion list (previous descriptions that start with, or contain, the typed text, drawn under the field as 44 px rows with the typed part bold, the type, accounts and last amount); the From and To rows, each a label and an account picker trigger with quick-pick chips beneath (the most used accounts, scrolling sideways with an edge fade, `chipFade`, when they overflow); the date row with Today and Yesterday chips and a date trigger (our own chip over an invisible native date input); the hint; "Paste multiple rows"; and the queue. Save is pinned above the tab bar (`.savebar`) and rises with the on-screen keyboard: a visual-viewport listener sets `--kbo` and only a transform moves the bar. On the desktop the form is a 560 px centred dialog (`pc` class, `adding` on `<html>`): the amount is a 72 px well and is focused on open, suggestions are chips (the first marked with an Enter key hint), the fields are 44 px with their labels above (From, To and Date alike), and Save and "Save and add another" carry key hints (Enter, Shift+Enter). Enter on the description takes the top suggestion and moves to the amount; Esc closes.

### The queue

`renderQueue` shows entries waiting to reach the sheet as a section label with the count and one flat row per entry: a status word (Sending, Offline or Rejected), the description over a muted line with the day and accounts, and the amount. A rejected entry adds a line with the server's error and Edit, Retry and Delete as text actions; while offline a line says it sends when the connection returns. On the phone the queue sits at the end of the add tab; on the desktop it heads the `act` column.

### Bulk import

`openBulk` is a sheet with the title row, a short note, a section label with Paste and Clear actions, a monospace paste area on `--well`, a Preview label with the selected count, one row per pasted line (our own square checkbox, the description and amount, a muted line with day, type and accounts, and a status line for an error, a possible duplicate or a future date; a row with an error has a disabled checkbox and shows the raw line), and a footer pinned to the bottom of the sheet with the summary and the Import button.

### Settings and the connect sheet

`openSettings` shows the title row (no Close before a connection exists), a status line with a dot, an optional banner for the reason it opened, the connection fields and the primary save. After connecting it adds a Sync section of flat 44 px action rows (Sync now with the last sync time, re-download the full log with the row count, and, when entries wait, a discard row in the danger colour), a Layout row of three chips (Auto, Phone, Desktop), a short explanation of Auto, and a version line. The connect sheet is the same sheet with the first-time copy and "Connect" for the button.

### The allocations editor

The list is the allocations block on the `bal` view (see Allocations): flat rows with the name and amount, an excluded line in muted text with "Not included", and an "Add allocation" row. Tapping a row or the add row opens the one-item editor: the title row with Cancel, name and amount fields, an include switch (our own, on `--accent-fill`), Save (primary) and, for an existing line, Remove (a quiet danger action). The two steps are the list and this editor; nothing else changes the lines.

### The covered copy and the desktop frame

When another copy of Ledger opens in the same browser, `cover()` puts a full-page `.cover` layer over this one (a message and "Use Ledger here") and makes the rest of the page inert. The desktop dashboard frame is a 56 px header (the title, then the status as one unit, a dot and its text, or, while entries wait, the queue pill in its place so no dot stands alone, "Paste rows", the gradient "Add transaction" button with its N key hint, the settings icon) over three independently scrolling columns with 24 px gutters, each headed by a 28 px sticky title from the Config tab's labels; the balances hero is the only gradient besides the add button (the Reports hero is plain text there), rows are 36 px and trait and filter chips 28 px. The Activity filter chips wrap there instead of scrolling sideways. Group and chart colours in the light theme (`--g2` to `--g5`, `--g8`, `--c3`, `--c6`) are set to reach 3:1 against the ground; the switch knob is the surface colour when off, so it shows against the track in both themes.

## The sheet

The app reads and writes three tabs of the spreadsheet through `Code.gs`, known here by role. The Config rows `sheet tab 1`, `sheet tab 2` and `sheet tab 3` hold their names, for the app's texts and for `edits.gs` and `allocations.gs`.

**The log** (sheet tab 1) is the single source of truth. Columns: Date (`MM/DD/YY`), Transaction (description), Type, Source, Destination, Amount. Amount is always positive; direction comes from Source and Destination. The tab has a block of placeholder rows at the bottom; new rows are written into the blank rows above them, and the app warns when fewer than 40 blank rows remain (`bufferRows`).

**The pairs tab** (sheet tab 2) holds the allowed Source → Destination pairs per Type. The app's pickers and bulk-import validation come only from this (`snap.options.map[type][source] = [destinations]`). The Config rows `outflow type`, `inflow type` and `transfer type` say which of its types plays which role: each row gives the type's value in the log, its label, its plural label, and any further words bulk import accepts for it. The roles drive the math (see Ledger math), the labels drive the buttons and chips. Without those rows the app offers the pairs tab's own types with no roles, so nothing counts as spending or income until the first sync brings the Config. A source listed in the `retired` row stays in the pairs tab, but the app hides it and rejects it in bulk import.

**The summary tab** (sheet tab 3) is parsed by `Code.gs` into `snap.dashboard`:

```
dashboard = {
  summary: [{ label, value, pct, sub }],        // the overview block
  groups:  [{ label, items: [{ name, value, rate, updated }], total }]
}
```

The app finds the summary tab's sections by matching their headers against ten patterns, the Config rows `line 1` to `line 10` (pattern, label; matched without case). Each line has a fixed role in the code:

| Line | Role in the code | Valued |
| --- | --- | --- |
| 1 | spendable accounts, net of their earmark (`walletNet`); in figure 1 and the pool | log |
| 2 | in figure 1 and the pool | log |
| 3 | earmarks (maintaining balances, `earmarkMap`); in figure 1 and taken out again in figure 2 | summary tab |
| 4 | in figure 1 and the pool | log |
| 5 | an asset outside the pool | log |
| 6 | per-person receivables; outside the pool; not derived, so not reconciled | log, compared with the summary tab |
| 7 | an asset outside the pool | log |
| 8 | cards: a liability shown as the amount owed; in figure 2 and the pool | log |
| 9 | allocations: its items other than the payable are the allocations' fallback; not derived, so not reconciled | summary tab |
| 10 | the payable: its pattern finds the payable item in line 9, its third cell names the payable account in the log | log (credit-normal) |

Renaming a section header in the sheet, or changing a line's pattern, changes what the app sees.

**The Config tab** holds every value of the owner's that the app or the two script files need. Row 1 is a header; from row 2, column A is a key and the cells after it are its values, all plain text. Keys are matched without case and the first row of a key wins, except the group rows, which are all read in order. `Code.gs` sends the rows with every sync as `config`; the app keeps the last copy in `ledger.conf` and applies it in `applyConf`.

| Key | Values | Used for | Without the row |
| --- | --- | --- | --- |
| `currency` | the sign | shown before every amount, stripped from typed and pasted amounts | no sign |
| `number locale` | a locale tag | digit grouping | `en-US` |
| `tolerance` | a number | `TOL`: differences at or under it count as zero | 0.005 |
| `outlier` | a number | `CF_BIG`: single rows above it are outliers in the cash flow chart | no outliers |
| `receivable accounts` | account names | per-person receivables; outside the pool | none |
| `allowance account`, `provisioned account`, `accrued income` | one name each | netted accruals (see Report cards) | none netted |
| `not income` | source names | left out of income by source | none |
| `retired` | source names | hidden in pickers, rejected in bulk import | none |
| `group` (several), `reserve group`, `other group` | name, pattern, then category names | the cash flow groups, in stack order | every disbursement in the last group |
| `description example`, `paste example`, `paste hint` | text | placeholders and the hint under the paste button | generic text |
| `outflow type`, `inflow type`, `transfer type` | value, label, plural, further words | the types' roles and labels | the pairs tab's own types, no roles |
| `tab 1` to `tab 4` | a label | the tabs `rep`, `bal`, `act`, `add` | "Tab 1" to "Tab 4" |
| `sheet tab 1` to `sheet tab 3` | a tab name | texts; the tab `edits.gs` writes, the tab `allocations.gs` writes | "Sheet 1" to "Sheet 3" in texts; the scripts refuse to write |
| `figure 1` to `figure 4` | a name; figure 3 also a short form; figure 4 also its summary row | the cascade's names | "Figure 1" to "Figure 4"; no check of figure 4 |
| `line 1` to `line 10` | pattern, label; line 10 also the payable account | the summary tab's sections | the line matches nothing and shows "Line N" |
| `asset mix suffix` | text | stripped from the asset mix legend | nothing stripped |
| `allocation range` | an A1 range, two columns wide | read only by `allocations.gs` | the script refuses to read or write |

A missing name shows a numbered stand-in, so a device that has never synced shows "Tab 1" and no currency sign until its first sync. Names are written in sentence case: where a name falls inside a sentence the app lowers its first letter (`lc()`), unless the second letter is a capital, so an acronym keeps its capitals. Every name is escaped wherever it enters HTML.

**The Definitions tab** holds the owner's finance definitions in his own words: the liquidity cascade, the pool and the Cash flow classes, the groups and outliers, and how particular accounts are treated. Neither the app nor the script reads it. It is the authority for every rule under "Ledger math"; read it, read only, before changing one, and ask the owner before changing a definition.

## Sync protocol

All calls are `POST` to the Apps Script `/exec` URL with a `text/plain` JSON body `{ key, action, ...payload }` (plain text avoids a CORS preflight). Responses are `{ ok, data }` or `{ ok: false, error, auth }`.

| Action | Payload | Returns |
| --- | --- | --- |
| `ping` | none | used by Settings to test the URL and key |
| `sync` | `have`: `{ blockStartRow: hash }` from the last sync | `{ rows, blocks, lastRow, options, dashboard, bufferRows, syncedAt, config }`; `config` is the Config tab or `null`, and a back end that leaves it out still works |
| `add` | `entries`: queued entries with client `id`s, plus `have` | `{ results: [{ id, ok, error }], sync: <same as sync> }` |
| `getAllocs` | none | the four allocation slots, `[{ name, formula, value }]` |
| `setAllocs` | `slots`: four arrays of `{ name, amount, on }` | the slots as written, same shape as `getAllocs` |
| `editRow` | `row`, `expect` (the row as last synced), `entry` (new values) | `{ row }`; the app then syncs to re-pull that row's block |

The log is sent in fixed blocks of rows, each with a hash. The device sends the hashes it holds; the server returns only rows in blocks whose hash changed, and `applySync` replaces those blocks locally and drops rows past `lastRow`. "Re-download the full log" in Settings clears the hashes to force a full pull.

`Code.gs` writes each entry id once: an entry resent after a lost reply is answered as done and not written again. An edit made to a queued entry whose first send had already reached the sheet is therefore not applied; after the next sync the list shows the sheet's values, and the row is corrected there.

The connection code the owner pastes is `<exec URL>#<key>`; Settings splits it. `showKey()` in the script editor prints the current key.

## Local state (`localStorage`)

| Key | Contents |
| --- | --- |
| `ledger.cfg` | `{ url, key }` |
| `ledger.rows` | The full log, ascending by sheet row: `{ row, date (YYYY-MM-DD), desc, type, source, dest, amount }` |
| `ledger.blocks` | Block hashes from the last sync |
| `ledger.snap` | `{ options, dashboard, bufferRows, syncedAt, lastRow }` |
| `ledger.queue` | Entries logged on the device and not yet confirmed by the sheet; `status` is `pending` or `failed` |
| `ledger.prefs` | Last-used pickers, current tab, which cards are open or closed |
| `ledger.allocs` | The allocation lines and whether a change is waiting to be sent |
| `ledger.conf` | The Config tab's rows from the last sync that carried them |

`store.set` returns false when nothing was written and shows no message of its own. The four paths that save something the owner entered (saving an entry, editing a queued entry, a bulk import, an allocation edit) check it: on failure they show "Storage is full. Not saved.", keep the form or sheet filled, and take the entry, rows or change back out of memory (an edited queued entry gets its previous values back), so no later sync sends what the screen said was not saved. A log copy that cannot be stored fails without a message and is downloaded again on the next sync.

Entries are written to the queue first and flushed when online (`flush`). Rejected entries stay in the queue with the server's error and can be edited, retried or deleted. Bulk import parses pasted tab-separated rows (for example rows copied from the sheet), validates them against the pairs tab, flags likely duplicates (same source and amount within 7 days) and future dates, and pushes the selected rows into the same queue. The app is the only writer to the log.

### Editing a logged row

Opening a row and choosing Edit shows an editor with the same type, source and destination pickers as the add form (grouped, with balances), limited to the pairs tab's pairs. A value the pairs tab no longer lists stays selectable on its own row, marked as not in that tab, so opening the editor never changes it silently. The editor shows each balance the change moves, computed by reversing the old row and applying the new one.

- **Queued entry:** the entry is changed in the queue and sent on the next flush. It cannot be edited while a flush is in flight.
- **Sheet row:** needs a connection. The app sends `editRow` with the row as it last synced it. `editRow_` in `apps-script/edits.gs` overwrites columns A to F of that row only if the sheet still holds exactly those values (whitespace-insensitive, amount within 0.005) and the row has no formulas; otherwise it refuses with "changed in the sheet since your last sync" and the app syncs. A date cell keeps its kind: a real date stays a date, text stays `MM/DD/YY`. The app patches its local copy at once, and the next sync re-pulls the block because its hash changed.

Deleting rows is not supported, because removing a row shifts every row number below it.

`edits.gs` sits beside `Code.gs`, and `doPost` routes `editRow` to `editRow_(body.row, body.expect, body.entry)` inside the same key check as the other actions. It reads the log's tab name from the Config tab (`configValue_('sheet tab 1')` in `Code.gs`) and refuses to write without it; the type must be a type of the pairs tab, and a new pair must be one of its pairs (`readOptions_()`).

## Ledger math

All balances come from one rule, the same one the summary tab's cells use: **an account's balance is the sum of Amount where it is the Destination, minus the sum of Amount where it is the Source, over every row.** `derived()` computes this twice, as `synced` (sheet rows only) and `live` (sheet rows plus pending queue entries). `bal(name)` returns the live figure. `derived()` is memoised and reset by `dirty()` whenever rows, the queue or the Config change.

- Card accounts carry negative balances when money is owed, so adding them reduces liquidity.
- A row dated in the future still counts in every balance.
- Accounts are every source of an outflow-type row, every source or destination of a transfer-type row, and every destination of an inflow-type row (`derived().accounts`). An outflow-type row into a non-account is spending in that category. Rows into the allowance account are never spending, on the `bal` view as in Reports, whether or not the pairs tab makes it an account.

### Reconciliation against the summary tab

For every name in a summary section (excluding lines 6 and 9, which the app cannot derive: `sheetOnly`), the app sums that name's summary cells across sections and compares with its own synced balance. Differences over the tolerance (`TOL`) show on the `bal` view as one collapsible list of the accounts that differ (or, when none do, a one-line note that all match). A name appearing in both line 1 and line 3 (an account with a maintaining balance) is summed across both, which gives back its full balance.

### Maintaining balances (earmarks)

Line 3 lists maintaining balances held inside accounts. The app reads those amounts from the summary tab (`earmarkMap`) and never hardcodes a cap. An earmark smaller than the account's balance is a cap: only the excess counts as a line 1 balance (`walletNet`), and an excess at or under the tolerance shows as 0. An earmark equal to the whole balance leaves nothing. Between syncs an earmark stays at its last-synced value even if a queued entry changes that account's balance.

### The cascade

`cascade(dash)` computes these for the `bal` view; `liqLedger` applies the same maintaining-balance rule day by day for the `rep` view. The owner's wording and reasons are in the Definitions tab.

| Figure | Formula |
| --- | --- |
| Line 1, net | each line 1 account's balance less its earmark; at or under the tolerance (including negatives) it is 0 |
| Figure 1 | line 1, net + line 3 + line 2 + line 4 |
| Figure 2 | figure 1 − line 3 − the payable − line 8 owed |
| Figure 3 | figure 2 − the included allocation lines (see Allocations), which never include the payable |
| Figure 4 | total assets − total liabilities of the balance sheet below; compared with the summary row named in the `figure 4` row |

Line 3 comes from the summary tab; allocations come from the app's own list, synced with the sheet's allocation slots. The payable is the log's payable account (the third cell of `line 10`), which is credit-normal: the app negates its balance, and falls back to the summary tab's payable item only if the log never touches the account. Without a payable account the payable line is left out and counts as 0. Everything else is the app's own log math.

### Cash flow and the figure 2 line

The cash flow bars show what moves figure 2, and the line beside them is figure 2. Both come from `liqLedger(start)`, one pass over the log, so the bars add up exactly to the line's movement over any window.

- **The pool** is every account money can be spent from: the pairs tab's outflow-type sources and the accounts of lines 1, 2, 4 and 8, plus the payable account. The accounts of lines 5, 6 and 7, the receivable accounts and the allowance account are outside it.
- **Values:** each account counts at its exact log balance, with no flooring. An account whose earmark equals its whole balance today is fully restricted on every day; any other earmark is a cap, and only the excess counts.
- **Effect of a row:** the pool's value after the row less its value before. A positive effect is a collection and a negative one a disbursement.
- **Classes:** income into the pool is a collection. Spending from an account, a card or the payable is a disbursement when made. Money sent to an account outside the pool, and money moved into a maintaining balance, are disbursements, and the reverse moves are collections; a maintaining-balance move is labelled "<account> balance". Accruals and transfers between pool accounts count as zero.
- **Rows dated after today** are left out of both charts, and their effect is shown separately.
- **Today's value** can differ from the `bal` view's figure 2 only where that view floors a small or negative balance, or leaves out an account that is in no summary section. The card states the difference.
- **Quarters and spans:** the line card heads with the average monthly net effect for each calendar quarter in the window. Spans are 3, 6, 12 or 18 months; both cards always share the span. "Hide details" leaves only the chart on either card.
- **Views** (`prefs.cfView`): one pairs the collections bar with the disbursements bar; the other drops collections and widens the disbursement bars. Both use the same disbursements.
- **Groups:** each disbursement is placed in one of `CF_GROUPS` by `cfGroupOf(label, kind)`: a maintaining-balance move goes to the reserve group; otherwise an exact category name wins; otherwise money sent to an account outside the pool goes to the reserve group; otherwise the first group whose pattern matches; otherwise the last group. Without a reserve group those moves go to the last group. The stack order is the order of the group rows, bottom to top. Colours go by position (`--g1` to `--g7`, with `--g8` for the last group) and were checked as adjacent pairs for colour-blind separation in both themes, so a reorder of the rows needs that check redone.
- **Outliers:** any single row whose disbursement effect is more than the `outlier` value is kept apart (`f.big`, `f.gb`). The overlay mode (`prefs.cfAdj = 'overlay'`) draws those rows on top of the stack, hatched in their group's colour; the adjusted mode leaves them out and rescales the chart. The card's average line gives both averages.
- **Hover:** a mouse or pen hovering a month shows a card with collections, disbursements, the adjusted figure, each group's amount and every outlier row; pointing at one colour lists that group's categories. On touch the same card opens on a long-press (420 ms), follows the finger while held, stays up after lifting and swallows that tap. `wireCF` holds this logic.

Spending by category and income by source use `reportData` and are not liquidity measures.

### Allocations

The app owns the list of allocations (`ledger.allocs`): one line per allocation with a name, a whole-number amount and an include toggle, edited from the allocations block on the `bal` view. Only included lines count in figure 3.

The sheet has four slots for them, the Config tab's `allocation range`, directly under the payable row of the summary tab, which the app never writes. `packAllocs` spreads the list across the slots in order, as evenly as possible with the larger groups first (nine lines become 3 + 2 + 2 + 2). Each slot's name cell joins its names with ", " and its amount cell is a formula joining the amounts with "+"; an excluded amount is written `(N*0)` so it stays visible but adds nothing. Example: `Allocation A, Allocation B` / `=1000+(2000*0)`. A formula that totals the block keeps working.

`apps-script/allocations.gs` holds the server side: `setAllocs_` builds the formulas itself from validated items (no client-supplied formula text reaches the sheet), and `getAllocs_` returns each slot's name, formula and value. Both read the tab and the range from the Config tab and refuse to act when either row is missing or malformed. `parseAllocSlot` reads a slot back into lines. It accepts `N`, `(N*0)`, `N*0` and `(N)*0` terms, treats a slot whose name count doesn't match its terms as one line, and treats a typed number as one included line, so slots edited by hand in the sheet still read in. Names therefore cannot contain a comma or a plus sign.

Edits are saved on the device first (`allocs.pending`) and sent as the whole list on the next sync, so the device's list wins over hand edits made in the sheet since the last sync. If the script stops answering these actions, the card falls back to the summary tab's values read-only, and editing turns off until a sync succeeds again.

### Balances layout and balance sheet

The `bal` view, top to bottom, is built by `renderBalances`: the hero (`.hero`: the figure 3 label, with "incl. queued" while entries are queued, the figure, and one line giving figure 2 less the allocations); the four-figure grid (`.fig`: figure 2, the month's spending, cards owed, figure 4); the allocations block with its total (`allocCardHTML`); the reconciliation block; the balance sheet; and the memo. Groups on the balance sheet are collapsible (`prefs.open`, closed by default); a group header carries its total, so it is drawn at row size (14px, weight 600, in ink) with its rows indented 12px under it, the same rule that sets the allocations header and the Reports sums (a total is never smaller or fainter than the rows it adds up; only labels with no figure keep the small muted style); the first screen on a phone shows the hero, the grid, the allocations and the start of the balance sheet.

### Balance sheet

Assets are lines 1 (after earmarks), 2, 3, 4, 5, 6 and 7; liabilities are line 8 (shown as positive amounts owed) and the payable. Every line except line 3 is valued from the log. A memo section lists any account in the log that is in no summary section. Line 7's group key is `l7`.

### Per-person receivables

Per-person receivables are tracked by description: for rows whose source or destination is one of the `receivable accounts`, the description is the person's name, and the balance is money into those accounts minus money out. Names match case-insensitively and ignore repeated spaces, and the most recent spelling is the one displayed. People on the summary tab's line 6 are compared with it; people only in the log appear under a note and are excluded from the total.

### Report cards

- **Cash flow:** monthly collections and disbursements, described above.
- **Spending by category and income by source** (`reportData`): income leaves out the sources in the `not income` row; spending is outflow-type rows into non-accounts, and never includes rows into the allowance account.
- **Netted accruals:** an inflow-type row from the `accrued income` source is dropped from income by source when an outflow-type row from the `provisioned account` to the `allowance account` has the same date, description and amount, because no cash moved. The cash flow chart never counts accruals at all. Account balances are unaffected.
- **The figure 2 line:** daily, described above.
- **Spending by category:** monthly averages over the last 3, 6, 12 or 18 complete months.
- **Income by source:** totals over the selected window, including the current month.
- **Asset mix:** straight from the summary rows marked as sub-items, with the Config tab's suffix stripped from their labels.

## Conventions

- Money displays in finance style: negatives in parentheses, `(1,200.00)` with the Config tab's currency sign in front, via `money()`.
- Inter and Space Grotesk (the look): text is Inter, the screen title and hero figures are Space Grotesk 700, and amounts use Inter with tabular digits (`--num`); a currency sign the bundled Inter subset lacks falls back to the system font.
- `TOL` comes from the Config tab's `tolerance` row: differences at or under it are treated as zero.
- Tab order is `rep`, `bal`, `act`, `add`. On the desktop dashboard the column order is `bal`, `rep`, `act`.
- Dates are stored as ISO `YYYY-MM-DD` on the device and written to the sheet as `MM/DD/YY`.

## Version history

| Version | Change |
| --- | --- |
| 1.1.0 | Local-first rebuild: full log on the phone, client-side balances, offline queue |
| 1.2.0 | Live figure 2 with breakdown and a summary-tab check |
| 1.3.0 | Figure 3 as the `bal` headline |
| 1.3.1 | Parenthesised negatives (also emptied `sw.js` by accident) |
| 1.4.0 | Bulk import |
| 1.5.0 | `bal` as a pro forma balance sheet; a reports tab replaces an older one |
| 1.5.1 | Tab order: `rep` first, `add` last |
| 1.5.2 | Figure 1 → figure 2 bridge in the reports; `sw.js` restored; this document |
| 1.6.0 | Cascade redefined (line 4 counts in figure 1, the payable out of allocations); the reports line is figure 2; the summary-cell comparison dropped |
| 1.7.0 | Allocations editor with include toggle, packed into the summary tab's four allocation slots |
| 2.0.0, last pass | Second designer review and iPhone audit, same version, front end only: solid bars with no backdrop filter and a hairline; the same four figure steps in the net cash and net liquid sheets; "Net liquid, start to end" never clipped; reports parts indented; launch colours, standalone metas and a first-paint background; one keyboard rule for sheets, the picker, Save bar and toast; pull to sync with no handler at rest; the bounce clamp; decimal amount keyboards; the "Update ready" toast with Reload; manipulation touch action and no selection on rows; half-pixel hairlines on dense screens. |
| 2.0.0, review round | Designer-review fixes inside the same version (no version bump), front end only: parts, sums, totals and the bottom line told apart by size, weight and colour (`--ink-2`); opaque-enough bars (`--bar`); Activity and queue rows share one shape; quiet disclosures for explanatory text; a growing, non-wrapping bulk box; wrapping balance meta; account filter as a tint chip; the add tab drawn as the active tab on Add; rejected-entry layout; a 20 px amount on row details; placeholders and number formatting in the allocation editor; scroll fade under the bars; tab cross-fade. The test run gained assertions for all of these. |
| 1.7.1 | Network-first page loading and an update check on resume, so new versions arrive on the next open |
| 1.7.2 | The reports leave out netted accruals |
| 1.7.3 | Per-person receivables match names case-insensitively, like the summary tab |
| 1.8.0 | Cash flow becomes collections and disbursements of liquidity; the line reconciles with the bars; quarterly average monthly net effect |
| 1.8.1 | 18-month span; span chips on the line card; Hide/Show details on both cards; month highlight no longer covers the chart's top label; restores `sw.js`, which 1.8.0 shipped empty |
| 1.8.2 | Hide details leaves only the chart on both report cards |
| 1.9.0 | The reports line is figure 2; the pool covers every spendable account and the payable at exact balances (no flooring), so own-account transfers no longer show as flows; earmark top-ups count as disbursements |
| 1.10.0 | Desktop dashboard layout, detected on load: three columns, the add form as a modal, centred dialogs, keyboard shortcuts; Settings → Layout override |
| 1.11.0 | Edit any logged row from `act`: queued entries in place, sheet rows through the new `editRow` action (`apps-script/edits.gs`), with a balance-effect preview |
| 1.12.0 | Cash flow: outflow-type view, disbursements stacked by spending group, outlier rows hatched (overlay) or left out (adjusted), hover card with groups, categories and outliers; long-press on touch |
| 1.12.0, republished | The owner's names, thresholds, currency and examples come from the sheet's Config tab (`config` in the sync reply, kept in `ledger.conf`); `edits.gs` and `allocations.gs` read their tab names and range from it; `Code.gs` writes each entry id once. |
| 1.12.1 | Groundwork for running as a tab inside Team HQ, with nothing to see when the app runs on its own: the service worker deletes only its own old caches; the app stops when a page from another site frames it, and inside a same-site frame it gives up the notch spacing and hides its desktop title; of several copies open in one browser only the newest works. A save that fails because storage is full says so, keeps the form filled and is not sent later. |
| 1.13.0 | The shared look: one block of style tokens identical in Ledger, Docket and Team HQ, checked by hash (release checklist, step 5). Inter for text and Space Grotesk for titles, served from `fonts/`; text at 14 px with 12 px labels, so list rows are shorter; cards with a border and no shadow; a blue main button, bordered secondary buttons, and one selected style for segments, chips and toggles; a visible focus outline; inflow green and negative red moved a shade to pass contrast. No label, stored value or sync code changes. |
| 1.14.0 | Dragging down from the top of the page syncs, on the phone layout only. A single finger that starts at the very top of the page and moves down more than 10 px, further down than across, pulls a round marker down from under the header; past 64 px (the finger's distance counts half) it takes the accent colour, and letting go starts a sync and spins the marker until it is done. A short pull puts the marker away. With no connection, no network or a covered copy it says Not connected and sends nothing. It never starts in a field, on the line chart, while a sheet or the suggestion list is open, or in the desktop dashboard. Reduced motion stops the spin. |
| 2.0.0 | Look 2 ("Single hero"), shared with Docket: a new token block; flat rows on the ground with hairlines instead of bordered cards; one gradient hero on the balances screen with the four figures, allocations, reconciliation, balance sheet and memo as flat rows; a one-line header with the sync state inline, a solid tab bar with a gradient add circle, and a header and tab bar that collapse on scroll; a reusable picker; amounts with muted decimals; the service worker serves the page from the cache first and refreshes in the background; the two above-the-fold fonts are preloaded. No stored value, label or sync code changes. Reworked screens: reports with period chips, a hero and flat blocks; activity with a search result line and one-line rows; row details and edit sheets, an add tab with the amount on the hero, pinned Save and a desktop dialog, bulk import, settings and allocations on one sheet pattern; the picker gained group labels and a search field, and account choices are grouped with balances. |
| 2.0.1 | A security policy (see Security policy): only the app's own script runs, and it can reach only its own site and Apps Script. Nothing to see in the app. |
| 2.0.2 | The month's spending on the `bal` view leaves out rows into the allowance account by name, as Reports does. |
