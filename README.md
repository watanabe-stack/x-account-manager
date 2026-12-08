# X アカウント一元管理

コンサルティング用に、10以上のXアカウントと競合を公開情報だけで記録・分析するWebアプリです。

- 投稿一覧(画像・動画のサムネイル、インプ、エンゲージメント率、タグ)
- 誰とのやりとり(返信・引用・メンション)でインプが多かったか
- 分析: フォロワー推移、曜日×時間帯、投稿の要素別、タグ別、初速
- キーワード・口コミ監視(好意的・中立・否定的の簡易判定)
- 検証: 基準日の前後比較と施策ログ
- レポート(印刷・PDF保存)、お知らせ(急伸・下降・否定的な口コミの増加)

技術: Next.js 16 / PostgreSQL(Supabase想定)/ X API v2(従量課金、Bearer Token)。

## 手元で動かす

```bash
npm install
cp .env.example .env        # DATABASE_URL を手元のPostgreSQLに
npm run db:migrate          # テーブル作成
npm run db:seed-sample      # 架空のサンプルデータ(本番では実行しない)
npm run dev                 # http://localhost:3000
npm test                    # X APIの応答の解析と口コミ判定のテスト
```

## 本番の準備(Supabase + Vercel)

1. **X Developer Console**(https://console.x.com)でアプリを作り、クレジットを購入、月の利用上限を設定。Bearer Token を控える
2. **Supabase** でプロジェクトを作り、Connection string(Transaction pooler)を控える。手元から `DATABASE_URL=... npm run db:migrate` でテーブルを作る
3. **Vercel** にこのリポジトリを読み込み、Environment Variables に次を入れる
   - `DATABASE_URL` / `X_BEARER_TOKEN` / `APP_USER` / `APP_PASSWORD` / `CRON_SECRET`(長いランダム文字列) / `KEYWORD_MAX_PER_DAY`
4. デプロイ後、画面の「アカウントの登録・削除」からアカウントを登録。毎朝6時(日本時間)に自動収集されます

キーやパスワードは、チャットやメールではなく各サービスの設定画面に直接入れてください。

## 収集の仕組みと費用

- 1日1回(朝6時): プロフィールとフォロワー数、直近2日の新しい投稿(初回は30日分)、投稿から1・3・7・14・30日目の投稿の指標、やりとり相手のフォロワー数(7日ごと)、キーワード検索
- 料金(2026年12月時点): 投稿1件 $0.005、ユーザー1件 $0.010。同じ投稿を同じUTC日に何度取っても課金は1回
- 画面右上に今月の概算を表示。正確な請求額は X Developer Console で確認
- Vercel の無料プランでは定期実行が1日1回までのため、1時間ごとの収集(初速の1時間値、速いアラート)は有料プランか別の仕組みで追加予定

## 次の段階

- ロゴ入りレポートのメール自動配信(PDF / PowerPoint)
- 1時間ごとの軽い収集
- 口コミ判定のAI化(必要なら)
