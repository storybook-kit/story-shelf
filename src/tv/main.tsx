import { createRoot } from 'react-dom/client';
import '../styles.css';
import '../ui/comics.css';
import './tv.css';
import { NAMESPACE, toTv, type At, type FromTv, type TvBook as Shape } from './messages';
import { TvPages } from './pages';
import { TvBook } from './TvBook';

/**
 * The TV page (/tv/): a Google Cast receiver that shows one book while a reader's own device turns
 * its pages. Any Cast device can open this address, so it shows nothing at all, not even an error,
 * until the page Worker has answered a ticket with a page; and nothing again once the ticket has run
 * out. It closes itself when it has had nothing to show for a while. It has no sign-in, no Firebase
 * and no storage.
 */

interface Receiver {
  start(options: object): void;
  stop(): void;
  addCustomMessageListener(namespace: string, listener: (e: { data: unknown }) => void): void;
  sendCustomMessage(namespace: string, sender: string | undefined, data: FromTv): void;
}
declare global {
  interface Window {
    cast?: { framework?: { CastReceiverContext?: { getInstance(): Receiver }; system?: { MessageType: { JSON: string } } } };
  }
}

/** With nothing to show for this long, the TV goes back to its own screen. */
const EMPTY_MS = 3 * 60_000;

const root = createRoot(document.getElementById('tv')!);
const framework = window.cast?.framework;
const receiver = framework?.CastReceiverContext?.getInstance();

let book: Shape | null = null;
let pages: TvPages | null = null;
let at: At = { page: 0 };
/** Whether the Worker has given a page for the ticket held now. */
let open = false;
let runsOut: ReturnType<typeof setTimeout> | undefined;
let empty: ReturnType<typeof setTimeout> | undefined;

function render() {
  root.render(book && pages && open ? <TvBook book={book} pages={pages} at={at} /> : null);
  clearTimeout(empty);
  if (!open) empty = setTimeout(() => receiver?.stop(), EMPTY_MS);
}

/** Takes the book off the screen and its pages out of memory. */
function hide() {
  open = false;
  pages?.clear();
  render();
}

function askForTicket() {
  try {
    receiver?.sendCustomMessage(NAMESPACE, undefined, { type: 'ticket' });
  } catch {
    // Nobody is there to ask.
  }
}

/** Shows the book once the Worker has given the page it is open at. A refused ticket shows nothing and says nothing. */
async function reveal() {
  const asked = pages;
  try {
    await asked?.get(at.page);
  } catch {
    return;
  }
  if (asked && pages === asked && !open) {
    open = true;
    render();
  }
}

/** A ticket, and a clock that takes the book off the screen when it runs out. */
function hold(ticket: string, lastsMs: number) {
  clearTimeout(runsOut);
  runsOut = setTimeout(() => {
    hide();
    askForTicket();
  }, lastsMs);
  if (pages) pages.ticket = ticket;
  if (!open) void reveal();
}

function hear(data: unknown) {
  const m = toTv(data);
  if (!m) return;
  if (m.type === 'book') {
    hide();
    book = { ticket: m.ticket, pages: m.pages, aspect: m.aspect, comic: m.comic };
    at = m.at;
    pages = new TvPages(m.ticket, askForTicket);
    return hold(m.ticket, m.lastsMs);
  }
  if (!book) return;
  if (m.type === 'ticket') return hold(m.ticket, m.lastsMs);
  if (m.at.page >= book.pages) return;
  at = m.at;
  if (open) render();
  else void reveal();
}

if (receiver && framework?.system) {
  receiver.addCustomMessageListener(NAMESPACE, (e) => hear(e.data));
  // Not a media app: it plays nothing, so the SDK's own idle clock would close it over an open book.
  receiver.start({ disableIdleTimeout: true, skipPlayersLoad: true, customNamespaces: { [NAMESPACE]: framework.system.MessageType.JSON } });
  render();
}
