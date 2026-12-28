import type { Volume } from '../library';
import { inkFor } from './color';

/** A volume's tab, in its colour: "Vol. 2" and its name. */
export const VolumeTab = ({ volume }: { volume: Volume }) => (
  <span className="volume-tab" style={{ '--volume': volume.colour, '--volume-ink': inkFor(volume.colour) } as React.CSSProperties}>
    <b>Vol. {volume.number}</b> {volume.name}
  </span>
);

/** A comic series' name, with the way to the box of the same stories as storybooks. */
export function SeriesSign({ name, level: Heading = 'h3', onStorybooks, children }: { name: string; level?: 'h3' | 'p'; onStorybooks?: () => void; children?: React.ReactNode }) {
  return (
    <div className="series-sign">
      <Heading className="series-name">{name}</Heading>
      {children}
      {onStorybooks && (
        <button className="ink-button to-storybooks" onClick={onStorybooks}>
          The storybooks
        </button>
      )}
    </div>
  );
}
