import { useEffect, useState } from 'react';
import { watchUrl } from '../domain/share';
import type { ShareStatus } from '../sharing/useShareHost';
import { Dialog } from './Dialog';

/** 卓のスマホ：観戦モード（始める前の注意、QR、やめる） */
export function ShareDialog({
  deg,
  roomId,
  status,
  notice,
  onStart,
  onStop,
  onClose,
}: {
  deg: number;
  roomId: string | null;
  status: ShareStatus;
  notice?: string;
  onStart: () => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const url = roomId ? watchUrl(location.origin + location.pathname, roomId) : '';
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void import('qrcode').then((q) =>
      q.toDataURL(url, { margin: 2, width: 480, errorCorrectionLevel: 'M' }).then((d) => !cancelled && setQr(d)),
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (!roomId) {
    return (
      <Dialog
        deg={deg}
        title="観戦モード"
        onClose={onClose}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>
              やめる
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={starting}
              onClick={() => {
                setStarting(true);
                onStart();
              }}
            >
              始める
            </button>
          </>
        }
      >
        <p>打っている人も見ている人も、自分のスマホで今の点数と直前の出来事を見られるようにします（見るだけで、入力はこのスマホだけ）。</p>
        <p className="share-warning">
          名前と点数が Google のサーバーを通ります。URL を知っている人は誰でも見られるので、広く送らないでください。
        </p>
        <p className="hint">共有をやめるか、対局を終了して集計すると、データは消します。切り忘れても、最後に送ってから12時間たつと、次にアプリを開いたときにやめて消します。</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      deg={deg}
      title="観戦モード"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onStop}>
            共有をやめる
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            閉じる
          </button>
        </>
      }
    >
      {/* 縦長では上から順に並べる。高さが足りないとき（横向き）は、QR を左、文を右に並べる（styles.css） */}
      <div className="share-layout">
        {notice && <p className="rest-band share-notice">{notice}</p>}
        <p className="share-lead">スマホのカメラで読み取ってください</p>
        <div className="share-qr">{qr ? <img src={qr} alt="見る画面の QR コード" /> : <span>QR を作っています…</span>}</div>
        <div className="share-url">
          <code>{url}</code>
          <button type="button" className="btn small" onClick={copy}>
            {copied ? 'コピーしました' : 'URL をコピー'}
          </button>
        </div>
        <p className="hint share-status">
          {status === 'error'
            ? '⚠ 送れていません。ネットにつながっているか確かめてください'
            : status === 'sent'
              ? '点数が動くと、参加者の画面も変わります'
              : '送っています…'}
        </p>
      </div>
    </Dialog>
  );
}
