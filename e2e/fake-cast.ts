import type { BrowserContext, Page } from '@playwright/test';

/**
 * Google Cast stood in for, on both sides: the receiver SDK on the TV page and the sender SDK in the
 * app. Nothing is loaded from Google and no device is looked for; `connect` carries the messages
 * from the one page to the other.
 */

const RECEIVER = `
  window.__said = [];
  const ctx = {
    addCustomMessageListener: (ns, f) => { window.__hear = (data) => f({ data, senderId: 'phone' }); },
    sendCustomMessage: (ns, to, data) => { window.__said.push(data); window.__toPhone?.(JSON.stringify(data)); },
    start: (options) => { window.__started = options; },
    stop: () => { window.__stopped = true; },
  };
  window.cast = { framework: { CastReceiverContext: { getInstance: () => ctx }, system: { MessageType: { JSON: 'JSON' } } } };
`;

const SENDER = `
  const listeners = [];
  let state = 'NOT_CONNECTED';
  let session = null;
  const change = (to) => { state = to; listeners.forEach((f) => f()); };
  const ctx = {
    setOptions: (o) => { window.__castOptions = o; },
    getCastState: () => state,
    getCurrentSession: () => session,
    addEventListener: (type, f) => { listeners.push(f); },
    requestSession: async () => {
      change('CONNECTING');
      session = {
        sendMessage: (ns, data) => window.__toTv(JSON.stringify(data)),
        addMessageListener: (ns, f) => { window.__fromTv = (text) => f(ns, text); },
      };
      change('CONNECTED');
    },
    endCurrentSession: () => { session = null; window.__toTv('end'); change('NOT_CONNECTED'); },
  };
  window.chrome = window.chrome || {};
  window.chrome.cast = { AutoJoinPolicy: { PAGE_SCOPED: 'page_scoped' } };
  window.cast = { framework: { CastContext: { getInstance: () => ctx }, CastContextEventType: { CAST_STATE_CHANGED: 'c', SESSION_STATE_CHANGED: 's' } } };
  window.__onGCastApiAvailable(true);
`;

declare global {
  interface Window {
    __hear?: (data: unknown) => void;
    __said?: unknown[];
    __stopped?: boolean;
    __started?: unknown;
    __castOptions?: { receiverApplicationId?: string };
    __fromTv?: (text: string) => void;
  }
}

export async function fakeCast(context: BrowserContext): Promise<void> {
  // The test browser is a Chromium without Chrome's own object, by which the app knows it can cast.
  await context.addInitScript(() => void ((window as { chrome?: object }).chrome ??= {}));
  await context.route(/www\.gstatic\.com\/cast\/sdk\/libs\/caf_receiver/, (r) => r.fulfill({ contentType: 'text/javascript', body: RECEIVER }));
  await context.route(/www\.gstatic\.com\/cv\/js\/sender/, (r) => r.fulfill({ contentType: 'text/javascript', body: SENDER }));
}

/** What the TV hears, as a message from a device on its network. */
export const tell = (tv: Page, data: unknown) => tv.evaluate((d) => window.__hear!(d), data);

/** Carries messages between the app and the TV page; keeps what the app sent. */
export async function connect(phone: Page, tv: Page): Promise<Record<string, unknown>[]> {
  const sent: Record<string, unknown>[] = [];
  await phone.exposeFunction('__toTv', async (text: string) => {
    if (text === 'end') return void (await tv.close());
    sent.push(JSON.parse(text));
    await tell(tv, JSON.parse(text));
  });
  await tv.exposeFunction('__toPhone', (text: string) => phone.evaluate((t) => window.__fromTv?.(t), text));
  return sent;
}
