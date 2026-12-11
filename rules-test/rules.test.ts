/**
 * データベースの規則のテスト。Firebase のエミュレーター（手元で動く Firebase）で動かす。
 * 実行：npm run test:rules（Java が必要。本物のプロジェクトにはつながらない demo- の ID を使う）
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT = 'demo-mahjong-score';
const ROOM = 'AAAAAAAAAAAAAAAAAAAAAA';
let env: RulesTestEnvironment;

const view = () => ({
  v: 2,
  players: 3,
  roundIndex: 0,
  startDealer: 0,
  gameNo: 1,
  honba: 0,
  kyotaku: 0,
  ended: false,
  last: '',
  n: 1,
  rules: { startingPoints: 35000, returnPoints: 40000, uma: [15, 0, -15] },
  seats: {
    '0': { name: 'あきら', score: 35000, riichi: false, delta: 0 },
    '1': { name: 'ぶん', score: 35000, riichi: false, delta: 0 },
    '2': { name: '', score: 35000, riichi: false, delta: 0 },
  },
});
const room = (owner: string, v: object = view()) => ({ owner, updatedAt: serverTimestamp(), view: v });
const db = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
const at = (uid: string | null, id = ROOM) => ref(db(uid), `rooms/${id}`);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    database: { rules: readFileSync('database.rules.json', 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearDatabase());

/** 規則を通さずに部屋を置く（古い部屋を作るため） */
const seed = (data: object, id = ROOM) =>
  env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `rooms/${id}`), data));

describe('作る・書く', () => {
  it('ログインした人は、自分を持ち主にして部屋を作れる', async () => {
    await assertSucceeds(set(at('host'), room('host')));
  });
  it('ログインしていない人は作れない', async () => {
    await assertFails(set(at(null), room('host')));
  });
  it('ほかの人を持ち主にしては作れない', async () => {
    await assertFails(set(at('host'), room('other')));
  });
  it('持ち主は書き換えられる。ほかの人は書けない', async () => {
    await set(at('host'), room('host'));
    await assertSucceeds(set(at('host'), room('host', { ...view(), honba: 1 })));
    await assertFails(set(at('other'), room('other')));
    await assertFails(update(at('other'), { updatedAt: serverTimestamp() }));
  });
  it('持ち主を書き換えられない', async () => {
    await set(at('host'), room('host'));
    await assertFails(set(at('host'), room('other')));
  });
  it('部屋番号の形が違えば断る', async () => {
    await assertFails(set(at('host', 'short'), room('host')));
  });
  it('時刻がサーバーの時刻でなければ断る', async () => {
    await assertFails(set(at('host'), { owner: 'host', updatedAt: 123, view: view() }));
  });
  it('余計な項目・長すぎる名前・5つ目の席は断る', async () => {
    await assertFails(set(at('host'), { ...room('host'), extra: 1 }));
    await assertFails(set(at('host'), room('host', { ...view(), extra: 1 })));
    const v = view();
    await assertFails(set(at('host'), room('host', { ...v, seats: { ...v.seats, '0': { ...v.seats['0'], name: 'あ'.repeat(9) } } })));
    await assertFails(set(at('host'), room('host', { ...v, seats: { ...v.seats, '4': v.seats['0'] } })));
    await assertFails(set(at('host'), room('host', { ...v, last: 'あ'.repeat(201) })));
  });
  it('新しい項目の範囲と形を確かめる', async () => {
    const v = view();
    await assertSucceeds(set(at('host'), room('host', v)));
    await assertFails(set(at('host'), room('host', { ...v, v: 1 })));
    await assertFails(set(at('host'), room('host', { ...v, players: 5 })));
    await assertFails(set(at('host'), room('host', { ...v, roundIndex: 16 })));
    await assertFails(set(at('host'), room('host', { ...v, n: 10000 })));
    await assertFails(set(at('host'), room('host', { ...v, rules: { ...v.rules, uma: [15, 0, -15, 0, 0] } })));
    await assertFails(set(at('host'), room('host', { ...v, rules: { ...v.rules, uma: [2000, 0, -2000] } })));
    await assertFails(set(at('host'), room('host', { ...v, rules: { ...v.rules, extra: 1 } })));
    await assertFails(set(at('host'), room('host', { ...v, seats: { ...v.seats, '0': { ...v.seats['0'], wind: '東' } } })));
  });
});

describe('読む', () => {
  it('ログインした人は、部屋番号を知っていれば読める', async () => {
    await set(at('host'), room('host'));
    await assertSucceeds(get(at('viewer')));
  });
  it('ログインしていない人は読めない', async () => {
    await set(at('host'), room('host'));
    await assertFails(get(at(null)));
  });
  it('部屋の一覧は誰も読めない', async () => {
    await set(at('host'), room('host'));
    await assertFails(get(ref(db('viewer'), 'rooms')));
    await assertFails(get(ref(db('host'), 'rooms')));
  });
  it('24時間以上更新のない部屋は読めない', async () => {
    await seed({ owner: 'host', updatedAt: Date.now() - 25 * 3600_000, view: view() });
    await assertFails(get(at('host')));
  });
});

describe('消す', () => {
  it('持ち主は消せる。ほかの人は消せない', async () => {
    await set(at('host'), room('host'));
    await assertFails(remove(at('other')));
    await assertSucceeds(remove(at('host')));
  });
  it('24時間以上更新のない部屋は、誰でも消せる', async () => {
    await seed({ owner: 'gone', updatedAt: Date.now() - 25 * 3600_000, view: view() });
    await assertSucceeds(remove(at('anyone')));
  });
  it('ログインしていない人は消せない', async () => {
    await seed({ owner: 'gone', updatedAt: Date.now() - 25 * 3600_000, view: view() });
    await assertFails(remove(at(null)));
  });
});
