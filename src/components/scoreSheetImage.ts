import { APP_VERSION } from '../appVersion';
import { formatPoints } from '../domain/game';
import {
  formatPeriod,
  formatRate,
  placeLabel,
  summarize,
  type DateDisplay,
  type Session,
} from '../domain/session';

/** 画像の配色（白地で読みやすい色） */
const C = {
  bg: '#ffffff',
  text: '#1c2330',
  dim: '#5b6677',
  line: '#d5dbe3',
  zebra: '#f4f6f9',
  totalBg: '#eaf3ee',
  plus: '#1b7a43',
  minus: '#c62828',
  accent: '#a86a00',
};

const FONT = "'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic UI', system-ui, sans-serif";
const WIDTH = 1080;
const PAD = 48;

const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT}`;

/** 幅に収まるよう、はみ出す文字を「…」にする */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  // 長い文字列でも固まらないよう、収まる長さを二分探索で探す
  let lo = 1;
  let hi = Math.min(text.length, 200);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}

/** 集計を白地の PNG 画像にする（横幅1080px、全員分を1枚に入れる） */
export async function renderScoreSheet(session: Session, dateDisplay: DateDisplay): Promise<Blob> {
  const sum = summarize(session);
  const cols = sum.columns;
  const n = Math.max(cols.length, 1);
  const games = session.games;
  const inner = WIDTH - PAD * 2;

  // 列幅と文字の大きさ（人数が多いと小さくする）
  const firstCol = 90;
  const colW = (inner - firstCol) / n;
  const cellFont = Math.max(20, Math.min(34, colW * 0.3));
  const headFont = Math.max(18, Math.min(28, colW * 0.24));
  const rowH = Math.round(cellFont * 2.1);

  const period = formatPeriod(session, dateDisplay);
  const rankRowH = 64;
  const statRowH = 64;

  // 高さを先に計算する
  let height = PAD;
  height += 60; // 見出し
  height += period ? 44 : 0;
  height += 30;
  height += sum.ranking.length * rankRowH + 30;
  height += 44; // 収支表の見出し
  height += rowH * (games.length + 2) + 40;
  height += 44; // 成績表の見出し
  height += statRowH * (cols.length + 1) + 30;
  height += 44; // リーチの表の見出し
  height += statRowH * (cols.length + 1) + 30;
  height += 60 + PAD; // 注記

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を作れませんでした');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.textBaseline = 'middle';

  let y = PAD;
  // 見出し
  ctx.fillStyle = C.text;
  ctx.font = font(48, 700);
  ctx.textAlign = 'left';
  ctx.fillText('今日の結果', PAD, y + 28);
  ctx.font = font(30);
  ctx.fillStyle = C.dim;
  ctx.textAlign = 'right';
  ctx.fillText(`${games.length}回`, WIDTH - PAD, y + 30);
  y += 60;
  if (period) {
    ctx.textAlign = 'left';
    ctx.font = font(28);
    ctx.fillText(period, PAD, y + 20);
    y += 44;
  }
  y += 30;

  // 順位の一覧
  for (const p of sum.ranking) {
    ctx.fillStyle = C.zebra;
    ctx.fillRect(PAD, y + 4, inner, rankRowH - 8);
    ctx.textAlign = 'left';
    ctx.fillStyle = p.place === 1 ? C.accent : C.text;
    ctx.font = font(32, 700);
    ctx.fillText(placeLabel(p), PAD + 20, y + rankRowH / 2);
    ctx.fillStyle = C.text;
    ctx.font = font(34, 600);
    ctx.fillText(fit(ctx, p.name, inner * 0.45), PAD + 190, y + rankRowH / 2);
    ctx.textAlign = 'right';
    ctx.font = font(44, 700);
    ctx.fillStyle = p.total > 0 ? C.plus : p.total < 0 ? C.minus : C.text;
    ctx.fillText(formatPoints(p.total), WIDTH - PAD - 20, y + rankRowH / 2);
    y += rankRowH;
  }
  y += 30;

  // 収支表
  ctx.textAlign = 'left';
  ctx.fillStyle = C.text;
  ctx.font = font(30, 700);
  ctx.fillText('収支', PAD, y + 18);
  ctx.font = font(20);
  ctx.fillStyle = C.dim;
  ctx.textAlign = 'right';
  ctx.fillText('太字＝1着　空欄＝休み　途中＝途中終了', WIDTH - PAD, y + 20);
  y += 44;
  const tableTop = y;
  const colX = (i: number) => PAD + firstCol + colW * i;
  // 見出しの行
  ctx.fillStyle = C.zebra;
  ctx.fillRect(PAD, y, inner, rowH);
  ctx.fillStyle = C.text;
  ctx.font = font(headFont, 700);
  ctx.textAlign = 'center';
  ctx.fillText('回', PAD + firstCol / 2, y + rowH / 2);
  cols.forEach((p, i) => ctx.fillText(fit(ctx, p.name, colW - 10), colX(i) + colW / 2, y + rowH / 2));
  y += rowH;
  // 各回
  games.forEach((g, gi) => {
    if (gi % 2 === 1) {
      ctx.fillStyle = C.zebra;
      ctx.fillRect(PAD, y, inner, rowH);
    }
    ctx.fillStyle = C.text;
    ctx.textAlign = 'center';
    ctx.font = font(cellFont * 0.9, 600);
    ctx.fillText(String(gi + 1), PAD + firstCol / 2, y + rowH / 2 - (g.partial ? 10 : 0));
    if (g.partial) {
      ctx.font = font(16);
      ctx.fillStyle = C.dim;
      ctx.fillText('途中', PAD + firstCol / 2, y + rowH / 2 + 18);
    }
    cols.forEach((p, i) => {
      const r = g.results.find((x) => x.key === p.key);
      if (!r) return;
      ctx.textAlign = 'right';
      ctx.font = font(cellFont, r.rank === 1 ? 800 : 500);
      ctx.fillStyle = r.points > 0 ? C.plus : r.points < 0 ? C.minus : C.text;
      ctx.fillText(formatPoints(r.points), colX(i) + colW - 12, y + rowH / 2);
    });
    y += rowH;
  });
  // 合計の行
  ctx.fillStyle = C.totalBg;
  ctx.fillRect(PAD, y, inner, rowH);
  ctx.fillStyle = C.text;
  ctx.textAlign = 'center';
  ctx.font = font(headFont, 700);
  ctx.fillText('合計', PAD + firstCol / 2, y + rowH / 2);
  cols.forEach((p, i) => {
    ctx.textAlign = 'right';
    ctx.font = font(cellFont * 1.1, 800);
    ctx.fillStyle = p.total > 0 ? C.plus : p.total < 0 ? C.minus : C.text;
    ctx.fillText(formatPoints(p.total), colX(i) + colW - 12, y + rowH / 2);
  });
  // 罫線
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  for (let r = 0; r <= games.length + 2; r++) {
    const ly = tableTop + rowH * r;
    ctx.beginPath();
    ctx.moveTo(PAD, ly);
    ctx.lineTo(WIDTH - PAD, ly);
    ctx.stroke();
  }
  for (let c = 0; c <= n; c++) {
    const lx = c === 0 ? PAD + firstCol : colX(c);
    ctx.beginPath();
    ctx.moveTo(lx, tableTop);
    ctx.lineTo(lx, y + rowH);
    ctx.stroke();
  }
  ctx.strokeStyle = C.text;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(WIDTH - PAD, y);
  ctx.stroke();
  y += rowH + 40;

  /** 成績・リーチの表（名前の列＋数の列）を描く */
  const drawStatTable = (title: string, legend: string, heads: string[], rows: string[][]) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = C.text;
    ctx.font = font(30, 700);
    ctx.fillText(title, PAD, y + 18);
    ctx.font = font(20);
    ctx.fillStyle = C.dim;
    ctx.textAlign = 'right';
    ctx.fillText(legend, WIDTH - PAD, y + 20);
    y += 44;
    const top = y;
    const nameW = 260;
    const sw = (inner - nameW) / heads.length;
    const sx = (i: number) => (i === 0 ? PAD : PAD + nameW + sw * (i - 1));
    ctx.fillStyle = C.zebra;
    ctx.fillRect(PAD, y, inner, statRowH);
    ctx.fillStyle = C.text;
    ctx.font = font(heads.some((h) => h.length > 4) ? 21 : 24, 700);
    ctx.textAlign = 'center';
    heads.forEach((h, i) => ctx.fillText(fit(ctx, h, sw - 8), sx(i + 1) + sw / 2, y + statRowH / 2));
    y += statRowH;
    cols.forEach((p, ri) => {
      if (ri % 2 === 1) {
        ctx.fillStyle = C.zebra;
        ctx.fillRect(PAD, y, inner, statRowH);
      }
      ctx.fillStyle = C.text;
      ctx.textAlign = 'left';
      ctx.font = font(28, 600);
      ctx.fillText(fit(ctx, p.name, nameW - 24), PAD + 16, y + statRowH / 2);
      ctx.textAlign = 'right';
      ctx.font = font(28, 500);
      rows[ri].forEach((v, i) => {
        ctx.fillStyle = v.endsWith('★') ? C.accent : C.text;
        ctx.fillText(v, sx(i + 1) + sw - 16, y + statRowH / 2);
      });
      y += statRowH;
    });
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    for (let r = 0; r <= cols.length + 1; r++) {
      const ly = top + statRowH * r;
      ctx.beginPath();
      ctx.moveTo(PAD, ly);
      ctx.lineTo(WIDTH - PAD, ly);
      ctx.stroke();
    }
    for (let c = 1; c <= heads.length; c++) {
      ctx.beginPath();
      ctx.moveTo(sx(c), top);
      ctx.lineTo(sx(c), y);
      ctx.stroke();
    }
    y += 30;
  };

  // 成績表
  drawStatTable(
    '成績',
    '★＝和了率がいちばん高い・放銃率がいちばん低い',
    ['局数', '和了', '和了率', '放銃', '放銃率'],
    cols.map((p) => [
      String(p.hands),
      String(p.wins),
      `${formatRate(p.wins, p.hands)}${sum.bestWinKeys.includes(p.key) ? '★' : ''}`,
      String(p.dealIns),
      `${formatRate(p.dealIns, p.hands)}${sum.bestDealInKeys.includes(p.key) ? '★' : ''}`,
    ]),
  );

  // リーチの表
  drawStatTable(
    'リーチ',
    'リーチ後＝リーチした局のうちの割合／—＝記録なし',
    ['リーチ回数', 'リーチ率', 'リーチ後和了率', 'リーチ後放銃率'],
    cols.map((p) => [
      p.riichiHands > 0 ? String(p.riichis) : '—',
      formatRate(p.riichis, p.riichiHands),
      formatRate(p.riichiWins, p.riichis),
      formatRate(p.riichiDealIns, p.riichis),
    ]),
  );

  // 注記
  ctx.textAlign = 'left';
  ctx.fillStyle = C.dim;
  ctx.font = font(20);
  ctx.fillText('数字は1000点単位（ウマ・オカ込み）。局数は和了と流局の数（途中流局は含みません）。', PAD, y + 14);
  ctx.textAlign = 'right';
  ctx.fillText(`点数計算モンパくん ${APP_VERSION}`, WIDTH - PAD, y + 44);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'),
  );
}

/** 画像のファイル名（例：麻雀結果_2026-12-01.png） */
export function imageFileName(session: Session): string {
  const d = new Date(session.startedAt);
  const p = (x: number) => String(x).padStart(2, '0');
  return `麻雀結果_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.png`;
}

/** iPhone なら共有シートを開き、使えなければダウンロードする */
export async function shareOrDownload(blob: Blob, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: fileName });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // 共有に失敗したらダウンロードに切り替える
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
