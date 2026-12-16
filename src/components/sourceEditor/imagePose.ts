import type { Recipe } from './types';

export type Pose = NonNullable<Recipe['pose']>;
export type JointGroup = 'joints' | 'leftHand' | 'rightHand' | 'face';
export type Joint = [number, number, boolean];
export const handEdges = Array.from({ length: 5 }, (_, i) => {
  const first = 1 + i * 4;
  return [
    [0, first],
    [first, first + 1],
    [first + 1, first + 2],
    [first + 2, first + 3],
  ];
}).flat();

/** Place a neutral editable landmark template around the existing wrist or face. */
export function newLandmarks(pose: Pose, group: Exclude<JointGroup, 'joints'>): Joint[] {
  const [cx, cy] = pose.joints[group === 'face' ? 0 : group === 'leftHand' ? 7 : 4]!;
  const point = (x: number, y: number): Joint => [
    Math.max(0, Math.min(1, cx + x)),
    Math.max(0, Math.min(1, cy + y)),
    true,
  ];
  if (group !== 'face') {
    const direction = group === 'leftHand' ? 1 : -1;
    return [
      point(0, 0),
      ...Array.from({ length: 20 }, (_, i) => {
        const finger = Math.floor(i / 4),
          length = ((i % 4) + 1) / 4;
        return point(
          direction * ((finger - 2) * 0.024 * length),
          (0.04 + 0.03 * Math.sin((Math.PI * finger) / 4)) * length,
        );
      }),
    ];
  }
  const arc = (count: number, x: number, y: number, rx: number, ry: number, start: number, end: number) =>
    Array.from({ length: count }, (_, i) => {
      const t = start + ((end - start) * i) / Math.max(1, count - 1);
      return point(x + rx * Math.cos(t), y + ry * Math.sin(t));
    });
  return [
    ...arc(17, 0, -0.012, 0.062, 0.083, Math.PI, 0),
    ...arc(5, -0.028, -0.026, 0.021, 0.009, Math.PI, 2 * Math.PI),
    ...arc(5, 0.028, -0.026, 0.021, 0.009, Math.PI, 2 * Math.PI),
    ...Array.from({ length: 4 }, (_, i) => point(0, -0.022 + i * 0.013)),
    ...arc(5, 0, 0.012, 0.019, 0.011, Math.PI, 0),
    ...arc(6, -0.027, -0.014, 0.016, 0.007, Math.PI, Math.PI + (5 * Math.PI) / 3),
    ...arc(6, 0.027, -0.014, 0.016, 0.007, Math.PI, Math.PI + (5 * Math.PI) / 3),
    ...arc(12, 0, 0.043, 0.031, 0.012, Math.PI, Math.PI + (11 * Math.PI) / 6),
    ...arc(8, 0, 0.043, 0.018, 0.006, Math.PI, Math.PI + (7 * Math.PI) / 4),
  ];
}

export function readPose(value: unknown): Pose {
  if (!value || typeof value !== 'object' || !('schema' in value) || value.schema !== 'coco18')
    throw new Error('Choose normalized MoDiff COCO-18 joint data.');
  const data = value as Record<string, unknown>;
  const checked = (group: string, count: number): Joint[] => {
    const raw = data[group];
    if (
      !Array.isArray(raw) ||
      raw.length !== count ||
      raw.some(
        (j) =>
          !Array.isArray(j) ||
          j.length !== 3 ||
          !j.slice(0, 2).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1) ||
          typeof j[2] !== 'boolean',
      )
    )
      throw new Error(`The ${group} group needs ${count} normalized x, y and visibility values.`);
    return raw as Joint[];
  };
  const pose: Pose = { schema: 'coco18', joints: checked('joints', 18) };
  for (const name of ['leftHand', 'rightHand', 'face'] as const)
    if (name in data) pose[name] = checked(name, name === 'face' ? 68 : 21);
  return pose;
}

export const jointNames = [
  'Nose',
  'Neck',
  'Right shoulder',
  'Right elbow',
  'Right wrist',
  'Left shoulder',
  'Left elbow',
  'Left wrist',
  'Right hip',
  'Right knee',
  'Right ankle',
  'Left hip',
  'Left knee',
  'Left ankle',
  'Right eye',
  'Left eye',
  'Right ear',
  'Left ear',
];
// Named points in COCO-18 order, relative to the oriented source image.
export const initialCoordinates = [
  [0.5, 0.16],
  [0.5, 0.29],
  [0.37, 0.3],
  [0.3, 0.44],
  [0.26, 0.56],
  [0.63, 0.3],
  [0.7, 0.44],
  [0.74, 0.56],
  [0.43, 0.57],
  [0.4, 0.73],
  [0.38, 0.92],
  [0.57, 0.57],
  [0.6, 0.73],
  [0.62, 0.92],
  [0.47, 0.14],
  [0.53, 0.14],
  [0.43, 0.17],
  [0.57, 0.17],
];
export const edges = [
  [1, 2],
  [1, 5],
  [2, 3],
  [3, 4],
  [5, 6],
  [6, 7],
  [1, 8],
  [8, 9],
  [9, 10],
  [1, 11],
  [11, 12],
  [12, 13],
  [1, 0],
  [0, 14],
  [14, 16],
  [0, 15],
  [15, 17],
];
