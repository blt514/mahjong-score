/**
 * iPhone のホーム画面アプリ（ステータスバーを透過）では、height:100% や inset:0 の高さが
 * 「画面の高さ − ステータスバー」になり、画面の下に空きができる。
 * ホーム画面アプリのときだけ、画面の実際の高さを CSS 変数 --app-h に入れて補う。
 */

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/** iPhone・iPad か（iPadOS は Mac として名乗るので、タッチ点の数で見分ける） */
export function isIOS(ua: string = navigator.userAgent, platform: string = navigator.platform, touchPoints: number = navigator.maxTouchPoints): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

/** iPhone 向けの高さの補正を使うか（Android では画面の高さにナビゲーションの分まで入り、下がはみ出すため使わない） */
function wantsIosFix(): boolean {
  return isStandalone() && isIOS();
}

/** 指定した CSS の高さを持つ見えない要素を置いて、実際の高さ（px）を測る */
function probeHeight(css: string): number {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;top:0;left:0;width:1px;visibility:hidden;pointer-events:none;height:${css}`;
  document.body.appendChild(el);
  const h = el.getBoundingClientRect().height;
  el.remove();
  return Math.round(h);
}

/** 縦向きで、横幅が画面の横幅と同じか */
function isPortraitFullWidth(): boolean {
  return window.innerHeight > window.innerWidth && Math.abs(window.innerWidth - screen.width) <= 1;
}

/** iPhone・iPad のホーム画面アプリのときに使う高さ（px）。それ以外は null */
export function computeAppHeight(): number | null {
  if (!wantsIosFix()) return null;
  const candidates = [window.innerHeight, probeHeight('100lvh'), probeHeight('100vh')];
  if (isPortraitFullWidth()) candidates.push(screen.height);
  const h = Math.max(...candidates.filter((n) => Number.isFinite(n) && n > 0));
  return Number.isFinite(h) ? h : null;
}

function apply() {
  const h = computeAppHeight();
  document.documentElement.classList.toggle('ios-app', wantsIosFix());
  const root = document.documentElement.style;
  if (h) root.setProperty('--app-h', `${h}px`);
  else root.removeProperty('--app-h');
}

export function installViewportFix() {
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') apply();
  });
}

function safeArea(side: 'top' | 'right' | 'bottom' | 'left'): number {
  return probeHeight(`env(safe-area-inset-${side}, 0px)`);
}

/** 設定画面の「画面の寸法」に出す値 */
export function viewportReport(): string {
  const appH = getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim() || '（なし）';
  return [
    `ホーム画面アプリ: ${isStandalone() ? 'はい' : 'いいえ'}`,
    `iOS: ${isIOS() ? 'はい' : 'いいえ'}`,
    `innerWidth×innerHeight: ${window.innerWidth}×${window.innerHeight}`,
    `screen: ${screen.width}×${screen.height}`,
    `100vh: ${probeHeight('100vh')} / 100lvh: ${probeHeight('100lvh')} / 100dvh: ${probeHeight('100dvh')} / 100%: ${probeHeight('100%')}`,
    `--app-h: ${appH}`,
    `セーフエリア 上${safeArea('top')} 右${safeArea('right')} 下${safeArea('bottom')} 左${safeArea('left')}`,
  ].join('\n');
}
