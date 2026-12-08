'use client';

/** ブラウザの印刷画面を開く(「PDFに保存」でPDFにできる) */
export function PrintButton() {
  return (
    <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => window.print()}>
      印刷・PDFで保存
    </button>
  );
}
