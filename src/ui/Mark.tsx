import type { Book } from '../library';

const NAMES: Record<NonNullable<Book['status']>, string> = { draft: 'Draft', final: 'Final' };

/** "Draft" or "Final" on a book that has one; the button around it says it in its label (`openLabel`). */
export const Mark = ({ book }: { book: Book }) =>
  book.status ? (
    <span className={`mark ${book.status}`} aria-hidden="true">
      {NAMES[book.status]}
    </span>
  ) : null;

/** What a book's button is called: its title, its place in a series, and its status. */
export const openLabel = (book: Book, more = '') => `Open ${book.title}${more}${book.status ? `, ${book.status}` : ''}`;
