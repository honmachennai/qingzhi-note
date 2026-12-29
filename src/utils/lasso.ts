import type { DrawingStroke, StrokePoint } from '../types';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getStrokeSamplePoints(stroke: DrawingStroke): Array<[number, number]> {
  if (stroke.shape) {
    const { x1, y1, x2, y2 } = stroke.shape;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    return [
      [x1, y1],
      [x2, y2],
      [x1, y2],
      [x2, y1],
      [cx, cy],
      [(x1 + cx) / 2, (y1 + cy) / 2],
      [(x2 + cx) / 2, (y2 + cy) / 2],
    ];
  }
  return stroke.points.map((p) => [p[0], p[1]]);
}

export function isStrokeCapturedByLasso(
  stroke: DrawingStroke,
  polygon: Array<[number, number]>
): boolean {
  if (polygon.length < 3) return false;
  const samples = getStrokeSamplePoints(stroke);
  if (samples.length === 0) return false;
  let hits = 0;
  for (const [x, y] of samples) {
    if (pointInPolygon(x, y, polygon)) {
      hits += 1;
      if (hits >= Math.min(2, samples.length)) return true;
    }
  }
  return hits > 0 && hits / samples.length >= 0.35;
}

export function getStrokeBounds(stroke: DrawingStroke): Bounds {
  const pad = stroke.tool === 'highlighter' ? stroke.size * 1.8 : stroke.size * 0.6;
  if (stroke.shape) {
    const { x1, y1, x2, y2 } = stroke.shape;
    return {
      minX: Math.min(x1, x2) - pad,
      minY: Math.min(y1, y2) - pad,
      maxX: Math.max(x1, x2) + pad,
      maxY: Math.max(y1, y2) + pad,
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export function getStrokesBounds(strokes: DrawingStroke[]): Bounds | null {
  if (strokes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    const b = getStrokeBounds(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function translateStroke(stroke: DrawingStroke, dx: number, dy: number): DrawingStroke {
  return {
    ...stroke,
    points: stroke.points.map((p): StrokePoint => [round1(p[0] + dx), round1(p[1] + dy), p[2]]),
    ...(stroke.shape
      ? {
          shape: {
            ...stroke.shape,
            x1: round1(stroke.shape.x1 + dx),
            y1: round1(stroke.shape.y1 + dy),
            x2: round1(stroke.shape.x2 + dx),
            y2: round1(stroke.shape.y2 + dy),
          },
        }
      : {}),
  };
}

export function scaleStrokeFromOrigin(
  stroke: DrawingStroke,
  ox: number,
  oy: number,
  factor: number
): DrawingStroke {
  const clamped = Math.max(0.25, Math.min(4, factor));
  return {
    ...stroke,
    size: Math.max(1.2, Math.min(24, Math.round(stroke.size * clamped * 10) / 10)),
    points: stroke.points.map((p): StrokePoint => [
      round1(ox + (p[0] - ox) * clamped),
      round1(oy + (p[1] - oy) * clamped),
      p[2],
    ]),
    ...(stroke.shape
      ? {
          shape: {
            ...stroke.shape,
            x1: round1(ox + (stroke.shape.x1 - ox) * clamped),
            y1: round1(oy + (stroke.shape.y1 - oy) * clamped),
            x2: round1(ox + (stroke.shape.x2 - ox) * clamped),
            y2: round1(oy + (stroke.shape.y2 - oy) * clamped),
          },
        }
      : {}),
  };
}

export function duplicateSelectedStrokes(
  strokes: DrawingStroke[],
  selectedIds: Set<string>,
  offsetX = 28,
  offsetY = 28
): { nextStrokes: DrawingStroke[]; newIds: Set<string> } {
  const clones: DrawingStroke[] = [];
  const newIds = new Set<string>();
  const prefix = Date.now().toString(36);
  let idx = 0;

  for (const s of strokes) {
    if (!selectedIds.has(s.id)) continue;
    idx += 1;
    const newId = `${prefix}-cp${idx}-${Math.random().toString(36).slice(2, 5)}`;
    newIds.add(newId);
    clones.push({
      ...translateStroke(s, offsetX, offsetY),
      id: newId,
    });
  }

  return {
    nextStrokes: [...strokes, ...clones],
    newIds,
  };
}
