// Shared vocabulary. Lengths are in picture pixels; "u" is the height of the head.
export type Point = [x: number, y: number];
export type Level = 0 | 1 | 2;   // none, medium, high
export type Kind = 'interest' | 'nocut';
export type BodyKey = 'headTop' | 'eyes' | 'chin' | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR'
  | 'handL' | 'handR' | 'hips' | 'kneeL' | 'kneeR' | 'footL' | 'footR';
export type Edge = 'top' | 'bottom' | 'left' | 'right';
export type Shape = 'landscape' | 'portrait';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Crop extends Rect { squeezed: boolean; broken: number; cost: number }

// Something around the person.
export interface Extra { id: string; label: string; box?: boolean; x: number; y: number; rx: number; ry: number; interest: Level; nocut: Level }

export interface Picture {
  title: string; width: number; height: number; credit?: string;
  gaze: Point;   // where the eyes look, as [right, down] from -1 to 1; [0, 0] is into the camera
  points: Record<BodyKey, Point>;
  levels?: Partial<Record<BodyKey, Partial<Record<Kind, Level>>>>;
  off?: Partial<Record<BodyKey, boolean>>;   // not visible in the picture
  extras: Extra[];
  cached?: Zone[];
}

export interface Zone { kind: Kind; level: Level; key: string; label: string; implied?: boolean; box?: boolean; cx: number; cy: number; rx: number; ry: number }

export type Status = 'ok' | 'warn' | 'ko';   // fine, medium rule bent, rule broken
export interface Verdict { kind: string; status: Status; text: string; high?: boolean }
