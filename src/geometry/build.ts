import { boxSize, transformBox, type Box3, type Mat4, type Vec3 } from '../core/math';
import { solidBounds } from './kernel/csg';
import { simplify, toMesh, type Mesh } from './kernel/mesh';
import { validateMesh, type MeshReport } from './kernel/validate';
import { buildBrace, buildBracket, buildCableClip, buildCoupling, buildFoot, buildHook, buildLedMount } from './parts/accessories';
import { buildBeam, buildPost, buildSpacer } from './parts/bars';
import { buildPlatform } from './parts/platform';
import type { AnyRequest, PartBody, PrintNote } from './parts/types';
import { applyFeatures } from './shapes';

/** Finished printable body with everything the UI and exporters need. */
export interface BuiltPart {
  label: string;
  mesh: Mesh;
  report: MeshReport;
  /** Bounds in component space. */
  bounds: Box3;
  /** Size as it lies on the print bed. */
  printSize: Vec3;
  print: Mat4;
  note: PrintNote;
}

function bodies(req: AnyRequest): PartBody[] {
  switch (req.kind) {
    case 'platform':
      return buildPlatform(req);
    case 'post':
      return buildPost(req);
    case 'beam':
      return buildBeam(req);
    case 'spacer':
      return buildSpacer(req);
    case 'coupling':
      return buildCoupling(req);
    case 'bracket':
      return buildBracket(req);
    case 'brace':
      return buildBrace(req);
    case 'foot':
      return buildFoot(req);
    case 'cableClip':
      return buildCableClip(req);
    case 'ledMount':
      return buildLedMount(req);
    case 'hook':
      return buildHook(req);
    case 'connector':
      return [{ label: '', solid: simplify(applyFeatures([], req.features)), print: req.print, note: 'tenon-lying' }];
  }
}

/** Evaluates a request into watertight meshes. Pure and safe to run in a worker. */
export function buildParts(req: AnyRequest): BuiltPart[] {
  return bodies(req).map((b) => {
    const mesh = toMesh(b.solid);
    const bounds = solidBounds(b.solid);
    return {
      label: b.label,
      mesh,
      report: validateMesh(mesh),
      bounds,
      printSize: boxSize(transformBox(b.print, bounds)),
      print: b.print,
      note: b.note,
    };
  });
}
