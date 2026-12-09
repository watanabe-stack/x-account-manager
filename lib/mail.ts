import { getConfig } from './config';
// メール送信(Resend)。RESEND_API_KEY と MAIL_FROM が必要。
export async function sendMail(opts: { to: string[]; subject: string; text: string; attachment: { filename: string; content: Buffer } }) {
  const [key, from] = await Promise.all([getConfig('RESEND_API_KEY'), getConfig('MAIL_FROM')]);
  if (!key || !from) throw new Error('メール送信の設定(Resendのキーと送信元)がまだです。初期設定の画面で入れてください');
  const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      attachments: [{ filename: opts.attachment.filename, content: opts.attachment.content.toString('base64') }],
    }),
  });
  if (!res.ok) throw new Error(`メール送信に失敗しました(${res.status}): ${(await res.text()).slice(0, 200)}`);
}

export const parseRecipients = (s: string) =>
  s
    .split(/[,、\s]+/)
    .map((x) => x.trim())
    .filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
