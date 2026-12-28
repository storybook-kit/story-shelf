import { STORAGE_PREFIX } from './config';

/**
 * The favourite books on this device: book ids in the order they were chosen, kept in
 * localStorage. They only arrange the shelf; which books a reader can open is still decided by
 * the rules, so a favourite that is no longer shared with them simply does not show.
 */

export const FAVOURITES_KEY = `${STORAGE_PREFIX}favourites`;
const MAX = 200;

export function loadFavourites(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** The list with `id` added at the end, or taken out if it was there; saved. */
export function toggleFavourite(ids: string[], id: string): string[] {
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-MAX);
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  } catch {
    // Storage full or refused: the choice lasts until the page is left.
  }
  return next;
}
