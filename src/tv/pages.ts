import { PAGES_URL } from '../config';

/**
 * The TV's pages, fetched from the page Worker with a ticket and held in memory only: the few around
 * the one showing. The Worker answers `no-store`, so the browser keeps none either.
 */
const MAX = 10;

export class TvPages {
  private readonly urls = new Map<number, Promise<string>>();
  /** `onRefused`: the Worker did not take the ticket. */
  constructor(
    public ticket: string,
    private readonly onRefused: () => void,
  ) {}

  get(n: number): Promise<string> {
    const hit = this.urls.get(n);
    if (hit) {
      this.urls.delete(n);
      this.urls.set(n, hit);
      return hit;
    }
    const p = fetch(`${PAGES_URL}/tv/pages/${n}`, { headers: { Authorization: `Bearer ${this.ticket}` } }).then(async (r) => {
      if (r.status === 401) {
        this.onRefused();
        throw new Error('refused');
      }
      if (!r.ok) throw new Error(`page ${r.status}`);
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => this.urls.get(n) === p && this.urls.delete(n));
    this.urls.set(n, p);
    for (const [oldest, old] of this.urls) {
      if (this.urls.size <= MAX) break;
      this.urls.delete(oldest);
      release(old);
    }
    return p;
  }

  clear(): void {
    for (const p of this.urls.values()) release(p);
    this.urls.clear();
  }
}

const release = (p: Promise<string>) => void p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
