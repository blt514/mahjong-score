import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WatchRoot } from './components/WatchScreen';
import { parseWatchHash } from './domain/share';
import './styles.css';
import { pruneAllBackups } from './storage/persist';
import { installViewportFix } from './viewport';

// iOS Safari のピンチ拡大を止める（ダブルタップ拡大は CSS の touch-action で止める）
document.addEventListener('gesturestart', (e) => e.preventDefault());

installViewportFix();
// 前の版で溜まった退避コピー（壊れたデータ・読み込み前の対局など）を、種類ごとに新しい数件だけにする
pruneAllBackups();

// 「#watch=部屋番号」なら、参加者の見るだけの画面を開く（この分かれ道は、保存したデータを読むより前に置く）
const watch = parseWatchHash(location.hash);
// 開いたまま「#watch=…」が変わった・付いた・外れたときは、読み込み直して画面を切り替える
window.addEventListener('hashchange', () => {
  if (parseWatchHash(location.hash) !== watch) location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {watch !== undefined ? (
      <WatchRoot roomId={watch} />
    ) : (
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    )}
  </StrictMode>,
);
