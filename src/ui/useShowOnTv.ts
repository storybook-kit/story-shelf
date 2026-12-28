import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { castState, hearTv, prepareCast, startCast, stopCast, tellTv, watchCast, type CastState } from '../cast';
import type { Book } from '../library';
import { PageError, tvTicket } from '../pages';
import { pageAspect, type Box } from '../shape';
import { renewIn, retryIn } from '../ticket';
import type { At } from '../tv/messages';

/** Answers that asking again will not change: the reader may no longer open the book, or signed out. */
const FINAL = new Set(['not-found', 'sign-in']);

/** The TV may ask for a ticket no more often than this. */
const ASK_MS = 10_000;

/**
 * Shows the book on a TV while this device turns its pages. The TV gets a ticket for this one book
 * from the page Worker, which asks the rules each time, and a new one well before it runs out; a
 * renewal that fails is tried again. The show ends when the book is closed.
 */
export function useShowOnTv(book: Book, page: number, box: Box | undefined, comic: boolean, enabled: boolean): { state: CastState; problem: string | null; toggle: () => void } {
  const known = useSyncExternalStore(watchCast, castState);
  const state = enabled ? known : 'none';
  const on = state === 'on';
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (enabled) prepareCast();
  }, [enabled]);

  const at: At = box ? { page, box } : { page };
  const place = useRef(at);
  place.current = at;
  const edition = book.edition;

  useEffect(() => {
    if (!on || !edition) return;
    let live = true;
    let shown = false;
    let since = 0;
    let runsOut = 0;
    let failed = 0;
    let turn = 0;
    let renew: ReturnType<typeof setTimeout> | undefined;
    const give = async () => {
      // Only the last one asked for counts.
      const mine = ++turn;
      since = Date.now();
      clearTimeout(renew);
      try {
        const { ticket, lastsMs } = await tvTicket(book);
        if (!live || mine !== turn) return;
        await tellTv(shown ? { type: 'ticket', ticket, lastsMs } : { type: 'book', ticket, lastsMs, pages: edition.files.length, aspect: pageAspect(edition), comic, at: place.current });
        if (!live || mine !== turn) return;
        shown = true;
        failed = 0;
        runsOut = Date.now() + lastsMs;
        renew = setTimeout(() => void give(), renewIn(lastsMs));
      } catch (e) {
        if (!live || mine !== turn) return;
        const wait = shown && !(e instanceof PageError && FINAL.has(e.code)) ? retryIn(++failed, runsOut - Date.now()) : null;
        if (wait !== null) {
          renew = setTimeout(() => void give(), wait);
          return;
        }
        setProblem('The TV could not show this book.');
        stopCast();
      }
    };
    void give();
    const stopHearing = hearTv(() => Date.now() - since > ASK_MS && void give());
    // A phone that slept missed its turn to renew.
    const awake = () => !document.hidden && Date.now() - since > 60_000 && void give();
    document.addEventListener('visibilitychange', awake);
    return () => {
      live = false;
      clearTimeout(renew);
      stopHearing();
      document.removeEventListener('visibilitychange', awake);
    };
  }, [on, book, edition, comic]);

  const spot = JSON.stringify(at);
  useEffect(() => {
    if (on) tellTv({ type: 'at', at: place.current }).catch(() => {});
  }, [on, spot]);

  // The book is put away on the TV with the one in hand.
  const showing = useRef(on);
  showing.current = on;
  useEffect(() => () => void (showing.current && stopCast()), []);

  const toggle = useCallback(() => {
    setProblem(null);
    if (castState() === 'on') return stopCast();
    void startCast().then((ok) => !ok && setProblem('The TV could not be reached.'));
  }, []);
  return { state, problem, toggle };
}
