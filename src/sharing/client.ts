/**
 * 共有の入り口。Firebase のプログラムは大きいので、使うときだけ読み込む。
 */
import { FIREBASE_CONFIG } from './firebaseConfig';

/** 共有の機能を出すか（設定値があるとき。開発中は手元のエミュレーターで試せる） */
export const SHARING_AVAILABLE = FIREBASE_CONFIG !== null || import.meta.env.DEV;

export const loadFirebase = () => import('./firebase');
