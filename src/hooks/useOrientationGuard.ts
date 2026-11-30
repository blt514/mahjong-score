import { useEffect, useState } from 'react';

/** スマホが横向きになっているか（縦向きに固定できない iOS 向けの案内に使う） */
const QUERY = '(orientation: landscape) and (max-height: 600px)';

export function useOrientationGuard(): boolean {
  const [landscape, setLandscape] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const onChange = () => setLandscape(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return landscape;
}
