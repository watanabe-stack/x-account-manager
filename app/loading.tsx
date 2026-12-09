// 画面の切り替え中、すぐに「読み込み中」を出す(押しても反応がないように見えるのを防ぐ)
export default function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden /> 読み込み中…
    </div>
  );
}
