# Curiosities (spoilers)

Story Shelf hides eight small delights, its "curiosities", for anyone who explores. This file says
where each one hides; don't read on if you'd rather find them.

The first one found adds **Curiosities found: 1 of 8** under the shelf. Tap it for the list: the
ones found, and a hint for each of the rest. Nothing says the curiosities exist until one is found.
What has been found is kept on the device (`storyshelf:eggs`), never on a server.

| Curiosity | Where it hides | Hint shown before it is found |
|---|---|---|
| The plant blooms | Tap the plant on the shelf. It sways each time; three quick taps and it flowers, and it stays in flower on that device. | Something on the shelf likes a little attention. |
| Evening on the shelf | Tap the library's name (top left) three times quickly. The lamp comes on and the wall goes dark with a few stars. Three more taps bring the day back. | Knock three times on the name of the library. |
| The books hop | Tap a shelf board four times quickly, or type ↑ ↑ ↓ ↓ ← → ← → B A on a keyboard while the shelf is showing. Every book hops, one after another. | Drum on a shelf board, or try an old code on a keyboard. |
| A closer look | In a book, press and hold a picture for about half a second. A magnifying glass follows the finger or mouse; letting go turns no page. | Press and hold a picture. |
| Past the end | On the back cover, try to turn one more page (Next is greyed out, so swipe, tap the right side, or press →). A bookworm peeks out. | Keep turning after the back cover. |
| Fireflies | Rest on a dark, night-time page for a few seconds without turning. Fireflies drift over it. The page counts as night when its average brightness is under 30%. In the sample library, Tansy and the Sleepless Dragon, in the edition painted with the SVG kit, has several night pages, the first at pages 3 and 4 (its watercolour edition paints them lighter, too light to count); a book of your own with a night scene does too. | Linger on a page where it is night. |
| The bookplate | While reading, tap the book's title (top centre) three times quickly. An "Ex libris" card shows how many times the book was opened on this device, since when, and the page lingered on longest. Escape or Close puts it away. | Knock three times on a book's title while reading it. |
| A special day | Open a book on one of its special days. A note shows under the title while the book is on its cover, with one fall of paper confetti. | Some books know what day it is. |

## Special days

An owner sets a book's special days in **Manage**, under the book's **Edit**: up to six days a
year, each with a note of up to 80 characters. They are stored with the book in Firestore, so only
the people the book is shared with can read them (`firestore.rules`). A day without a note is
dropped on saving.

A book with no special day of its own also celebrates the day its pages came to the shelf, once a
year has passed: "These pages came to the shelf a year ago today." Sample books have no special
days.

## Kept on the device

The bookplate's record (how often a book was opened, since when, and which page was read longest) is
counted in the browser and kept in its storage, one per reader and book
(`storyshelf:record:<account>:<book>`), so people who share a device each have their own. It is
never sent anywhere. A new edition of a book starts the page times again; the opening count and
first day carry on. Time on a page counts at most five minutes at a stretch, and a page needs eight
seconds in all before it can be the one lingered on.

## Kind to every reader

- Nothing flashes, and nothing makes a sound.
- With reduced motion set on the device, nothing moves. The fireflies stay still, the books glow
  instead of hopping, and there is no confetti.
- Nothing traps focus. The bookplate puts focus on its Close button and gives it back to the book
  when it closes; Escape closes the bookplate before it closes the book.
- Evening keeps focus visible: the focus ring turns gold against the dark wall.
- Three curiosities are found with a pointer only: evening, the magnifier and the bookplate. The
  plant is a button, the books hop from the keyboard too, → on the back cover finds the bookworm,
  and the fireflies and special days come to any reader.
- A screen reader hears each find ("You found a curiosity: ..."). The list reads each hint in full.
- No curiosity covers a page while it is being read. The found note sits in the gap above the book
  and lasts five seconds.

## In the code

| What | Where |
|---|---|
| The list, the found set, special days, the reading record | `src/eggs.ts` (tests: `src/eggs.test.ts`) |
| The found note and the list under the shelf | `src/ui/Curiosities.tsx` |
| Plant, boards, hopping | `src/ui/Shelf.tsx` |
| Evening, the old code | `src/ui/Library.tsx` |
| Magnifier, bookworm, fireflies, bookplate, special day | `src/ui/Reader.tsx` |
| The special-days editor | `src/ui/Manage.tsx` |
| Who may read and write special days | `firestore.rules` (test: `rules-test/rules.test.ts`) |
| All of them in a browser | `e2e/demo.spec.ts`, `e2e/library.spec.ts` |
