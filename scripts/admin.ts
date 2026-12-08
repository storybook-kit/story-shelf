/**
 * One-time steps on a production project that the app cannot do for itself:
 *
 *   bun scripts/admin.ts owners <project-id> <email> [more emails]
 *       Writes the library's first owners to Firestore (the rules let only an existing owner change
 *       the owner list). Your sign-in bypasses the rules, so it needs Firestore access on the project.
 *   bun scripts/admin.ts email-link <project-id> [off]
 *       Turns on Firebase Auth's email provider without a password, so an invited reader without a
 *       Google account can sign in with an emailed link; `off` turns the provider off again. Either
 *       way it reads the setting back, and lists the authorized domains a link may return to.
 *
 * Both use your gcloud sign-in; the token goes straight into the request and is never printed.
 */
const [cmd, project, ...emails] = process.argv.slice(2);
const USAGE = 'usage: bun scripts/admin.ts owners <project-id> <email> [more emails]\n       bun scripts/admin.ts email-link <project-id> [off]';
const linksOff = cmd === 'email-link' && emails.length === 1 && emails[0] === 'off';
if (!project || !((cmd === 'owners' && emails.length > 0) || (cmd === 'email-link' && (emails.length === 0 || linksOff)))) {
  console.error(USAGE);
  process.exit(2);
}

const token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim();
if (!token) throw new Error('gcloud gave no access token: run `gcloud auth login` first');
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': project };

if (cmd === 'owners') {
  const owners = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
  if (!owners.every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) throw new Error('every owner must be an email address');
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/meta/access`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields: { owners: { arrayValue: { values: owners.map((o) => ({ stringValue: o })) } } } }),
  });
  if (!res.ok) throw new Error(`Firestore said ${res.status}: ${(await res.text()).slice(0, 300)}`);
  console.log(`owners set: ${owners.length}`);
} else {
  // The email provider also accepts password accounts, which the app never offers. Their email is
  // unverified, and the rules count only verified emails, so such an account reads nothing.
  const config = `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config`;
  type EmailSetting = { enabled?: boolean; passwordRequired?: boolean };
  type AuthConfig = { signIn?: { email?: EmailSetting }; authorizedDomains?: string[] };
  const read = async (): Promise<AuthConfig> => {
    const res = await fetch(config, { headers });
    if (!res.ok) throw new Error(`Firebase Auth said ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return (await res.json()) as AuthConfig;
  };
  const describe = (e: EmailSetting = {}) => (!e.enabled ? 'off' : e.passwordRequired ? 'on, password only (no links)' : 'on, links allowed');
  const wanted: EmailSetting = linksOff ? { enabled: false } : { enabled: true, passwordRequired: false };
  const done = (e: EmailSetting = {}) => (linksOff ? !e.enabled : !!e.enabled && !e.passwordRequired);

  const before = await read();
  console.log(`email sign-in before: ${describe(before.signIn?.email)}`);
  if (!done(before.signIn?.email)) {
    const mask = linksOff ? 'signIn.email.enabled' : 'signIn.email.enabled,signIn.email.passwordRequired';
    const res = await fetch(`${config}?updateMask=${mask}`, { method: 'PATCH', headers, body: JSON.stringify({ signIn: { email: wanted } }) });
    if (!res.ok) throw new Error(`Firebase Auth said ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const after = await read();
  console.log(`email sign-in now: ${describe(after.signIn?.email)}`);
  if (!done(after.signIn?.email)) {
    console.error(`email sign-in did not change: check that your gcloud account may edit Firebase Auth's settings on ${project}`);
    process.exit(1);
  }
  // A link returns to the app's own address, which must be one of these (the project's own
  // web.app and firebaseapp.com addresses are there from the start; add a custom domain yourself).
  console.log(`a link may return to: ${(after.authorizedDomains ?? []).join(', ') || 'no domain'}`);
  console.log(linksOff ? `to turn links on again: bun scripts/admin.ts email-link ${project}` : `to turn them off: bun scripts/admin.ts email-link ${project} off`);
}
export {};
