/**
 * Seeds the Firestore emulator with the first owner, for a local run: bun scripts/seed-emulator.ts <email>
 * The emulator accepts "Bearer owner" as an admin; production never does.
 */
const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const project = process.env.FIREBASE_PROJECT ?? 'demo-storybooks';
const owners = process.argv.slice(2).map((e) => e.toLowerCase());
if (!owners.length) throw new Error('usage: bun scripts/seed-emulator.ts owner@example.test [more owners]');
const res = await fetch(`http://${host}/v1/projects/${project}/databases/(default)/documents/meta/access`, {
  method: 'PATCH',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { owners: { arrayValue: { values: owners.map((o) => ({ stringValue: o })) } } } }),
});
if (!res.ok) throw new Error(`seeding failed: ${res.status} ${await res.text()}`);
console.log(`owners: ${owners.join(', ')}`);
export {};
