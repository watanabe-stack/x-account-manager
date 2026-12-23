// 画面全体をユーザー名とパスワードで保護する(ベーシック認証)。
// ユーザー名は APP_USER(未設定なら admin)、パスワードは APP_PASSWORD。
// ローカル開発で APP_PASSWORD がなければ保護しない。公開環境(Vercel)で未設定なら、安全のため画面を開かない。
import { NextResponse, type NextRequest } from 'next/server';

// 全角英数字→半角、前後の空白・改行を除く(入力時の日本語入力モードの違いで弾かれないように)
const norm = (s: string) => s.normalize('NFKC').trim();

export function proxy(req: NextRequest) {
  // クライアント用の閲覧専用ページはパスワードなし(URLの合言葉をページ側で確かめる)。画面の枠を閲覧用にするための印を付ける
  if (req.nextUrl.pathname.startsWith('/view/')) {
    // 見るだけ。書き込み(フォーム送信・サーバーアクション)はパスワードなしでは一切受け付けない
    if (req.method !== 'GET' && req.method !== 'HEAD') return new NextResponse('閲覧専用です', { status: 405 });
    const h = new Headers(req.headers);
    h.set('x-viewer', req.nextUrl.pathname.split('/')[2] ?? '');
    const res = NextResponse.next({ request: { headers: h } });
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    res.headers.set('Referrer-Policy', 'no-referrer');
    return res;
  }
  // 管理画面に、外から閲覧用の印を持ち込ませない
  const clean = () => {
    const h = new Headers(req.headers);
    h.delete('x-viewer');
    return NextResponse.next({ request: { headers: h } });
  };
  const user = norm(process.env.APP_USER || 'admin').toLowerCase();
  const pass = process.env.APP_PASSWORD ? norm(process.env.APP_PASSWORD) : '';
  if (!pass) {
    if (!process.env.VERCEL) return clean();
    return new NextResponse(
      'パスワードがまだ設定されていません。Vercel の Settings → Environment Variables で APP_PASSWORD を追加し、Redeploy してください。',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  }
  const auth = req.headers.get('authorization') ?? '';
  if (auth.startsWith('Basic ')) {
    // ブラウザはUTF-8で送るので、日本語や全角が混ざっても正しく読めるように戻す
    const bin = atob(auth.slice(6));
    const decoded = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const i = decoded.indexOf(':');
    const u = norm(decoded.slice(0, i)).toLowerCase();
    const p = norm(decoded.slice(i + 1));
    if (i >= 0 && u === user && p === pass) return clean();
  }
  return new NextResponse('ログインが必要です', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="x-account-manager", charset="UTF-8"' },
  });
}

// 定期収集は CRON_SECRET で別に守るので除外
export const config = { matcher: ['/((?!api/cron|_next/static|_next/image|favicon.ico).*)'] };
