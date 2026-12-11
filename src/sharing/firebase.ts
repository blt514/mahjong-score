/**
 * Firebase とのやり取り。共有を始めたときと、見る画面を開いたときだけ読み込む（client.ts から動的に読み込む）。
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import {
  connectDatabaseEmulator,
  forceWebSockets,
  getDatabase,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  type Database,
} from 'firebase/database';
import type { ShareView } from '../domain/share';
import { FIREBASE_CONFIG } from './firebaseConfig';

/**
 * 開発中、設定値がないとき、または「--mode emulator」で起動したときは、手元のエミュレーター（demo- のプロジェクト）を使う。
 * 本番のビルドでは DEV が false なので、いつも本番の設定値を使う
 */
const EMULATOR = import.meta.env.DEV && (FIREBASE_CONFIG === null || import.meta.env.MODE === 'emulator');
const EMULATOR_PROJECT = 'demo-mahjong-score';

let app: FirebaseApp | null = null;
let db: Database | null = null;
let userPromise: Promise<User> | null = null;

function init(): { app: FirebaseApp; db: Database } {
  if (app && db) return { app, db };
  // 予備のつなぎ方（ロングポーリング）は外のスクリプトを読み込むため、CSP（script-src 'self'）で止まる。WebSocket だけを使う
  forceWebSockets();
  if (EMULATOR) {
    app = initializeApp({
      apiKey: 'demo-key',
      projectId: EMULATOR_PROJECT,
      databaseURL: `http://127.0.0.1:9000?ns=${EMULATOR_PROJECT}`,
    });
    db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true });
  } else {
    if (!FIREBASE_CONFIG) throw new Error('Firebase の設定がありません');
    app = initializeApp(FIREBASE_CONFIG);
    db = getDatabase(app);
  }
  return { app, db };
}

/** 匿名でログインする（前回のログインが残っていれば、それを使う） */
export function signIn(): Promise<User> {
  if (userPromise) return userPromise;
  const auth = getAuth(init().app);
  userPromise = new Promise<User>((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      stop();
      if (user) resolve(user);
      else signInAnonymously(auth).then((c) => resolve(c.user), reject);
    });
  }).catch((e) => {
    userPromise = null;
    throw e;
  });
  return userPromise;
}

const roomRef = (roomId: string) => ref(init().db, `rooms/${roomId}`);

/** 部屋に今の状況を書く（なければ作る） */
export async function writeRoom(roomId: string, view: ShareView): Promise<void> {
  const user = await signIn();
  await set(roomRef(roomId), { owner: user.uid, updatedAt: serverTimestamp(), view });
}

/** 部屋を消す */
export async function deleteRoom(roomId: string): Promise<void> {
  await signIn();
  await remove(roomRef(roomId));
}

/** 書き込みが規則で断られたか（匿名の利用者が変わったときなど） */
export function isPermissionDenied(e: unknown): boolean {
  const s = String((e as { code?: string; message?: string })?.code ?? (e as Error)?.message ?? e);
  return /permission[_ -]?denied/i.test(s);
}

export interface RoomSnapshot {
  /** 部屋の中身（部屋がない・読めないときは null） */
  view: unknown;
  updatedAt: number | null;
}

/** 部屋を見続ける。読めないとき（消えた・24時間たった）も、中身 null として知らせる */
export function watchRoom(roomId: string, onData: (s: RoomSnapshot) => void, onError: (e: unknown) => void): () => void {
  let stop: (() => void) | null = null;
  let cancelled = false;
  signIn().then(
    () => {
      if (cancelled) return;
      stop = onValue(
        roomRef(roomId),
        (snap) => {
          const v = snap.val() as { view?: unknown; updatedAt?: unknown } | null;
          onData({ view: v?.view ?? null, updatedAt: typeof v?.updatedAt === 'number' ? v.updatedAt : null });
        },
        (e) => (isPermissionDenied(e) ? onData({ view: null, updatedAt: null }) : onError(e)),
      );
    },
    (e) => !cancelled && onError(e),
  );
  return () => {
    cancelled = true;
    stop?.();
  };
}

/** このスマホが Firebase とつながっているか */
export function watchConnected(cb: (connected: boolean) => void): () => void {
  return onValue(ref(init().db, '.info/connected'), (snap) => cb(snap.val() === true));
}
