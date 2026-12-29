import { getCurrentLocale } from '../i18n';

export type StoredAssetKind = 'page-bg' | 'pdf-file' | 'template';

export interface StoredAssetRecord {
  id: string;
  kind: StoredAssetKind;
  mimeType: string;
  name?: string;
  dataUrl?: string;
  blob?: Blob;
  createdAt: number;
}

const DB_NAME = 'qingzhi-media-assets-v1';
const STORE_NAME = 'assets';

const dataUrlCache = new Map<string, string>();
const imageCache = new Map<string, HTMLImageElement>();

function localizedErr(zh: string, en: string): Error {
  return new Error(getCurrentLocale() === 'en' ? en : zh);
}

function openAssetDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(localizedErr('当前浏览器不支持本地大文件存储。', 'Local file storage is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || localizedErr('打开本地媒体存储失败', 'Could not open local media storage.'));
  });
}

export function makeAssetId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function saveAssetDataUrl(
  id: string,
  kind: StoredAssetKind,
  dataUrl: string,
  mimeType: string,
  name?: string
): Promise<void> {
  dataUrlCache.set(id, dataUrl);
  imageCache.delete(id);
  const db = await openAssetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredAssetRecord = {
      id,
      kind,
      mimeType,
      name,
      dataUrl,
      createdAt: Date.now(),
    };
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error || localizedErr('保存页面底图失败', 'Could not save page image.'));
  });
}

export async function saveAssetBlob(
  id: string,
  kind: StoredAssetKind,
  blob: Blob,
  name?: string
): Promise<void> {
  const db = await openAssetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredAssetRecord = {
      id,
      kind,
      mimeType: blob.type || 'application/octet-stream',
      name,
      blob,
      createdAt: Date.now(),
    };
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error || localizedErr('保存文档失败', 'Could not save document locally.'));
  });
}

export async function getAsset(id: string): Promise<StoredAssetRecord | null> {
  if (!id) return null;
  try {
    const db = await openAssetDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredAssetRecord | undefined) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAssetDataUrl(id: string): Promise<string | null> {
  if (!id) return null;
  const cached = dataUrlCache.get(id);
  if (cached) return cached;
  const rec = await getAsset(id);
  if (!rec) return null;
  if (rec.dataUrl) {
    dataUrlCache.set(id, rec.dataUrl);
    return rec.dataUrl;
  }
  if (rec.blob) {
    const url = await blobToDataUrl(rec.blob);
    dataUrlCache.set(id, url);
    return url;
  }
  return null;
}

export async function loadAssetImage(id: string): Promise<HTMLImageElement | null> {
  if (!id) return null;
  const cachedImg = imageCache.get(id);
  if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
    return cachedImg;
  }
  const dataUrl = await getAssetDataUrl(id);
  if (!dataUrl) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(id, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function listCustomTemplates(): Promise<StoredAssetRecord[]> {
  try {
    const db = await openAssetDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const all = (req.result as StoredAssetRecord[]) || [];
        resolve(
          all
            .filter((r) => r.kind === 'template' && Boolean(r.dataUrl))
            .sort((a, b) => b.createdAt - a.createdAt)
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteAsset(id: string): Promise<void> {
  dataUrlCache.delete(id);
  imageCache.delete(id);
  try {
    const db = await openAssetDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failure
  }
}

export interface PortableMediaEntry {
  id: string;
  kind: StoredAssetKind;
  mimeType: string;
  name?: string;
  dataUrl: string;
}

const MAX_PORTABLE_BACKUP_BYTES = 18 * 1024 * 1024; // 18 MB safe iPad ceiling

export async function exportPortableMediaAssets(
  assetIds: string[]
): Promise<PortableMediaEntry[]> {
  const uniqueIds = Array.from(new Set(assetIds.filter(Boolean)));
  const entries: PortableMediaEntry[] = [];
  let totalBytes = 0;

  for (const id of uniqueIds) {
    const rec = await getAsset(id);
    if (!rec) continue;
    const dataUrl = rec.dataUrl || (rec.blob ? await blobToDataUrl(rec.blob) : '');
    if (!dataUrl) continue;
    if (totalBytes + dataUrl.length > MAX_PORTABLE_BACKUP_BYTES) continue;
    totalBytes += dataUrl.length;
    entries.push({
      id: rec.id,
      kind: rec.kind,
      mimeType: rec.mimeType,
      name: rec.name,
      dataUrl,
    });
  }
  return entries;
}

export async function importPortableMediaAssets(
  entries: PortableMediaEntry[]
): Promise<void> {
  for (const item of entries) {
    if (!item || typeof item.id !== 'string' || typeof item.dataUrl !== 'string') continue;
    if (!item.dataUrl.startsWith('data:')) continue;
    if (item.kind === 'pdf-file') {
      const blob = dataUrlToBlob(item.dataUrl);
      await saveAssetBlob(item.id, 'pdf-file', blob, item.name);
    } else {
      await saveAssetDataUrl(
        item.id,
        item.kind === 'template' ? 'template' : 'page-bg',
        item.dataUrl,
        item.mimeType || 'image/jpeg',
        item.name
      );
    }
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(reader.error || localizedErr('读取文件失败', 'Could not read file.'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const match = header.match(/data:([^;]+)/);
  const mime = match ? match[1] : 'application/octet-stream';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
