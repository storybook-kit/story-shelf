# Story Shelf: working rules

A private reading app for a family's storybooks, published as open source. README.md describes how
it works; these are the rules for changing it.

## Public repository (non-negotiable)

- This repository is public. A library's books are private family material: no book file, page
  image, manuscript text or screenshot of a real page goes into it, a PR, an issue, a log or a
  test. Tests use the invented books from `e2e/make-book.ts`, `e2e/box-library.ts` and
  `e2e/comic-rack.ts`, and the three fixture bundles made from make-book's in `e2e/fixtures/demo` (`scripts/demo-fixture.ts`).
- The one kind of book content here is invented sample books: the demo's in `demo/`, drawn by
  `scripts/demo-books.ts`, and the test fixtures above. Demo books are invented for the demo (made-up
  characters and places, nothing from a family's book or a book for sale), served to anyone by their
  own static Worker (`samples/wrangler.toml`, never Hosting) and by the demo-only site on GitHub
  Pages (`scripts/demo-site.ts`), and checked by `bun scripts/demo-bundle.ts shelf` before they are
  published. The sample library (`/sample`) asks Firestore and the page Worker for nothing; the
  demo-only site creates no Firebase at all and is built with no deployment's settings.
- No deployment's settings or people: `deploy.config.json` is ignored here and lives with the
  deployment (README "Setting up"). Invented addresses and names in tests (`example.test`). No
  real email address, project id, client id or Worker address in code, docs or commit messages.
- The curiosities (EASTER-EGGS.md) are the same for every library. Anything personal in one, such
  as a special day's note, is per-book data an owner enters in Manage, stored under the book's
  rules; never a name, date or picture in code. Each curiosity stays out of the way of reading:
  nothing flashes or plays a sound, reduced motion stills it, and it never traps focus (the
  bookplate moves focus to its Close button and gives it back to the book when it closes).
- Access is enforced server-side. A change that hides something in the UI also needs the rule or
  Worker check that refuses it, with a test in `rules-test/` or `worker/test/`.
- Nothing may need a paid plan. Secrets live only in the Worker (`wrangler secret put`). The one
  key held outside it is the publish key (README "Publishing from page images"): a file on the
  machine that publishes, of which the Worker keeps only the SHA-256.

## Checks before a PR

```sh
bun run lint && bun run test && bun run test:rules && bun run e2e
```

CI runs the same. Browser tests run against the emulators and the stand-in Drive
(`scripts/dev-pages.ts`), never a real deployment. Look at the screenshots `e2e` writes to
`test-results/shots/` when a screen changes.

## Conventions

- localStorage keys start with `storyshelf:` (`STORAGE_PREFIX`).
- The app's name is `APP_NAME` in `src/config.ts`, repeated in `index.html` and `vite.config.ts`.
- Motion respects `prefers-reduced-motion`.
