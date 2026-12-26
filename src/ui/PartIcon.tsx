import type { JSX } from 'react';
import { CATALOG } from '../library/catalog';
import sheet from '../assets/parts.webp';

const COLUMNS = 6;
const ROWS = Math.ceil(CATALOG.length / COLUMNS);

/** Picture of a library part. The sheet is rendered from the real geometry, see scripts/render-icons.mjs. */
export function PartIcon({ id }: { id: string }): JSX.Element {
  const i = Math.max(0, CATALOG.findIndex((c) => c.id === id));
  const x = COLUMNS > 1 ? ((i % COLUMNS) / (COLUMNS - 1)) * 100 : 0;
  const y = ROWS > 1 ? (Math.floor(i / COLUMNS) / (ROWS - 1)) * 100 : 0;
  return (
    <span
      className="part-icon"
      aria-hidden="true"
      style={{ backgroundImage: `url(${sheet})`, backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`, backgroundPosition: `${x}% ${y}%` }}
    />
  );
}
