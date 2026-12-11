import { useEffect, useState } from 'react';

/** メディアクエリに合っているか。変わったら描き直す */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

/** スマホが横向きになっているか（縦向きに固定できない iOS 向けの案内に使う） */
export function useOrientationGuard(): boolean {
  return useMediaQuery('(orientation: landscape) and (max-height: 600px)');
}

/** 画面が縦長か */
export function usePortraitViewport(): boolean {
  return useMediaQuery('(orientation: portrait)');
}
