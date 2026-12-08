/**
 * Writes the library's first owners to production Firestore, the one step the app cannot do for
 * itself (the rules let only an existing owner change the owner list):
 *
 *   bun scripts/admin.ts owners <project-id> <email> [more emails]
 *
 * Uses your gcloud sign-in (an account with Firestore access on the project), which bypasses the
 * rules; the token goes straight into the request and is never printed.
 */
const [cmd, project, ...emails] = process.argv.slice(2);
if (cmd !== 'owners' || !project || emails.length === 0) {
  console.error('usage: bun scripts/admin.ts owners <project-id> <email> [more emails]');
  process.exit(2);
}
const owners = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
if (!owners.every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) throw new Error('every owner must be an email address');

const token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim();
if (!token) throw new Error('gcloud gave no access token: run `gcloud auth login` first');

const res = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/meta/access`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': project },
  body: JSON.stringify({ fields: { owners: { arrayValue: { values: owners.map((o) => ({ stringValue: o })) } } } }),
});
if (!res.ok) throw new Error(`Firestore said ${res.status}: ${(await res.text()).slice(0, 300)}`);
console.log(`owners set: ${owners.length}`);
export {};
