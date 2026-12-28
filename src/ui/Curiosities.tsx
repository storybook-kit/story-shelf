import { useEffect, useState } from 'react';
import { EGG_EVENT, EGGS, foundEggs, type EggId } from '../eggs';

const MARKS: Record<EggId, string> = {
  plant: '✿',
  evening: '☾',
  hop: '❖',
  loupe: '◎',
  bookworm: '§',
  fireflies: '✦',
  bookplate: '❦',
  'special-day': '✶',
};

/**
 * The curiosities a reader has found: a note when one is found, and once there is one, a small
 * list under the shelf with the ones found and a hint for each of the rest.
 */
export function Curiosities() {
  const [found, setFound] = useState<EggId[]>(() => foundEggs());
  const [fresh, setFresh] = useState<EggId | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = (e: Event) => {
      setFound(foundEggs());
      setFresh((e as CustomEvent<EggId>).detail);
    };
    window.addEventListener(EGG_EVENT, on);
    return () => window.removeEventListener(EGG_EVENT, on);
  }, []);

  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 5000);
    return () => clearTimeout(t);
  }, [fresh]);

  const name = fresh ? EGGS.find((e) => e.id === fresh)?.name : null;
  return (
    <>
      {/* Always there, so a screen reader hears what is put in it. */}
      <div className={`egg-note${name ? ' shown' : ''}`} role="status">
        {name && (
          <>
            <span className="egg-mark" aria-hidden="true">
              {MARKS[fresh!]}
            </span>
            You found a curiosity: <strong>{name}</strong> ({found.length} of {EGGS.length})
          </>
        )}
      </div>
      {found.length > 0 && (
        <div className="curiosities">
          <button className="link-button" aria-expanded={open} aria-controls="curiosity-list" onClick={() => setOpen(!open)}>
            <span className="egg-marks" aria-hidden="true">
              {found.map((id) => MARKS[id]).join(' ')}
            </span>{' '}
            Curiosities found: {found.length} of {EGGS.length}
          </button>
          {open && (
            <ul id="curiosity-list" className="curiosity-list">
              {EGGS.map((e) =>
                found.includes(e.id) ? (
                  <li key={e.id} className="found">
                    <span className="egg-mark" aria-hidden="true">
                      {MARKS[e.id]}
                    </span>
                    {e.name}
                  </li>
                ) : (
                  <li key={e.id}>
                    <span className="egg-mark unknown" aria-hidden="true">
                      ?
                    </span>
                    <span className="visually-hidden">Not found yet. Hint: </span>
                    {e.hint}
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
