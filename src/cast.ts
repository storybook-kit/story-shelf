import { CAST_APP_ID } from './config';
import { NAMESPACE, type FromTv, type ToTv } from './tv/messages';

/**
 * Google Cast from the reader's side: finding a TV, opening the app's TV page on it (src/tv/), and
 * sending it messages. Google's sender script is loaded only when a book is opened in a browser that
 * can cast, in a deployment with a Cast app id.
 */

/** `none`: nothing to cast to, or a browser that cannot. */
export type CastState = 'none' | 'ready' | 'starting' | 'on';

interface Session {
  sendMessage(namespace: string, data: unknown): Promise<unknown>;
  addMessageListener(namespace: string, listener: (namespace: string, message: string) => void): void;
}
interface SenderContext {
  setOptions(options: object): void;
  requestSession(): Promise<unknown>;
  endCurrentSession(stopCasting: boolean): void;
  getCurrentSession(): Session | null;
  getCastState(): string;
  addEventListener(type: string, listener: () => void): void;
}
interface SenderWindow {
  chrome?: { cast?: { AutoJoinPolicy: { PAGE_SCOPED: string } } };
  cast?: { framework: { CastContext: { getInstance(): SenderContext }; CastContextEventType: { CAST_STATE_CHANGED: string; SESSION_STATE_CHANGED: string } } };
  __onGCastApiAvailable?: (available: boolean) => void;
}
const w = window as unknown as SenderWindow;

/** Chrome on Android, Mac, Windows and Linux. No browser on an iPhone or iPad can cast from a page. */
export const canCast = (): boolean => !!CAST_APP_ID && !!w.chrome && !/iPhone|iPad|iPod|CriOS/.test(navigator.userAgent);

let context: SenderContext | null = null;
let state: CastState = 'none';
let asked: Promise<void> | null = null;
let heard: Session | null = null;
const watchers = new Set<() => void>();
const hearers = new Set<(m: FromTv) => void>();

const STATES: Record<string, CastState> = { NOT_CONNECTED: 'ready', CONNECTING: 'starting', CONNECTED: 'on' };

function read() {
  state = STATES[context?.getCastState() ?? ''] ?? 'none';
  const session = context?.getCurrentSession() ?? null;
  if (session && session !== heard) {
    session.addMessageListener(NAMESPACE, (_, text) => {
      // The TV page has one thing to say.
      if (/"ticket"/.test(text)) for (const h of hearers) h({ type: 'ticket' });
    });
  }
  heard = session;
  for (const f of watchers) f();
}

/** Loads Google's script, once. */
export function prepareCast(): void {
  if (!canCast()) return;
  asked ??= new Promise<void>((done) => {
    w.__onGCastApiAvailable = (available) => {
      if (available && w.cast && w.chrome?.cast) {
        context = w.cast.framework.CastContext.getInstance();
        // A show belongs to the page that started it: another tab, or the app opened again, joins none.
        context.setOptions({ receiverApplicationId: CAST_APP_ID, autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.PAGE_SCOPED });
        const { CAST_STATE_CHANGED, SESSION_STATE_CHANGED } = w.cast.framework.CastContextEventType;
        context.addEventListener(CAST_STATE_CHANGED, read);
        context.addEventListener(SESSION_STATE_CHANGED, read);
        read();
      }
      done();
    };
    const script = document.createElement('script');
    script.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.onerror = () => done();
    document.head.append(script);
  });
}

export const castState = (): CastState => state;
export function watchCast(f: () => void): () => void {
  watchers.add(f);
  return () => void watchers.delete(f);
}
export function hearTv(f: (m: FromTv) => void): () => void {
  hearers.add(f);
  return () => void hearers.delete(f);
}

/** Asks which TV to use, in Chrome's own list. False when none was chosen or it could not be reached. */
export async function startCast(): Promise<boolean> {
  try {
    // Resolves to an error code, or nothing.
    return !(await context?.requestSession());
  } catch (e) {
    if (e === 'cancel') return true;
    return false;
  }
}

export const stopCast = (): void => context?.endCurrentSession(true);

export async function tellTv(m: ToTv): Promise<void> {
  await context?.getCurrentSession()?.sendMessage(NAMESPACE, m);
}
