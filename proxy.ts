// 画面全体をユーザー名とパスワードで保護する(ベーシック認証)。
// APP_USER / APP_PASSWORD が未設定のときは保護しない(ローカル開発用)。
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  const user = process.env.APP_USER;
  const pass = process.env.APP_PASSWORD;
  if (!user || !pass) return NextResponse.next();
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
