// メール送信(Resend)。RESEND_API_KEY と MAIL_FROM が必要。
export async function sendMail(opts: { to: string[]; subject: string; text: string; attachment: { filename: string; content: Buffer } }) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error('RESEND_API_KEY / MAIL_FROM が設定されていません');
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
