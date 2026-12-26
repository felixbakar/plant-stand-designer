import type { Assembly } from '../connections/types';
import { planCuts, type Cut } from '../export/cuts';
import { groupItems, listItems, numbersByOwner, type PrintGroup } from '../export/inventory';
import type { BuiltPart } from '../geometry/build';
import { buildGuide, type GuideStep } from '../model/guide';
import { useDerived } from './derived';
import { useProject } from './project';

let steps: { assembly: Assembly; parts: Map<string, BuiltPart[]>; value: GuideStep[] } | null = null;
let numbers: { parts: Map<string, BuiltPart[]>; groups: PrintGroup[]; cuts: Cut[]; value: Map<string, (number | string)[]> } | null = null;

/** Building steps for the open project, recomputed only when the joints change. */
export function currentGuide(): GuideStep[] {
  const { assembly, parts } = useDerived.getState();
  if (steps?.assembly !== assembly || steps.parts !== parts) {
    const { components } = useProject.getState().project;
    const divided = new Set(components.filter((c) => c.type !== 'spacer' && (parts.get(c.id)?.length ?? 0) > 1).map((c) => c.id));
    steps = { assembly, parts, value: buildGuide(components, assembly, divided) };
  }
  return steps.value;
}

function numbering(): NonNullable<typeof numbers> {
  const { assembly, parts } = useDerived.getState();
  if (numbers?.parts !== parts) {
    const { project } = useProject.getState();
    const groups = groupItems(listItems(project, assembly, parts), project);
    const { cuts } = planCuts(project, assembly);
    const value: Map<string, (number | string)[]> = numbersByOwner(groups);
    for (const c of cuts) for (const id of c.owners) value.set(id, [...(value.get(id) ?? []), c.mark]);
    numbers = { parts, groups, cuts, value };
  }
  return numbers;
}

/** Part numbers by component and connector id, the same as on the printed parts, and letters for wood. */
export const partNumbers = (): Map<string, (number | string)[]> => numbering().value;
/** Pieces of wood with their letters from the cut list. */
export const woodCuts = (): Cut[] => numbering().cuts;
export const printGroups = (): PrintGroup[] => numbering().groups;
