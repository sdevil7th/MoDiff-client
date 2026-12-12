import type { Point } from './types';

/** Store consistently wound, evenly spaced contours so successive corrections can interpolate. */
export function sampleContour(points: Point[]): number[] | undefined {
  if (points.length < 3) return;
  const signedArea = points.reduce((v, [x, y], i) => {
    const next = points[(i + 1) % points.length]!;
    return v + x * next[1] - y * next[0];
  }, 0);
  if (Math.abs(signedArea) < 0.000001) return;
  const ring = signedArea < 0 ? [...points].reverse() : points;
  let first = 0;
  for (let i = 1; i < ring.length; i++) {
    if (ring[i]![0] + ring[i]![1] < ring[first]![0] + ring[first]![1]) first = i;
  }
  const ordered = [...ring.slice(first), ...ring.slice(0, first), ring[first]!];
  const distances = [0];
  for (let i = 1; i < ordered.length; i++) {
    const [x, y] = ordered[i]!,
      [px, py] = ordered[i - 1]!;
    distances.push(distances[i - 1]! + Math.hypot(x - px, y - py));
  }
  const coordinates: number[] = [];
  let segment = 1;
  for (let i = 0; i < 32; i++) {
    const at = (distances[distances.length - 1]! * i) / 32;
    while (segment < ordered.length - 1 && distances[segment]! <= at) segment++;
    const [x, y] = ordered[segment - 1]!,
      [nx, ny] = ordered[segment]!;
    const fraction = (at - distances[segment - 1]!) / (distances[segment]! - distances[segment - 1]! || 1);
    coordinates.push(x + (nx - x) * fraction, y + (ny - y) * fraction);
  }
  return coordinates;
}
