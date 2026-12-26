import { boxCenter, invertRigid, mergeBoxes, poseMatrix, transformBox, transformDir, type Mat4, type Vec3 } from '../core/math';
import type { FeatureSet, Project } from '../core/types';
import { definitionOf } from '../library/definitions';
import { JointBuilder, mm, type JointEnv } from './builder';
import { detectConnections } from './detect';
import { clearance, resolveJoint } from './fits';
import { buildBeamPlatform, buildCross, buildSocket, buildTee } from './joints/beams';
import { buildEdge, buildFlange } from './joints/plates';
import { buildWood } from './joints/wood';
import { buildPostPlatform, buildSplice, buildStack, buildThrough } from './joints/posts';
import type { Assembly, Connection, ConnectorPart, ResolvedConnection } from './types';

/**
 * Derives the complete assembly from the placement of the components: which
 * parts are joined, the features each part gets, connectors and fasteners.
 *
 * Joints are never stored in the project (only the user's choice of type), so
 * moving a component can not leave stale holes behind.
 */
export function buildAssembly(project: Pick<Project, 'components' | 'joints' | 'defaultJoint' | 'printer'>): Assembly {
  const components = new Map(project.components.map((c) => [c.id, c]));
  const matrices = new Map<string, Mat4>(project.components.map((c) => [c.id, poseMatrix(c.position, c.rotation)]));
  const inverses = new Map<string, Mat4>([...matrices].map(([id, m]) => [id, invertRigid(m)]));
  const features = new Map<string, FeatureSet>();
  const connections = detectConnections(project.components);

  const plates = project.components.filter((c) => c.type === 'platform');
  const reference = plates.length > 0 ? plates : project.components;
  const centre = boxCenter(
    mergeBoxes(reference.map((c) => transformBox(matrices.get(c.id)!, definitionOf(c.type).bounds(c.params as never)))),
  );
  const env: JointEnv = {
    printer: project.printer,
    components,
    inverses,
    features,
    ...makeFaceRules(connections, matrices, centre),
  };

  const resolved: ResolvedConnection[] = [];
  const connectors: ConnectorPart[] = [];
  for (const connection of connections) {
    const wish = project.joints[connection.key];
    const joint = resolveJoint(connection.kind, wish ?? project.defaultJoint);
    const c = clearance(joint.mount, project.printer);
    const b = new JointBuilder(env, connection.key, joint, c);
    const wood = buildWood(b, connection);
    if (!wood) build(b, connection, env);
    b.dim('Spel per sida', mm(c, 2));
    connectors.push(...b.connectors);
    resolved.push({
      connection,
      joint,
      wood: wood || b.hardware.some((h) => h.kind === 'woodscrew'),
      overridden: wish !== undefined,
      clearance: c,
      dimensions: b.dimensions,
      hardware: b.hardware,
      notes: b.notes,
    });
  }
  return { connections: resolved, features, connectors };
}

function build(b: JointBuilder, c: Connection, env: JointEnv): void {
  switch (c.kind) {
    case 'stack':
      return buildStack(b, c, env.components.get(c.platform)!);
    case 'post-platform':
      return buildPostPlatform(b, c, env.components.get(c.platform)!);
    case 'through':
      return buildThrough(b, c, env.components.get(c.platform)!);
    case 'splice':
      return buildSplice(b, c);
    case 'tee':
      return buildTee(b, c);
    case 'socket':
      return buildSocket(b, c);
    case 'beam-platform':
      return buildBeamPlatform(b, c);
    case 'cross':
      return buildCross(b, c);
    case 'edge':
      return buildEdge(b, c);
    case 'flange':
      return buildFlange(b, c, env.components.get(c.mate)?.type === 'platform');
  }
}

/**
 * Decides which faces fasteners may use. Cross screws and pins enter from the
 * face that points away from the middle of the stand, unless a beam or bracket
 * covers it.
 */
function makeFaceRules(connections: Connection[], matrices: Map<string, Mat4>, centre: Vec3): Pick<JointEnv, 'entryDir' | 'isFree'> {
  const occupied = new Map<string, Vec3[]>();
  const block = (id: string, dir: Vec3): void => {
    const list = occupied.get(id);
    if (list) list.push(dir);
    else occupied.set(id, [dir]);
  };
  for (const c of connections) {
    const z: Vec3 = [-c.frame[2], -c.frame[6], -c.frame[10]];
    if (c.kind === 'tee') block(c.host, z);
    if (c.kind === 'flange') block(c.mate, z);
  }
  const isFree = (barId: string, d: Vec3): boolean => !(occupied.get(barId) ?? []).some((t) => t[0] * d[0] + t[1] * d[1] + t[2] * d[2] > 0.9);
  const entryDir = (barId: string, at: Vec3): Vec3 => {
    const m = matrices.get(barId)!;
    const out: Vec3 = [at[0] - centre[0], at[1] - centre[1], 0];
    let best: Vec3 = [1, 0, 0];
    let bestScore = -Infinity;
    // Small biases make the choice stable for posts on a diagonal.
    const candidates: [Vec3, number][] = [
      [[1, 0, 0], 0.4],
      [[-1, 0, 0], 0.3],
      [[0, 1, 0], 0.1],
      [[0, -1, 0], 0.2],
    ];
    for (const [local, bias] of candidates) {
      const d = transformDir(m, local);
      let score = d[0] * out[0] + d[1] * out[1] + bias;
      if (!isFree(barId, d)) score -= 1e5;
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
    return best;
  };
  return { entryDir, isFree };
}
