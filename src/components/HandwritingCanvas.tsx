import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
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
  ChevronLeft,
  ChevronRight,
  Plus,
  Palette,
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
import { getShapeName, recognizeHeldShape } from '../utils/shapeRecognition';
import { getStrings, useI18n } from '../i18n';
import {
  duplicateSelectedStrokes,
  getStrokesBounds,
  isStrokeCapturedByLasso,
  scaleStrokeFromOrigin,
  translateStroke,
  type Bounds,
} from '../utils/lasso';
import {
  addCustomColor,
  loadCustomColors,
  normalizeHexColor,
  removeCustomColor,
  sanitizeHexDigits,
} from '../utils/customColors';

export type PageScrollDirection = 'vertical' | 'horizontal';

interface HistoryEntry {
  pageId: string;
  strokes: DrawingStroke[];
}

interface HandwritingCanvasProps {
  page: NotebookPage;
  pages?: NotebookPage[];
  activePageIndex?: number;
  noteSessionKey?: string;
  scrollDirection?: PageScrollDirection;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  scrollRequest?: { index: number; nonce: number } | null;
  theme: ThemeMode;
  totalEstimatedBytes: number;
  infinite?: boolean;
  canFlipPrev?: boolean;
  canFlipNext?: boolean;
  isLastPage?: boolean;
  canAddPage?: boolean;
  onChangeStrokes: (nextStrokes: DrawingStroke[]) => void;
  onChangePageStrokes?: (pageId: string, nextStrokes: DrawingStroke[]) => void;
  onActivePageChange?: (index: number) => void;
  onRelinkPdf?: (file: File, pdfDocId: string) => Promise<void>;
  onFlipPrev?: () => void;
  onFlipNext?: () => void;
  onSwipeAddPage?: () => void;
}

type ActiveTool = 'fountain' | 'ballpoint' | 'pencil' | 'highlighter' | 'eraser' | 'lasso' | 'pan';

const INK_COLOR_VALUES = [
  '#23201B',
  '#64748B',
  '#C44536',
  '#E11D74',
  '#EA580C',
  '#92400E',
  '#2F6F5E',
  '#16A34A',
  '#0D9488',
  '#2563EB',
  '#7C3AED',
  '#F8FAFC',
] as const;

const HIGHLIGHTER_COLOR_VALUES = [
  '#FACC15',
  '#FDBA74',
  '#FB7185',
  '#F0ABFC',
  '#C4B5FD',
  '#38BDF8',
  '#5EEAD4',
  '#4ADE80',
] as const;

const STROKE_SIZE_VALUES = [2.6, 4.8, 8.5] as const;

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

interface PagedCanvasTileProps {
  page: NotebookPage;
  pageIndex: number;
  totalPages: number;
  isActive: boolean;
  showPageHeader: boolean;
  shouldMountCanvas: boolean;
  zoom: number;
  theme: ThemeMode;
  handDragPenWrite: boolean;
  registerSlot: (pageId: string, el: HTMLDivElement | null) => void;
  registerCanvas: (pageId: string, el: HTMLCanvasElement | null) => void;
  onBgImageReady: (pageId: string, img: HTMLImageElement | null) => void;
  onRequestRedraw: (pageId: string) => void;
  onPointerDown: (page: NotebookPage, pageIndex: number, e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (page: NotebookPage, e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (page: NotebookPage, e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRelinkPdf?: (file: File, pdfDocId: string) => Promise<void>;
}

const PagedCanvasTile: React.FC<PagedCanvasTileProps> = React.memo(
  ({
    page,
    pageIndex,
    totalPages,
    isActive,
    showPageHeader,
    shouldMountCanvas,
    zoom,
    theme,
    handDragPenWrite,
    registerSlot,
    registerCanvas,
    onBgImageReady,
    onRequestRedraw,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onRelinkPdf,
  }) => {
    const { t } = useI18n();
    const frameRef = useRef<HTMLDivElement | null>(null);
    const relinkInputRef = useRef<HTMLInputElement | null>(null);
    const [hasBgImage, setHasBgImage] = useState(false);
    const [missingBg, setMissingBg] = useState(false);

    const logicalWidth = page.width || 1000;
    const logicalHeight = page.height || 1280;

    useEffect(() => {
      if (!shouldMountCanvas) {
        onBgImageReady(page.id, null);
        return;
      }
      let cancelled = false;
      if (!page.bgAssetId) {
        setHasBgImage(false);
        setMissingBg(false);
        onBgImageReady(page.id, null);
        return;
      }
      void loadAssetImage(page.bgAssetId).then((img) => {
        if (cancelled) return;
        if (img) {
          setHasBgImage(true);
          setMissingBg(false);
          onBgImageReady(page.id, img);
        } else {
          setHasBgImage(false);
          setMissingBg(true);
          onBgImageReady(page.id, null);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [onBgImageReady, page.bgAssetId, page.id, shouldMountCanvas]);

    useEffect(() => {
      if (!shouldMountCanvas) return;
      const el = frameRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const obs = new ResizeObserver(() => {
        onRequestRedraw(page.id);
      });
      obs.observe(el);
      return () => obs.disconnect();
    }, [onRequestRedraw, page.id, shouldMountCanvas]);

    const paperPalette = resolvePaperPalette(page.paperColor, theme);

    return (
      <div
        ref={(el) => registerSlot(page.id, el)}
        className="vertical-page-slot"
        data-page-id={page.id}
        data-page-index={pageIndex}
      >
        {showPageHeader && (
          <div className={`vertical-page-meta ${isActive ? 'is-active' : ''}`}>
            <span>{t.verticalPageBadge(pageIndex + 1, totalPages, page.label)}</span>
          </div>
        )}

        {missingBg && (
          <div className="relink-banner">
            <span>
              {t.relinkBannerMain}
              {page.pdfDocId ? t.relinkBannerPdf : t.relinkBannerIcloud}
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
                  <span>{t.relinkPdfBtn}</span>
                </button>
              </>
            )}
          </div>
        )}

        <div
          ref={frameRef}
          className={`canvas-frame ${isActive && showPageHeader ? 'is-active-page' : ''}`}
          style={{
            width: `${Math.round(zoom * 100)}%`,
            aspectRatio: `${logicalWidth} / ${logicalHeight}`,
            backgroundColor: paperPalette.bg,
          }}
        >
          {shouldMountCanvas ? (
            <>
              <canvas
                ref={(el) => registerCanvas(page.id, el)}
                className="handwriting-canvas"
                data-page-id={page.id}
                data-finger-draw={!handDragPenWrite ? 'true' : undefined}
                data-canvas-zoomed={zoom > 1.05 ? 'true' : undefined}
                style={{ touchAction: handDragPenWrite ? 'pan-x pan-y' : 'none' }}
                onPointerDown={(e) => onPointerDown(page, pageIndex, e)}
                onPointerMove={(e) => onPointerMove(page, e)}
                onPointerUp={(e) => onPointerUp(page, e)}
                onPointerCancel={(e) => onPointerUp(page, e)}
              />
              {page.strokes.length === 0 && !hasBgImage && pageIndex === 0 && (
                <div className="canvas-placeholder" aria-hidden="true">
                  {handDragPenWrite ? t.placeholderPageHandDrag : t.placeholderPageFinger}
                </div>
              )}
            </>
          ) : (
            <div className="canvas-virtual-placeholder" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  }
);

PagedCanvasTile.displayName = 'PagedCanvasTile';

export const HandwritingCanvas: React.FC<HandwritingCanvasProps> = ({
  page,
  pages,
  activePageIndex = 0,
  noteSessionKey,
  scrollDirection = 'horizontal',
  scrollContainerRef,
  scrollRequest,
  theme,
  totalEstimatedBytes,
  infinite = false,
  canFlipPrev = false,
  canFlipNext = false,
  isLastPage = false,
  canAddPage = false,
  onChangeStrokes,
  onChangePageStrokes,
  onActivePageChange,
  onRelinkPdf,
  onFlipPrev,
  onFlipNext,
  onSwipeAddPage,
}) => {
  const { locale, t } = useI18n();

  const brushNameMap: Record<'fountain' | 'ballpoint' | 'pencil' | 'highlighter', string> = {
    fountain: t.brushFountain,
    ballpoint: t.brushBallpoint,
    pencil: t.brushPencil,
    highlighter: t.brushHighlighter,
  };

  const inkColors = INK_COLOR_VALUES.map((value, i) => ({
    label: t.inkColors[i] || value,
    value,
  }));

  const highlighterColors = HIGHLIGHTER_COLOR_VALUES.map((value, i) => ({
    label: t.highlighterColors[i] || value,
    value,
  }));

  const strokeSizes = STROKE_SIZE_VALUES.map((value, i) => ({
    label: t.sizeLabels[i] || String(value),
    value,
  }));

  const lineStyleOptions: { value: LineStyle; label: string }[] = [
    { value: 'solid', label: t.lineSolid },
    { value: 'dashed', label: t.lineDashed },
    { value: 'dotted', label: t.lineDotted },
  ];

  const isVerticalMulti =
    !infinite && scrollDirection === 'vertical' && Boolean(pages && pages.length > 0);
  const renderedPages = useMemo(
    () => (isVerticalMulti && pages ? pages : [page]),
    [isVerticalMulti, page, pages]
  );

  const toolbarStackRef = useRef<HTMLDivElement | null>(null);
  const viewportWrapRef = useRef<HTMLDivElement | null>(null);
  const infiniteCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const infiniteFrameRef = useRef<HTMLDivElement | null>(null);

  const canvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const slotElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const bgImageMapRef = useRef<Map<string, HTMLImageElement | null>>(new Map());
  const pagesMapRef = useRef<Map<string, NotebookPage>>(new Map());
  const workingStrokesMapRef = useRef<Map<string, DrawingStroke[]>>(new Map());

  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const activeDrawingPageIdRef = useRef<string>(page.id);
  const isPointerDownRef = useRef(false);
  const erasedDuringDragRef = useRef(false);
  const lastBrushToolRef = useRef<'fountain' | 'ballpoint' | 'pencil' | 'highlighter'>('fountain');

  // Lasso state refs (scoped per page)
  const lassoPolygonRef = useRef<Array<[number, number]> | null>(null);
  const lassoPageIdRef = useRef<string | null>(null);
  const lassoActionRef = useRef<
    | null
    | { mode: 'draw-lasso'; pageId: string }
    | { mode: 'move'; pageId: string; startX: number; startY: number; snapshot: DrawingStroke[] }
    | {
        mode: 'scale';
        pageId: string;
        originX: number;
        originY: number;
        startDiag: number;
        snapshot: DrawingStroke[];
      }
  >(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const selectedIdsRef = useRef<Set<string>>(selectedIds);
  const selectedPageIdRef = useRef<string | null>(selectedPageId);

  // Infinite whiteboard camera (panX, panY in CSS pixels, scale 0.3..3.0)
  const [camera, setCamera] = useState<{ panX: number; panY: number; scale: number }>({
    panX: 0,
    panY: 0,
    scale: 1,
  });
  const cameraRef = useRef(camera);
  const panPointerRef = useRef<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  // Hold-to-snap auto shape timer & anchor
  const shapeHoldTimerRef = useRef<number | null>(null);
  const holdAnchorRef = useRef<[number, number] | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Brush & behavior state
  const [tool, setTool] = useState<ActiveTool>('fountain');
  const [inkColor, setInkColor] = useState<string>(INK_COLOR_VALUES[0]);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_COLOR_VALUES[0]);
  const [customInkColors, setCustomInkColors] = useState<string[]>(() =>
    loadCustomColors('ink')
  );
  const [customHighlighterColors, setCustomHighlighterColors] = useState<string[]>(() =>
    loadCustomColors('highlighter')
  );
  const [colorPaletteOpen, setColorPaletteOpen] = useState<boolean>(false);
  const [brushHexInput, setBrushHexInput] = useState<string>('2563EB');
  const [brushHexError, setBrushHexError] = useState<boolean>(false);
  const [size, setSize] = useState<number>(STROKE_SIZE_VALUES[1]);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');

  const [handDragPenWrite, setHandDragPenWrite] = useState<boolean>(true);
  const [autoShape, setAutoShape] = useState<boolean>(true);
  const [eraserHighlighterOnly, setEraserHighlighterOnly] = useState<boolean>(false);
  const [eraserAutoReturn, setEraserAutoReturn] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);

  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [capacityHint, setCapacityHint] = useState<string | null>(null);
  const [floatingToast, setFloatingToast] = useState<string | null>(null);
  const [edgeSwipe, setEdgeSwipe] = useState<{
    dir: 'prev' | 'next' | 'add';
    ready: boolean;
  } | null>(null);

  // Virtualized canvas mounting set for long PDFs (> 8 pages)
  const [observedPageIds, setObservedPageIds] = useState<Set<string>>(() => new Set());
  const programmaticScrollUntilRef = useRef<number>(0);

  // Refs synced for native touch/wheel/keyboard/scroll listeners
  const handDragRef = useRef(handDragPenWrite);
  const zoomRef = useRef(zoom);
  const infiniteRef = useRef(infinite);
  const scrollDirectionRef = useRef<PageScrollDirection>(scrollDirection);
  const isVerticalMultiRef = useRef(isVerticalMulti);
  const activePageIndexRef = useRef(activePageIndex);
  const activePageIdRef = useRef(page.id);
  const undoStackRef = useRef(undoStack);
  const redoStackRef = useRef(redoStack);
  const onChangeStrokesRef = useRef(onChangeStrokes);
  const onChangePageStrokesRef = useRef(onChangePageStrokes);
  const onActivePageChangeRef = useRef(onActivePageChange);
  const renderedPagesRef = useRef(renderedPages);
  const swipePropsRef = useRef({
    canFlipPrev,
    canFlipNext,
    isLastPage,
    canAddPage,
    onFlipPrev,
    onFlipNext,
    onSwipeAddPage,
  });

  // Synchronously keep page lookup maps fresh for pointer & redraw helpers
  {
    const nextPagesMap = new Map<string, NotebookPage>();
    const validIds = new Set<string>();
    for (const p of renderedPages) {
      nextPagesMap.set(p.id, p);
      validIds.add(p.id);
      if (!(isPointerDownRef.current && activeDrawingPageIdRef.current === p.id)) {
        workingStrokesMapRef.current.set(p.id, p.strokes);
      }
    }
    for (const existingId of Array.from(workingStrokesMapRef.current.keys())) {
      if (!validIds.has(existingId)) {
        workingStrokesMapRef.current.delete(existingId);
      }
    }
    pagesMapRef.current = nextPagesMap;
    renderedPagesRef.current = renderedPages;
  }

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
    scrollDirectionRef.current = scrollDirection;
    isVerticalMultiRef.current = isVerticalMulti;
  }, [isVerticalMulti, scrollDirection]);

  useEffect(() => {
    activePageIndexRef.current = activePageIndex;
    activePageIdRef.current = page.id;
  }, [activePageIndex, page.id]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  useEffect(() => {
    selectedPageIdRef.current = selectedPageId;
  }, [selectedPageId]);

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
    onChangePageStrokesRef.current = onChangePageStrokes;
  }, [onChangePageStrokes]);

  useEffect(() => {
    onActivePageChangeRef.current = onActivePageChange;
  }, [onActivePageChange]);

  useEffect(() => {
    swipePropsRef.current = {
      canFlipPrev,
      canFlipNext,
      isLastPage,
      canAddPage,
      onFlipPrev,
      onFlipNext,
      onSwipeAddPage,
    };
  }, [canFlipPrev, canFlipNext, isLastPage, canAddPage, onFlipPrev, onFlipNext, onSwipeAddPage]);

  // Reset undo/redo/selection only when switching notes (keeps history when scrolling pages!)
  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setSelectedIds(new Set());
    setSelectedPageId(null);
    setCapacityHint(null);
    setEdgeSwipe(null);
  }, [noteSessionKey, infinite]);

  // Clear horizontal edge indicator on page switch
  useEffect(() => {
    setEdgeSwipe(null);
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

  const getStrokesForPage = useCallback((targetPageId: string): DrawingStroke[] => {
    return (
      workingStrokesMapRef.current.get(targetPageId) ??
      pagesMapRef.current.get(targetPageId)?.strokes ??
      []
    );
  }, []);

  const applyPageStrokes = useCallback((targetPageId: string, next: DrawingStroke[]) => {
    workingStrokesMapRef.current.set(targetPageId, next);
    if (onChangePageStrokesRef.current && !infiniteRef.current) {
      onChangePageStrokesRef.current(targetPageId, next);
    } else {
      onChangeStrokesRef.current(next);
    }
  }, []);

  const computeSelectionBounds = useCallback(
    (strokeList: DrawingStroke[], ids: Set<string>): Bounds | null => {
      if (ids.size === 0) return null;
      const selected = strokeList.filter((s) => ids.has(s.id));
      return getStrokesBounds(selected);
    },
    []
  );

  const redrawPage = useCallback(
    (
      targetPageId: string,
      strokeListOverride?: DrawingStroke[],
      inProgress: DrawingStroke | null = null
    ) => {
      const targetPage = pagesMapRef.current.get(targetPageId);
      const canvas = infiniteRef.current
        ? infiniteCanvasRef.current
        : canvasMapRef.current.get(targetPageId);
      if (!canvas || !targetPage) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const strokeList = strokeListOverride ?? getStrokesForPage(targetPageId);
      const logicalW = targetPage.width || 1000;
      const logicalH = targetPage.height || 1280;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const displayW = canvas.clientWidth || logicalW;
      const displayH = canvas.clientHeight || logicalH;
      const targetW = Math.round(displayW * dpr);
      const targetH = Math.round(displayH * dpr);
      if (targetW === 0 || targetH === 0) return;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const palette = resolvePaperPalette(targetPage.paperColor, theme);
      const showSelectionOnThisPage = selectedPageIdRef.current === targetPageId;
      const selBounds = showSelectionOnThisPage
        ? computeSelectionBounds(strokeList, selectedIdsRef.current)
        : null;
      const lassoPoly = lassoPageIdRef.current === targetPageId ? lassoPolygonRef.current : null;

      if (infiniteRef.current) {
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
          targetPage.paperStyle,
          targetPage.paperColor,
          theme
        );

        ctx.setTransform(totalScale, 0, 0, totalScale, scaledPanX, scaledPanY);
        renderStrokesLayered(ctx, strokeList, palette.isDark, inProgress);
        drawLassoOverlay(ctx, lassoPoly, selBounds, cam.scale);
        return;
      }

      const bgImg = bgImageMapRef.current.get(targetPageId) || null;
      const scaleX = targetW / logicalW;
      const scaleY = targetH / logicalH;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      drawPaperTemplate(
        ctx,
        logicalW,
        logicalH,
        targetPage.paperStyle,
        targetPage.paperColor,
        theme,
        bgImg,
        locale
      );

      const darkPaper = !bgImg && palette.isDark;
      renderStrokesLayered(ctx, strokeList, darkPaper, inProgress);
      drawLassoOverlay(ctx, lassoPoly, selBounds, 1);
    },
    [computeSelectionBounds, getStrokesForPage, locale, theme]
  );

  const redrawAllMounted = useCallback(() => {
    if (infiniteRef.current) {
      redrawPage(
        activePageIdRef.current,
        undefined,
        activeDrawingPageIdRef.current === activePageIdRef.current ? activeStrokeRef.current : null
      );
      return;
    }
    for (const pageId of canvasMapRef.current.keys()) {
      const inProg = activeDrawingPageIdRef.current === pageId ? activeStrokeRef.current : null;
      redrawPage(pageId, undefined, inProg);
    }
  }, [redrawPage]);

  useEffect(() => {
    redrawAllMounted();
  }, [
    renderedPages,
    theme,
    locale,
    zoom,
    camera,
    infinite,
    selectedIds,
    selectedPageId,
    redrawAllMounted,
  ]);

  // Infinite whiteboard ResizeObserver
  useEffect(() => {
    if (!infinite) return;
    const el = infiniteFrameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      redrawPage(activePageIdRef.current, undefined, activeStrokeRef.current);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [infinite, redrawPage]);

  const registerSlot = useCallback((pageId: string, el: HTMLDivElement | null) => {
    if (el) {
      slotElMapRef.current.set(pageId, el);
    } else {
      slotElMapRef.current.delete(pageId);
    }
  }, []);

  const registerCanvas = useCallback(
    (pageId: string, el: HTMLCanvasElement | null) => {
      if (el) {
        canvasMapRef.current.set(pageId, el);
        window.requestAnimationFrame(() => redrawPage(pageId));
      } else {
        canvasMapRef.current.delete(pageId);
      }
    },
    [redrawPage]
  );

  const handleBgImageReady = useCallback(
    (pageId: string, img: HTMLImageElement | null) => {
      bgImageMapRef.current.set(pageId, img);
      redrawPage(pageId);
    },
    [redrawPage]
  );

  const handleTileRequestRedraw = useCallback(
    (pageId: string) => {
      const inProg = activeDrawingPageIdRef.current === pageId ? activeStrokeRef.current : null;
      redrawPage(pageId, undefined, inProg);
    },
    [redrawPage]
  );

  // Lazy virtualized mounting for long PDFs (> 8 pages) in vertical mode
  useEffect(() => {
    if (!isVerticalMulti || renderedPages.length <= 8) return;
    const rootEl = scrollContainerRef?.current || null;
    if (typeof IntersectionObserver === 'undefined') return;

    const obs = new IntersectionObserver(
      (entries) => {
        setObservedPageIds((prev) => {
          const next = new Set(prev);
          let changed = false;
          for (const entry of entries) {
            const pid = (entry.target as HTMLElement).dataset.pageId;
            if (!pid) continue;
            if (entry.isIntersecting) {
              if (!next.has(pid)) {
                next.add(pid);
                changed = true;
              }
            } else if (next.has(pid)) {
              next.delete(pid);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      { root: rootEl, rootMargin: '1200px 0px' }
    );

    for (const p of renderedPages) {
      const el = slotElMapRef.current.get(p.id);
      if (el) obs.observe(el);
    }

    return () => obs.disconnect();
  }, [isVerticalMulti, renderedPages, scrollContainerRef]);

  // Smoothly track which page is in view while scrolling vertically
  useEffect(() => {
    if (!isVerticalMulti || renderedPages.length <= 1) return;
    const scrollEl = scrollContainerRef?.current;
    if (!scrollEl) return;

    let rafId: number | null = null;

    const computeVisiblePage = () => {
      rafId = null;
      if (Date.now() < programmaticScrollUntilRef.current) return;

      const list = renderedPagesRef.current;
      if (list.length <= 1) return;
      const containerRect = scrollEl.getBoundingClientRect();
      const stickyH = toolbarStackRef.current?.offsetHeight || 0;
      const probeY = containerRect.top + stickyH + Math.min((containerRect.height - stickyH) * 0.32, 220);

      let bestIdx = activePageIndexRef.current;
      let bestDist = Infinity;

      for (let i = 0; i < list.length; i += 1) {
        const el = slotElMapRef.current.get(list[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (probeY >= rect.top && probeY <= rect.bottom) {
          bestIdx = i;
          bestDist = 0;
          break;
        }
        const center = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(center - probeY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      if (bestIdx !== activePageIndexRef.current) {
        onActivePageChangeRef.current?.(bestIdx);
      }
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(computeVisiblePage);
      }
    };

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isVerticalMulti, renderedPages.length, scrollContainerRef]);

  // Explicit programmatic smooth scroll when clicking Prev/Next, Jump Pill, or Adding a new page
  useEffect(() => {
    if (!scrollRequest || !isVerticalMulti) return;
    const scrollEl = scrollContainerRef?.current;
    const targetPage = renderedPagesRef.current[scrollRequest.index];
    if (!scrollEl || !targetPage) return;

    window.requestAnimationFrame(() => {
      const slotEl = slotElMapRef.current.get(targetPage.id);
      if (!slotEl) return;
      const containerRect = scrollEl.getBoundingClientRect();
      const slotRect = slotEl.getBoundingClientRect();
      const stickyH = toolbarStackRef.current?.offsetHeight || 0;
      const targetTop = Math.max(0, scrollEl.scrollTop + (slotRect.top - containerRect.top) - stickyH - 12);
      programmaticScrollUntilRef.current = Date.now() + 550;
      scrollEl.scrollTo({ top: targetTop, behavior: 'smooth' });
    });
  }, [isVerticalMulti, scrollContainerRef, scrollRequest]);

  const handleUndo = useCallback(
    (fromGesture = false) => {
      const s = getStrings();
      const stack = undoStackRef.current;
      let idx = stack.length - 1;
      while (idx >= 0 && !pagesMapRef.current.has(stack[idx].pageId)) {
        idx -= 1;
      }
      if (idx < 0) {
        if (fromGesture) showToast(s.toastNoUndo);
        return;
      }
      const entry = stack[idx];
      const currentForPage = getStrokesForPage(entry.pageId);
      setUndoStack((prev) => prev.slice(0, idx));
      setRedoStack((prev) => [...prev, { pageId: entry.pageId, strokes: currentForPage }]);
      setSelectedIds(new Set());
      setSelectedPageId(null);
      applyPageStrokes(entry.pageId, entry.strokes);
      redrawPage(entry.pageId, entry.strokes, null);
      if (fromGesture) showToast(s.toastGestureUndo);
    },
    [applyPageStrokes, getStrokesForPage, redrawPage, showToast]
  );

  const handleRedo = useCallback(
    (fromGesture = false) => {
      const s = getStrings();
      const stack = redoStackRef.current;
      let idx = stack.length - 1;
      while (idx >= 0 && !pagesMapRef.current.has(stack[idx].pageId)) {
        idx -= 1;
      }
      if (idx < 0) {
        if (fromGesture) showToast(s.toastNoRedo);
        return;
      }
      const entry = stack[idx];
      const currentForPage = getStrokesForPage(entry.pageId);
      setRedoStack((prev) => prev.slice(0, idx));
      setUndoStack((prev) => [...prev, { pageId: entry.pageId, strokes: currentForPage }]);
      setSelectedIds(new Set());
      setSelectedPageId(null);
      applyPageStrokes(entry.pageId, entry.strokes);
      redrawPage(entry.pageId, entry.strokes, null);
      if (fromGesture) showToast(s.toastGestureRedo);
    },
    [applyPageStrokes, getStrokesForPage, redrawPage, showToast]
  );

  const commitStrokes = useCallback(
    (targetPageId: string, next: DrawingStroke[], saveUndo = true) => {
      if (saveUndo) {
        const snapshot = getStrokesForPage(targetPageId);
        setUndoStack((prev) => [...prev.slice(-29), { pageId: targetPageId, strokes: snapshot }]);
        setRedoStack([]);
      }
      applyPageStrokes(targetPageId, next);
      redrawPage(targetPageId, next, null);
    },
    [applyPageStrokes, getStrokesForPage, redrawPage]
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
        setSelectedPageId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.size > 0) {
        e.preventDefault();
        const pid = selectedPageIdRef.current || activePageIdRef.current;
        const ids = selectedIdsRef.current;
        const remaining = getStrokesForPage(pid).filter((s) => !ids.has(s.id));
        setSelectedIds(new Set());
        setSelectedPageId(null);
        commitStrokes(pid, remaining, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitStrokes, getStrokesForPage, handleRedo, handleUndo]);

  // Desktop mouse wheel zoom on infinite whiteboard
  useEffect(() => {
    const canvas = infiniteCanvasRef.current;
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

  // Native iPadOS touch gestures attached to .canvas-viewport-wrap so they work seamlessly across
  // vertical multi-page stack, horizontal single-page, and infinite whiteboard:
  // - Stylus on canvas prevents scroll immediately so Apple Pencil writes cleanly on ANY page
  // - Vertical page mode: 1-finger natively glides up/down through all pages
  // - Horizontal page mode: 1-finger swipes left/right to flip pages or add page on last page
  // - Infinite whiteboard mode: 1-finger free-pans 360° when handDragPenWrite ON
  // - All modes: 2-finger pinch zooms, 2-finger quick tap = Undo, 3-finger quick tap = Redo
  useEffect(() => {
    const wrap = viewportWrapRef.current;
    if (!wrap) return;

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

    // Single-finger horizontal page-flip & last-page swipe-add tracking (horizontal mode only)
    let swipeStartX = 0;
    let swipeStartY = 0;
    let swipeAxis: 'undecided' | 'horizontal' | 'vertical' = 'undecided';
    let activeSwipeDir: 'prev' | 'next' | 'add' | null = null;
    let activeSwipeReady = false;
    let lastRenderedSwipeKey = '';

    const updateEdgeSwipe = (next: { dir: 'prev' | 'next' | 'add'; ready: boolean } | null) => {
      const nextKey = next ? `${next.dir}:${next.ready ? 1 : 0}` : '';
      if (nextKey !== lastRenderedSwipeKey) {
        lastRenderedSwipeKey = nextKey;
        setEdgeSwipe(next);
      }
    };

    const resetSwipe = () => {
      swipeAxis = 'undecided';
      activeSwipeDir = null;
      activeSwipeReady = false;
      updateEdgeSwipe(null);
    };

    const startCoords = new Map<number, { x: number; y: number }>();

    const hasStylusTouch = (touches: TouchList): boolean => {
      for (let i = 0; i < touches.length; i += 1) {
        const touch = touches[i] as Touch & { touchType?: string };
        if (touch.touchType === 'stylus') return true;
      }
      return false;
    };

    const isCanvasTarget = (target: EventTarget | null): boolean =>
      Boolean((target as HTMLElement | null)?.closest('canvas.handwriting-canvas'));

    const onTouchStart = (e: TouchEvent) => {
      if (!isCanvasTarget(e.target)) return;

      if (hasStylusTouch(e.touches)) {
        e.preventDefault();
        resetSwipe();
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
        if (
          !infiniteRef.current &&
          scrollDirectionRef.current === 'horizontal' &&
          handDragRef.current &&
          zoomRef.current <= 1.05
        ) {
          swipeStartX = e.touches[0].clientX;
          swipeStartY = e.touches[0].clientY;
          swipeAxis = 'undecided';
          activeSwipeDir = null;
          activeSwipeReady = false;
        } else {
          swipeAxis = 'vertical';
        }
      } else if (e.touches.length >= 2) {
        resetSwipe();
        swipeAxis = 'vertical';
      }
      if (gestureStartTime === 0) gestureStartTime = Date.now();

      maxTouchCount = Math.max(maxTouchCount, e.touches.length);
      for (let i = 0; i < e.touches.length; i += 1) {
        const touch = e.touches[i];
        if (!startCoords.has(touch.identifier)) {
          startCoords.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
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

        const rect = (infiniteCanvasRef.current || wrap).getBoundingClientRect();
        pinchMidStartX = (a.clientX + b.clientX) / 2 - rect.left;
        pinchMidStartY = (a.clientY + b.clientY) / 2 - rect.top;
        camStartPanX = cameraRef.current.panX;
        camStartPanY = cameraRef.current.panY;
        camStartScale = cameraRef.current.scale;

        if (isPointerDownRef.current && activeStrokeRef.current) {
          const drawingId = activeDrawingPageIdRef.current;
          isPointerDownRef.current = false;
          activeStrokeRef.current = null;
          redrawPage(drawingId, undefined, null);
        }
      }

      if (e.touches.length >= 3) {
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (maxTouchCount === 0 && !isCanvasTarget(e.target)) return;

      if (hasStylusTouch(e.touches)) {
        e.preventDefault();
        resetSwipe();
        return;
      }

      if (infiniteRef.current || !handDragRef.current) {
        e.preventDefault();
      }

      for (let i = 0; i < e.touches.length; i += 1) {
        const touch = e.touches[i];
        const start = startCoords.get(touch.identifier);
        if (start && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 14) {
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

      // Single-finger horizontal page swipe (only in horizontal single-page mode)
      if (
        e.touches.length === 1 &&
        maxTouchCount === 1 &&
        !infiniteRef.current &&
        scrollDirectionRef.current === 'horizontal' &&
        handDragRef.current &&
        zoomRef.current <= 1.05 &&
        swipeAxis !== 'vertical'
      ) {
        const dx = e.touches[0].clientX - swipeStartX;
        const dy = e.touches[0].clientY - swipeStartY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (swipeAxis === 'undecided') {
          if (absY > 18 && absY >= absX * 0.9) {
            swipeAxis = 'vertical';
          } else if (absX > 24 && absX > absY * 1.4) {
            swipeAxis = 'horizontal';
          }
        }

        if (swipeAxis === 'horizontal') {
          const sp = swipePropsRef.current;
          if (dx > 0 && sp.canFlipPrev) {
            e.preventDefault();
            activeSwipeDir = 'prev';
            activeSwipeReady = absX >= 68;
            updateEdgeSwipe({ dir: 'prev', ready: activeSwipeReady });
          } else if (dx < 0 && sp.canFlipNext) {
            e.preventDefault();
            activeSwipeDir = 'next';
            activeSwipeReady = absX >= 68;
            updateEdgeSwipe({ dir: 'next', ready: activeSwipeReady });
          } else if (dx < 0 && sp.isLastPage && sp.canAddPage) {
            e.preventDefault();
            activeSwipeDir = 'add';
            activeSwipeReady = absX >= 86;
            updateEdgeSwipe({ dir: 'add', ready: activeSwipeReady });
          } else {
            activeSwipeDir = null;
            activeSwipeReady = false;
            updateEdgeSwipe(null);
          }
          return;
        }
      }

      if (e.touches.length === 2 && startPinchDist > 20) {
        e.preventDefault();
        resetSwipe();
        const a = e.touches[0];
        const b = e.touches[1];
        const curDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        const ratio = curDist / startPinchDist;

        if (infiniteRef.current) {
          const rect = (infiniteCanvasRef.current || wrap).getBoundingClientRect();
          const curMidX = (a.clientX + b.clientX) / 2 - rect.left;
          const curMidY = (a.clientY + b.clientY) / 2 - rect.top;
          if (
            Math.abs(ratio - 1) > 0.04 ||
            Math.hypot(curMidX - pinchMidStartX, curMidY - pinchMidStartY) > 10
          ) {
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
        resetSwipe();
      }
    };

    const finishTouchGesture = (e: TouchEvent, cancelled: boolean) => {
      if (e.touches.length > 0) return;

      if (!cancelled && maxTouchCount > 0) {
        if (activeSwipeDir && activeSwipeReady && maxTouchCount === 1 && !gesturePinched) {
          const sp = swipePropsRef.current;
          if (activeSwipeDir === 'prev') {
            sp.onFlipPrev?.();
          } else if (activeSwipeDir === 'next') {
            sp.onFlipNext?.();
          } else if (activeSwipeDir === 'add') {
            sp.onSwipeAddPage?.();
          }
        } else {
          const elapsed = Date.now() - gestureStartTime;
          if (!gestureMoved && !gesturePinched && elapsed > 0 && elapsed < 340) {
            if (maxTouchCount === 2) {
              handleUndo(true);
            } else if (maxTouchCount === 3) {
              handleRedo(true);
            }
          }
        }
      }

      resetSwipe();
      gestureStartTime = 0;
      maxTouchCount = 0;
      gestureMoved = false;
      gesturePinched = false;
      startPinchDist = 0;
      startCoords.clear();
    };

    const onTouchEnd = (e: TouchEvent) => finishTouchGesture(e, false);
    const onTouchCancel = (e: TouchEvent) => finishTouchGesture(e, true);

    wrap.addEventListener('touchstart', onTouchStart, { passive: false });
    wrap.addEventListener('touchmove', onTouchMove, { passive: false });
    wrap.addEventListener('touchend', onTouchEnd, { passive: true });
    wrap.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      wrap.removeEventListener('touchstart', onTouchStart);
      wrap.removeEventListener('touchmove', onTouchMove);
      wrap.removeEventListener('touchend', onTouchEnd);
      wrap.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [handleRedo, handleUndo, redrawPage]);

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
      setSelectedPageId(null);
      lassoPolygonRef.current = null;
      lassoPageIdRef.current = null;
    }
    setTool(next);
  };

  const clearHoldTimer = () => {
    if (shapeHoldTimerRef.current !== null) {
      window.clearTimeout(shapeHoldTimerRef.current);
      shapeHoldTimerRef.current = null;
    }
  };

  const scheduleShapeHoldCheck = (targetPageId: string) => {
    clearHoldTimer();
    if (!autoShape) return;
    shapeHoldTimerRef.current = window.setTimeout(() => {
      shapeHoldTimerRef.current = null;
      const current = activeStrokeRef.current;
      if (!isPointerDownRef.current || !current || current.shape) return;
      const recognized = recognizeHeldShape(current.points);
      if (recognized) {
        current.shape = recognized;
        redrawPage(targetPageId, undefined, current);
        showToast(t.toastShapeSnapped(getShapeName(recognized.kind, locale)));
      }
    }, 460);
  };

  const getWorldPoint = (
    targetPage: NotebookPage,
    e: React.PointerEvent<HTMLCanvasElement>
  ): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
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

    const logicalW = targetPage.width || 1000;
    const logicalH = targetPage.height || 1280;
    const x = (sx / rect.width) * logicalW;
    const y = (sy / rect.height) * logicalH;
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

  const handlePointerDown = (
    targetPage: NotebookPage,
    targetIndex: number,
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (handDragPenWrite && e.pointerType === 'touch') return;
    if (e.button === 1 && infinite) {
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
    if (colorPaletteOpen) setColorPaletteOpen(false);

    // Sync active page indicator silently when user starts writing on a visible page in vertical mode
    if (isVerticalMultiRef.current && targetIndex !== activePageIndexRef.current) {
      onActivePageChangeRef.current?.(targetIndex);
    }

    if (tool === 'pan' && infinite) {
      panPointerRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: cameraRef.current.panX,
        startPanY: cameraRef.current.panY,
      };
      return;
    }

    const pid = targetPage.id;
    activeDrawingPageIdRef.current = pid;
    isPointerDownRef.current = true;
    clearHoldTimer();
    const pt = getWorldPoint(targetPage, e);
    const currentStrokes = getStrokesForPage(pid);

    // LASSO TOOL: move selection, scale via corner handle, or draw new lasso polygon
    if (tool === 'lasso') {
      const sameSelectedPage = selectedPageIdRef.current === pid;
      const selBounds = sameSelectedPage
        ? computeSelectionBounds(currentStrokes, selectedIdsRef.current)
        : null;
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
            pageId: pid,
            originX,
            originY,
            startDiag,
            snapshot: currentStrokes,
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
            pageId: pid,
            startX: pt[0],
            startY: pt[1],
            snapshot: currentStrokes,
          };
          return;
        }
      }

      const prevSelectedPage = selectedPageIdRef.current;
      setSelectedIds(new Set());
      selectedIdsRef.current = new Set();
      setSelectedPageId(null);
      selectedPageIdRef.current = null;
      if (prevSelectedPage && prevSelectedPage !== pid) {
        redrawPage(prevSelectedPage);
      }

      lassoPolygonRef.current = [[pt[0], pt[1]]];
      lassoPageIdRef.current = pid;
      lassoActionRef.current = { mode: 'draw-lasso', pageId: pid };
      redrawPage(pid, currentStrokes, null);
      return;
    }

    if (tool === 'eraser') {
      erasedDuringDragRef.current = false;
      const remaining = currentStrokes.filter((s) => !shouldEraseStroke(s, pt[0], pt[1]));
      if (remaining.length !== currentStrokes.length) {
        erasedDuringDragRef.current = true;
        setUndoStack((prev) => [...prev.slice(-29), { pageId: pid, strokes: currentStrokes }]);
        setRedoStack([]);
        workingStrokesMapRef.current.set(pid, remaining);
        redrawPage(pid, remaining, null);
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
    redrawPage(pid, currentStrokes, newStroke);
  };

  const handlePointerMove = (
    targetPage: NotebookPage,
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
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
    const pid = targetPage.id;
    if (activeDrawingPageIdRef.current !== pid) return;
    e.preventDefault();

    const pt = getWorldPoint(targetPage, e);

    if (tool === 'lasso' && lassoActionRef.current && lassoActionRef.current.pageId === pid) {
      const action = lassoActionRef.current;
      if (action.mode === 'draw-lasso') {
        const poly = lassoPolygonRef.current || [];
        const prev = poly[poly.length - 1];
        if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 4) {
          poly.push([pt[0], pt[1]]);
          lassoPolygonRef.current = poly;
          redrawPage(pid, getStrokesForPage(pid), null);
        }
      } else if (action.mode === 'move') {
        const dx = pt[0] - action.startX;
        const dy = pt[1] - action.startY;
        const ids = selectedIdsRef.current;
        const moved = action.snapshot.map((s) => (ids.has(s.id) ? translateStroke(s, dx, dy) : s));
        workingStrokesMapRef.current.set(pid, moved);
        redrawPage(pid, moved, null);
      } else if (action.mode === 'scale') {
        const curDiag = Math.max(12, Math.hypot(pt[0] - action.originX, pt[1] - action.originY));
        const factor = curDiag / action.startDiag;
        const ids = selectedIdsRef.current;
        const scaled = action.snapshot.map((s) =>
          ids.has(s.id) ? scaleStrokeFromOrigin(s, action.originX, action.originY, factor) : s
        );
        workingStrokesMapRef.current.set(pid, scaled);
        redrawPage(pid, scaled, null);
      }
      return;
    }

    if (tool === 'eraser') {
      const currentStrokes = getStrokesForPage(pid);
      const remaining = currentStrokes.filter((s) => !shouldEraseStroke(s, pt[0], pt[1]));
      if (remaining.length !== currentStrokes.length) {
        if (!erasedDuringDragRef.current) {
          setUndoStack((prev) => [...prev.slice(-29), { pageId: pid, strokes: currentStrokes }]);
          setRedoStack([]);
          erasedDuringDragRef.current = true;
        }
        workingStrokesMapRef.current.set(pid, remaining);
        redrawPage(pid, remaining, null);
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
      redrawPage(pid, getStrokesForPage(pid), current);
      return;
    }

    const prev = current.points[current.points.length - 1];
    const distSq = (pt[0] - prev[0]) ** 2 + (pt[1] - prev[1]) ** 2;
    if (distSq < 4.5) return;

    current.points.push(pt);
    redrawPage(pid, getStrokesForPage(pid), current);

    const anchor = holdAnchorRef.current;
    if (!anchor || Math.hypot(pt[0] - anchor[0], pt[1] - anchor[1]) > 7) {
      holdAnchorRef.current = [pt[0], pt[1]];
      if (current.points.length >= 4) {
        scheduleShapeHoldCheck(pid);
      }
    }
  };

  const finishPointer = (
    targetPage: NotebookPage,
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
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
    const pid = targetPage.id;
    if (activeDrawingPageIdRef.current !== pid) return;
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
        lassoPageIdRef.current = null;
        const captured = new Set<string>();
        const pageStrokes = getStrokesForPage(pid);
        if (poly.length >= 3) {
          for (const s of pageStrokes) {
            if (isStrokeCapturedByLasso(s, poly)) {
              captured.add(s.id);
            }
          }
        }
        setSelectedIds(captured);
        selectedIdsRef.current = captured;
        const nextSelPage = captured.size > 0 ? pid : null;
        setSelectedPageId(nextSelPage);
        selectedPageIdRef.current = nextSelPage;
        if (captured.size > 0) {
          showToast(t.toastLassoCaptured(captured.size));
        }
        redrawPage(pid, pageStrokes, null);
      } else if (action.mode === 'move' || action.mode === 'scale') {
        setUndoStack((prev) => [...prev.slice(-29), { pageId: pid, strokes: action.snapshot }]);
        setRedoStack([]);
        applyPageStrokes(pid, getStrokesForPage(pid));
      }
      return;
    }

    if (tool === 'eraser') {
      const didErase = erasedDuringDragRef.current;
      erasedDuringDragRef.current = false;
      if (didErase) {
        applyPageStrokes(pid, getStrokesForPage(pid));
        if (eraserAutoReturn) {
          const prevBrush = lastBrushToolRef.current;
          setTool(prevBrush);
          showToast(t.toastAutoReturnBrush(brushNameMap[prevBrush]));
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
      setCapacityHint(t.capacityFullWrite);
      redrawPage(pid, getStrokesForPage(pid), null);
      return;
    }
    setCapacityHint(null);
    commitStrokes(pid, [...getStrokesForPage(pid), finished], true);
  };

  // Lasso selection quick actions
  const handleRecolorSelected = (newColor: string) => {
    const pid = selectedPageIdRef.current || page.id;
    if (selectedIds.size === 0) return;
    const next = getStrokesForPage(pid).map((s) =>
      selectedIds.has(s.id) ? { ...s, color: newColor } : s
    );
    commitStrokes(pid, next, true);
    showToast(t.toastRecolored);
  };

  const handleDuplicateSelected = () => {
    const pid = selectedPageIdRef.current || page.id;
    if (selectedIds.size === 0) return;
    const { nextStrokes, newIds } = duplicateSelectedStrokes(
      getStrokesForPage(pid),
      selectedIds,
      32,
      32
    );
    if (JSON.stringify(nextStrokes).length > MAX_DRAWING_JSON_LEN - 2500) {
      setCapacityHint(t.capacityFullDuplicate);
      return;
    }
    setSelectedIds(newIds);
    selectedIdsRef.current = newIds;
    commitStrokes(pid, nextStrokes, true);
    showToast(t.toastDuplicated);
  };

  const handleDeleteSelected = () => {
    const pid = selectedPageIdRef.current || page.id;
    if (selectedIds.size === 0) return;
    const remaining = getStrokesForPage(pid).filter((s) => !selectedIds.has(s.id));
    setSelectedIds(new Set());
    selectedIdsRef.current = new Set();
    setSelectedPageId(null);
    selectedPageIdRef.current = null;
    commitStrokes(pid, remaining, true);
    showToast(t.toastDeletedSelection);
  };

  // Infinite Whiteboard navigation actions
  const handleFitWhiteboard = () => {
    const canvas = infiniteCanvasRef.current;
    if (!canvas) return;
    const bounds = getStrokesBounds(getStrokesForPage(page.id));
    if (!bounds) {
      setCamera({ panX: 0, panY: 0, scale: 1 });
      showToast(t.toastBoardCentered);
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
    showToast(t.toastBoardFitted);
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
      const canvas = infiniteCanvasRef.current;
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
    const pid = page.id;
    if (getStrokesForPage(pid).length === 0) return;
    if (selectedPageIdRef.current === pid) {
      setSelectedIds(new Set());
      setSelectedPageId(null);
    }
    setCapacityHint(null);
    commitStrokes(pid, [], true);
  };

  const handleExportImage = () => {
    if (infinite) {
      const bounds = getStrokesBounds(getStrokesForPage(page.id));
      if (!bounds) {
        showToast(t.toastBoardEmptyExport);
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
      renderStrokesLayered(ctx, getStrokesForPage(page.id), palette.isDark, null);

      const link = document.createElement('a');
      link.download = `${t.exportBoardFilenamePrefix}-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = off.toDataURL('image/png');
      link.click();
      showToast(t.toastBoardExported);
      return;
    }

    const canvas = canvasMapRef.current.get(page.id);
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${t.exportPageFilenamePrefix}-${new Date().toISOString().slice(0, 10)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const isHighlighterActive = tool === 'highlighter';
  const activePalette = isHighlighterActive ? highlighterColors : inkColors;
  const activeCustomColors = isHighlighterActive ? customHighlighterColors : customInkColors;
  const currentSelectedColor = isHighlighterActive ? highlighterColor : inkColor;
  const displayZoomPct = Math.round((infinite ? camera.scale : zoom) * 100);

  const applyBrushColor = (colorValue: string) => {
    if (isHighlighterActive) {
      setHighlighterColor(colorValue);
    } else {
      setInkColor(colorValue);
      if (tool === 'eraser' || tool === 'lasso' || tool === 'pan') {
        selectTool(lastBrushToolRef.current);
      }
    }
  };

  // Compact quick-bar swatches: top curated presets + recently saved custom colors + active color
  const quickColors = useMemo(() => {
    const out: Array<{ label: string; value: string }> = [];
    const seen = new Set<string>();
    const pushUnique = (label: string, value: string) => {
      const upper = value.toUpperCase();
      if (seen.has(upper)) return;
      seen.add(upper);
      out.push({ label, value });
    };

    const basePresets = isHighlighterActive ? activePalette.slice(0, 6) : activePalette.slice(0, 7);
    for (const p of basePresets) pushUnique(p.label, p.value);
    for (const hex of activeCustomColors.slice(0, 2)) pushUnique(hex, hex);

    if (!seen.has(currentSelectedColor.toUpperCase())) {
      const presetMatch = activePalette.find(
        (p) => p.value.toUpperCase() === currentSelectedColor.toUpperCase()
      );
      pushUnique(presetMatch ? presetMatch.label : currentSelectedColor, currentSelectedColor);
    }
    return out;
  }, [activeCustomColors, activePalette, currentSelectedColor, isHighlighterActive]);

  const handleAddCustomBrushHex = (e: React.FormEvent) => {
    e.preventDefault();
    const kind = isHighlighterActive ? 'highlighter' : 'ink';
    const currentList = isHighlighterActive ? customHighlighterColors : customInkColors;
    const res = addCustomColor(kind, currentList, brushHexInput);
    if (!res.hex) {
      setBrushHexError(true);
      return;
    }
    setBrushHexError(false);
    if (isHighlighterActive) {
      setCustomHighlighterColors(res.next);
    } else {
      setCustomInkColors(res.next);
    }
    setBrushHexInput(res.hex.slice(1));
    applyBrushColor(res.hex);
    showToast(t.toastCustomColorAdded(res.hex));
  };

  return (
    <section
      className={`canvas-section ${infinite ? 'is-infinite-board' : ''} ${
        isVerticalMulti ? 'is-vertical-stack' : ''
      }`}
      aria-label={infinite ? t.canvasAriaInfinite : t.canvasAriaPage}
    >
      <div ref={toolbarStackRef} className="pen-toolbar-stack">
        <div className="pen-toolbar">
          <div className="pen-group" role="group" aria-label={t.brushesAria}>
            <button
              type="button"
              className={`tool-btn ${tool === 'fountain' ? 'active' : ''}`}
              onClick={() => selectTool('fountain')}
              title={t.brushFountainTitle}
            >
              <PenTool size={17} />
              <span>{t.brushFountain}</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'ballpoint' ? 'active' : ''}`}
              onClick={() => selectTool('ballpoint')}
              title={t.brushBallpointTitle}
            >
              <Pen size={17} />
              <span>{t.brushBallpoint}</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'pencil' ? 'active' : ''}`}
              onClick={() => selectTool('pencil')}
              title={t.brushPencilTitle}
            >
              <Pencil size={17} />
              <span>{t.brushPencil}</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'highlighter' ? 'active' : ''}`}
              onClick={() => selectTool('highlighter')}
              title={t.brushHighlighterTitle}
            >
              <Highlighter size={17} />
              <span>{t.brushHighlighter}</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'eraser' ? 'active' : ''}`}
              onClick={() => selectTool('eraser')}
              title={t.toolEraserTitle}
            >
              <Eraser size={17} />
              <span>{t.toolEraser}</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${tool === 'lasso' ? 'active' : ''}`}
              onClick={() => selectTool('lasso')}
              title={t.toolLassoTitle}
            >
              <Lasso size={17} />
              <span>{t.toolLasso}</span>
            </button>
            {infinite && (
              <button
                type="button"
                className={`tool-btn ${tool === 'pan' ? 'active' : ''}`}
                onClick={() => selectTool('pan')}
                title={t.toolPanTitle}
              >
                <Move size={17} />
                <span>{t.toolPan}</span>
              </button>
            )}
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label={t.colorsAria}>
            {quickColors.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`color-dot ${
                  currentSelectedColor.toUpperCase() === c.value.toUpperCase() &&
                  tool !== 'eraser' &&
                  tool !== 'lasso' &&
                  tool !== 'pan'
                    ? 'active'
                    : ''
                }`}
                style={{ backgroundColor: c.value }}
                title={c.label}
                aria-label={c.label}
                onClick={() => applyBrushColor(c.value)}
              />
            ))}
            <button
              type="button"
              className={`color-more-btn ${colorPaletteOpen ? 'active' : ''}`}
              title={t.moreColorsBtnTitle}
              aria-label={t.moreColorsBtnTitle}
              aria-expanded={colorPaletteOpen}
              onClick={() => {
                setColorPaletteOpen((open) => {
                  const next = !open;
                  if (next) {
                    setBrushHexInput(sanitizeHexDigits(currentSelectedColor) || '2563EB');
                    setBrushHexError(false);
                  }
                  return next;
                });
              }}
            >
              <Palette size={14} />
              <Plus size={11} />
            </button>
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label={t.sizesAria}>
            {strokeSizes.map((s) => (
              <button
                key={s.value}
                type="button"
                className={`size-btn ${size === s.value ? 'active' : ''}`}
                onClick={() => setSize(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Expandable Color Studio Panel (All presets + Saved custom swatches + 6-digit Hex creator) */}
        {colorPaletteOpen && (
          <div className="color-studio-panel" role="region" aria-label={t.moreColorsPopoverAria}>
            <div className="color-studio-head">
              <span className="popover-title">{t.hexPresetSection}</span>
              <button
                type="button"
                className="icon-tiny-btn"
                onClick={() => setColorPaletteOpen(false)}
                aria-label={t.installClose}
              >
                <X size={15} />
              </button>
            </div>

            <div className="color-studio-swatches">
              {activePalette.map((c) => {
                const isSelected =
                  currentSelectedColor.toUpperCase() === c.value.toUpperCase() &&
                  tool !== 'eraser' &&
                  tool !== 'lasso' &&
                  tool !== 'pan';
                return (
                  <button
                    key={c.value}
                    type="button"
                    className={`color-studio-chip ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      applyBrushColor(c.value);
                      setBrushHexInput(sanitizeHexDigits(c.value));
                    }}
                    title={`${c.label} (${c.value})`}
                  >
                    <span className="color-studio-dot" style={{ backgroundColor: c.value }} />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>

            {activeCustomColors.length > 0 && (
              <div className="color-studio-block">
                <div className="popover-subtitle">{t.hexSavedSection}</div>
                <div className="color-studio-swatches">
                  {activeCustomColors.map((hex) => {
                    const isSelected =
                      currentSelectedColor.toUpperCase() === hex.toUpperCase() &&
                      tool !== 'eraser' &&
                      tool !== 'lasso' &&
                      tool !== 'pan';
                    return (
                      <span
                        key={hex}
                        className={`color-studio-chip custom-hex-chip ${isSelected ? 'active' : ''}`}
                      >
                        <button
                          type="button"
                          className="custom-hex-select-btn"
                          onClick={() => {
                            applyBrushColor(hex);
                            setBrushHexInput(hex.slice(1));
                          }}
                        >
                          <span className="color-studio-dot" style={{ backgroundColor: hex }} />
                          <span className="hex-code-text">{hex}</span>
                        </button>
                        <button
                          type="button"
                          className="custom-hex-del-btn"
                          aria-label={t.hexRemoveColorAria}
                          title={t.hexRemoveColorAria}
                          onClick={() => {
                            if (isHighlighterActive) {
                              setCustomHighlighterColors((prev) =>
                                removeCustomColor('highlighter', prev, hex)
                              );
                            } else {
                              setCustomInkColors((prev) => removeCustomColor('ink', prev, hex));
                            }
                          }}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <form className="hex-adder-form inline-studio" onSubmit={handleAddCustomBrushHex}>
              <div className="popover-subtitle">{t.hexCustomSection}</div>
              <div className="hex-adder-row">
                <label className="hex-wheel-btn" title={t.hexColorWheelAria}>
                  <input
                    type="color"
                    className="hex-wheel-native"
                    aria-label={t.hexColorWheelAria}
                    value={normalizeHexColor(brushHexInput) || '#2563EB'}
                    onChange={(e) => {
                      setBrushHexInput(sanitizeHexDigits(e.target.value));
                      setBrushHexError(false);
                    }}
                  />
                  <span
                    className="hex-wheel-swatch"
                    style={{
                      backgroundColor: normalizeHexColor(brushHexInput) || '#2563EB',
                    }}
                  />
                </label>

                <div className="hex-input-box">
                  <span className="hex-hash-prefix" aria-hidden="true">
                    #
                  </span>
                  <input
                    type="text"
                    className="hex-digits-input"
                    value={brushHexInput}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    placeholder={t.hexPenPlaceholder}
                    onChange={(e) => {
                      setBrushHexInput(sanitizeHexDigits(e.target.value));
                      if (brushHexError) setBrushHexError(false);
                    }}
                  />
                </div>

                <button
                  type="submit"
                  className="hex-add-submit-btn"
                  disabled={!normalizeHexColor(brushHexInput)}
                >
                  <Plus size={14} />
                  <span>{t.hexAddAndUseBtn}</span>
                </button>
              </div>
              {brushHexError && <p className="hex-error-text">{t.hexInvalidHint}</p>}
            </form>
          </div>
        )}

        {/* Secondary controls: line style, hand-drag/pen-write, auto-shape, zoom/whiteboard nav, undo/redo */}
        <div className="pen-subbar">
          <div className="pen-group" role="group" aria-label={t.lineStyleAria}>
            {lineStyleOptions.map((opt) => (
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
                      ? t.toastHandDragInfinite
                      : t.toastHandDragPage
                    : t.toastFingerDraw
                );
              }}
              title={t.handDragTitle}
            >
              <Hand size={14} />
              <span>{handDragPenWrite ? t.handDragOn : t.handDragOff}</span>
            </button>

            <button
              type="button"
              className={`mini-pill-btn ${autoShape ? 'active' : ''}`}
              onClick={() => setAutoShape((v) => !v)}
              title={t.autoShapeTitle}
            >
              <Shapes size={14} />
              <span>{autoShape ? t.autoShapeOn : t.autoShapeOff}</span>
            </button>
          </div>

          <div className="pen-divider" />

          <div className="pen-group" aria-label={t.zoomAria}>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleAdjustZoom(-0.2)}
              disabled={infinite ? camera.scale <= 0.3 : zoom <= 1}
              title={t.zoomOut}
              aria-label={t.zoomOut}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="zoom-label-btn"
              onClick={handleResetCamera}
              title={t.zoomResetTitle}
            >
              {displayZoomPct}%
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleAdjustZoom(0.2)}
              disabled={infinite ? camera.scale >= 3 : zoom >= 2.5}
              title={t.zoomIn}
              aria-label={t.zoomIn}
            >
              <ZoomIn size={15} />
            </button>

            {infinite && (
              <>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={handleFitWhiteboard}
                  title={t.fitAllTitle}
                >
                  <Maximize size={13} />
                  <span>{t.fitAll}</span>
                </button>
                <button
                  type="button"
                  className="mini-pill-btn"
                  onClick={handleResetCamera}
                  title={t.centerViewTitle}
                >
                  <Crosshair size={13} />
                  <span>{t.centerView}</span>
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
              title={t.undoTitle}
              aria-label={t.undoAria}
            >
              <Undo2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={() => handleRedo(false)}
              disabled={redoStack.length === 0}
              title={t.redoTitle}
              aria-label={t.redoAria}
            >
              <Redo2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={handleClear}
              disabled={page.strokes.length === 0}
              title={t.clearCanvas}
              aria-label={t.clearCanvas}
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              className="icon-tiny-btn"
              onClick={handleExportImage}
              title={infinite ? t.exportImgInfiniteTitle : t.exportImgPageTitle}
              aria-label={t.exportImgAria}
            >
              <Download size={16} />
            </button>
          </div>
        </div>

        {/* Contextual Smart Eraser Bar */}
        {tool === 'eraser' && (
          <div className="eraser-options-bar" role="region" aria-label={t.eraserBarAria}>
            <span className="eraser-label">{t.eraserModeLabel}</span>
            <button
              type="button"
              className={`mini-pill-btn ${!eraserHighlighterOnly ? 'active' : ''}`}
              onClick={() => setEraserHighlighterOnly(false)}
            >
              {t.eraseAll}
            </button>
            <button
              type="button"
              className={`mini-pill-btn ${eraserHighlighterOnly ? 'active' : ''}`}
              onClick={() => setEraserHighlighterOnly(true)}
            >
              {t.eraseHighlighterOnly}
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
                  ? t.eraserAutoReturnOn(brushNameMap[lastBrushToolRef.current])
                  : t.eraserAutoReturnOff}
              </span>
            </button>
          </div>
        )}

        {/* Contextual Lasso Selection Action Bar */}
        {tool === 'lasso' && (
          <div className="lasso-options-bar" role="region" aria-label={t.lassoBarAria}>
            {selectedIds.size === 0 ? (
              <span className="lasso-hint">{t.lassoEmptyHint}</span>
            ) : (
              <>
                <span className="eraser-label">{t.lassoSelectedCount(selectedIds.size)}</span>
                <div className="pen-group">
                  {inkColors.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      className="color-dot small-dot"
                      style={{ backgroundColor: c.value }}
                      title={t.recolorTo(c.label)}
                      aria-label={t.recolorTo(c.label)}
                      onClick={() => handleRecolorSelected(c.value)}
                    />
                  ))}
                  {customInkColors.map((hex) => (
                    <button
                      key={`custom-${hex}`}
                      type="button"
                      className="color-dot small-dot"
                      style={{ backgroundColor: hex }}
                      title={t.recolorTo(hex)}
                      aria-label={t.recolorTo(hex)}
                      onClick={() => handleRecolorSelected(hex)}
                    />
                  ))}
                </div>
                <span className="pen-divider" />
                <button type="button" className="mini-pill-btn" onClick={handleDuplicateSelected}>
                  <Copy size={13} />
                  <span>{t.duplicateBtn}</span>
                </button>
                <button
                  type="button"
                  className="mini-pill-btn danger-outline"
                  onClick={handleDeleteSelected}
                >
                  <Trash2 size={13} />
                  <span>{t.deleteSelectedBtn}</span>
                </button>
                <button
                  type="button"
                  className="icon-tiny-btn"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setSelectedPageId(null);
                  }}
                  title={t.clearSelection}
                  aria-label={t.clearSelection}
                >
                  <X size={15} />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {capacityHint && <div className="inline-hint">{capacityHint}</div>}

      <div ref={viewportWrapRef} className="canvas-viewport-wrap">
        {floatingToast && (
          <div className="canvas-floating-toast" role="status">
            {floatingToast}
          </div>
        )}

        {!infinite && edgeSwipe && (
          <div
            className={`swipe-edge-indicator ${
              edgeSwipe.dir === 'prev' ? 'is-left' : 'is-right'
            } ${edgeSwipe.dir === 'add' ? 'is-add' : ''} ${edgeSwipe.ready ? 'is-ready' : ''}`}
            role="status"
            aria-live="polite"
          >
            {edgeSwipe.dir === 'prev' ? (
              <>
                <ChevronLeft size={16} />
                <span>{t.swipePrevReady}</span>
              </>
            ) : edgeSwipe.dir === 'next' ? (
              <>
                <span>{t.swipeNextReady}</span>
                <ChevronRight size={16} />
              </>
            ) : (
              <>
                <Plus size={16} />
                <span>{edgeSwipe.ready ? t.swipeAddReady : t.swipeAddPull}</span>
              </>
            )}
          </div>
        )}

        {infinite ? (
          <div ref={infiniteFrameRef} className="infinite-board-frame">
            <canvas
              ref={infiniteCanvasRef}
              className={`handwriting-canvas ${tool === 'pan' ? 'cursor-grab' : ''}`}
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => handlePointerDown(page, activePageIndex, e)}
              onPointerMove={(e) => handlePointerMove(page, e)}
              onPointerUp={(e) => finishPointer(page, e)}
              onPointerCancel={(e) => finishPointer(page, e)}
            />
            {page.strokes.length === 0 && (
              <div className="canvas-placeholder" aria-hidden="true">
                {t.placeholderInfinite}
              </div>
            )}
          </div>
        ) : (
          <div className="canvas-zoom-viewport">
            <div className={isVerticalMulti ? 'vertical-pages-stack' : 'single-page-stack'}>
              {renderedPages.map((p, idx) => {
                const actualIndex = isVerticalMulti ? idx : activePageIndex;
                const shouldMount =
                  !isVerticalMulti ||
                  renderedPages.length <= 8 ||
                  Math.abs(actualIndex - activePageIndex) <= 2 ||
                  observedPageIds.has(p.id);
                return (
                  <PagedCanvasTile
                    key={p.id}
                    page={p}
                    pageIndex={actualIndex}
                    totalPages={isVerticalMulti ? renderedPages.length : (pages?.length || 1)}
                    isActive={actualIndex === activePageIndex}
                    showPageHeader={isVerticalMulti && (renderedPages.length > 1 || Boolean(p.label))}
                    shouldMountCanvas={shouldMount}
                    zoom={zoom}
                    theme={theme}
                    handDragPenWrite={handDragPenWrite}
                    registerSlot={registerSlot}
                    registerCanvas={registerCanvas}
                    onBgImageReady={handleBgImageReady}
                    onRequestRedraw={handleTileRequestRedraw}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishPointer}
                    onRelinkPdf={onRelinkPdf}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
