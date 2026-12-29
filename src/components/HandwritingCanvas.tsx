import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  PenTool,
  Pen,
  Pencil,
  Highlighter,
  Eraser,
  Lasso,
  Undo2,
  Redo2,
  Trash2,
  Download,
  Hand,
  FileUp,
  Shapes,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Copy,
  Maximize,
  Crosshair,
  Move,
  X,
} from 'lucide-react';
import {
  MAX_DRAWING_JSON_LEN,
  type BrushTool,
  type DrawingStroke,
  type LineStyle,
  type NotebookPage,
  type StrokePoint,
  type ThemeMode,
} from '../types';
import { loadAssetImage } from '../utils/assetStore';
import {
  drawInfiniteWhiteboardBackground,
  drawLassoOverlay,
  drawPaperTemplate,
  renderStrokesLayered,
  resolvePaperPalette,
} from '../utils/paperRenderer';
import { getShapeChineseName, recognizeHeldShape } from '../utils/shapeRecognition';
import {
  duplicateSelectedStrokes,
  getStrokesBounds,
  isStrokeCapturedByLasso,
  scaleStrokeFromOrigin,
  translateStroke,
  type Bounds,
} from '../utils/lasso';

interface HandwritingCanvasProps {
  page: NotebookPage;
  theme: ThemeMode;
  totalEstimatedBytes: number;
  infinite?: boolean;
  onChangeStrokes: (nextStrokes: DrawingStroke[]) => void;
  onRelinkPdf?: (file: File, pdfDocId: string) => Promise<void>;
}

type ActiveTool = 'fountain' | 'ballpoint' | 'pencil' | 'highlighter' | 'eraser' | 'lasso' | 'pan';

const BRUSH_NAME_MAP: Record<'fountain' | 'ballpoint' | 'pencil' | 'highlighter', string> = {
  fountain: '钢笔',
  ballpoint: '圆珠笔',
  pencil: '铅笔',
  highlighter: '荧光笔',
};

const INK_COLORS = [
  { label: '墨黑', value: '#23201B' },
  { label: '青松', value: '#2F6F5E' },
  { label: '钴蓝', value: '#2E5FA8' },
  { label: '琥珀', value: '#C87D32' },
  { label: '砖红', value: '#C44536' },
  { label: '绛紫', value: '#6C5FA7' },
];

const HIGHLIGHTER_COLORS = [
  { label: '暖黄荧光', value: '#FACC15' },
  { label: '薄荷荧光', value: '#4ADE80' },
  { label: '晴空荧光', value: '#38BDF8' },
  { label: '珊瑚荧光', value: '#FB7185' },
];

const STROKE_SIZES = [
  { label: '细', value: 2.6 },
  { label: '中', value: 4.8 },
  { label: '粗', value: 8.5 },
];

const LINE_STYLE_OPTIONS: { value: LineStyle; label: string }[] = [
  { value: 'solid', label: '实线' },
  { value: 'dashed', label: '虚线' },
  { value: 'dotted', label: '点线' },
];

function pointToSegmentDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

function strokeHitTest(stroke: DrawingStroke, x: number, y: number, radius: number): boolean {
  const pad = radius + stroke.size * (stroke.tool === 'highlighter' ? 1.8 : 0.85);
  const rSq = pad * pad;

  if (stroke.shape) {
    const { kind, x1, y1, x2, y2 } = stroke.shape;
    if (kind === 'line' || kind === 'arrow') {
      return pointToSegmentDistSq(x, y, x1, y1, x2, y2) <= rSq;
    }
    if (kind === 'rect') {
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2);
      const maxY = Math.max(y1, y2);
      return (
        pointToSegmentDistSq(x, y, minX, minY, maxX, minY) <= rSq ||
        pointToSegmentDistSq(x, y, maxX, minY, maxX, maxY) <= rSq ||
        pointToSegmentDistSq(x, y, maxX, maxY, minX, maxY) <= rSq ||
        pointToSegmentDistSq(x, y, minX, maxY, minX, minY) <= rSq
      );
    }
    if (kind === 'ellipse') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.max(Math.abs(x2 - x1) / 2, 1);
      const ry = Math.max(Math.abs(y2 - y1) / 2, 1);
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const radial = Math.hypot(nx, ny);
      const approxDist = Math.abs(radial - 1) * Math.min(rx, ry);
      return approxDist <= pad;
    }
  }

  const pts = stroke.points;
  if (pts.length === 1) {
    return (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2 <= rSq;
  }
  for (let i = 0; i < pts.length - 1; i += 1) {
    if (
      pointToSegmentDistSq(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= rSq
    ) {
      return true;
    }
  }
  return false;
}

function snapLineAxis(x1: number, y1: number, x2: number, y2: number): [number, number] {
  const angle = Math.abs(Math.atan2(y2 - y1, x2 - x1));
  const deg5 = (5 * Math.PI) / 180;
  if (angle < deg5 || Math.abs(angle - Math.PI) < deg5) return [x2, y1];
  if (Math.abs(angle - Math.PI / 2) < deg5) return [x1, y2];
  return [x2, y2];
}

export const HandwritingCanvas: React.FC<HandwritingCanvasProps> = ({
  page,
  theme,
  totalEstimatedBytes,
  infinite = false,
  onChangeStrokes,
  onRelinkPdf,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);

  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const isPointerDownRef = useRef(false);
  const erasedDuringDragRef = useRef(false);
  const workingStrokesRef = useRef<DrawingStroke[]>(page.strokes);
  const lastBrushToolRef = useRef<'fountain' | 'ballpoint' | 'pencil' | 'highlighter'>('fountain');

  // Lasso state refs
  const lassoPolygonRef = useRef<Array<[number, number]> | null>(null);
  const lassoActionRef = useRef<
    | null
    | { mode: 'draw-lasso' }
    | { mode: 'move'; startX: number; startY: number; snapshot: DrawingStroke[] }
    | {
        mode: 'scale';
        originX: number;
        originY: number;
        startDiag: number;
        snapshot: DrawingStroke[];
      }
  >(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedIdsRef = useRef<Set<string>>(selectedIds);

  // Infinite whiteboard camera (panX, panY in CSS pixels, scale 0.3..3.0)
  const [camera, setCamera] = useState<{ panX: number; panY: number; scale: number }>({
    panX: 0,
    panY: 0,
    scale: 1,
  });
  const cameraRef = useRef(camera);
  const panPointerRef = useRef<{ startClientX: number; startClientY: number; startPanX: number; startPanY: number } | null>(null);

  // Hold-to-snap auto shape timer & anchor
  const shapeHoldTimerRef = useRef<number | null>(null);
  const holdAnchorRef = useRef<[number, number] | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Brush & behavior state
  const [tool, setTool] = useState<ActiveTool>('fountain');
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0].value);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_COLORS[0].value);
  const [size, setSize] = useState<number>(STROKE_SIZES[1].value);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');

  const [handDragPenWrite, setHandDragPenWrite] = useState<boolean>(true);
  const [autoShape, setAutoShape] = useState<boolean>(true);
  const [eraserHighlighterOnly, setEraserHighlighterOnly] = useState<boolean>(false);
  const [eraserAutoReturn, setEraserAutoReturn] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);

  const [redoStack, setRedoStack] = useState<DrawingStroke[][]>([]);
  const [undoStack, setUndoStack] = useState<DrawingStroke[][]>([]);
  const [capacityHint, setCapacityHint] = useState<string | null>(null);
  const [floatingToast, setFloatingToast] = useState<string | null>(null);

  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [missingBg, setMissingBg] = useState<boolean>(false);

  const logicalWidth = page.width || 1000;
  const logicalHeight = page.height || 1280;

  // Refs synced for native touch/wheel/keyboard listeners
  const handDragRef = useRef(handDragPenWrite);
  const zoomRef = useRef(zoom);
  const infiniteRef = useRef(infinite);
  const undoStackRef = useRef(undoStack);
  const redoStackRef = useRef(redoStack);
  const onChangeStrokesRef = useRef(onChangeStrokes);

  useEffect(() => {
    handDragRef.current = handDragPenWrite;
  }, [handDragPenWrite]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    infiniteRef.current = infinite;
    if (!infinite && tool === 'pan') {
      setTool(lastBrushToolRef.current);
    }
  }, [infinite, tool]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  useEffect(() => {
    undoStackRef.current = undoStack;
  }, [undoStack]);

  useEffect(() => {
    redoStackRef.current = redoStack;
  }, [redoStack]);

  useEffect(() => {
    onChangeStrokesRef.current = onChangeStrokes;
  }, [onChangeStrokes]);

  useEffect(() => {
    workingStrokesRef.current = page.strokes;
  }, [page.strokes]);

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setSelectedIds(new Set());
    setCapacityHint(null);
  }, [page.id]);

  const showToast = useCallback((msg: string) => {
    setFloatingToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setFloatingToast(null);
    }, 1200);
  }, []);

  useEffect(() => {
    return () => {
      if (shapeHoldTimerRef.current !== null) window.clearTimeout(shapeHoldTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (infinite || !page.bgAssetId) {
      setBgImage(null);
      setMissingBg(false);
      return;
    }
    loadAssetImage(page.bgAssetId).then((img) => {
      if (cancelled) return;
      if (img) {
        setBgImage(img);
        setMissingBg(false);
      } else {
        setBgImage(null);
        setMissingBg(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [infinite, page.bgAssetId, page.id]);

  const computeSelectionBounds = useCallback((strokeList: DrawingStroke[], ids: Set<string>): Bounds | null => {
    if (ids.size === 0) return null;
    const selected = strokeList.filter((s) => ids.has(s.id));
    return getStrokesBounds(selected);
  }, []);

  const redraw = useCallback(
    (strokeList: DrawingStroke[], inProgress: DrawingStroke | null = null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const displayW = canvas.clientWidth || logicalWidth;
      const displayH = canvas.clientHeight || logicalHeight;
      const targetW = Math.round(displayW * dpr);
      const targetH = Math.round(displayH * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const palette = resolvePaperPalette(page.paperColor, theme);
      const selBounds = computeSelectionBounds(strokeList, selectedIdsRef.current);

      if (infinite) {
        const cam = cameraRef.current;
        const scaledPanX = cam.panX * dpr;
        const scaledPanY = cam.panY * dpr;
        const totalScale = cam.scale * dpr;

        drawInfiniteWhiteboardBackground(
          ctx,
          targetW,
          targetH,
          scaledPanX,
          scaledPanY,
          totalScale,
          page.paperStyle,
          page.paperColor,
          theme
        );

        ctx.setTransform(totalScale, 0, 0, totalScale, scaledPanX, scaledPanY);
        renderStrokesLayered(ctx, strokeList, palette.isDark, inProgress);
        drawLassoOverlay(ctx, lassoPolygonRef.current, selBounds, cam.scale);
        return;
      }

      const scaleX = targetW / logicalWidth;
      const scaleY = targetH / logicalHeight;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      drawPaperTemplate(
        ctx,
        logicalWidth,
        logicalHeight,
        page.paperStyle,
        page.paperColor,
        theme,
        bgImage
      );

      const darkPaper = !bgImage && palette.isDark;
      renderStrokesLayered(ctx, strokeList, darkPaper, inProgress);
      drawLassoOverlay(ctx, lassoPolygonRef.current, selBounds, 1);
    },
    [
      bgImage,
      computeSelectionBounds,
      infinite,
      logicalHeight,
      logicalWidth,
      page.paperColor,
      page.paperStyle,
      theme,
    ]
  );

  useEffect(() => {
    redraw(page.strokes, activeStrokeRef.current);
  }, [
    page.strokes,
    page.paperStyle,
    page.paperColor,
    theme,
    bgImage,
    logicalHeight,
    zoom,
    camera,
    infinite,
    selectedIds,
    redraw,
  ]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      redraw(workingStrokesRef.current, activeStrokeRef.current);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [redraw]);

  const handleUndo = useCallback(
    (fromGesture = false) => {
      const stack = undoStackRef.current;
      if (stack.length === 0) {
        if (fromGesture) showToast('已经退到最前面啦');
        return;
      }
      const previous = stack[stack.length - 1];
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev, workingStrokesRef.current]);
      workingStrokesRef.current = previous;
      setSelectedIds(new Set());
      onChangeStrokesRef.current(previous);
      if (fromGesture) showToast('双指轻点 · 已撤销');
    },
    [showToast]
  );

  const handleRedo = useCallback(
    (fromGesture = false) => {
      const stack = redoStackRef.current;
      if (stack.length === 0) {
        if (fromGesture) showToast('没有可恢复的笔迹啦');
        return;
      }
      const next = stack[stack.length - 1];
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev, workingStrokesRef.current]);
      workingStrokesRef.current = next;
      setSelectedIds(new Set());
      onChangeStrokesRef.current(next);
      if (fromGesture) showToast('三指轻点 · 已恢复');
    },
    [showToast]
  );

  const commitStrokes = useCallback(
    (next: DrawingStroke[], saveUndo = true) => {
      if (saveUndo) {
        setUndoStack((prev) => [...prev.slice(-29), workingStrokesRef.current]);
        setRedoStack([]);
      }
      workingStrokesRef.current = next;
      onChangeStrokesRef.current(next);
    },
    []
  );

  // Keyboard shortcuts (Undo / Redo / Delete selection / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo(false);
        else handleUndo(false);
      } else if (e.key === 'Escape' && selectedIdsRef.current.size > 0) {
        setSelectedIds(new Set());
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.size > 0) {
        e.preventDefault();
        const ids = selectedIdsRef.current;
        const remaining = workingStrokesRef.current.filter((s) => !ids.has(s.id));
        setSelectedIds(new Set());
        commitStrokes(remaining, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitStrokes, handleRedo, handleUndo]);

  // Desktop mouse wheel zoom on infinite whiteboard
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !infinite) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        setCamera((prev) => {
          const nextScale = Math.min(3, Math.max(0.3, prev.scale * factor));
          const ratio = nextScale / prev.scale;
          return {
            scale: Math.round(nextScale * 100) / 100,
            panX: cursorX - (cursorX - prev.panX) * ratio,
            panY: cursorY - (cursorY - prev.panY) * ratio,
          };
        });
      } else {
        setCamera((prev) => ({
          ...prev,
          panX: prev.panX - e.deltaX,
          panY: prev.panY - e.deltaY,
        }));
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [infinite]);

  // Native iPadOS touch gestures:
  // - Stylus prevents scroll immediately so Apple Pencil writes cleanly
  // - Page mode: 1-finger scrolls when handDragPenWrite ON, 2-finger pinch zooms
  // - Infinite whiteboard mode: 1-finger free-pans 360° when handDragPenWrite ON, 2-finger pinch zooms & pans around midpoint
  // - Both modes: 2-finger quick tap = Undo, 3-finger quick tap = Redo
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gestureStartTime = 0;
    let maxTouchCount = 0;
    let gestureMoved = false;
    let gesturePinched = false;
    let startPinchDist = 0;
    let startZoom = 1;
    let lastPanX = 0;
    let lastPanY = 0;
    let pinchMidStartX = 0;
    let pinchMidStartY = 0;
    let camStartPanX = 0;
    let camStartPanY = 0;
    let camStartScale = 1;
    const startCoords = new Map<number, { x: number; y: number }>();

    const hasStylusTouch = (touches: TouchList): boolean => {
      for (let i = 0; i < touches.length; i += 1) {
        const t = touches[i] as Touch & { touchType?: string };
        if (t.touchType === 'stylus') return true;
      }
      return false;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (hasStylusTouch(e.touches)) {
        e.preventDefault();
        return;
      }

      if (infiniteRef.current || !handDragRef.current) {
        e.preventDefault();
      }

      if (e.touches.length === 1 && maxTouchCount === 0) {
        gestureStartTime = Date.now();
        gestureMoved = false;
        gesturePinched = false;
        startCoords.clear();
      }
      if (gestureStartTime === 0) gestureStartTime = Date.now();

      maxTouchCount = Math.max(maxTouchCount, e.touches.length);
      for (let i = 0; i < e.touches.length; i += 1) {
        const t = e.touches[i];
        if (!startCoords.has(t.identifier)) {
          startCoords.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }

      if (e.touches.length === 1 && infiniteRef.current && handDragRef.current) {
        lastPanX = e.touches[0].clientX;
        lastPanY = e.touches[0].clientY;
      }

      if (e.touches.length === 2) {
        e.preventDefault();
        const a = e.touches[0];
        const b = e.touches[1];
        startPinchDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        startZoom = zoomRef.current;

        const rect = canvas.getBoundingClientRect();
        pinchMidStartX = (a.clientX + b.clientX) / 2 - rect.left;
        pinchMidStartY = (a.clientY + b.clientY) / 2 - rect.top;
        camStartPanX = cameraRef.current.panX;
        camStartPanY = cameraRef.current.panY;
        camStartScale = cameraRef.current.scale;

        if (isPointerDownRef.current && activeStrokeRef.current) {
          isPointerDownRef.current = false;
          activeStrokeRef.current = null;
          redraw(workingStrokesRef.current, null);
        }
      }

      if (e.touches.length >= 3) {
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (hasStylusTouch(e.touches)) {
        e.preventDefault();
        return;
      }

      if (infiniteRef.current || !handDragRef.current) {
        e.preventDefault();
      }

      for (let i = 0; i < e.touches.length; i += 1) {
        const t = e.touches[i];
        const start = startCoords.get(t.identifier);
        if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 14) {
          gestureMoved = true;
        }
      }

      // Single-finger 360° free pan on Infinite Whiteboard when handDragPenWrite is ON
      if (e.touches.length === 1 && infiniteRef.current && handDragRef.current) {
        const dx = e.touches[0].clientX - lastPanX;
        const dy = e.touches[0].clientY - lastPanY;
        lastPanX = e.touches[0].clientX;
        lastPanY = e.touches[0].clientY;
        setCamera((prev) => ({ ...prev, panX: prev.panX + dx, panY: prev.panY + dy }));
        return;
      }

      if (e.touches.length === 2 && startPinchDist > 20) {
        e.preventDefault();
        const a = e.touches[0];
        const b = e.touches[1];
        const curDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        const ratio = curDist / startPinchDist;

        if (infiniteRef.current) {
          const rect = canvas.getBoundingClientRect();
          const curMidX = (a.clientX + b.clientX) / 2 - rect.left;
          const curMidY = (a.clientY + b.clientY) / 2 - rect.top;
          if (Math.abs(ratio - 1) > 0.04 || Math.hypot(curMidX - pinchMidStartX, curMidY - pinchMidStartY) > 10) {
            gesturePinched = true;
            const nextScale = Math.min(3, Math.max(0.3, camStartScale * ratio));
            const scaleRatio = nextScale / camStartScale;
            setCamera({
              scale: Math.round(nextScale * 100) / 100,
              panX: curMidX - (pinchMidStartX - camStartPanX) * scaleRatio,
              panY: curMidY - (pinchMidStartY - camStartPanY) * scaleRatio,
            });
          }
        } else if (Math.abs(ratio - 1) > 0.06) {
          gesturePinched = true;
          const nextZoom = Math.min(2.5, Math.max(1, Math.round(startZoom * ratio * 20) / 20));
          setZoom(nextZoom);
        }
      } else if (e.touches.length >= 3) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      const elapsed = Date.now() - gestureStartTime;
      if (!gestureMoved && !gesturePinched && elapsed > 0 && elapsed < 340) {
        if (maxTouchCount === 2) {
          handleUndo(true);
        } else if (maxTouchCount === 3) {
          handleRedo(true);
        }
      }
      gestureStartTime = 0;
      maxTouchCount = 0;
      gestureMoved = false;
      gesturePinched = false;
      startPinchDist = 0;
      startCoords.clear();
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [handleRedo, handleUndo, redraw]);

  const selectTool = (next: ActiveTool) => {
    if (
      next === 'fountain' ||
      next === 'ballpoint' ||
      next === 'pencil' ||
      next === 'highlighter'
    ) {
      lastBrushToolRef.current = next;
    }
    if (next !== 'lasso') {
      setSelectedIds(new Set());
      lassoPolygonRef.current = null;
    }
    setTool(next);
  };

  const clearHoldTimer = () => {
    if (shapeHoldTimerRef.current !== null) {
      window.clearTimeout(shapeHoldTimerRef.current);
      shapeHoldTimerRef.current = null;
    }
  };

  const scheduleShapeHoldCheck = () => {
    clearHoldTimer();
    if (!autoShape) return;
    shapeHoldTimerRef.current = window.setTimeout(() => {
      shapeHoldTimerRef.current = null;
      const current = activeStrokeRef.current;
      if (!isPointerDownRef.current || !current || current.shape) return;
      const recognized = recognizeHeldShape(current.points);
      if (recognized) {
        current.shape = recognized;
        redraw(workingStrokesRef.current, current);
        showToast(`已规整为${getShapeChineseName(recognized.kind)}（拖动可调大小）`);
      }
    }, 460);
  };

  const getWorldPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.55;

    if (infinite) {
      const cam = cameraRef.current;
      const wx = (sx - cam.panX) / cam.scale;
      const wy = (sy - cam.panY) / cam.scale;
      return [
        Math.round(wx * 10) / 10,
        Math.round(wy * 10) / 10,
        Math.round(pressure * 100) / 100,
      ];
    }

    const x = (sx / rect.width) * logicalWidth;
    const y = (sy / rect.height) * logicalHeight;
    return [
      Math.round(x * 10) / 10,
      Math.round(y * 10) / 10,
      Math.round(pressure * 100) / 100,
    ];
  };

  const shouldEraseStroke = (s: DrawingStroke, x: number, y: number): boolean => {
    if (eraserHighlighterOnly && s.tool !== 'highlighter') return false;
    const radius = infinite ? 16 / Math.max(cameraRef.current.scale, 0.35) : 16;
    return strokeHitTest(s, x, y, radius);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (handDragPenWrite && e.pointerType === 'touch') return;
    if (e.button === 1 && infinite) {
      // Middle-mouse drag pans whiteboard
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panPointerRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: cameraRef.current.panX,
        startPanY: cameraRef.current.panY,
      };
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    // Explicit desktop pan hand tool on infinite whiteboard
    if (tool === 'pan' && infinite) {
      panPointerRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: cameraRef.current.panX,
        startPanY: cameraRef.current.panY,
      };
      return;
    }

    isPointerDownRef.current = true;
    clearHoldTimer();
    const pt = getWorldPoint(e);

    // LASSO TOOL: move selection, scale via corner handle, or draw new lasso polygon
    if (tool === 'lasso') {
      const selBounds = computeSelectionBounds(workingStrokesRef.current, selectedIdsRef.current);
      const unitScale = infinite ? cameraRef.current.scale : 1;
      const pad = 10 / Math.max(unitScale, 0.25);

      if (selBounds) {
        const handleX = selBounds.maxX + pad;
        const handleY = selBounds.maxY + pad;
        const handleHitR = 22 / Math.max(unitScale, 0.25);

        if (Math.hypot(pt[0] - handleX, pt[1] - handleY) <= handleHitR) {
          const originX = selBounds.minX;
          const originY = selBounds.minY;
          const startDiag = Math.max(20, Math.hypot(pt[0] - originX, pt[1] - originY));
          lassoActionRef.current = {
            mode: 'scale',
            originX,
            originY,
            startDiag,
            snapshot: workingStrokesRef.current,
          };
          return;
        }

        if (
          pt[0] >= selBounds.minX - pad &&
          pt[0] <= selBounds.maxX + pad &&
          pt[1] >= selBounds.minY - pad &&
          pt[1] <= selBounds.maxY + pad
        ) {
          lassoActionRef.current = {
            mode: 'move',
            startX: pt[0],
            startY: pt[1],
            snapshot: workingStrokesRef.current,
          };
          return;
        }
      }

      // Start drawing a brand-new lasso loop
      setSelectedIds(new Set());
      selectedIdsRef.current = new Set();
      lassoPolygonRef.current = [[pt[0], pt[1]]];
      lassoActionRef.current = { mode: 'draw-lasso' };
      redraw(workingStrokesRef.current, null);
      return;
    }

    if (tool === 'eraser') {
      erasedDuringDragRef.current = false;
      const remaining = workingStrokesRef.current.filter(
        (s) => !shouldEraseStroke(s, pt[0], pt[1])
      );
      if (remaining.length !== workingStrokesRef.current.length) {
        erasedDuringDragRef.current = true;
        setUndoStack((prev) => [...prev.slice(-29), workingStrokesRef.current]);
        setRedoStack([]);
        workingStrokesRef.current = remaining;
        redraw(remaining, null);
      }
      return;
    }

    const activeColor = tool === 'highlighter' ? highlighterColor : inkColor;
    const newStroke: DrawingStroke = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      tool: tool as BrushTool,
      color: activeColor,
      size,
      ...(lineStyle !== 'solid' ? { lineStyle } : {}),
      points: [pt],
    };
    activeStrokeRef.current = newStroke;
    holdAnchorRef.current = [pt[0], pt[1]];
    redraw(workingStrokesRef.current, newStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panPointerRef.current) {
      e.preventDefault();
      const dx = e.clientX - panPointerRef.current.startClientX;
      const dy = e.clientY - panPointerRef.current.startClientY;
      setCamera((prev) => ({
        ...prev,
        panX: panPointerRef.current!.startPanX + dx,
        panY: panPointerRef.current!.startPanY + dy,
      }));
      return;
    }

    if (!isPointerDownRef.current) return;
    if (handDragPenWrite && e.pointerType === 'touch') return;
    e.preventDefault();

    const pt = getWorldPoint(e);

    if (tool === 'lasso' && lassoActionRef.current) {
      const action = lassoActionRef.current;
      if (action.mode === 'draw-lasso') {
        const poly = lassoPolygonRef.current || [];
        const prev = poly[poly.length - 1];
        if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 4) {
          poly.push([pt[0], pt[1]]);
          lassoPolygonRef.current = poly;
          redraw(workingStrokesRef.current, null);
        }
      } else if (action.mode === 'move') {
        const dx = pt[0] - action.startX;
        const dy = pt[1] - action.startY;
        const ids = selectedIdsRef.current;
        const moved = action.snapshot.map((s) => (ids.has(s.id) ? translateStroke(s, dx, dy) : s));
        workingStrokesRef.current = moved;
        redraw(moved, null);
      } else if (action.mode === 'scale') {
        const curDiag = Math.max(12, Math.hypot(pt[0] - action.originX, pt[1] - action.originY));
        const factor = curDiag / action.startDiag;
        const ids = selectedIdsRef.current;
        const scaled = action.snapshot.map((s) =>
          ids.has(s.id) ? scaleStrokeFromOrigin(s, action.originX, action.originY, factor) : s
        );
        workingStrokesRef.current = scaled;
        redraw(scaled, null);
      }
      return;
    }

    if (tool === 'eraser') {
      const remaining = workingStrokesRef.current.filter(
        (s) => !shouldEraseStroke(s, pt[0], pt[1])
      );
      if (remaining.length !== workingStrokesRef.current.length) {
        if (!erasedDuringDragRef.current) {
          setUndoStack((prev) => [...prev.slice(-29), workingStrokesRef.current]);
          setRedoStack([]);
          erasedDuringDragRef.current = true;
        }
        workingStrokesRef.current = remaining;
        redraw(remaining, null);
      }
      return;
    }

    const current = activeStrokeRef.current;
    if (!current) return;

    if (current.shape) {
      if (current.shape.kind === 'line' || current.shape.kind === 'arrow') {
        const [sx2, sy2] = snapLineAxis(current.shape.x1, current.shape.y1, pt[0], pt[1]);
        current.shape = {
          ...current.shape,
          x2: Math.round(sx2 * 10) / 10,
          y2: Math.round(sy2 * 10) / 10,
        };
      } else {
        current.shape = { ...current.shape, x2: pt[0], y2: pt[1] };
      }
      redraw(workingStrokesRef.current, current);
      return;
    }

    const prev = current.points[current.points.length - 1];
    const distSq = (pt[0] - prev[0]) ** 2 + (pt[1] - prev[1]) ** 2;
    if (distSq < 4.5) return;

    current.points.push(pt);
    redraw(workingStrokesRef.current, current);

    const anchor = holdAnchorRef.current;
    if (!anchor || Math.hypot(pt[0] - anchor[0], pt[1] - anchor[1]) > 7) {
      holdAnchorRef.current = [pt[0], pt[1]];
      if (current.points.length >= 4) {
        scheduleShapeHoldCheck();
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    clearHoldTimer();
    holdAnchorRef.current = null;

    if (panPointerRef.current) {
      panPointerRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (tool === 'lasso' && lassoActionRef.current) {
      const action = lassoActionRef.current;
      lassoActionRef.current = null;

      if (action.mode === 'draw-lasso') {
        const poly = lassoPolygonRef.current || [];
        lassoPolygonRef.current = null;
        const captured = new Set<string>();
        if (poly.length >= 3) {
          for (const s of workingStrokesRef.current) {
            if (isStrokeCapturedByLasso(s, poly)) {
              captured.add(s.id);
            }
          }
        }
        setSelectedIds(captured);
        selectedIdsRef.current = captured;
        if (captured.size > 0) {
          showToast(`已圈选 ${captured.size} 笔（可拖动挪位、拉右下角缩放或改色）`);
        }
        redraw(workingStrokesRef.current, null);
      } else if (action.mode === 'move' || action.mode === 'scale') {
        setUndoStack((prev) => [...prev.slice(-29), action.snapshot]);
        setRedoStack([]);
        onChangeStrokes(workingStrokesRef.current);
      }
      return;
    }

    if (tool === 'eraser') {
      const didErase = erasedDuringDragRef.current;
      erasedDuringDragRef.current = false;
      if (didErase) {
        onChangeStrokes(workingStrokesRef.current);
        if (eraserAutoReturn) {
          const prevBrush = lastBrushToolRef.current;
          setTool(prevBrush);
          showToast(`擦完啦 · 已自动切回${BRUSH_NAME_MAP[prevBrush]}`);
        }
      }
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!finished) return;

    if (finished.shape) {
      finished.points = [
        [finished.shape.x1, finished.shape.y1, 0.55],
        [finished.shape.x2, finished.shape.y2, 0.55],
      ];
    }

    const addedBytes = JSON.stringify(finished).length;
    if (totalEstimatedBytes + addedBytes > MAX_DRAWING_JSON_LEN - 2500) {
      setCapacityHint('这本笔记的手写笔迹快存满啦，建议新建一本笔记继续写。');
      redraw(workingStrokesRef.current, null);
      return;
    }
    setCapacityHint(null);
    commitStrokes([...workingStrokesRef.current, finished], true);
  };

  // Lasso selection quick actions
  const handleRecolorSelected = (newColor: string) => {
    if (selectedIds.size === 0) return;
    const next = workingStrokesRef.current.map((s) =>
      selectedIds.has(s.id) ? { ...s, color: newColor } : s
    );
    commitStrokes(next, true);
    showToast('已修改选中笔迹颜色');
  };

  const handleDuplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const { nextStrokes, newIds } = duplicateSelectedStrokes(
      workingStrokesRef.current,
      selectedIds,
      32,
      32
    );
    if (JSON.stringify(nextStrokes).length > MAX_DRAWING_JSON_LEN - 2500) {
      setCapacityHint('这本笔记的手写容量快满啦，没法再复制更多笔迹了。');
      return;
    }
    setSelectedIds(newIds);
    selectedIdsRef.current = newIds;
    commitStrokes(nextStrokes, true);
    showToast('已复制一份，拖着就能摆去别处');
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    const remaining = workingStrokesRef.current.filter((s) => !selectedIds.has(s.id));
    setSelectedIds(new Set());
    selectedIdsRef.current = new Set();
    commitStrokes(remaining, true);
    showToast('已删除选中的笔迹');
  };

  // Infinite Whiteboard navigation actions
  const handleFitWhiteboard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = getStrokesBounds(workingStrokesRef.current);
    if (!bounds) {
      setCamera({ panX: 0, panY: 0, scale: 1 });
      showToast('已回到白板中心');
      return;
    }
    const vw = canvas.clientWidth || 900;
    const vh = canvas.clientHeight || 620;
    const pad = 64;
    const bw = Math.max(bounds.maxX - bounds.minX, 120);
    const bh = Math.max(bounds.maxY - bounds.minY, 120);
    const fitScale = Math.min(2, Math.max(0.35, Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh)));
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    setCamera({
      scale: Math.round(fitScale * 100) / 100,
      panX: vw / 2 - cx * fitScale,
      panY: vh / 2 - cy * fitScale,
    });
    showToast('已居中显示全部白板内容');
  };

  const handleResetCamera = () => {
    if (infinite) {
      setCamera({ panX: 0, panY: 0, scale: 1 });
    } else {
      setZoom(1);
    }
  };

  const handleAdjustZoom = (delta: number) => {
    if (infinite) {
      const canvas = canvasRef.current;
      const vw = canvas?.clientWidth || 900;
      const vh = canvas?.clientHeight || 620;
      setCamera((prev) => {
        const nextScale = Math.min(3, Math.max(0.3, Math.round((prev.scale + delta) * 100) / 100));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          panX: vw / 2 - (vw / 2 - prev.panX) * ratio,
          panY: vh / 2 - (vh / 2 - prev.panY) * ratio,
        };
      });
    } else {
      setZoom((z) => Math.min(2.5, Math.max(1, Math.round((z + delta) * 100) / 100)));
    }
  };

  const handleClear = () => {
    if (workingStrokesRef.current.length === 0) return;
    setSelectedIds(new Set());
    setCapacityHint(null);
    commitStrokes([], true);
  };

  const handleExportImage = () => {
    if (infinite) {
      const bounds = getStrokesBounds(workingStrokesRef.current);
      if (!bounds) {
        showToast('白板还是空的，画几笔再导出吧');
        return;
      }
      const pad = 60;
      const exportW = Math.min(3200, Math.max(600, Math.ceil(bounds.maxX - bounds.minX + pad * 2)));
      const exportH = Math.min(3200, Math.max(450, Math.ceil(bounds.maxY - bounds.minY + pad * 2)));
      const off = document.createElement('canvas');
      off.width = exportW;
      off.height = exportH;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      const panX = pad - bounds.minX;
      const panY = pad - bounds.minY;
      drawInfiniteWhiteboardBackground(
        ctx,
        exportW,
        exportH,
        panX,
        panY,
        1,
        page.paperStyle,
        page.paperColor,
        theme
      );
      const palette = resolvePaperPalette(page.paperColor, theme);
      ctx.setTransform(1, 0, 0, 1, panX, panY);
      renderStrokesLayered(ctx, workingStrokesRef.current, palette.isDark, null);

      const link = document.createElement('a');
      link.download = `轻纸本-白板全图-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = off.toDataURL('image/png');
      link.click();
      showToast('已导出整张白板高清图');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `轻纸本-手写页-${new Date().toISOString().slice(0, 10)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const activePalette = tool === 'highlighter' ? HIGHLIGHTER_COLORS : INK_COLORS;
  const currentSelectedColor = tool === 'highlighter' ? highlighterColor : inkColor;
  const displayZoomPct = Math.round((infinite ? camera.scale : zoom) * 100);

  return (
    <section className={`canvas-section ${infinite ? 'is-infinite-board' : ''}`} aria-label={infinite ? '无限大白板' : '手写批注区'}>
      <div className="pen-toolbar-stack">
        <div className="pen-toolbar">
          <div className="pen-group" role="group" aria-label="笔刷与工具选择">
            <button
              type="button"
              className={`tool-btn ${tool === 'fountain' ? 'active' : ''}`}
              onClick={() => selectTool('fountain')}
              title="钢笔：带笔锋粗细变化"
            >
              <PenTool size={17} />
              <span>钢笔</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'ballpoint' ? 'active' : ''}`}
              onClick={() => selectTool('ballpoint')}
              title="圆珠笔：粗细均匀利落"
            >
              <Pen size={17} />
              <span>圆珠笔</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'pencil' ? 'active' : ''}`}
              onClick={() => selectTool('pencil')}
              title="铅笔：柔和纸张铅芯质感"
            >
              <Pencil size={17} />
              <span>铅笔</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'highlighter' ? 'active' : ''}`}
              onClick={() => selectTool('highlighter')}
              title="荧光笔：半透明不盖黑字"
            >
              <Highlighter size={17} />
              <span>荧光笔</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'eraser' ? 'active' : ''}`}
              onClick={() => selectTool('eraser')}
              title="橡皮擦"
            >
              <Eraser size={17} />
              <span>橡皮</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'lasso' ? 'active' : ''}`}
              onClick={() => selectTool('lasso')}
              title="用笔圈起来整体挪动、缩放或换颜色"
            >
              <Lasso size={17} />
              <span>圈选</span>
            </button>
            {infinite && (
              <button
                type="button"
                className={`tool-btn ${tool === 'pan' ? 'active' : ''}`}
                onClick={() => selectTool('pan')}
                title="鼠标按住拖动画布（平板上直接用一根手指拖就行）"
              >
                <Move size={17} />
                <span>拖画布</span>
              </button>
            )}
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label="颜色选择">
            {activePalette.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`color-dot ${
                  currentSelectedColor === c.value &&
                  tool !== 'eraser' &&
                  tool !== 'lasso' &&
                  tool !== 'pan'
                    ? 'active'
                    : ''
                }`}
                style={{ backgroundColor: c.value }}
                title={c.label}
                aria-label={c.label}
                onClick={() => {
                  if (tool === 'highlighter') {
                    setHighlighterColor(c.value);
                  } else {
                    setInkColor(c.value);
                    if (tool === 'eraser' || tool === 'lasso' || tool === 'pan') {
                      selectTool(lastBrushToolRef.current);
                    }
                  }
                }}
              />
            ))}
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label="粗细选择">
            {STROKE_SIZES.map((s) => (
              <button
                key={s.label}
                type="button"
                className={`size-btn ${size === s.value ? 'active' : ''}`}
                onClick={() => setSize(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Secondary controls: line style, hand-drag/pen-write, auto-shape, zoom/whiteboard nav, undo/redo */}
        <div className="pen-subbar">
          <div className="pen-group" role="group" aria-label="线条样式">
            {LINE_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`mini-pill-btn ${lineStyle === opt.value ? 'active' : ''}`}
                onClick={() => setLineStyle(opt.value)}
              >
                <span className={`line-preview line-${opt.value}`} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="pen-divider" />

          <div className="pen-group">
            <button
              type="button"
              className={`mini-pill-btn ${handDragPenWrite ? 'active' : ''}`}
              onClick={() => {
                const next = !handDragPenWrite;
                setHandDragPenWrite(next);
                showToast(
                  next
                    ? infinite
                      ? '已开启“手拖·笔写”：单指任意拖白板、双指缩放，笔直接画'
                      : '已开启“手拖·笔写”：手指滑屏缩放，笔直接写'
                    : '已切为“手指也能写”：手指和笔都能直接画'
                );
              }}
              title="开启后，手指滑动/双指缩放画布，只有手写笔（或鼠标）写字"
            >
              <Hand size={14} />
              <span>{handDragPenWrite ? '手拖·笔写' : '手指也能写'}</span>
            </button>

            <button
              type="button"
              className={`mini-pill-btn ${autoShape ? 'active' : ''}`}
              onClick={() => setAutoShape((v) => !v)}
              title="画直线、圆、方框或箭头时，收笔停顿半秒自动变规整"
            >
              <Shapes size={14} />
              <span>{autoShape ? '停顿变规整' : '纯自由画'}</span>
            </button>
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label="缩放与白板定位">
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleAdjustZoom(-0.2)}
              disabled={infinite ? camera.scale <= 0.3 : zoom <= 1}
              title="缩小"
              aria-label="缩小"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="zoom-label-btn"
              onClick={handleResetCamera}
              title="点一下恢复 100% 并回原点"
            >
              {displayZoomPct}%
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleAdjustZoom(0.2)}
              disabled={infinite ? camera.scale >= 3 : zoom >= 2.5}
              title="放大"
              aria-label="放大"
            >
              <ZoomIn size={15} />
            </button>

            {infinite && (
              <>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={handleFitWhiteboard}
                  title="一键把白板上所有画过的内容居中显示"
                >
                  <Maximize size={13} />
                  <span>适配全图</span>
                </button>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={handleResetCamera}
                  title="回到白板中心原点"
                >
                  <Crosshair size={13} />
                  <span>回中心</span>
                </button>
              </>
            )}
          </div>

          <div className="pen-divider" />

          <div className="pen-group">
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleUndo(false)}
              disabled={undoStack.length === 0}
              title="撤销上一笔（平板也支持双指轻点）"
              aria-label="撤销"
            >
              <Undo2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleRedo(false)}
              disabled={redoStack.length === 0}
              title="恢复上一笔（平板也支持三指轻点）"
              aria-label="重做"
            >
              <Redo2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={handleClear}
              disabled={page.strokes.length === 0}
              title="清空画布"
              aria-label="清空画布"
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={handleExportImage}
              title={infinite ? '把整张白板内容存成高清图片' : '把这一页存成图片'}
              aria-label="存为图片"
            >
              <Download size={16} />
            </button>
          </div>
        </div>

        {/* Contextual Smart Eraser Bar */}
        {tool === 'eraser' && (
          <div className="eraser-options-bar" role="region" aria-label="橡皮擦设置">
            <span className="eraser-label">橡皮擦模式：</span>
            <button
              type="button"
              className={`mini-pill-btn ${!eraserHighlighterOnly ? 'active' : ''}`}
              onClick={() => setEraserHighlighterOnly(false)}
            >
              擦全部笔迹
            </button>
            <button
              type="button"
              className={`mini-pill-btn ${eraserHighlighterOnly ? 'active' : ''}`}
              onClick={() => setEraserHighlighterOnly(true)}
            >
              只擦荧光笔（保留黑字）
            </button>
            <span className="pen-divider" />
            <button
              type="button"
              className={`mini-pill-btn ${eraserAutoReturn ? 'active' : ''}`}
              onClick={() => setEraserAutoReturn((v) => !v)}
            >
              <RotateCcw size={13} />
              <span>
                {eraserAutoReturn
                  ? `擦完自动切回${BRUSH_NAME_MAP[lastBrushToolRef.current]}`
                  : '保持橡皮不自动切回'}
              </span>
            </button>
          </div>
        )}

        {/* Contextual Lasso Selection Action Bar */}
        {tool === 'lasso' && (
          <div className="lasso-options-bar" role="region" aria-label="圈选操作栏">
            {selectedIds.size === 0 ? (
              <span className="lasso-hint">
                用笔把想挪动的字或图形画一圈围起来，就能一起拖动挪位、拉右下角蓝点缩放、改颜色或复制。
              </span>
            ) : (
              <>
                <span className="eraser-label">已选中 {selectedIds.size} 笔：</span>
                <div className="pen-group">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className="color-dot small-dot"
                      style={{ backgroundColor: c.value }}
                      title={`改成${c.label}`}
                      aria-label={`改成${c.label}`}
                      onClick={() => handleRecolorSelected(c.value)}
                    />
                  ))}
                </div>
                <span className="pen-divider" />
                <button type="button" className="mini-pill-btn" onClick={handleDuplicateSelected}>
                  <Copy size={13} />
                  <span>复制一份</span>
                </button>
                <button
                  type="button"
                  className="mini-pill-btn danger-outline"
                  onClick={handleDeleteSelected}
                >
                  <Trash2 size={13} />
                  <span>删掉选中</span>
                </button>
                <button
                  type="button"
                  className="icon-tiny-btn"
                  onClick={() => setSelectedIds(new Set())}
                  title="取消选中"
                  aria-label="取消选中"
                >
                  <X size={15} />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {capacityHint && <div className="inline-hint">{capacityHint}</div>}

      {!infinite && missingBg && (
        <div className="relink-banner">
          <span>
            这一页的讲义底图保存在你之前那台设备上（批注笔迹都已完好同步）。
            {page.pdfDocId
              ? '重新选一下原讲义文件，底图就能立刻对齐回来。'
              : '通过 iCloud 完整备份恢复即可带回底图。'}
          </span>
          {page.pdfDocId && onRelinkPdf && (
            <>
              <input
                ref={relinkInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden-file-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && page.pdfDocId) {
                    void onRelinkPdf(file, page.pdfDocId);
                  }
                }}
              />
              <button
                type="button"
                className="solid-small-btn"
                onClick={() => relinkInputRef.current?.click()}
              >
                <FileUp size={14} />
                <span>重新关联原讲义</span>
              </button>
            </>
          )}
        </div>
      )}

      <div className="canvas-viewport-wrap">
        {floatingToast && (
          <div className="canvas-floating-toast" role="status">
            {floatingToast}
          </div>
        )}

        {infinite ? (
          <div ref={frameRef} className="infinite-board-frame">
            <canvas
              ref={canvasRef}
              className={`handwriting-canvas ${tool === 'pan' ? 'cursor-grab' : ''}`}
              style={{ touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointer}
              onPointerCancel={finishPointer}
            />
            {page.strokes.length === 0 && (
              <div className="canvas-placeholder" aria-hidden="true">
                无限大白板 · 手写笔随处画脑图、方框和箭头 · 单指自由拖画布 · 双指缩放
              </div>
            )}
          </div>
        ) : (
          <div className="canvas-zoom-viewport">
            <div
              ref={frameRef}
              className="canvas-frame"
              style={{
                width: `${Math.round(zoom * 100)}%`,
                aspectRatio: `${logicalWidth} / ${logicalHeight}`,
              }}
            >
              <canvas
                ref={canvasRef}
                className="handwriting-canvas"
                style={{ touchAction: handDragPenWrite ? 'pan-x pan-y' : 'none' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishPointer}
                onPointerCancel={finishPointer}
              />
              {page.strokes.length === 0 && !bgImage && (
                <div className="canvas-placeholder" aria-hidden="true">
                  {handDragPenWrite
                    ? '手写笔直接写字（画线/圆停顿半秒自动变规整）· 手指拖动纸张 · 双指轻点撤销'
                    : '用手指或手写笔写字（画线/圆停顿半秒自动变规整）· 双指轻点撤销'}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
