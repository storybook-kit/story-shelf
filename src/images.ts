/** How an image asks for a page: a sample's comes from another origin, and only asked for this way can its pixels be read. */
export const originOf = (src: string): 'anonymous' | undefined => (src.startsWith('blob:') ? undefined : 'anonymous');

/** The size of a copy no wider than `most`, in the picture's own shape. */
export function copySize(width: number, height: number, most: number): { width: number; height: number } {
  const w = Math.min(most, width);
  return { width: w, height: Math.round((w * height) / width) };
}

/** Runs jobs in the order given, no more than `most` at once. */
export function atATime(most: number): <T>(job: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  let running = 0;
  const next = () => {
    if (running >= most) return;
    const start = waiting.shift();
    if (!start) return;
    running++;
    start();
  };
  return (job) =>
    new Promise((done, failed) => {
      waiting.push(() => {
        job()
          .then(done, failed)
          .finally(() => {
            running--;
            next();
          });
      });
      next();
    });
}
