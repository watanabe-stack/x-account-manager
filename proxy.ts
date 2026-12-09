// 画面全体をユーザー名とパスワードで保護する(ベーシック認証)。
// ユーザー名は APP_USER(未設定なら admin)、パスワードは APP_PASSWORD。
// ローカル開発で APP_PASSWORD がなければ保護しない。公開環境(Vercel)で未設定なら、安全のため画面を開かない。
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  const user = process.env.APP_USER || 'admin';
  const pass = process.env.APP_PASSWORD;
  if (!pass) {
    if (!process.env.VERCEL) return NextResponse.next();
    return new NextResponse(
      'パスワードがまだ設定されていません。Vercel の Settings → Environment Variables で APP_PASSWORD を追加し、Redeploy してください。',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  }
  const auth = req.headers.get('authorization') ?? '';
  if (auth.startsWith('Basic ')) {
    const [u, ...rest] = atob(auth.slice(6)).split(':');
    if (u === user && rest.join(':') === pass) return NextResponse.next();
  }
  return new NextResponse('ログインが必要です', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="x-account-manager", charset="UTF-8"' },
  });
}

// 定期収集は CRON_SECRET で別に守るので除外
export const config = { matcher: ['/((?!api/cron|_next/static|_next/image|favicon.ico).*)'] };
