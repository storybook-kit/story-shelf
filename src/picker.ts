import { FIREBASE_CONFIG, GOOGLE_CLIENT_ID, PICKER_API_KEY, USE_EMULATORS } from './config';
import { loadedGsi, loadGsi } from './gsi';

/**
 * "Add from Drive": the owner picks a PDF in Google's file picker, and the browser downloads it with
 * a short-lived `drive.file` token. That scope reaches only the files picked here (and the ones this
 * app made); nothing is shared, and the token never leaves this page.
 */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API_SRC = 'https://apis.google.com/js/api.js';

/** The Cloud project number, which the picker calls its app id: `1:<number>:web:<hash>`. */
export function projectNumber(firebaseAppId: string): string {
  const n = firebaseAppId.split(':')[1] ?? '';
  if (!/^\d+$/.test(n)) throw new Error('the Firebase app id has no project number');
  return n;
}

interface PickerDoc {
  id: string;
  name: string;
  mimeType: string;
}
interface PickerResponse {
  action: string;
  docs?: PickerDoc[];
}
/* The parts of google.picker this file uses. */
interface PickerApi {
  Action: { PICKED: string; CANCEL: string };
  ViewId: { DOCS: string };
  DocsView: new (viewId: string) => { setMimeTypes(t: string): unknown; setIncludeFolders(b: boolean): unknown; setOwnedByMe(b: boolean): unknown };
  PickerBuilder: new () => PickerBuilder;
}
interface PickerBuilder {
  addView(v: unknown): PickerBuilder;
  setOAuthToken(t: string): PickerBuilder;
  setDeveloperKey(k: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setTitle(t: string): PickerBuilder;
  setCallback(cb: (r: PickerResponse) => void): PickerBuilder;
  build(): { setVisible(v: boolean): void; dispose(): void };
}
interface Gapi {
  load(name: string, cb: { callback: () => void; onerror: () => void }): void;
}

declare global {
  interface Window {
    gapi?: Gapi;
    /** Browser tests: stands in for Google's picker and download, which only run against Google. */
    __testDrivePick?: () => Promise<File | null>;
  }
}

let pickerLoading: Promise<PickerApi> | null = null;

function loadPicker(): Promise<PickerApi> {
  pickerLoading ??= new Promise<PickerApi>((resolve, reject) => {
    const ready = () =>
      window.gapi!.load('picker', {
        callback: () => resolve((window as unknown as { google: { picker: PickerApi } }).google.picker),
        onerror: () => reject(new Error('Google Picker did not load')),
      });
    if (window.gapi) return ready();
    const script = document.createElement('script');
    script.src = API_SRC;
    script.async = true;
    script.onload = ready;
    script.onerror = () => reject(new Error('Google Picker failed to load'));
    document.head.appendChild(script);
  }).catch((e: unknown) => {
    pickerLoading = null;
    throw e;
  });
  return pickerLoading;
}

/** Loads Google's sign-in and picker scripts ahead of a tap; a failure is retried on the tap. */
export function preloadPicker(): void {
  if (USE_EMULATORS) return;
  void loadGsi().catch(() => {});
  void loadPicker().catch(() => {});
}

/** A `drive.file` token for the picker, from Google's window. Call from a tap. */
async function driveToken(hint?: string): Promise<string> {
  // Already loaded (preloadPicker): no await before Google's window, so the tap still counts.
  const gsi = loadedGsi() ?? (await loadGsi());
  return new Promise<string>((resolve, reject) => {
    gsi.oauth2
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: DRIVE_SCOPE,
        ...(hint ? { hint } : {}),
        callback: (r) => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error ?? 'Drive access was not allowed'))),
        error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed' : (e.message ?? e.type))),
      })
      .requestAccessToken();
  });
}

/** The PDF the owner picks in their Drive, downloaded; null when they close the picker. */
export async function pickPdfFromDrive(hint?: string): Promise<File | null> {
  if (USE_EMULATORS && window.__testDrivePick) return window.__testDrivePick();
  if (!PICKER_API_KEY) throw new Error('this build has no picker key (README "Setting up")');
  const [token, picker] = await Promise.all([driveToken(hint), loadPicker()]);
  const doc = await new Promise<PickerDoc | null>((resolve) => {
    const view = new picker.DocsView(picker.ViewId.DOCS);
    view.setMimeTypes('application/pdf');
    view.setIncludeFolders(true);
    const p = new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(PICKER_API_KEY)
      .setAppId(projectNumber(FIREBASE_CONFIG.appId))
      .setTitle('Choose a book PDF')
      .setCallback((r) => {
        if (r.action === picker.Action.PICKED) resolve(r.docs?.[0] ?? null);
        else if (r.action === picker.Action.CANCEL) resolve(null);
        if (r.action === picker.Action.PICKED || r.action === picker.Action.CANCEL) p.dispose();
      })
      .build();
    p.setVisible(true);
  });
  if (!doc) return null;
  if (doc.mimeType !== 'application/pdf') throw new Error(`${doc.name} is not a PDF`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive said ${res.status} for ${doc.name}`);
  return new File([await res.blob()], doc.name, { type: 'application/pdf' });
}
