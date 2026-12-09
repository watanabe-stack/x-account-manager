// 自動配信: 毎朝の収集のあとに呼ばれ、送る日なら送る。
import { sql } from './db';
import { parseRecipients, sendMail } from './mail';
import { buildReport, periodFor, type Period } from './report';
import { reportPdf } from './report-pdf';
import { reportPptx } from './report-pptx';

export async function renderReport(accountId: number, kind: Period['kind'], format: 'pdf' | 'pptx') {
  const r = await buildReport(accountId, periodFor(kind));
  const content = format === 'pdf' ? await reportPdf(r) : await reportPptx(r);
  const safe = r.account.handle.replace(/[^a-z0-9_]/gi, '');
  const filename = `report_${safe}_${r.period.from.slice(0, 7)}${kind === 'week' ? '_' + r.period.from.slice(5) : ''}.${format}`;
  return { r, content, filename };
}

export async function sendReport(accountId: number, opts: { kind: Period['kind']; format: 'pdf' | 'pptx'; recipients: string }) {
  const to = parseRecipients(opts.recipients);
  if (!to.length) throw new Error('送付先のメールアドレスがありません');
  const { r, content, filename } = await renderReport(accountId, opts.kind, opts.format);
  await sendMail({
    to,
    subject: `【${r.account.name}】X運用レポート ${r.period.label}`,
    text: [`${r.account.name} ご担当者様`, '', `${r.period.label}のX運用レポートをお送りします。`, '', ...r.summary.map((l) => '・' + l), '', r.company ?? ''].join('\n'),
    attachment: { filename, content },
  });
}

/** 今日(日本時間)が送る日の設定を探して送る。monthly=毎月1日、weekly=毎週月曜 */
export async function deliverDue(now = new Date(), log: (s: string) => void = console.log) {
  const db = sql();
  const t = new Date(now.getTime() + 9 * 3600_000);
  const today = t.toISOString().slice(0, 10);
  const isFirst = t.getUTCDate() === 1, isMonday = t.getUTCDay() === 1;
  const subs = await db<{ account_id: number; recipients: string; frequency: string; format: string }[]>`
    select account_id, recipients, frequency, format from report_subscriptions
    where enabled and (last_sent_on is null or last_sent_on < ${today}::date)`;
  const errors: string[] = [];
  for (const s of subs) {
    const due = (s.frequency === 'monthly' && isFirst) || (s.frequency === 'weekly' && isMonday);
    if (!due) continue;
    try {
      await sendReport(s.account_id, { kind: s.frequency === 'weekly' ? 'week' : 'month', format: s.format === 'pptx' ? 'pptx' : 'pdf', recipients: s.recipients });
      await db`update report_subscriptions set last_sent_on = ${today}, last_error = null where account_id = ${s.account_id}`;
      log(`レポート送付: account ${s.account_id}`);
    } catch (e) {
      const msg = (e as Error).message;
      errors.push(msg);
      await db`update report_subscriptions set last_error = ${msg} where account_id = ${s.account_id}`;
    }
  }
  return errors;
}
