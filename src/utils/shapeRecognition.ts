import type { SnappedShape, StrokePoint } from '../types';

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function pointToLineDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const len = dist(x1, y1, x2, y2);
  if (len < 0.001) return dist(px, py, x1, y1);
  return Math.abs((y2 - y1) * px - (x2 - x1) * py + x2 * y1 - y2 * x1) / len;
}

function totalPathLength(points: StrokePoint[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    sum += dist(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
  }
  return sum;
}

/**
 * Snaps nearly horizontal or vertical lines cleanly within ~6 degrees.
 */
function snapAxisIfClose(x1: number, y1: number, x2: number, y2: number): [number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angle = Math.abs(Math.atan2(dy, dx));
  const deg6 = (6 * Math.PI) / 180;
  if (angle < deg6 || Math.abs(angle - Math.PI) < deg6) {
    return [x2, y1];
  }
  if (Math.abs(angle - Math.PI / 2) < deg6) {
    return [x1, y2];
  }
  return [x2, y2];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Classifies a held freehand stroke into a clean straight line, arrow, rectangle, or circle/ellipse.
 * Returns null if the stroke looks like ordinary handwriting rather than a geometric shape.
 */
export function recognizeHeldShape(points: StrokePoint[]): SnappedShape | null {
  if (points.length < 4) return null;

  const pathLen = totalPathLength(points);
  if (pathLen < 28) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const diag = Math.hypot(boxW, boxH);
  if (diag < 24) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const startEndDist = dist(first[0], first[1], last[0], last[1]);

  // 1. Check Arrow (straight shaft ending in a drawn sharp hook/barb)
  if (startEndDist > diag * 0.45 && pathLen > startEndDist * 1.07 && pathLen < startEndDist * 1.9) {
    // Find the tip point furthest from start along the stroke
    let tipIdx = points.length - 1;
    let maxDistFromStart = 0;
    for (let i = 1; i < points.length; i += 1) {
      const d = dist(first[0], first[1], points[i][0], points[i][1]);
      if (d > maxDistFromStart) {
        maxDistFromStart = d;
        tipIdx = i;
      }
    }
    const tailLen = totalPathLength(points.slice(tipIdx));
    const shaftLen = totalPathLength(points.slice(0, tipIdx + 1));
    if (
      tipIdx >= 3 &&
      tipIdx < points.length - 2 &&
      tailLen >= 12 &&
      tailLen <= maxDistFromStart * 0.52 &&
      shaftLen <= maxDistFromStart * 1.2
    ) {
      const tip = points[tipIdx];
      let maxShaftDev = 0;
      for (let i = 1; i < tipIdx; i += 1) {
        const dev = pointToLineDist(
          points[i][0],
          points[i][1],
          first[0],
          first[1],
          tip[0],
          tip[1]
        );
        if (dev > maxShaftDev) maxShaftDev = dev;
      }
      if (maxShaftDev / Math.max(maxDistFromStart, 1) < 0.1) {
        const [sx2, sy2] = snapAxisIfClose(first[0], first[1], tip[0], tip[1]);
        return {
          kind: 'arrow',
          x1: round1(first[0]),
          y1: round1(first[1]),
          x2: round1(sx2),
          y2: round1(sy2),
        };
      }
    }
  }

  // 2. Check Straight Line
  if (startEndDist >= 26 && pathLen <= startEndDist * 1.18) {
    let maxDev = 0;
    for (let i = 1; i < points.length - 1; i += 1) {
      const dev = pointToLineDist(
        points[i][0],
        points[i][1],
        first[0],
        first[1],
        last[0],
        last[1]
      );
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev / startEndDist < 0.095) {
      const [sx2, sy2] = snapAxisIfClose(first[0], first[1], last[0], last[1]);
      return {
        kind: 'line',
        x1: round1(first[0]),
        y1: round1(first[1]),
        x2: round1(sx2),
        y2: round1(sy2),
      };
    }
  }

  // 3. Closed shapes: Circle / Ellipse vs Rectangle
  const isClosed = startEndDist <= Math.max(diag * 0.36, 48);
  if (!isClosed || boxW < 20 || boxH < 20) return null;

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = boxW / 2;
  const ry = boxH / 2;
  const minDim = Math.min(boxW, boxH);

  let ellipseErrSum = 0;
  let rectErrSum = 0;
  let cornerHits = 0;
  const corners = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const cornerNear = [false, false, false, false];
  const cornerThresh = Math.max(diag * 0.16, 16);

  for (const [x, y] of points) {
    const nx = (x - cx) / Math.max(rx, 1);
    const ny = (y - cy) / Math.max(ry, 1);
    ellipseErrSum += Math.abs(Math.hypot(nx, ny) - 1);

    const edgeDist = Math.min(
      Math.abs(x - minX),
      Math.abs(x - maxX),
      Math.abs(y - minY),
      Math.abs(y - maxY)
    );
    rectErrSum += edgeDist / Math.max(minDim, 1);

    for (let c = 0; c < 4; c += 1) {
      if (!cornerNear[c] && dist(x, y, corners[c][0], corners[c][1]) <= cornerThresh) {
        cornerNear[c] = true;
        cornerHits += 1;
      }
    }
  }

  const ellipseErr = ellipseErrSum / points.length;
  const rectErr = rectErrSum / points.length;

  // Rectangle wins when points hug the 4 bounding edges & hit at least 3 corners
  if (rectErr < 0.145 && cornerHits >= 3 && rectErr < ellipseErr * 0.94) {
    let x1 = minX;
    let y1 = minY;
    let x2 = maxX;
    let y2 = maxY;
    // Snap near-squares cleanly
    if (Math.abs(boxW - boxH) / Math.max(boxW, boxH) < 0.14) {
      const side = (boxW + boxH) / 2;
      x1 = cx - side / 2;
      x2 = cx + side / 2;
      y1 = cy - side / 2;
      y2 = cy + side / 2;
    }
    return {
      kind: 'rect',
      x1: round1(x1),
      y1: round1(y1),
      x2: round1(x2),
      y2: round1(y2),
    };
  }

  // Circle / Ellipse
  if (ellipseErr < 0.24) {
    let x1 = minX;
    let y1 = minY;
    let x2 = maxX;
    let y2 = maxY;
    // Snap near-circles to a crisp circle
    if (Math.abs(boxW - boxH) / Math.max(boxW, boxH) < 0.18) {
      const diameter = (boxW + boxH) / 2;
      x1 = cx - diameter / 2;
      x2 = cx + diameter / 2;
      y1 = cy - diameter / 2;
      y2 = cy + diameter / 2;
    }
    return {
      kind: 'ellipse',
      x1: round1(x1),
      y1: round1(y1),
      x2: round1(x2),
      y2: round1(y2),
    };
  }

  return null;
}

export function getShapeName(kind: SnappedShape['kind'], locale: 'zh' | 'en' = 'zh'): string {
  if (locale === 'en') {
    switch (kind) {
      case 'line':
        return 'Line';
      case 'arrow':
        return 'Arrow';
      case 'rect':
        return 'Rectangle';
      case 'ellipse':
        return 'Circle';
    }
  }
  switch (kind) {
    case 'line':
      return '直线';
    case 'arrow':
      return '箭头';
    case 'rect':
      return '方框';
    case 'ellipse':
      return '圆形';
  }
}

export function getShapeChineseName(kind: SnappedShape['kind']): string {
  return getShapeName(kind, 'zh');
}
