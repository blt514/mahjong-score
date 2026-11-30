import { useEffect, useState } from 'react';

export type WakeLockStatus = 'idle' | 'active' | 'unsupported' | 'failed';

/**
 * 画面が自動で消えないようにする。
 * 画面が裏に回ると解除されるので、表に戻ったときに取り直す。
 */
export function useWakeLock(enabled: boolean): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>('idle');

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      return;
    }
    if (!('wakeLock' in navigator)) {
      setStatus('unsupported');
      return;
    }
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const s = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await s.release();
          return;
        }
        sentinel = s;
        setStatus('active');
        s.addEventListener('release', () => {
          if (!cancelled) setStatus('idle');
        });
      } catch {
        if (!cancelled) setStatus('failed');
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && (sentinel === null || sentinel.released)) void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    // iOS ではユーザー操作の直後でないと取れないことがあるので、タップ時にも取り直す
    document.addEventListener('pointerup', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('pointerup', onVisibility);
      void sentinel?.release().catch(() => undefined);
    };
  }, [enabled]);

  return status;
}
