/**
 * Firebase の設定値（Firebase のコンソールの「ウェブアプリ」に出る値）。
 * 公開してよい値で、守りはデータベースの規則（database.rules.json）と apiKey の制限で行う。
 * まだ設定していないときは null（共有の機能を出さない。開発中は手元のエミュレーターを使う）。
 */
export interface FirebaseSettings {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  appId: string;
}

export const FIREBASE_CONFIG: FirebaseSettings | null = null;
