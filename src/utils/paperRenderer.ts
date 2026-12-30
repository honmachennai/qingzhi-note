import type { DrawingStroke, LineStyle, NotebookPage, PaperStyle, ThemeMode } from '../types';
import { isHexColorDark } from './customColors';

export interface PaperPalette {
  bg: string;
  line: string;
  accentLine: string;
  dot: string;
  label: string;
  isDark: boolean;
}

export function resolvePaperPalette(paperColor: string, theme: ThemeMode): PaperPalette {
  if (paperColor) {
    if (isHexColorDark(paperColor)) {
      return {
        bg: paperColor,
        line: 'rgba(235, 235, 245, 0.14)',
        accentLine: 'rgba(96, 165, 250, 0.45)',
        dot: 'rgba(235, 235, 245, 0.26)',
        label: 'rgba(235, 235, 245, 0.56)',
        isDark: true,
      };
    }
    return {
      bg: paperColor,
      line: 'rgba(110, 100, 86, 0.17)',
      accentLine: 'rgba(180, 92, 74, 0.34)',
      dot: 'rgba(110, 100, 86, 0.28)',
      label: 'rgba(110, 100, 86, 0.56)',
      isDark: false,
    };
  }
  if (theme === 'dark') {
    return {
      bg: '#1C1C1E',
      line: 'rgba(235, 235, 245, 0.12)',
      accentLine: 'rgba(10, 132, 255, 0.42)',
      dot: 'rgba(235, 235, 245, 0.22)',
      label: 'rgba(235, 235, 245, 0.5)',
      isDark: true,
    };
  }
  if (theme === 'warm') {
    return {
      bg: '#F7EEDB',
      line: 'rgba(130, 102, 65, 0.18)',
      accentLine: 'rgba(176, 98, 62, 0.35)',
      dot: 'rgba(130, 102, 65, 0.3)',
      label: 'rgba(130, 102, 65, 0.58)',
      isDark: false,
    };
  }
  return {
    bg: '#FFFFFF',
    line: 'rgba(60, 60, 67, 0.13)',
    accentLine: 'rgba(0, 122, 255, 0.32)',
    dot: 'rgba(60, 60, 67, 0.24)',
    label: 'rgba(60, 60, 67, 0.52)',
    isDark: false,
  };
}

export function drawPaperTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  paperStyle: PaperStyle,
  paperColor: string,
  theme: ThemeMode,
  bgImage?: HTMLImageElement | null,
  locale: 'zh' | 'en' = 'zh'
) {
  const palette = resolvePaperPalette(paperColor, theme);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  if (bgImage && bgImage.naturalWidth > 0) {
    ctx.drawImage(bgImage, 0, 0, width, height);
    return;
  }

  if (paperStyle === 'blank' || paperStyle === 'custom') return;

  const step = 38;
  ctx.save();

  if (paperStyle === 'lined') {
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let y = 76; y < height - 24; y += step) {
      ctx.moveTo(32, y);
      ctx.lineTo(width - 32, y);
    }
    ctx.stroke();

    ctx.strokeStyle = palette.accentLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(92, 24);
    ctx.lineTo(92, height - 24);
    ctx.stroke();
  } else if (paperStyle === 'grid') {
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  } else if (paperStyle === 'dotted') {
    ctx.fillStyle = palette.dot;
    for (let y = step; y < height; y += step) {
      for (let x = step; x < width; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (paperStyle === 'cornell') {
    const padX = 36;
    const headerY = Math.round(Math.min(130, height * 0.11));
    const summaryY = Math.round(height - Math.min(210, height * 0.17));
    const cueX = Math.round(width * 0.29);

    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    for (let y = headerY + 40; y < summaryY - 12; y += 38) {
      ctx.moveTo(cueX + 16, y);
      ctx.lineTo(width - padX, y);
    }
    for (let y = summaryY + 46; y < height - 22; y += 36) {
      ctx.moveTo(padX + 8, y);
      ctx.lineTo(width - padX, y);
    }
    ctx.stroke();

    ctx.strokeStyle = palette.accentLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, headerY);
    ctx.lineTo(width - padX, headerY);
    ctx.moveTo(cueX, headerY);
    ctx.lineTo(cueX, summaryY);
    ctx.moveTo(padX, summaryY);
    ctx.lineTo(width - padX, summaryY);
    ctx.stroke();

    const isEn = locale === 'en';
    ctx.fillStyle = palette.label;
    ctx.font = '600 17px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(isEn ? 'Topic' : '主题', padX + 4, headerY - 22);
    ctx.fillText(isEn ? 'Date' : '日期', width - padX - 180, headerY - 22);
    ctx.font = '600 15px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(isEn ? 'Cues / Questions' : '关键词 / 疑问', padX + 4, headerY + 28);
    ctx.fillText(isEn ? 'Notes' : '课堂 / 阅读笔记', cueX + 18, headerY + 28);
    ctx.fillText(isEn ? 'Summary' : '本页总结', padX + 4, summaryY + 28);
  }

  ctx.restore();
}

function applyDashPattern(
  ctx: CanvasRenderingContext2D,
  lineStyle: LineStyle | undefined,
  baseWidth: number
) {
  if (lineStyle === 'dashed') {
    ctx.setLineDash([Math.max(baseWidth * 3.2, 9), Math.max(baseWidth * 2.2, 6)]);
  } else if (lineStyle === 'dotted') {
    ctx.setLineDash([0.5, Math.max(baseWidth * 2.4, 7)]);
  } else {
    ctx.setLineDash([]);
  }
}

function traceSmoothPolyline(ctx: CanvasRenderingContext2D, pts: DrawingStroke['points']) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const midX = (pts[i][0] + pts[i + 1][0]) / 2;
    const midY = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

function renderSnappedShape(
  ctx: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  strokeColor: string
) {
  const shape = stroke.shape;
  if (!shape) return;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isHighlighter = stroke.tool === 'highlighter';
  const isPencil = stroke.tool === 'pencil';
  const width = isHighlighter ? stroke.size * 3.4 : stroke.size * 1.05;
  ctx.lineWidth = width;
  ctx.globalAlpha = isHighlighter ? 0.3 : isPencil ? 0.76 : 1;
  applyDashPattern(ctx, stroke.lineStyle, width);

  const { x1, y1, x2, y2 } = shape;

  if (shape.kind === 'line' || shape.kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (shape.kind === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(14, Math.min(34, width * 4.2));
      const spread = Math.PI / 6;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x2 - headLen * Math.cos(angle - spread), y2 - headLen * Math.sin(angle - spread));
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + spread), y2 - headLen * Math.sin(angle + spread));
      ctx.stroke();
    }
  } else if (shape.kind === 'rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.stroke();
  } else if (shape.kind === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(Math.abs(x2 - x1) / 2, 1);
    const ry = Math.max(Math.abs(y2 - y1) / 2, 1);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  isDarkPaper: boolean
) {
  const strokeColor =
    isDarkPaper && stroke.color.toLowerCase() === '#23201b'
      ? '#F1EDE4'
      : stroke.color;

  if (stroke.shape) {
    renderSnappedShape(ctx, stroke, strokeColor);
    return;
  }

  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;

  const hasDash = stroke.lineStyle === 'dashed' || stroke.lineStyle === 'dotted';

  // Single dot tap
  if (pts.length === 1) {
    const r =
      stroke.tool === 'highlighter'
        ? (stroke.size * 3.4) / 2
        : stroke.size / 2;
    ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.3 : stroke.tool === 'pencil' ? 0.72 : 1;
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // 1. Highlighter (translucent wide marker)
  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = stroke.size * 3.4;
    applyDashPattern(ctx, stroke.lineStyle, stroke.size * 2.4);
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 2. Ballpoint pen (crisp uniform width, sharp & neat)
  if (stroke.tool === 'ballpoint') {
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = Math.max(1.4, stroke.size * 0.88);
    applyDashPattern(ctx, stroke.lineStyle, ctx.lineWidth);
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 3. Pencil (soft textured graphite with subtle layered grain)
  if (stroke.tool === 'pencil') {
    const baseW = Math.max(1.8, stroke.size * 1.08);
    applyDashPattern(ctx, stroke.lineStyle, baseW);
    // Core soft graphite pass
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = baseW;
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();

    // Subtle secondary textured grain pass
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.max(1, baseW * 0.55);
    ctx.setLineDash([2.2, 2.8]);
    ctx.translate(0.75, -0.55);
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();

    ctx.setLineDash([1.6, 3.4]);
    ctx.translate(-1.35, 1.05);
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // 4. Fountain pen (default & legacy 'pen'): dynamic pressure + velocity tapered strokes
  if (hasDash) {
    const avgP = pts.reduce((acc, p) => acc + (p[2] || 0.55), 0) / pts.length;
    ctx.lineWidth = stroke.size * (0.75 + Math.min(Math.max(avgP, 0.1), 1) * 0.55);
    applyDashPattern(ctx, stroke.lineStyle, ctx.lineWidth);
    traceSmoothPolyline(ctx, pts);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Segment-by-segment smooth pressure/velocity modulation for real fountain pen feel
  ctx.globalAlpha = 1;
  let prevX = pts[0][0];
  let prevY = pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    const curr = pts[i];
    const next = pts[i + 1];
    const endX = next ? (curr[0] + next[0]) / 2 : curr[0];
    const endY = next ? (curr[1] + next[1]) / 2 : curr[1];
    const segDist = Math.hypot(endX - prevX, endY - prevY);
    const speedFactor = 1.08 - Math.min(segDist / 38, 0.36);
    const pressure = curr[2] || 0.55;
    const pressureFactor = 0.62 + Math.min(Math.max(pressure, 0.1), 1) * 0.72;
    // Gentle taper at the very start & tail of each stroke
    const edgeTaper =
      i === 1 || i === pts.length - 1 ? 0.8 : 1;

    ctx.lineWidth = Math.max(1.2, stroke.size * pressureFactor * speedFactor * edgeTaper);
    ctx.beginPath();
    ctx.moveTo(prevX, prevY);
    ctx.quadraticCurveTo(curr[0], curr[1], endX, endY);
    ctx.stroke();
    prevX = endX;
    prevY = endY;
  }

  ctx.restore();
}

export function renderStrokesLayered(
  ctx: CanvasRenderingContext2D,
  strokes: DrawingStroke[],
  isDarkPaper: boolean,
  inProgress?: DrawingStroke | null
) {
  // Draw highlighter strokes underneath ink so highlighted text/handwriting stays razor sharp
  for (const s of strokes) {
    if (s.tool === 'highlighter') renderStroke(ctx, s, isDarkPaper);
  }
  if (inProgress && inProgress.tool === 'highlighter') {
    renderStroke(ctx, inProgress, isDarkPaper);
  }
  for (const s of strokes) {
    if (s.tool !== 'highlighter') renderStroke(ctx, s, isDarkPaper);
  }
  if (inProgress && inProgress.tool !== 'highlighter') {
    renderStroke(ctx, inProgress, isDarkPaper);
  }
}

export function renderPageToOffscreenCanvas(
  page: NotebookPage,
  theme: ThemeMode,
  bgImage: HTMLImageElement | null,
  options: { scale?: number; strokesOnly?: boolean; locale?: 'zh' | 'en' } = {}
): HTMLCanvasElement {
  const scale = options.scale ?? 1.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const palette = resolvePaperPalette(page.paperColor, theme);

  if (!options.strokesOnly) {
    drawPaperTemplate(
      ctx,
      page.width,
      page.height,
      page.paperStyle,
      page.paperColor,
      theme,
      bgImage,
      options.locale || 'zh'
    );
  }

  const darkStrokes = !options.strokesOnly && !bgImage && palette.isDark;
  renderStrokesLayered(ctx, page.strokes, darkStrokes);

  return canvas;
}

export function drawInfiniteWhiteboardBackground(
  ctx: CanvasRenderingContext2D,
  viewportW: number,
  viewportH: number,
  panX: number,
  panY: number,
  scale: number,
  paperStyle: PaperStyle,
  paperColor: string,
  theme: ThemeMode
) {
  const palette = resolvePaperPalette(paperColor, theme);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, viewportW, viewportH);

  if (paperStyle === 'blank') {
    ctx.restore();
    return;
  }

  const step = 36;
  const worldLeft = -panX / scale;
  const worldTop = -panY / scale;
  const worldRight = (viewportW - panX) / scale;
  const worldBottom = (viewportH - panY) / scale;

  const startX = Math.floor(worldLeft / step) * step;
  const startY = Math.floor(worldTop / step) * step;

  ctx.setTransform(scale, 0, 0, scale, panX, panY);

  if (paperStyle === 'grid') {
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let x = startX; x <= worldRight; x += step) {
      ctx.moveTo(x, worldTop);
      ctx.lineTo(x, worldBottom);
    }
    for (let y = startY; y <= worldBottom; y += step) {
      ctx.moveTo(worldLeft, y);
      ctx.lineTo(worldRight, y);
    }
    ctx.stroke();
  } else if (paperStyle === 'lined') {
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let y = startY; y <= worldBottom; y += step) {
      ctx.moveTo(worldLeft, y);
      ctx.lineTo(worldRight, y);
    }
    ctx.stroke();
  } else {
    // Default clean dot-grid for infinite whiteboards (dotted / cornell / custom)
    ctx.fillStyle = palette.dot;
    const radius = Math.max(1.4, 1.8 / Math.sqrt(scale));
    for (let y = startY; y <= worldBottom; y += step) {
      for (let x = startX; x <= worldRight; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

export function drawLassoOverlay(
  ctx: CanvasRenderingContext2D,
  lassoPolygon: Array<[number, number]> | null,
  selectionBounds: { minX: number; minY: number; maxX: number; maxY: number } | null,
  unitScale = 1
) {
  ctx.save();
  const inv = 1 / Math.max(unitScale, 0.2);

  if (lassoPolygon && lassoPolygon.length > 1) {
    ctx.strokeStyle = '#007AFF';
    ctx.fillStyle = 'rgba(0, 122, 255, 0.08)';
    ctx.lineWidth = 2 * inv;
    ctx.setLineDash([7 * inv, 5 * inv]);
    ctx.beginPath();
    ctx.moveTo(lassoPolygon[0][0], lassoPolygon[0][1]);
    for (let i = 1; i < lassoPolygon.length; i += 1) {
      ctx.lineTo(lassoPolygon[i][0], lassoPolygon[i][1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (selectionBounds) {
    const pad = 10 * inv;
    const x = selectionBounds.minX - pad;
    const y = selectionBounds.minY - pad;
    const w = selectionBounds.maxX - selectionBounds.minX + pad * 2;
    const h = selectionBounds.maxY - selectionBounds.minY + pad * 2;

    ctx.strokeStyle = '#007AFF';
    ctx.fillStyle = 'rgba(0, 122, 255, 0.06)';
    ctx.lineWidth = 2 * inv;
    ctx.setLineDash([6 * inv, 4 * inv]);
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();

    // Bottom-right resize handle
    ctx.setLineDash([]);
    ctx.fillStyle = '#007AFF';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5 * inv;
    ctx.beginPath();
    ctx.arc(x + w, y + h, 10 * inv, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

