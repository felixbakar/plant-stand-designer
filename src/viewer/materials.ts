import { Color, DoubleSide, LineBasicMaterial, MeshStandardMaterial, type IUniform } from 'three';
import { FINISHES } from '../appearance/themes';
import { isWood } from '../library/stock';
import type { Appearance, Component } from '../core/types';

interface Pattern {
  wood: IUniform<number>;
  layers: IUniform<number>;
}

/**
 * Adds wood grain or visible print layers to a standard material. The pattern
 * is drawn from the part's own coordinates, so no texture maps are needed.
 */
function withPattern(m: MeshStandardMaterial, pattern: Pattern): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWood = pattern.wood;
    shader.uniforms.uLayers = pattern.layers;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPart;
uniform float uWood;
uniform float uLayers;
float grainHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float grainNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grainHash(i), grainHash(i + vec2(1.0, 0.0)), f.x), mix(grainHash(i + vec2(0.0, 1.0)), grainHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (uWood > 0.5) {
  vec3 q = vPart;
  float along = q.x * 0.012 + q.z * 0.01;
  float ring = q.y * 0.16 + q.z * 0.05 + grainNoise(vec2(along * 2.0, q.y * 0.05)) * 3.0;
  float g = 0.5 + 0.5 * sin(ring * 2.4 + grainNoise(vec2(along * 9.0, ring)) * 1.6);
  float fibre = grainNoise(vec2(along * 14.0, (q.y + q.z) * 1.7));
  diffuseColor.rgb *= 0.78 + 0.22 * g + 0.1 * (fibre - 0.5);
}
if (uLayers > 0.5) {
  float w = fwidth(vPart.z);
  float line = 0.5 + 0.5 * cos(vPart.z * 6.2831853);
  diffuseColor.rgb *= 1.0 - 0.2 * line * (1.0 - smoothstep(0.25, 0.7, w));
}`,
      );
  };
}

const GRAIN: Pattern = { wood: { value: 1 }, layers: { value: 0 } };

/** Shared materials for the whole stand, updated in place when the look changes. */
export class MaterialSet {
  private readonly patterns = new Map<MeshStandardMaterial, Pattern>();
  private readonly pattern: Pattern = { wood: { value: 0 }, layers: { value: 0 } };
  readonly platform = this.make();
  readonly post = this.make();
  readonly accent = this.make();
  /** Timber and plywood, always with visible grain. */
  readonly timber = this.make(GRAIN);
  readonly sheet = this.make(GRAIN);
  readonly custom = new Map<string, MeshStandardMaterial>();
  /** Tinted twin of each material, for the selected parts. */
  private readonly selected = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  readonly edge = new LineBasicMaterial({ color: 0x16302b, transparent: true, opacity: 0.35 });
  readonly edgeSelected = new LineBasicMaterial({ color: 0x2146c7 });
  readonly edgeHover = new LineBasicMaterial({ color: 0x2146c7, transparent: true, opacity: 0.55 });
  readonly edgeBad = new LineBasicMaterial({ color: 0xc2371f });

  private make(pattern = this.pattern): MeshStandardMaterial {
    // Lines sit exactly on the edges; the offset keeps them from flickering.
    const m = new MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    withPattern(m, pattern);
    this.patterns.set(m, pattern);
    return m;
  }

  apply(a: Appearance, xray: boolean, dark: boolean): void {
    const f = FINISHES.find((x) => x.id === a.finish) ?? FINISHES[0];
    this.pattern.wood.value = a.finish === 'wood' ? 1 : 0;
    this.pattern.layers.value = a.showLayers ? 1 : 0;
    const opacity = xray ? Math.min(0.28, a.opacity) : a.opacity;
    const set = (m: MeshStandardMaterial, color: string, alpha: number, twin = true): void => {
      if (twin) {
        const t = this.tinted(m);
        set(t, color, alpha, false);
        t.emissive.set(dark ? '#4d6bff' : '#2146c7');
        t.emissiveIntensity = dark ? 0.5 : 0.35;
      }
      m.color.set(color);
      m.roughness = f.roughness;
      m.metalness = f.metalness;
      m.opacity = alpha;
      const transparent = alpha < 0.999;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.depthWrite = !transparent;
      m.side = transparent ? DoubleSide : 0;
    };
    set(this.platform, a.platformColor, opacity);
    set(this.post, a.postColor, opacity);
    set(this.accent, a.accentColor, xray ? 1 : a.opacity);
    for (const [m, color] of [[this.timber, '#d9b681'], [this.sheet, '#e4cda2']] as const) {
      set(m, color, opacity);
      for (const x of [m, this.tinted(m)]) {
        x.roughness = 0.75;
        x.metalness = 0;
      }
    }
    for (const [color, m] of this.custom) set(m, color, opacity);
    // Edges stay readable on both light and dark parts.
    const light = new Color(a.postColor).getHSL({ h: 0, s: 0, l: 0 }).l > 0.35;
    this.edge.color.set(dark ? '#dfe9e6' : light ? '#16302b' : '#0c1b18');
    this.edge.opacity = dark ? 0.28 : 0.4;
    this.edgeSelected.color.set(dark ? '#8fa8ff' : '#2146c7');
    this.edgeHover.color.set(dark ? '#8fa8ff' : '#2146c7');
  }

  tinted(m: MeshStandardMaterial): MeshStandardMaterial {
    let t = this.selected.get(m);
    if (!t) {
      t = this.make(this.patterns.get(m));
      t.color.copy(m.color);
      t.roughness = m.roughness;
      t.metalness = m.metalness;
      t.emissive.set('#2146c7');
      t.emissiveIntensity = 0.35;
      this.selected.set(m, t);
    }
    return t;
  }

  for(c: Component | null): MeshStandardMaterial {
    if (!c) return this.accent;
    if (isWood(c) && !c.color) return c.type === 'platform' ? this.sheet : this.timber;
    if (c.color) {
      let m = this.custom.get(c.color);
      if (!m) {
        m = this.make();
        m.color.set(c.color);
        m.roughness = this.post.roughness;
        m.metalness = this.post.metalness;
        this.custom.set(c.color, m);
      }
      return m;
    }
    if (c.type === 'platform') return this.platform;
    if (c.type === 'post' || c.type === 'beam' || c.type === 'spacer') return this.post;
    return this.accent;
  }
}
