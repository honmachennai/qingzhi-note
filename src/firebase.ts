import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreWithOfflineCache(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    // Fallback if browser blocks IndexedDB (e.g. private browsing) or already initialized
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreWithOfflineCache();
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function normalizeLocalhostIfNeeded(): boolean {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
    window.location.replace(url.toString());
    return true;
  }
  return false;
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export interface SignInOutcome {
  user: User | null;
  needsExternalWindow: boolean;
  errorMessage: string | null;
}

export async function signInWithGoogle(): Promise<SignInOutcome> {
  if (normalizeLocalhostIfNeeded()) {
    return { user: null, needsExternalWindow: false, errorMessage: null };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      user: null,
      needsExternalWindow: false,
      errorMessage: '现在平板没有联网，首次登录需要连一下网；登录过一次后，以后断网也能正常离线保存。',
    };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    return {
      user: result.user,
      needsExternalWindow: false,
      errorMessage: null,
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (POPUP_FALLBACK_CODES.has(code) || isEmbeddedPreview()) {
      const msg =
        code === 'auth/unauthorized-domain'
          ? '登录服务刚开通，请稍等半分钟后刷新页面，或点下方按钮在新窗口打开登录。'
          : '当前窗口拦住了登录弹窗，请点下方按钮在新窗口打开后登录。';
      return {
        user: null,
        needsExternalWindow: true,
        errorMessage: msg,
      };
    }

    return {
      user: null,
      needsExternalWindow: false,
      errorMessage: '登录没有完成，请再试一次。',
    };
  }
}

export async function signOutAccount(): Promise<void> {
  await firebaseSignOut(auth);
}
