import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import { PDFDocument } from 'pdf-lib';
import {
  createBlankPage,
  DEFAULT_PAGE_WIDTH,
  type NotebookPage,
  type ThemeMode,
} from '../types';
import {
  getAsset,
  loadAssetImage,
  makeAssetId,
  saveAssetBlob,
  saveAssetDataUrl,
} from './assetStore';
import { renderPageToOffscreenCanvas } from './paperRenderer';
import { getCurrentLocale, getStrings } from '../i18n';

GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

const MAX_PDF_IMPORT_PAGES = 40;
const TARGET_RENDER_WIDTH = 1400;

export interface PdfImportResult {
  pages: NotebookPage[];
  totalSourcePages: number;
  truncated: boolean;
  pdfDocId: string;
}

export async function importPdfFileToPages(
  file: File,
  onProgress?: (current: number, total: number) => void
): Promise<PdfImportResult> {
  const s = getStrings();
  const arrayBuffer = await file.arrayBuffer();
  const pdfDocId = makeAssetId('pdf');

  // Keep lossless original PDF bytes locally for crisp export later
  const originalBlob = new Blob([arrayBuffer], { type: 'application/pdf' });
  await saveAssetBlob(pdfDocId, 'pdf-file', originalBlob, file.name);

  const loadingTask = getDocument({
    data: new Uint8Array(arrayBuffer.slice(0)),
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });

  const pdf = await loadingTask.promise;
  const totalSourcePages = pdf.numPages;
  const importCount = Math.min(totalSourcePages, MAX_PDF_IMPORT_PAGES);
  const pages: NotebookPage[] = [];

  for (let pageNum = 1; pageNum <= importCount; pageNum += 1) {
    onProgress?.(pageNum, importCount);
    const pdfPage = await pdf.getPage(pageNum);
    const baseViewport = pdfPage.getViewport({ scale: 1 });
    const renderScale = Math.min(2.2, TARGET_RENDER_WIDTH / Math.max(baseViewport.width, 1));
    const viewport = pdfPage.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const bgAssetId = makeAssetId('pdfbg');
    await saveAssetDataUrl(bgAssetId, 'page-bg', dataUrl, 'image/jpeg', `${file.name}#${pageNum}`);

    const logicalHeight = Math.max(
      400,
      Math.min(3600, Math.round((DEFAULT_PAGE_WIDTH * baseViewport.height) / Math.max(baseViewport.width, 1)))
    );

    pages.push(
      createBlankPage('blank', '#FFFFFF', [], {
        height: logicalHeight,
        bgAssetId,
        pdfDocId,
        pdfPageNum: pageNum,
        label: s.pdfPageLabel(pageNum),
      })
    );
  }

  return {
    pages,
    totalSourcePages,
    truncated: totalSourcePages > MAX_PDF_IMPORT_PAGES,
    pdfDocId,
  };
}

/**
 * Re-binds a previously imported PDF file on another device so existing strokes align back onto the pages.
 */
export async function relinkPdfForPages(
  file: File,
  targetPdfDocId: string,
  pages: NotebookPage[],
  onProgress?: (current: number, total: number) => void
): Promise<NotebookPage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const originalBlob = new Blob([arrayBuffer], { type: 'application/pdf' });
  await saveAssetBlob(targetPdfDocId, 'pdf-file', originalBlob, file.name);

  const loadingTask = getDocument({
    data: new Uint8Array(arrayBuffer.slice(0)),
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  const pdf = await loadingTask.promise;

  const matching = pages.filter((p) => p.pdfDocId === targetPdfDocId && p.pdfPageNum);
  let done = 0;
  for (const p of matching) {
    done += 1;
    onProgress?.(done, matching.length);
    const num = p.pdfPageNum!;
    if (num < 1 || num > pdf.numPages) continue;
    const pdfPage = await pdf.getPage(num);
    const baseViewport = pdfPage.getViewport({ scale: 1 });
    const renderScale = Math.min(2.2, TARGET_RENDER_WIDTH / Math.max(baseViewport.width, 1));
    const viewport = pdfPage.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
    }
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const assetId = p.bgAssetId || makeAssetId('pdfbg');
    await saveAssetDataUrl(assetId, 'page-bg', dataUrl, 'image/jpeg', `${file.name}#${num}`);
  }

  return pages.map((p) => ({ ...p }));
}

export async function importImageAsset(
  file: File,
  kind: 'page-bg' | 'template'
): Promise<{ assetId: string; logicalHeight: number; name: string }> {
  const s = getStrings();
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(s.imgReadErr));
      el.src = imgUrl;
    });

    const maxW = 1500;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const assetId = makeAssetId(kind === 'template' ? 'tpl' : 'img');
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || s.imgDefaultTplName;
    await saveAssetDataUrl(assetId, kind, dataUrl, 'image/jpeg', cleanName);

    const logicalHeight = Math.max(
      450,
      Math.min(3400, Math.round((DEFAULT_PAGE_WIDTH * h) / Math.max(w, 1)))
    );
    return { assetId, logicalHeight, name: cleanName };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(getStrings().canvasExportErr));
          return;
        }
        blob.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
      },
      'image/png'
    );
  });
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.9): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(getStrings().canvasExportErr));
          return;
        }
        blob.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Exports all pages as a real multi-page PDF.
 * Pages backed by an imported PDF preserve their original lossless vector pages
 * with crisp transparent ink annotations overlaid directly on top.
 */
export async function exportAnnotatedPdf(
  title: string,
  pages: NotebookPage[],
  theme: ThemeMode,
  onProgress?: (current: number, total: number) => void
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const locale = getCurrentLocale();
  const s = getStrings(locale);
  const outPdf = await PDFDocument.create();
  const loadedSourcePdfs = new Map<string, PDFDocument | null>();

  for (let i = 0; i < pages.length; i += 1) {
    onProgress?.(i + 1, pages.length);
    const page = pages[i];

    // Lossless path for PDF-backed pages whose original file is cached locally
    let sourcePdf: PDFDocument | null = null;
    if (page.pdfDocId && page.pdfPageNum) {
      if (loadedSourcePdfs.has(page.pdfDocId)) {
        sourcePdf = loadedSourcePdfs.get(page.pdfDocId) || null;
      } else {
        const rec = await getAsset(page.pdfDocId);
        if (rec?.blob) {
          try {
            sourcePdf = await PDFDocument.load(await rec.blob.arrayBuffer(), {
              ignoreEncryption: true,
            });
          } catch {
            sourcePdf = null;
          }
        }
        loadedSourcePdfs.set(page.pdfDocId, sourcePdf);
      }
    }

    if (
      sourcePdf &&
      page.pdfPageNum &&
      page.pdfPageNum >= 1 &&
      page.pdfPageNum <= sourcePdf.getPageCount()
    ) {
      const [copiedPage] = await outPdf.copyPages(sourcePdf, [page.pdfPageNum - 1]);
      outPdf.addPage(copiedPage);

      if (page.strokes.length > 0) {
        const { width: pdfW, height: pdfH } = copiedPage.getSize();
        const overlayCanvas = renderPageToOffscreenCanvas(page, theme, null, {
          scale: 2,
          strokesOnly: true,
          locale,
        });
        const pngBytes = await canvasToPngBytes(overlayCanvas);
        const pngImage = await outPdf.embedPng(pngBytes);
        copiedPage.drawImage(pngImage, {
          x: 0,
          y: 0,
          width: pdfW,
          height: pdfH,
        });
      }
      continue;
    }

    // Standard notebook / Cornell / lined / grid / custom-template / photo page
    const bgImg = page.bgAssetId ? await loadAssetImage(page.bgAssetId) : null;
    const fullCanvas = renderPageToOffscreenCanvas(page, theme, bgImg, {
      scale: 1.8,
      strokesOnly: false,
      locale,
    });
    const jpgBytes = await canvasToJpegBytes(fullCanvas, 0.9);
    const jpgImage = await outPdf.embedJpg(jpgBytes);

    const ptWidth = 595.28; // Standard A4 width in PDF points
    const ptHeight = (ptWidth * page.height) / Math.max(page.width, 1);
    const pdfPage = outPdf.addPage([ptWidth, ptHeight]);
    pdfPage.drawImage(jpgImage, {
      x: 0,
      y: 0,
      width: ptWidth,
      height: ptHeight,
    });
  }

  const pdfBytes = await outPdf.save();
  const safeName = (title.trim() || s.defaultPdfName).replace(/[\\/:*?"<>|]/g, '_');
  const filename = `${safeName}.pdf`;
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });

  if (
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: safeName,
          files: [file],
        });
        return 'shared';
      }
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'name' in err &&
        String((err as { name?: unknown }).name) === 'AbortError'
      ) {
        return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
