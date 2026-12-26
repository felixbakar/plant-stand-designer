import type { ComponentOf, Project } from '../core/types';
import type { Assembly } from '../connections/types';
import { barSection } from './section';
import { solidFor } from './stuff';

export interface Bearer {
  id: string;
  along: 'x' | 'y';
  inertia: number;
  /** Stretch in the plate's space. */
  length: number;
}

/** Beams along the underside that are held up at both ends and bend with the plate. */
export function bearersOf(plate: ComponentOf<'platform'>, project: Project, assembly: Assembly): Bearer[] {
  const out: Bearer[] = [];
  for (const { connection: c } of assembly.connections) {
    if (c.kind !== 'beam-platform' || c.platform !== plate.id || c.frame[10] < 0.9) continue;
    const beam = project.components.find((x) => x.id === c.beam);
    if (beam?.type !== 'beam') continue;
    const held = assembly.connections.filter(({ connection: x }) => (x.kind === 'cross' && x.upper === beam.id) || ((x.kind === 'tee' || x.kind === 'socket') && x.bar.id === beam.id) || (x.kind === 'tee' && x.host === beam.id && x.frame[10] > 0.9) || (x.kind === 'flange' && x.mate === beam.id && x.frame[10] > 0.9)).length;
    if (held < 2) continue;
    const turn = Math.abs(Math.round((beam.rotation[2] - plate.rotation[2]) / 90)) % 2;
    out.push({ id: beam.id, along: turn === 0 ? 'x' : 'y', inertia: barSection(beam.params.width, beam.params.height, solidFor(beam, project.printer)).inertia, length: c.range[1] - c.range[0] });
  }
  return out;
}
