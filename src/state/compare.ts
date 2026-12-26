import { buildAssembly } from '../connections/assembly';
import type { Build, Project } from '../core/types';
import { costOf, type Cost, type Prices } from '../export/cost';
import { planCuts } from '../export/cuts';
import { groupItems, listItems } from '../export/inventory';
import { allHardware } from '../export/specification';
import type { BuiltPart } from '../geometry/build';
import { assemblyRequests } from '../geometry/requests';
import { GeometryClient } from '../geometry/worker/client';
import { otherVariant } from '../model/variants';
import { useDerived, whenReady } from './derived';
import { useProject } from './project';

/** Everything the price of one version depends on, apart from the prices. */
interface Counted {
  project: Project;
  cost: (prices: Prices) => Cost;
}

function count(project: Project, parts: Map<string, BuiltPart[]>, assembly = buildAssembly(project)): Counted {
  const groups = groupItems(listItems(project, assembly, parts), project);
  const hardware = allHardware(project, assembly);
  return { project, cost: (prices) => costOf(project, groups, planCuts(project, assembly, prices.sheet), hardware, prices) };
}

/** Shapes of a version that is not on screen, made by a worker of its own. */
function evaluate(project: Project): Promise<Counted> {
  const assembly = buildAssembly(project);
  const requests = assemblyRequests(project, assembly);
  return new Promise((resolve) => {
    const collect = (): void => {
      const parts = new Map<string, BuiltPart[]>();
      for (const [id, r] of requests) {
        const hit = client.get(r.key);
        if (hit) parts.set(id, hit);
        else if (!client.error(r.key)) return;
      }
      resolve(count(project, parts, assembly));
    };
    const client = new GeometryClient(collect, 1);
    client.want(requests.values());
    collect();
  });
}

let last: { key: unknown[]; value: Promise<Counted> } | null = null;

/** Counts both the plastic and the wooden version of the open project. */
export async function countBoth(): Promise<Record<Build, Counted>> {
  await whenReady();
  const { project } = useProject.getState();
  const { assembly, parts } = useDerived.getState();
  const mine = count(project, parts, assembly);
  const key = [project.components, project.other, project.printer, project.material, project.defaultJoint];
  if (!last || last.key.some((k, i) => k !== key[i])) {
    const v = otherVariant(project);
    last = { key, value: evaluate({ ...project, build: project.build === 'wood' ? 'plastic' : 'wood', components: v.components, joints: v.joints, other: undefined }) };
  }
  const theirs = await last.value;
  return project.build === 'wood' ? { wood: mine, plastic: theirs } : { plastic: mine, wood: theirs };
}

/** The version on screen, from the shapes that are ready. */
export const countCurrent = (): Counted => {
  const { assembly, parts } = useDerived.getState();
  return count(useProject.getState().project, parts, assembly);
};
