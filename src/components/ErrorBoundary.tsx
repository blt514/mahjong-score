import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BACKUP_KEEP, pruneBackups } from '../storage/persist';

/** 退避して消すデータ（過去の結果と参加者一覧は残す） */
const RESET_KEYS = ['mjsk.game', 'mjsk.session'];

/**
 * 画面を描く途中でエラーが出たときに、真っ白にせず、データを退避して初めからやり直せるようにする。
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  private reset = () => {
    const now = Date.now();
    try {
      for (const key of RESET_KEYS) {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          // 古い退避コピーを消してから書く（溜まって保存の容量が埋まらないように）
          pruneBackups(localStorage, `${key}.error.`, BACKUP_KEEP - 1);
          localStorage.setItem(`${key}.error.${now}`, raw);
          localStorage.removeItem(key);
        }
      }
    } catch {
      // 保存できない環境でも再読み込みは行う
    }
    location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="error-screen" role="alert">
        <h1>表示できませんでした</h1>
        <p>
          保存されている対局データに、読み取れない内容が含まれている可能性があります。下のボタンで、今の対局と今日の集計を別の場所に退避してから、初めからやり直せます。過去の結果と参加者一覧は消えません。
        </p>
        <button type="button" className="btn primary wide" onClick={this.reset}>
          データを退避して初めから
        </button>
        <button type="button" className="btn wide" onClick={() => location.reload()}>
          もう一度読み込む
        </button>
      </div>
    );
  }
}
