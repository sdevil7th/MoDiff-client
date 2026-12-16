import type { Point, Recipe, Stroke } from './types';
import { pixelColours } from './types';

export type SelectionOperation = 'add' | 'replace' | 'subtract';
export type SelectionSettings = {
  method: 'colour' | 'edge';
  sensitivity: number;
  tolerance: number;
  contiguous: boolean;
  smooth: boolean;
};
export const initialSelection: SelectionSettings = {
  method: 'edge',
  tolerance: 84,
  sensitivity: 78,
  contiguous: true,
  smooth: false,
};

export function operationFor(
  mode: SelectionOperation,
  keys: { altKey?: boolean; shiftKey?: boolean },
): SelectionOperation {
  return keys.altKey ? 'subtract' : keys.shiftKey ? 'add' : mode;
}

// A cleared inverted region would select the entire picture. Keep its identity,
// prompt and refinement settings while retiring all sources of selected pixels.
export function resetSelection(recipe: Recipe, id: string): Recipe {
  return {
    ...recipe,
    regions: recipe.regions.map((r) =>
      r.id !== id
        ? r
        : {
            ...r,
            objectBox: undefined,
            objectMarks: undefined,
            maskSource: undefined,
            maskChannel: undefined,
            invert: false,
          },
    ),
    strokes: recipe.strokes.filter((s) => s.layer !== id),
  };
}

function lastIndex(recipe: Recipe, id: string) {
  for (let i = recipe.strokes.length - 1; i >= 0; i--) {
    const stroke = recipe.strokes[i]!;
    if (stroke.layer === id && stroke.tool === 'magic-v1') return i;
  }
  return -1;
}
export function latestClick(recipe: Recipe, id: string): SelectionSettings | undefined {
  const last = recipe.strokes[lastIndex(recipe, id)];
  if (!last) return;
  const { method, tolerance, sensitivity, contiguous, smooth } = { ...initialSelection, ...last };
  return { method, tolerance, sensitivity, contiguous, smooth };
}
export function adjustClick(recipe: Recipe, id: string, settings: SelectionSettings): Recipe {
  const index = lastIndex(recipe, id);
  if (index < 0) return recipe;
  return { ...recipe, strokes: recipe.strokes.map((s, i) => (i === index ? { ...s, ...settings } : s)) };
}
export function selectPoint(
  recipe: Recipe,
  id: string,
  point: Point,
  settings: SelectionSettings,
  operation: SelectionOperation,
): Recipe {
  const next = operation === 'replace' ? resetSelection(recipe, id) : recipe;
  const click: Stroke = {
    tool: 'magic-v1',
    layer: id,
    points: [point],
    width: 1,
    opacity: 1,
    color: pixelColours.ink,
    ...settings,
    // The renderer inverts after applying strokes. Keep the buttons relative
    // to what is currently highlighted, including after Invert region.
    subtract: (operation === 'subtract') !== Boolean(next.regions.find((r) => r.id === id)?.invert),
  };
  return { ...next, strokes: [...next.strokes, click] };
}
