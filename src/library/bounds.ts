import { poseMatrix, transformBox, type Box3 } from '../core/math';
import type { Component } from '../core/types';
import { definitionOf } from './definitions';

/** World-space box around a component. */
export const componentBounds = (c: Component): Box3 =>
  transformBox(poseMatrix(c.position, c.rotation), definitionOf(c.type).bounds(c.params as never));
