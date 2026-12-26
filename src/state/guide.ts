import type { Assembly } from '../connections/types';
import { groupItems, listItems, numbersByOwner, type PrintGroup } from '../export/inventory';
import type { BuiltPart } from '../geometry/build';
import { buildGuide, type GuideStep } from '../model/guide';
import { useDerived } from './derived';
import { useProject } from './project';

let steps: { assembly: Assembly; value: GuideStep[] } | null = null;
let numbers: { parts: Map<string, BuiltPart[]>; groups: PrintGroup[]; value: Map<string, number[]> } | null = null;

/** Building steps for the open project, recomputed only when the joints change. */
export function currentGuide(): GuideStep[] {
  const { assembly } = useDerived.getState();
  if (steps?.assembly !== assembly) steps = { assembly, value: buildGuide(useProject.getState().project.components, assembly) };
  return steps.value;
}

function numbering(): NonNullable<typeof numbers> {
  const { assembly, parts } = useDerived.getState();
  if (numbers?.parts !== parts) {
    const { project } = useProject.getState();
    const groups = groupItems(listItems(project, assembly, parts), project);
    numbers = { parts, groups, value: numbersByOwner(groups) };
  }
  return numbers;
}

/** Part numbers by component and connector id, the same as on the printed parts. */
export const partNumbers = (): Map<string, number[]> => numbering().value;
export const printGroups = (): PrintGroup[] => numbering().groups;
