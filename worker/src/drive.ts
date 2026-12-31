import { HttpError, type Env, type Fetch } from './env';

/**
 * The owner's Drive, through the `drive.file` scope: only the folders and pages this app made are
 * visible to it. Nothing is ever shared; every file stays private to the owner's account.
 *
 * Layout: one folder, ROOT_FOLDER, with a folder per book id, holding that book's page images.
 */

export const ROOT_FOLDER = 'Family storybooks (library)';
const FOLDER = 'application/vnd.google-apps.folder';

const api = (env: Env) => env.GOOGLE_API_URL ?? 'https://www.googleapis.com';

async function call(fetchImpl: Fetch, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, init);
  } catch {
    throw new HttpError(502, 'drive-unreachable');
  }
  if (res.status === 401) throw new HttpError(409, 'drive-revoked');
  if (res.status === 404) throw new HttpError(404, 'not-found');
  if (res.status === 403) {
    const body = await res.text().catch(() => '');
    throw new HttpError(body.includes('storageQuotaExceeded') ? 507 : 502, body.includes('storageQuotaExceeded') ? 'drive-full' : 'drive-refused');
  }
  if (!res.ok) throw new HttpError(502, 'drive');
  return res;
}

async function findOrCreateFolder(env: Env, token: string, name: string, parent: string | null, fetchImpl: Fetch): Promise<string> {
  const q = [`mimeType = '${FOLDER}'`, `name = '${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`, 'trashed = false', ...(parent ? [`'${parent}' in parents`] : [])].join(' and ');
  const found = await call(fetchImpl, `${api(env)}/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id)', spaces: 'drive' })}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const files = ((await found.json()) as { files?: { id: string }[] }).files ?? [];
  if (files[0]) return files[0].id;
  const made = await call(fetchImpl, `${api(env)}/drive/v3/files?fields=id`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }),
  });
  return ((await made.json()) as { id: string }).id;
}

/** The book's folder id: from KV when known, otherwise found or made (and remembered). */
export async function bookFolder(env: Env, token: string, bookId: string, fetchImpl: Fetch): Promise<string> {
  const key = `folder:${bookId}`;
  const known = await env.STORE.get(key);
  if (known) return known;
  let root = await env.STORE.get('folder:');
  if (!root) {
    root = await findOrCreateFolder(env, token, ROOT_FOLDER, null, fetchImpl);
    await env.STORE.put('folder:', root);
  }
  const id = await findOrCreateFolder(env, token, bookId, root, fetchImpl);
  await env.STORE.put(key, id);
  return id;
}

/** Forget remembered folder ids (after the owner connects a different Drive). */
export async function forgetFolders(env: Env): Promise<void> {
  const listed = await env.STORE.list({ prefix: 'folder:' });
  await Promise.all(listed.keys.map((k: { name: string }) => env.STORE.delete(k.name)));
}

export async function uploadPage(env: Env, token: string, folder: string, name: string, type: string, body: ArrayBuffer, fetchImpl: Fetch): Promise<string> {
  return (await uploadFile(env, token, folder, name, type, body, fetchImpl)).id;
}

/** Uploads a file and answers its id and the MD5 Drive computed of the bytes it stored. */
export async function uploadFile(env: Env, token: string, folder: string, name: string, type: string, body: ArrayBuffer, fetchImpl: Fetch): Promise<{ id: string; md5: string }> {
  const boundary = `page${crypto.randomUUID().replace(/-/g, '')}`;
  const head = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,
  );
  const tail = new TextEncoder().encode(`\r\n--${boundary}--`);
  const res = await call(fetchImpl, `${api(env)}/upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: new Blob([head, body, tail]),
  });
  const made = (await res.json()) as { id: string; md5Checksum?: string };
  return { id: made.id, md5: made.md5Checksum ?? '' };
}

/** The files in a folder (not in the bin), with the MD5 Drive holds for each. */
export async function folderFiles(env: Env, token: string, folder: string, fetchImpl: Fetch): Promise<{ id: string; name: string; md5: string }[]> {
  const q = `'${folder}' in parents and trashed = false and mimeType != '${FOLDER}'`;
  const res = await call(fetchImpl, `${api(env)}/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id,name,md5Checksum)', pageSize: '1000', spaces: 'drive' })}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const listed = ((await res.json()) as { files?: { id: string; name?: string; md5Checksum?: string }[] }).files ?? [];
  return listed.map((f) => ({ id: f.id, name: f.name ?? '', md5: f.md5Checksum ?? '' }));
}

/** A file's name and the MD5 Drive holds for it; 404 when this grant cannot see it. */
export async function fileInfo(env: Env, token: string, fileId: string, fetchImpl: Fetch): Promise<{ name: string; md5: string }> {
  const res = await call(fetchImpl, `${api(env)}/drive/v3/files/${encodeURIComponent(fileId)}?fields=name,md5Checksum,trashed`, { headers: { Authorization: `Bearer ${token}` } });
  const f = (await res.json()) as { name?: unknown; md5Checksum?: unknown; trashed?: unknown };
  if (f.trashed === true) throw new HttpError(404, 'not-found');
  return { name: String(f.name ?? ''), md5: String(f.md5Checksum ?? '') };
}

export async function downloadPage(env: Env, token: string, fileId: string, fetchImpl: Fetch): Promise<Response> {
  return call(fetchImpl, `${api(env)}/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
}

/** Trashes rather than deletes, so a mistaken cleanup can be undone from Drive's bin for 30 days. */
export async function trashFile(env: Env, token: string, fileId: string, fetchImpl: Fetch): Promise<void> {
  try {
    await call(fetchImpl, `${api(env)}/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e;
  }
}

/** A file's name, for checking what it is before changing it. */
export async function fileName(env: Env, token: string, fileId: string, fetchImpl: Fetch): Promise<string> {
  const res = await call(fetchImpl, `${api(env)}/drive/v3/files/${encodeURIComponent(fileId)}?fields=name`, { headers: { Authorization: `Bearer ${token}` } });
  return String(((await res.json()) as { name?: unknown }).name ?? '');
}
