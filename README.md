# Story Shelf

A private library for a family's finished storybooks: a warm bookshelf where you take a book
off the shelf, open it, and read it page by page. An installable web app (PWA) for phones,
tablets and computers.

This repository is the app, open source. A family's books never enter it: they live in the
owner's Google Drive and reach a reader only through the page Worker, after sign-in and a
per-book check. Each deployment keeps its own settings (`deploy.config.json`) outside this
repository. Sample books for the demo go in `demo/`: invented only, and public by design.

**Try it:** https://storybook-kit.github.io/story-shelf/ is the demo-only site, with no sign-in. Its
shelf holds picture books invented and drawn for the demo.

## How access works

| Who | Signs in with | Sees |
|---|---|---|
| Owners | Google | every book; manages books, readers and owners |
| Invited readers | Google, or a sign-in link emailed to the address they were invited at | only the books turned on for them |
| Anyone else | | the sign-in page and the sample library (invented books only); a signed-in stranger sees an empty shelf |

- **Firestore security rules** (`firestore.rules`) decide everything. `meta/access` lists the
  owners, `access/{email}` lists the books one reader may open, `books/{id}` holds a book's title,
  cloth colour, order and current edition, and optionally its series with a
  short name, number and volume in it, the picture for its series' box, kind, ages, status and the id
  of the book that tells the same story another way (see "Reading"). A reader can read their own grant and the books in it,
  nothing else, and cannot list the shelf. Only verified emails count.
- **Sign-in links** are for readers without a Google account. They ask for one on the sign-in
  page, Firebase emails it to that address, and opening it signs that address in, verified. A link
  works once and only for the address it was sent to; opened on another device, it asks for the
  address again. Firebase's free plan sends at most 5 of these emails a day for the whole project,
  and anyone who opens the sign-in page can ask for one to any address: someone asking for links to
  made-up addresses can use up the day's 5, and the next reader then waits a day (Google sign-in is
  unaffected). The email provider also accepts password accounts, which the app never offers; their
  email is unverified, so the rules give them nothing. The address a link was asked for stays on
  that device until the link is used, refused, a day passes or the reader signs out.
- **Pages live in the owner's Drive**, in a folder this app made with the `drive.file` scope.
  Nothing is shared from Drive, publicly or with anyone.
- **The page Worker** (`worker/`, Cloudflare) serves one page image to one reader. It reads
  `books/{id}` from Firestore with the reader's own ID token, so the rules decide; a refused or
  missing book is the same 404, and Drive is never asked. It trusts a yes for two minutes, so a
  removed reader loses access within two minutes (pages already viewed stay in that browser's
  cache for up to a week).
- **A TV is not signed in.** A reader's app can ask the page Worker for a ticket to show one
  edition of one book on a TV (`POST /books/:book/tv`). The Worker asks the rules each time, with
  the reader's own ID token, before it gives one, and answers `{ticket, lastsMs}`, the second
  being how many milliseconds it lasts. The ticket is sealed with the Worker's key, opens only
  that edition's pages (`GET /tv/pages/:n`) and runs out after ten minutes, so a removed reader's
  TV loses the book within that time. Anything else gets the same 401, which names nothing.
- **The TV page shows nothing without a ticket.** `/tv/` is a public address that any Cast device
  can open and send messages to. It stays black, with no words and no error, until the Worker has
  answered a ticket with a page, and goes black again when the ticket runs out. Messages to it hold
  a ticket, page numbers and shapes, never a title or an address, and it asks only the Worker for
  pages. Its own security policy (`firebase.json`) allows nothing else but Google's Cast script.
- **Art editions.** A book may come in several art editions (`editions` in `books/{id}`); the
  Worker serves an edition's page only from the book the rules returned to that reader.
- **Hosting serves only the app shell.** It holds no book content; `robots.txt` and a `noindex`
  tag keep it out of search engines. The demo's invented sample books are public by design and
  come from their own Worker (see "The demo"), not from Hosting.

## Publishing a book

Owners open **Manage**, connect Google Drive once, and choose **Add a book** with the book's
digital-edition PDF from the device, or **Add from Drive** to pick it in Google Drive (the browser
downloads the picked file with a short-lived `drive.file` token, which reaches only files picked in
this app). The browser draws each PDF page with pdf.js, cuts each two-page spread into
its left and right pages (1600 px wide, WebP), and uploads them through the Worker. The shelf
switches to the new pages only when every page is in; **Replace with a new PDF** or **Replace from
Drive** moves the old edition's pages to Drive's bin.

The digital editions this expects: a single cover, two-page spreads or single pages, and a single back
cover. The cover's shape is every page's: square, or tall (a comic's 6 x 9 in) up to twice as
high as wide. A PDF with a page of another shape is refused before anything is uploaded.

### Publishing from page images, with no browser

`scripts/publish.ts` publishes books from folders of page images, for a book pipeline that runs
on the deployment's own machine:

```sh
bun scripts/worker-secrets.ts publish-key --config deploy.config.json     # once
bun scripts/publish.ts --config deploy.config.json [--dry-run] [--key-file <path>] <book folder> [more]
```

A book folder holds one folder per art edition in the sample bundles' layout (`manifest.json`
and its pages in reading order, see `src/demo-format.ts`); `rank` picks the edition that leads. Page
images are square, or the shape of the manifest's `trim` (`[6, 9]`); the script refuses a page more
than 1% off it. All editions of a book have one shape: to change it, publish every edition in the
same run, or the script stops at the ones left on the shelf. A book in more than one edition gets
the reader's art picker, as the samples do. Each run uploads only the editions whose pages changed
(a change to labels or `panels` alone uploads nothing), writes `books/{id}` (a new book stands
after the shelf's last; an existing one keeps its place, its special days and its other editions),
and moves replaced pages to Drive's bin. Owners see the book at once; no reader is given it: an owner does
that in **Manage**.

A manifest may also give the book's place on a large shelf (see "Reading"). Its editions agree on
these keys, and an existing book keeps any of them its manifest leaves out. `null` takes away `seriesShort`, `volume`,
`boxArt`, `alsoAs` or `status`:

| Key | What |
|---|---|
| `series` | the series, 1 to 60 characters, such as `"The Lantern Fox"` |
| `seriesShort` | the series' name where space is tight, 1 to 24 characters, such as `"Lantern Fox"` |
| `seriesOrder` | its number in the series |
| `volume` | the part of the series it belongs to: `{"number": 2, "name": "The First Frost", "colour": "#3d7f6a"}`. Comics stand together by it, under a tab in its colour |
| `boxArt` | the picture on the front of its series' box: `{"page": "p007.webp", "view": [0.1, 0.4, 0.8, 0.6]}`, a page file and the part of it to show (x, y, width and height as fractions). The first book of the series that has one gives it. A run that changes the number of pages drops it unless it gives one |
| `kind` | the kind of book, 1 to 40 characters, such as `"Bedtime verse"`; `"Comic"` puts it on the comics rack |
| `ages` | the ages it is for, 1 to 10 characters, such as `"4-7"` |
| `alsoAs` | the id of the book that tells the same story another way: a storybook's comic, or a comic's storybook; `null` takes away the one the book has. Removing the other book in **Manage** takes it away too |
| `status` | `"draft"` until an owner has approved the pages, then `"final"`; `null` takes it away. A run that uploads new pages without giving one turns the book's `final` into `draft` |

`seriesShort`, `volume`, `boxArt` and `status` are for a private shelf: `demo-bundle.ts shelf` refuses
a manifest that has one, so take them out before copying a book into `demo/`.

The line a run prints for each book ends with its status, when it has one.

The write to `books/{id}` succeeds only if nobody changed the book during the run; a book may have
at most eight editions, counting those already on the shelf. Exit 0 is done, 1 a remote failure
or a book changed meanwhile (run again), 2 a wrong command or folder; a failed run moves the pages
it uploaded to the bin. Pages a book had from a PDF stay in Drive when its art editions replace it.

Two credentials, neither printed or stored in the repository: the **publish key**, whose file
(`~/.config/story-shelf/<worker>.publish-key`, or under `$STORY_SHELF_KEYS`, or `--key-file`;
readable by its owner only) stays on the machine that publishes while the Worker keeps only its
SHA-256 (`PUBLISH_KEY_SHA256`); and the publisher's own gcloud sign-in for Firestore, as `admin.ts`
uses. The key uploads pages named for a published edition's version and moves only pages so named
to the bin, never an owner's PDF pages or any other file. It is never given a page's bytes (the
move routes below answer ids and hashes), changes no book or owner, and of the grants can only drop
the one kept from before a move. Without `PUBLISH_KEY_SHA256` set, the Worker has no publish routes.

### Moving to another Drive

The pages can move to another Google account's Drive, for example when the first one is full. An
owner opens **Manage** and chooses **Use another Google account** (**Connect again** offers the
owner's own account first). The Worker keeps the grant it replaces and reads any page the new Drive
does not hold from the one before, so readers see no change; new pages go to the new Drive. Manage
says which account the remaining pages still come from. A third account is refused until the move is
finished; connecting the earlier account again is allowed. If the new account is lost before the
move is finished, connect the earlier one again; to give up on the move altogether, delete the
Worker's KV key `drive:previous` (`wrangler kv key delete`), after which pages only in that Drive no
longer open.

```sh
bun scripts/move-drive.ts --config deploy.config.json --dry-run    # counts the page files to move
bun scripts/move-drive.ts --config deploy.config.json              # moves them, then reads them back
bun scripts/move-drive.ts --config deploy.config.json --finish     # the same, then forgets the old Drive
```

Book by book, the Worker copies each page file the book's editions name into the new Drive's
folder (`/publish/move`, only files named as this app names pages; a copy whose MD5 in Drive is not
the original's goes to the bin and stops the run), and the script writes the book's new file ids to
`books/{id}`, only if nobody changed the book meanwhile. Then it reads every file the shelf names
from the new Drive alone (`/publish/check`) and compares its SHA-256 with the original's. With
`--finish`, once all of them read back and match, the Worker forgets the old grant
(`/publish/move/done`); it checks nothing itself, so call it only through the script. The script
also gives it each original id and its copy's, which the Worker keeps: a book saved from a Manage
window opened before the move names the originals again, and still opens its pages. The originals are never changed: move the old Drive's folder to its bin by
hand afterwards. Every run sends every file the shelf names to the Worker, which answers a file
the new Drive holds, or a copy already in the book's folder with the same name and MD5, as it is, so
a run cut short goes on without copying anything twice. The originals' SHA-256 for the read-back are
kept in a ledger (`~/.local/state/story-shelf/<worker>.move.json`, or `--ledger`). Exit 0 is done, 1 a remote
failure, a book that kept changing or a file that did not read back (run again), 2 a wrong command, or no gcloud sign-in or publish key.
It uses the same two credentials as `publish.ts`.

## Reading

- Up to 12 readable books stand on one plain shelf, spines out. The books of a series stand
  together, in their order, between two wooden bookends.
- With more than 12, the shelf holds box sets instead. Each series has its own cloth box with a
  paper label, its count, and its books' coloured tops showing over the rim. When a book of the series
  gives a picture (`boxArt`), it is on the front, and the label has the series' short name on a small
  screen. A book without a
  series goes into the box for its kind, and a book with neither into **More books**. Tap a box
  to open its tray under the shelf: the covers in reading order (number in the series, then shelf
  order, then title), numbered for a series, scrolling sideways. Escape or the close button puts
  the box back. Covers are fetched only for an open tray and the face-out book, and a box's picture
  with the box.
- Age chips (**All** and each age on the shelf) filter the boxes when there are boxes and at least
  two ages.
- An owner sets a book's series, number in the series, kind and ages in **Manage** (Edit), or
  publishes them with the book (see "Publishing from page images"). The rules check them: 1 to 60
  characters for a series, a number for its place in it, 1 to 40 for a kind, 1 to 10 for ages. A
  series' short name, its volumes and the picture on its box come only with a published book.
- Books of the kind **Comic** stand on a turning wire rack beside the shelf instead (below it on a
  small screen), once they can be read. Tapping the small rack opens the comics corner: swipe, use the arrow keys or press **Spin**
  to turn it, and tap a cover to read. **Lay them out** shows every cover, whole, as the panels of
  one comic page. The device remembers which of the two was used last. The corner shows only the
  comics turned on for the reader, and without any there is no rack.
- On the rack and on the page of covers, a series' comics stand together, by volume and then by
  number, under the series' name and the volume's tab. When a storybook of one series and a comic of
  another tell the same story (`alsoAs`), the storybooks' open box offers **The comics**, and the
  comics' sign offers **The storybooks**.
- A storybook and its comic link to each other: the closed cover offers **As a comic** or **As a
  storybook** when one of the two names the other (`alsoAs`) and both are turned on for the reader.
- A book may be marked **Draft** or **Final**: on its spine, its cover and beside its title in the
  reader. An owner sets it in **Manage** (Edit), or publishes it with the book. New pages turn Final
  back into Draft. The mark changes nothing about who may read the book.
- A heart on a book's closed cover adds it to **Favourites** or takes it out. Favourites are kept
  on the device, not in the library. On a boxed shelf they get a box on the top shelf beside the
  face-out book, hidden while it is empty.
- Tap a spine, or a cover in a tray: the book slides off the shelf and lands closed, on its cover.
  Tap the cover or **Open the book** to open it. A book left part-way offers **Continue reading**,
  which opens at the saved place, and **Start over**.
- Turn pages by tapping the right or left side, swiping, the arrow keys, or Next and Back.
- Wide screens show two-page spreads; a phone held upright shows one page at a time. A book with
  tall pages keeps their shape on the shelf and in the reader.
- A book whose edition has `panels` has a **Panels** button: its story pages then show one view at a
  time, as large as fits, in reading order, turned the same ways. A page without views shows whole.
  The device remembers the choice; until there is one, a comic opens panel by panel on a phone held
  upright and everything else in whole pages. The covers are always the book's own.
- The app remembers each reader's place per book and edition, and the storybook last read stands
  face-out on the shelf (a comic never takes that place). A book read to its last page opens at the start next time, and the back
  cover offers **Read again**.
- **Show on TV** puts the open book on a Chromecast or a TV with Google Cast, in a deployment set up
  for it (see "Showing a book on a TV"). The phone or computer keeps the book and turns the pages; a
  comic starts one view at a time. Closing the book ends the show. The button is there only for a
  signed-in reader, in Chrome on Android or a computer, with a TV on the same network; no browser on
  an iPhone can cast.
- With reduced motion set on the device, books open, pages change and boxes open without animation.
- The shelf and the reader hide eight small curiosities for anyone who explores; none gets in the
  way of reading. [EASTER-EGGS.md](EASTER-EGGS.md) says where each one hides (spoilers). An owner
  can give a book special days in Manage, which show a note on the book's cover on those days.

## The demo

The books in `demo/` are short picture books in cut-paper shapes, written and drawn in this
repository: `scripts/demo-art/books.ts` has their words and scenes, `scripts/demo-art/kit.ts` the
characters and places. `bun scripts/demo-books.ts` draws them and bundles them into `demo/`; run it
after a change there, look the pages over (`--sheets <folder>` writes a contact sheet per book) and
commit `demo/`. `src/demo-books.test.ts` fails when `demo/` and the books' list differ. There are
enough of them for the shelf to stand in box sets.

The browser tests do not use `demo/`: they read three invented fixture books in `e2e/fixtures/demo`, written by `bun scripts/demo-fixture.ts`.
`STORY_SHELF_DEMO_DIR=<folder>` points `demo-bundle.ts`, `dev-samples.ts` and `demo-site.ts` at
another folder of bundles; it must exist, except for `demo-bundle.ts add`.

**Look around with sample books** on the sign-in page (or `/sample`) opens a sample library
without signing in. It holds invented books only, made for the demo, and shows the whole app:

- the shelf and the reader;
- a book in several art editions, switched at the same page, when `demo/` has one;
- Manage, where **Add a book** draws a PDF into pages in that tab only. Nothing is uploaded, and
  Drive and sharing are shown but cannot be used.

Sample books in `demo/` are public by design. A static-assets Worker
(`samples/wrangler.toml`, deployed by `bun run deploy` when `deploy.config.json` has `"samples": true`)
serves them to anyone. They never touch Hosting, so the public sample cannot use up the family
app's Hosting quota. The sample library never asks Firestore or the page Worker for anything
(`e2e/library.spec.ts` checks it), and a signed-out visitor can read no family book (`rules-test/`,
`worker/test/`).

Its name is `samples/wrangler.toml`'s unless `samplesWorkerName` names another, and its address is
its workers.dev address on the page Worker's account unless `samplesUrl` names another. To turn the demo off, set `"samples": false` in `deploy.config.json` and deploy. The sign-in page
then shows no sample link and `/sample` signs in as usual. `bunx wrangler delete --name <samples
worker>` takes the files down too.

Bundles (format `story-shelf-demo/1`, `src/demo-format.ts`):

| Path | What |
|---|---|
| `demo/shelf.json` | every book and its editions, each with a content hash; written by the script |
| `demo/<book>/<edition>/manifest.json` | title, cloth, order, edition label, optional rank, optional series, seriesOrder, kind, ages and alsoAs, the page list, optional trim and panels, total bytes |
| `demo/<book>/<edition>/p000.webp` … | pages in reading order: cover, single pages, back cover |
| `demo/_headers` | the headers the Worker sends: CORS, a day's cache, `noindex` |

```sh
bun scripts/demo-bundle.ts add --invented --book <id> --title "<title>" --edition <id> --label "<label>" \
  [--cloth #rrggbb] [--shelf-order n] [--edition-rank n] [--series "<name>" [--series-order n]] \
  [--kind "<kind>"] [--ages <ages>] [--also-as <book>] [--trim 6x9] [--panels <file>] [--replace] (--pdf proof.pdf | --images <folder>)
bun scripts/demo-bundle.ts remove --book <id> [--edition <id>] [--yes]
bun scripts/demo-bundle.ts shelf
```

- `add` refuses to run without `--invented`, and to overwrite an edition without `--replace`. It
  builds the edition aside and moves it in only once every page is made and checked.
- `remove` only lists what it would delete until it is given `--yes`.
- URLs carry the edition's content hash (`?v=`), so a replaced book never mixes cached pages.

- `--pdf` takes the digital-edition shape. `--images` takes one file per PDF page, in name order,
  and cuts any image at least 1.8 times as wide as one page of the book's shape into two pages.
- Pages come out as the live app's pages: 1600 px wide, square or of the book's `--trim`, WebP
  quality 82. An image that is not that shape is refused.
- `--trim` (the manifest's `trim`, such as `[6, 9]`) is a tall page's width and height; every edition
  of a book carries the same one.
- `--panels` names a JSON file for the manifest's `panels`: for each page file, the views of that page
  to show one at a time, in reading order. Each is `[x, y, width, height]` as fractions of the whole
  page, from its top left corner; at most 24 a page. They may overlap, and need not be drawn panels:
  `{ "p001.webp": [[0, 0, 1, 0.6], [0, 0.4, 1, 0.6]] }`. A page left out is shown whole. The
  reader's **Panels** button shows these views one at a time.
- `--shelf-order` (the manifest's `order`) places the book on the shelf; every edition of a book
  carries the same one. `--edition-rank` (the manifest's optional `rank`) orders a book's editions:
  the lowest leads and opens by default, then unranked editions by id.
- `--series`, `--series-order`, `--kind` and `--ages` place the book on a large shelf, with the same
  meaning and limits as a published book's; every edition of a book carries the same ones.
  `--also-as` (the manifest's `alsoAs`) names the book that tells the same story another way.
- Bundles made elsewhere in this format can be copied into `demo/` as they are. `shelf`
  checks every bundle before it writes `shelf.json`, since everything in that folder is published:
  pages `p000.webp` on in order, each a WebP 1600 px wide and the book's shape; `bytes` matching the files; no file the
  manifest does not list; no manifest key the format does not define; and a book's editions agreeing
  on title, cloth, order, series, seriesOrder, kind,
  ages, alsoAs, trim and page count.
- A manifest marked `preview` (an edition compiled with pages not yet signed or lettered) never
  ships: `shelf` refuses it in `demo/`, and `add --images` refuses a folder whose `manifest.json` has
  it.
- It needs `pdftoppm` (`brew install poppler`) and `cwebp` (`brew install webp`).

**Bandwidth.** Cloudflare serves a Worker's static assets free, with no bandwidth limit, and the
samples Worker runs no script, so a visit costs no Worker request either. Pages load only as a
reader reaches them and are cached by the browser for a day. `bytes` in each manifest is what one
full read of that edition transfers; the script prints it. Pages run about 100 to 350 KB each, and
about 550 KB in a cross-stitch edition, whose texture compresses poorly; a 26- to 30-page edition
is about 2.7 to 14.5 MB per full read. Hosting serves only the app
shell, about 0.5 MB per first visit, the same as before the demo.

### The demo-only site

https://storybook-kit.github.io/story-shelf/ is the sample library on its own, published from this
repository by GitHub Pages. It is a separate build, `bun scripts/demo-site.ts`, and belongs to no
deployment:

- The app opens straight onto the sample shelf. It has no sign-in page and no Sign in button, and
  it creates no Firebase app: anything that reached for Firebase would throw.
- The build reads no `.env` file and is given no `VITE_*` setting but its own, so no deployment's
  project, Worker or address can reach it.
- The sample books are copied in beside the app (`demo/`, without the Worker's `_headers`), after
  `demo-bundle.ts shelf` has checked every bundle.
- `e2e/demo-site.spec.ts` serves the build under `/story-shelf/` as Pages does, reads a book, and
  checks that the page asks no other address for anything.

`.github/workflows/pages.yml` builds it on every push to `main` and deploys it to the `github-pages`
environment, which only `main` can deploy to. It needs no secret. The site is about 80 MB, against
GitHub Pages' limits of 1 GB per site and a soft 100 GB of transfer a month.

```sh
bun scripts/demo-site.ts [--base /story-shelf/] [--out dist-demo]
```

## Development

Requires bun and Java 21 (for the Firebase emulators).

```sh
bun install
bun run lint           # TypeScript, app and Worker
bun run test           # unit tests: Worker routes and access, flip-book arithmetic, the shelf's boxes, publishing
bun run test:rules     # Firestore rules, and the Worker reading through them, on the emulator
bun run e2e            # browser tests: publish, share, read, on desktop and phone sizes; the demo-only site
```

`bun run e2e` builds the app against the emulators (project `demo-storybooks`) and runs
`scripts/dev-pages.ts`, the real Worker handler with Google and Drive stood in for, and
`scripts/dev-samples.ts`, which serves the fixture sample library (`e2e/fixtures/demo`, through
`STORY_SHELF_DEMO_DIR`) on its own origin (port 8788) as the samples Worker does. The test books are
invented: PDFs made by `e2e/make-book.ts`, a library of invented box-set books (`e2e/box-library.ts`, its
pages drawn in the browser), a rack of invented comics (`e2e/comic-rack.ts`, drawn the same way), and the three fixture books `scripts/demo-fixture.ts` bundles
from them. No family book is used in tests.

A local run by hand: start the emulators (`bunx firebase emulators:start --project demo-storybooks`),
`bun scripts/seed-emulator.ts you@example.test`, `bun scripts/dev-pages.ts`,
`bun scripts/dev-samples.ts`, then
`cp .env.example .env.development.local && bun run dev` and sign in from the console with
`await __testSignIn('you@example.test', 'You')`.

## Setting up

Everything runs on free plans with no card: Firebase Spark (sign-in, Firestore, Hosting),
Cloudflare Workers and KV, and Drive storage in the owner's account. Deploys run from the owner's
Mac with the owner's own `firebase` and `wrangler` sign-ins, so no deploy credential is stored in
GitHub. CI here runs the checks only and deploys nothing.

One time, by the owner:

1. **Firebase project** on the Spark plan, all from the command line:
   - `bunx firebase projects:create <id>`, `bunx firebase apps:create WEB "Story Shelf" --project <id>`
     (`apps:sdkconfig` prints the API key and app id);
   - `gcloud firestore databases create --location=nam5 --project <id>`;
   - `gcloud services enable drive.googleapis.com picker.googleapis.com --project <id>` (the Worker
     stores pages through the Drive API, and **Add from Drive** opens Google's file picker);
   - a browser key for the picker, since Firebase's own key refuses another API (`bun run deploy`
     reads it from the project by this name, so it is never committed):
     `gcloud services api-keys create --project <id> --display-name "Story Shelf picker"
     --api-target=service=picker.googleapis.com --api-target=service=drive.googleapis.com`.
     No website restriction: the picker checks the key from Google's side, and a referrer limit
     makes it answer "The API developer key is invalid". The key reaches only those two APIs, and
     Drive with a key alone sees nothing private;
   - Google sign-in: in a scratch folder, a `firebase.json` with
     `{"auth":{"providers":{"googleSignIn":{"oAuthBrandDisplayName":"Story Shelf","supportEmail":"<you>","authorizedRedirectUris":["https://<id>.firebaseapp.com/__/auth/handler"]}}}}`,
     then `bunx firebase deploy --only auth --project <id>`. This creates the consent screen and
     the OAuth web client (its id is `googleClientId`). It stays out of this repo's `firebase.json`
     because it names a person;
   - sign-in links: `bun scripts/admin.ts email-link <id>` turns on Firebase Auth's email provider
     without a password, with your gcloud sign-in, reads the setting back and lists the authorized
     domains (a link returns to the app's own address, which must be one of them; a custom domain
     must be added). `email-link <id> off` turns it off again;
   - the Hosting origin on that client (One Tap and the Drive connect need it), with
     [gconsole](https://github.com/piekstra/gconsole-cli):
     `gconsole --profile <p> clients origins add --project <id> <client id> https://<id>.web.app --force`;
   - `gconsole --profile <p> audience show --project <id>` must say `in_production`, or the Drive
     grant expires after 7 days.
2. **Cloudflare**: `bunx wrangler kv namespace create story-shelf`.
3. **deploy.config.json**: copy `deploy.config.example.json` to where the deployment keeps its
   settings (a private repository or folder of its own; this repository ignores the file) and
   fill it in. None of these values is a secret (a Firebase web config ships in every page by
   design); the secrets stay in the Worker. `workerName` names the page Worker, and `"samples"`
   turns the demo on or off (see "The demo").
4. **Deploy**: `bun run deploy -- --config <path to deploy.config.json>` from a clean checkout of
   a commit on `origin/main` (lint, unit tests, build, then the sample books, the page Worker,
   Hosting and the Firestore rules). `--dry-run` checks and builds only.
5. **The Worker's secrets**, once it exists after the first deploy:
   `bun scripts/worker-secrets.ts client-secret <id> --config <path>` (reads the OAuth web client's
   secret from Firebase Auth with your gcloud sign-in and pipes it to `wrangler secret put`,
   unprinted) and `bun scripts/worker-secrets.ts seal-key --config <path>`. It refuses to replace a
   key already set; with `--replace` it does, and the stored Drive connection must then be
   connected again in Manage. Optional, only for publishing from page images:
   `bun scripts/worker-secrets.ts publish-key --config <path>` (see "Publishing from page images").
6. **First owner**: `bun scripts/admin.ts owners <project-id> <your email>`. Further owners and
   readers are added in the app.

### Showing a book on a TV

Optional. It needs a Google Cast app, which has a one-time fee of $5 at Google; without one the app
offers no TV.

1. Deploy, so that `https://<the app>/tv/` is there.
2. In the [Google Cast SDK Developer Console](https://cast.google.com/publish) add a **Custom
   Receiver** with that address, and publish it. Until it is published only the devices registered
   in the console can open it.
3. Set `"castAppId"` in `deploy.config.json` to the app's id, and deploy again.

The security policy in `firebase.json` lets the TV page reach page Workers on `workers.dev`; a Worker
on a domain of your own is added there.

## Structure

| Path | What |
|---|---|
| `src/ui/` | the screens: sign-in, the shelf and its box trays, the comics corner, the flying book, the reader, Manage |
| `src/boxes.ts` | how the shelf arranges a library: bookends, box sets, reading order, the age filter |
| `src/comics.ts` | which books are comics, the turning rack's shape and stops, and the laid-out page |
| `src/favourites.ts` | this device's favourite books |
| `src/flip.ts` | the flip-book's arithmetic (leaves, faces, stacking, labels) |
| `src/eggs.ts` | the curiosities: the found set, special days, the reading record (EASTER-EGGS.md) |
| `src/library.ts` | Firestore reads and owner writes |
| `src/pages.ts` | page images from the Worker |
| `src/thumbs.ts` | small copies of covers and pages for the comics corner and the boxes' pictures, made in the browser |
| `src/images.ts` | what pictures share: how a page is asked for, a copy's size, a queue for making copies |
| `src/cast.ts`, `src/tv/`, `tv/` | Google Cast from the reader's side, and the TV page |
| `src/publish.ts` | PDF to page images to Drive |
| `worker/` | the page Worker |
| `firestore.rules`, `rules-test/` | the rules and their emulator tests |
| `scripts/` | deploy, publishing from page images (`publish.ts`), moving the pages to another Drive (`move-drive.ts`), the demo-only site's build, local page and sample servers, the demo's books (`demo-books.ts`, `demo-art/`) and their bundler, emulator seeding, owner bootstrap, icons |
| `demo/`, `samples/` | the demo's invented sample books and the static Worker that serves them |

## License

Copyright (C) 2026 Caleb Piekstra. Licensed under the GNU Affero General Public License,
version 3 only (AGPL-3.0-only); see LICENSE.
