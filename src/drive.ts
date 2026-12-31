import { GOOGLE_CLIENT_ID } from './config';
import { loadGsi } from './gsi';
import { workerFetch } from './pages';

/**
 * The owner connects Drive once: Google's code client (popup) asks for `drive.file`, which reaches
 * only the files this app makes, and the page Worker exchanges the one-time code and keeps the
 * grant sealed. Nothing in Drive is ever shared.
 */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface DriveStatus {
  connected: boolean;
  account?: string;
  /** The account connected before, whose pages the Worker still reads until they are moved (scripts/move-drive.ts). */
  movingFrom?: string;
}

export async function driveStatus(): Promise<DriveStatus> {
  return (await workerFetch('/owner/drive')).json();
}

/** Call from a tap: it opens Google's window. With `hint`, Google offers that account first. */
export async function connectDrive(hint?: string): Promise<DriveStatus> {
  const gsi = await loadGsi();
  const code = await new Promise<string>((resolve, reject) => {
    gsi.oauth2
      .initCodeClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: `openid email ${DRIVE_SCOPE}`,
        ux_mode: 'popup',
        ...(hint ? { login_hint: hint } : {}),
        callback: (r) => (r.code ? resolve(r.code) : reject(new Error(r.error ?? 'Drive access was not allowed'))),
        error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed' : (e.message ?? e.type))),
      })
      .requestCode();
  });
  return (await workerFetch('/owner/drive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).json();
}
