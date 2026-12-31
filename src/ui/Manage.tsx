import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '../config';
import { connectDrive, driveStatus, type DriveStatus } from '../drive';
import { cleanDays, MAX_DAYS, monthDay, NOTE_MAX, type SpecialDay } from '../eggs';
import { bookIdFrom, cleanText, deleteBook, EMAIL, FIELD_MAX, listGrants, loadOwners, removeGrant, saveBook, saveGrant, saveOwners, type Book, type Grant } from '../library';
import { pickPdfFromDrive, preloadPicker } from '../picker';
import { publishPdf, readPdfInfo, type Progress } from '../publish';
import { CLOTHS } from './color';

interface Props {
  me: string;
  books: Book[];
  onClose: () => void;
  /** Loads the shelf again. */
  onChanged: () => Promise<void>;
}

const STAGES: Record<Progress['stage'], string> = {
  reading: 'Opening the PDF',
  drawing: 'Drawing pages',
  uploading: 'Putting pages in Drive',
  saving: 'Saving the new edition',
  done: 'Done',
};

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleString(undefined, { month: 'long' }));
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const two = (n: number) => String(n).padStart(2, '0');

/** A book's shelf fields as the form holds them: text, empty for none. */
interface ShelfForm {
  series: string;
  seriesOrder: string;
  kind: string;
  ages: string;
}

const shelfForm = (b: Book): ShelfForm => ({ series: b.series ?? '', seriesOrder: b.seriesOrder === undefined ? '' : String(b.seriesOrder), kind: b.kind ?? '', ages: b.ages ?? '' });

/** The book with the form's shelf fields; an empty field clears it. */
function withShelf(b: Book, f: ShelfForm): Book {
  const { series: _s, seriesShort, seriesOrder: _o, kind: _k, ages: _a, ...rest } = b;
  const order = f.seriesOrder.trim() === '' ? NaN : Number(f.seriesOrder);
  const series = cleanText(f.series, FIELD_MAX.series);
  const kind = cleanText(f.kind, FIELD_MAX.kind);
  const ages = cleanText(f.ages, FIELD_MAX.ages);
  // The short name goes with the series it was given for.
  return { ...rest, ...(series ? { series, ...(seriesShort && series === b.series ? { seriesShort } : {}) } : {}), ...(Number.isFinite(order) ? { seriesOrder: order } : {}), ...(kind ? { kind } : {}), ...(ages ? { ages } : {}) };
}

/** Where the book stands on a large shelf: its series and number in it, its kind, its ages (src/boxes.ts). */
function ShelfPlace({ form, onChange }: { form: ShelfForm; onChange: (f: ShelfForm) => void }) {
  return (
    <fieldset className="shelf-place">
      <legend>On a large shelf</legend>
      <p className="muted">With more than 12 books, the shelf keeps each series in a box set, and books without one in a box for their kind. A book of the kind Comic stands on the comics rack instead. Leave a field empty for none.</p>
      <div className="line">
        <input className="field grow" aria-label="Series" placeholder="Series, such as The Lantern Fox" maxLength={FIELD_MAX.series} value={form.series} onChange={(e) => onChange({ ...form, series: e.target.value })} />
        <input className="field number" aria-label="Number in the series" placeholder="No." type="number" step="any" inputMode="decimal" value={form.seriesOrder} onChange={(e) => onChange({ ...form, seriesOrder: e.target.value })} />
      </div>
      <div className="line">
        <input className="field grow" aria-label="Kind" placeholder="Kind, such as Bedtime verse" maxLength={FIELD_MAX.kind} value={form.kind} onChange={(e) => onChange({ ...form, kind: e.target.value })} />
        <input className="field ages" aria-label="Ages" placeholder="Ages, 4-7" maxLength={FIELD_MAX.ages} value={form.ages} onChange={(e) => onChange({ ...form, ages: e.target.value })} />
      </div>
    </fieldset>
  );
}

/** A book's special days: on each, opening the book shows its note (src/eggs.ts). */
function SpecialDays({ days, onChange }: { days: SpecialDay[]; onChange: (days: SpecialDay[]) => void }) {
  const set = (i: number, day: SpecialDay) => onChange(days.map((d, j) => (j === i ? day : d)));
  return (
    <fieldset className="special-days">
      <legend>Special days</legend>
      <p className="muted">On these days each year, opening the book shows your note by its title while it is on its cover, with a little confetti (none for readers who ask for less motion). Only the people this book is shared with see it.</p>
      {days.map((d, i) => {
        const month = Number(d.on.slice(0, 2));
        const day = Number(d.on.slice(3));
        return (
          <div className="line" key={i}>
            <select className="field" aria-label={`Day ${i + 1}: month`} value={month} onChange={(e) => set(i, { ...d, on: `${two(Number(e.target.value))}-${two(Math.min(day, DAYS_IN[Number(e.target.value) - 1]!))}` })}>
              {MONTHS.map((name, m) => (
                <option key={m} value={m + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select className="field" aria-label={`Day ${i + 1}: day of the month`} value={day} onChange={(e) => set(i, { ...d, on: `${two(month)}-${two(Number(e.target.value))}` })}>
              {Array.from({ length: DAYS_IN[month - 1]! }, (_, k) => (
                <option key={k} value={k + 1}>
                  {k + 1}
                </option>
              ))}
            </select>
            <input className="field grow" aria-label={`Day ${i + 1}: note`} placeholder="A note for the day" maxLength={NOTE_MAX} value={d.note} onChange={(e) => set(i, { ...d, note: e.target.value })} />
            <button className="link-button" aria-label={`Remove day ${i + 1}`} onClick={() => onChange(days.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        );
      })}
      {days.length < MAX_DAYS && (
        <button className="link-button" onClick={() => onChange([...days, { on: monthDay(new Date()), note: '' }])}>
          Add a day
        </button>
      )}
    </fieldset>
  );
}

function useToast(): [string | null, (s: string) => void] {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return [
    text,
    (s) => {
      setText(s);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setText(null), 3200);
    },
  ];
}

/** While Google's window and picker are open: said aloud, and a Cancel that takes the focus. */
function PickingNote({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="line">
      <span className="muted" aria-live="polite">
        Opening Google Drive...
      </span>
      <button className="link-button" onClick={onCancel} autoFocus>
        Cancel
      </button>
    </div>
  );
}

function BookRow({ book, books, onChanged, onRemove, toast, drive, me }: { book: Book; books: Book[]; onChanged: () => Promise<void>; onRemove: () => void; toast: (s: string) => void; drive: DriveStatus | null; me: string }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(book.title);
  const [cloth, setCloth] = useState(book.cloth);
  const [days, setDays] = useState<SpecialDay[]>(book.days ?? []);
  const [shelfPlace, setShelfPlace] = useState(() => shelfForm(book));
  const [status, setStatus] = useState(book.status);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [picking, setPicking] = useState(false);
  // Each Drive pick gets a number; Cancel moves it on, so a pick that answers late is ignored.
  const pickRun = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const index = books.findIndex((b) => b.id === book.id);

  const move = async (by: number) => {
    const other = books[index + by];
    if (!other) return;
    await Promise.all([saveBook({ ...book, order: other.order }), saveBook({ ...other, order: book.order === other.order ? book.order + by : book.order })]);
    await onChanged();
  };

  const publish = async (f: File) => {
    try {
      setStatus((await publishPdf(book, f, setProgress)).status);
      await onChanged();
      toast(`${book.title}: new edition is on the shelf`);
    } catch (e) {
      toast(`Publishing stopped: ${e instanceof Error ? e.message : String(e)}. Nothing on the shelf changed.`);
    } finally {
      setProgress(null);
    }
  };

  const pages = book.edition?.files.length ?? 0;
  const published = book.edition?.published;
  const when = published ? ('toDate' in published ? published.toDate() : published).toLocaleDateString() : null;

  return (
    <div className="row-card">
      <div className="line">
        <span className="swatch" style={{ background: book.cloth }} />
        <div className="grow">
          <div style={{ fontWeight: 600 }}>{book.title}</div>
          <div className="muted">{pages ? `${pages} pages, published ${when}` : 'No pages yet'}
            {book.status && `, ${book.status}`}</div>
        </div>
        <button className="link-button" onClick={() => void move(-1)} disabled={index === 0} aria-label={`Move ${book.title} left`}>
          Left
        </button>
        <button className="link-button" onClick={() => void move(1)} disabled={index === books.length - 1} aria-label={`Move ${book.title} right`}>
          Right
        </button>
        <button className="link-button" onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Edit'}
        </button>
      </div>
      {editing && (
        <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" maxLength={120} />
          <div className="chips" role="group" aria-label="Cloth colour">
            {CLOTHS.concat(CLOTHS.includes(book.cloth) ? [] : [book.cloth]).map((c) => (
              <button key={c} className="chip" aria-pressed={cloth === c} onClick={() => setCloth(c)} aria-label={`Cloth ${c}`}>
                <span className="swatch" style={{ background: c, width: 14, height: 18 }} />
              </button>
            ))}
          </div>
          <label className="line">
            Status
            <select className="field" value={status ?? ''} onChange={(e) => setStatus((e.target.value || undefined) as Book['status'])}>
              <option value="">None</option>
              <option value="draft">Draft, to approve</option>
              <option value="final">Final, approved</option>
            </select>
          </label>
          <ShelfPlace form={shelfPlace} onChange={setShelfPlace} />
          <SpecialDays days={days} onChange={setDays} />
          <div className="line">
            <button
              className="quiet-button"
              disabled={!title.trim()}
              onClick={async () => {
                // A day left without a note is left out.
                await saveBook(withShelf({ ...book, status, title: title.trim(), cloth, days: cleanDays(days) }, shelfPlace));
                // The form closes on the shelf as saved, so a book opened next is not its old copy.
                await onChanged();
                setEditing(false);
              }}
            >
              Save
            </button>
            <button
              className="link-button"
              onClick={() => {
                if (confirm(`Take "${book.title}" off the shelf for everyone? Its pages stay in Drive.`)) onRemove();
              }}
            >
              Remove from the shelf
            </button>
          </div>
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <input ref={file} type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && void publish(e.target.files[0])} />
        {picking ? (
          <PickingNote onCancel={() => {
            pickRun.current++;
            setPicking(false);
          }} />
        ) : progress ? (
          <div>
            <div className="muted">
              {STAGES[progress.stage]} {progress.total > 1 ? `(${progress.done} of ${progress.total})` : ''}
            </div>
            <div className="progress">
              <span style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <div className="line">
            <button className="quiet-button" onClick={() => file.current?.click()} disabled={!drive?.connected} title={drive?.connected ? undefined : 'Connect Drive first'}>
              {pages ? 'Replace with a new PDF' : 'Publish from a PDF'}
            </button>
            <button
              className="link-button"
              disabled={!drive?.connected}
              title={drive?.connected ? undefined : 'Connect Drive first'}
              onClick={async () => {
                const run = ++pickRun.current;
                setPicking(true);
                let f: File | null = null;
                try {
                  f = await pickPdfFromDrive(me);
                } catch (e) {
                  if (run === pickRun.current) toast(`Drive: ${e instanceof Error ? e.message : String(e)}`);
                }
                if (run !== pickRun.current) return;
                setPicking(false);
                if (f) await publish(f);
              }}
            >
              {pages ? 'Replace from Drive' : 'Publish from Drive'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PersonRow({ grant, books, onSave, onRemove }: { grant: Grant; books: Book[]; onSave: (g: Grant) => void; onRemove: () => void }) {
  return (
    <div className="row-card">
      <div className="line">
        <div className="grow">
          <div style={{ fontWeight: 600 }}>{grant.name ?? grant.email}</div>
          {grant.name && <div className="muted">{grant.email}</div>}
        </div>
        <button
          className="link-button"
          onClick={() => {
            if (confirm(`Stop sharing every book with ${grant.name ?? grant.email}?`)) onRemove();
          }}
        >
          Remove
        </button>
      </div>
      <div className="chips" role="group" aria-label={`Books for ${grant.name ?? grant.email}`}>
        {books.map((b) => {
          const on = grant.books.includes(b.id);
          return (
            <button key={b.id} className="chip" aria-pressed={on} onClick={() => onSave({ ...grant, books: on ? grant.books.filter((x) => x !== b.id) : [...grant.books, b.id] })}>
              {b.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}


/** Why connecting failed, in words; the Worker's codes for the expected cases. */
function driveError(e: unknown, drive: DriveStatus | null): string {
  const code = e instanceof Error ? e.message : String(e);
  if (code === 'drive-moving')
    return `pages are still moving from ${drive?.movingFrom ?? 'the Drive connected before'}. Finish the move first, or connect that account again`;
  return code;
}

export function Manage({ me, books, onClose, onChanged }: Props) {
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [owners, setOwners] = useState<string[]>([]);
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [driveProblem, setDriveProblem] = useState<string | null>(null);
  const [toast, showToast] = useToast();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteBooks, setInviteBooks] = useState<string[]>([]);
  const [ownerEmail, setOwnerEmail] = useState('');
  const [adding, setAdding] = useState<{ file: File; title: string; cloth: string } | null>(null);
  const [addProgress, setAddProgress] = useState<Progress | null>(null);
  const [addPicking, setAddPicking] = useState(false);
  const addPickRun = useRef(0);
  const addFile = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const [g, o] = await Promise.all([listGrants(), loadOwners()]);
    setGrants(g);
    setOwners(o);
  };

  useEffect(() => {
    void refresh();
    // Google's window must open within the tap, so its scripts load before any tap.
    preloadPicker();
    driveStatus()
      .then(setDrive)
      .catch((e: unknown) => setDriveProblem(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (g: Grant) => {
    await saveGrant(g);
    await refresh();
  };

  const invite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!EMAIL.test(email)) return showToast('That email address does not look right');
    if (owners.includes(email)) return showToast('That person is an owner and already sees every book');
    const existing = grants?.find((g) => g.email === email);
    await save({ email, name: inviteName.trim() || existing?.name, books: [...new Set([...(existing?.books ?? []), ...inviteBooks])] });
    setInviteEmail('');
    setInviteName('');
    setInviteBooks([]);
    const link = location.origin;
    await navigator.clipboard?.writeText(`I've put some family storybooks on ${APP_NAME} for you. Open ${link} and sign in as ${email}: with Google, or, without a Google account, with a sign-in link sent to that address.`).catch(() => {});
    showToast(`Shared with ${email}. An invitation message is on the clipboard.`);
  };

  const startAdd = async (file: File) => {
    const info = await readPdfInfo(file).catch(() => null);
    if (!info) return showToast('That file could not be read as a PDF');
    setAdding({ file, title: info.title, cloth: CLOTHS[books.length % CLOTHS.length]! });
  };

  const finishAdd = async () => {
    if (!adding) return;
    const id = bookIdFrom(adding.title, books.map((b) => b.id));
    const book: Book = { id, title: adding.title.trim(), cloth: adding.cloth, order: Math.max(0, ...books.map((b) => b.order)) + 1, edition: null };
    try {
      await saveBook(book);
      await publishPdf(book, adding.file, setAddProgress);
      showToast(`${book.title} is on the shelf. Only owners can see it until you share it.`);
    } catch (e) {
      showToast(`Publishing stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAdding(null);
      setAddProgress(null);
      await onChanged();
    }
  };

  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Manage the library">
        <div className="sheet-head">
          <h2>Manage the library</h2>
          <button className="quiet-button" onClick={onClose}>
            Close
          </button>
        </div>

        <h3>Drive</h3>
        <p className="hint">Pages are kept in a folder in the connected Google Drive that only that account can open. Nothing is shared from Drive; readers see pages through this app after signing in.</p>
        {drive?.connected ? (
          <>
            <p className="muted">Connected as {drive.account || 'an owner'}.</p>
            {drive.movingFrom && (
              <p className="muted">Pages published before still come from {drive.movingFrom}'s Drive until they are moved to this one (README, "Moving to another Drive").</p>
            )}
          </>
        ) : (
          <p className="muted">{driveProblem ? `Drive status could not be read (${driveProblem}).` : drive ? 'Not connected yet.' : 'Checking...'}</p>
        )}
        <button
          className="quiet-button"
          onClick={async () => {
            try {
              setDrive(await connectDrive(me));
              setDriveProblem(null);
              showToast('Drive connected');
            } catch (e) {
              showToast(`Drive was not connected: ${driveError(e, drive)}`);
            }
          }}
        >
          {drive?.connected ? 'Connect again' : 'Connect Google Drive'}
        </button>
        {drive?.connected && (
          <button
            className="quiet-button"
            onClick={async () => {
              try {
                setDrive(await connectDrive());
                setDriveProblem(null);
                showToast('Drive connected');
              } catch (e) {
                showToast(`Drive was not connected: ${driveError(e, drive)}`);
              }
            }}
          >
            Use another Google account
          </button>
        )}

        <h3>Books</h3>
        <p className="hint">Publish a book from its digital-edition PDF, from this device or from Google Drive. Spreads are cut into pages; a new PDF replaces the old pages for every reader.</p>
        {books.map((b) => (
          <BookRow
            key={b.id}
            book={b}
            books={books}
            drive={drive}
            me={me}
            toast={showToast}
            onChanged={onChanged}
            onRemove={async () => {
              await deleteBook(b.id, grants ?? [], books);
              await refresh();
              await onChanged();
            }}
          />
        ))}
        <input ref={addFile} type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && void startAdd(e.target.files[0])} />
        {adding ? (
          <div className="row-card" style={{ display: 'grid', gap: 10 }}>
            <input className="field" value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} aria-label="Title of the new book" maxLength={120} />
            <div className="chips" role="group" aria-label="Cloth colour">
              {CLOTHS.map((c) => (
                <button key={c} className="chip" aria-pressed={adding.cloth === c} onClick={() => setAdding({ ...adding, cloth: c })} aria-label={`Cloth ${c}`}>
                  <span className="swatch" style={{ background: c, width: 14, height: 18 }} />
                </button>
              ))}
            </div>
            {addProgress ? (
              <div>
                <div className="muted">
                  {STAGES[addProgress.stage]} {addProgress.total > 1 ? `(${addProgress.done} of ${addProgress.total})` : ''}
                </div>
                <div className="progress">
                  <span style={{ width: `${Math.round((addProgress.done / Math.max(1, addProgress.total)) * 100)}%` }} />
                </div>
              </div>
            ) : (
              <div className="line">
                <button className="primary-button" onClick={() => void finishAdd()} disabled={!adding.title.trim()}>
                  Put it on the shelf
                </button>
                <button className="link-button" onClick={() => setAdding(null)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        ) : addPicking ? (
          <PickingNote onCancel={() => {
            addPickRun.current++;
            setAddPicking(false);
          }} />
        ) : (
          <div className="line">
            <button className="quiet-button" onClick={() => addFile.current?.click()} disabled={!drive?.connected} title={drive?.connected ? undefined : 'Connect Drive first'}>
              Add a book
            </button>
            <button
              className="quiet-button"
              disabled={!drive?.connected}
              title={drive?.connected ? undefined : 'Connect Drive first'}
              onClick={async () => {
                const run = ++addPickRun.current;
                setAddPicking(true);
                let f: File | null = null;
                try {
                  f = await pickPdfFromDrive(me);
                } catch (e) {
                  if (run === addPickRun.current) showToast(`Drive: ${e instanceof Error ? e.message : String(e)}`);
                }
                if (run !== addPickRun.current) return;
                setAddPicking(false);
                if (f) await startAdd(f);
              }}
            >
              Add from Drive
            </button>
          </div>
        )}

        <h3>Who can read</h3>
        <p className="hint">Each person sees only the books turned on for them, after signing in as that email address: with Google, or with a sign-in link emailed to it.</p>
        {grants?.map((g) => (
          <PersonRow
            key={g.email}
            grant={g}
            books={books}
            onSave={(next) => void save(next)}
            onRemove={async () => {
              await removeGrant(g.email);
              await refresh();
            }}
          />
        ))}
        <div className="row-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ fontWeight: 600 }}>Share with someone</div>
          <input className="field" type="email" placeholder="Their email address" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} aria-label="Email address" autoComplete="off" />
          <input className="field" placeholder="Their name (optional)" value={inviteName} onChange={(e) => setInviteName(e.target.value)} aria-label="Name" maxLength={80} />
          <div className="chips" role="group" aria-label="Books to share">
            {books.map((b) => {
              const on = inviteBooks.includes(b.id);
              return (
                <button key={b.id} className="chip" aria-pressed={on} onClick={() => setInviteBooks(on ? inviteBooks.filter((x) => x !== b.id) : [...inviteBooks, b.id])}>
                  {b.title}
                </button>
              );
            })}
          </div>
          <div>
            <button className="primary-button" onClick={() => void invite()} disabled={!inviteEmail.trim() || inviteBooks.length === 0}>
              Share
            </button>
          </div>
        </div>

        <h3>Owners</h3>
        <p className="hint">Owners see every book and manage the library.</p>
        {owners.map((o) => (
          <div className="row-card line" key={o}>
            <span className="grow">{o}</span>
            {o !== me && (
              <button
                className="link-button"
                onClick={async () => {
                  if (!confirm(`Remove ${o} as an owner?`)) return;
                  await saveOwners(owners.filter((x) => x !== o));
                  await refresh();
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="line" style={{ marginTop: 8 }}>
          <input className="field grow" type="email" placeholder="Owner's email address" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} aria-label="New owner's email address" />
          <button
            className="quiet-button"
            disabled={!EMAIL.test(ownerEmail.trim())}
            onClick={async () => {
              await saveOwners([...owners, ownerEmail]);
              setOwnerEmail('');
              await refresh();
              showToast('Owner added');
            }}
          >
            Add owner
          </button>
        </div>
      </section>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
