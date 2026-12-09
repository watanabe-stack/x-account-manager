-- X複数アカウント管理: データベース定義(PostgreSQL / Supabase)
-- 何度流しても安全なように IF NOT EXISTS で書いています。

create table if not exists accounts (
  id            serial primary key,
  handle        text not null unique,          -- '@'なしのユーザー名(小文字)
  x_user_id     text unique,                   -- XのユーザーID(初回収集時に入る)
  name          text,
  is_competitor boolean not null default false,
  profile_image text,
  created_at    timestamptz not null default now()
);

-- フォロワー数などの日次記録(過去分はAPIで取れないので毎日記録する)
create table if not exists follower_snapshots (
  account_id  int not null references accounts(id) on delete cascade,
  day         date not null,
  followers   int not null,
  following   int,
  post_count  int,
  primary key (account_id, day)
);

-- 各アカウントの投稿
create table if not exists posts (
  id              text primary key,             -- XのポストID
  account_id      int not null references accounts(id) on delete cascade,
  created_at      timestamptz not null,
  text            text not null,
  kind            text not null,                -- post / reply / quote / mention
  reply_to        text,                         -- 返信先のユーザー名
  quote_of        text,                         -- 引用元のユーザー名
  mentions        text[] not null default '{}', -- 本文でメンションした相手
  media           jsonb not null default '[]',  -- [{type, preview, duration_ms, views}]
  has_url         boolean not null default false,
  hashtags        text[] not null default '{}',
  char_len        int not null default 0,
  tag             text,                         -- 手動タグ(告知・ノウハウ等)
  last_fetched_at timestamptz
);
create index if not exists posts_account_created on posts(account_id, created_at desc);

-- 指標の時系列(取得するたびに1行)。最新値は post_latest ビューで見る
create table if not exists post_metrics (
  post_id     text not null references posts(id) on delete cascade,
  captured_at timestamptz not null,
  impressions int not null default 0,
  likes       int not null default 0,
  reposts     int not null default 0,
  replies     int not null default 0,
  quotes      int not null default 0,
  bookmarks   int not null default 0,
  primary key (post_id, captured_at)
);

create or replace view post_latest as
  select distinct on (post_id) * from post_metrics order by post_id, captured_at desc;

-- やりとり相手のプロフィール(フォロワー数)キャッシュ
create table if not exists x_users (
  handle     text primary key,
  x_user_id  text,
  followers  int,
  updated_at timestamptz not null default now()
);

-- 施策ログ(検証タブの基準日になる)
create table if not exists measures (
  id         serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  day        date not null,
  text       text not null,
  created_at timestamptz not null default now()
);

-- 監視キーワードと、その検索結果(口コミ)
create table if not exists keywords (
  id         serial primary key,
  account_id int not null references accounts(id) on delete cascade,
  word       text not null,
  since_id   text,                              -- 次回はこれより新しい投稿だけ取る
  unique (account_id, word)
);

create table if not exists keyword_hits (
  post_id     text not null,
  keyword_id  int not null references keywords(id) on delete cascade,
  author      text not null,
  text        text not null,
  created_at  timestamptz not null,
  impressions int not null default 0,
  sentiment   text not null,                    -- positive / neutral / negative
  primary key (post_id, keyword_id)
);

-- 収集の実行記録(いくら使ったかの目安)
create table if not exists collect_runs (
  id          serial primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  post_reads  int not null default 0,
  user_reads  int not null default 0,
  error       text
);

-- レポートの見た目(1行だけ): 社名とロゴ
create table if not exists report_settings (
  id           int primary key default 1 check (id = 1),
  company_name text,
  logo         bytea,
  logo_mime    text
);

-- アカウントごとの自動配信設定
create table if not exists report_subscriptions (
  account_id   int primary key references accounts(id) on delete cascade,
  recipients   text not null,                  -- カンマ区切りのメールアドレス
  frequency    text not null default 'monthly', -- monthly(毎月1日) / weekly(毎週月曜)
  format       text not null default 'pdf',     -- pdf / pptx
  enabled      boolean not null default true,
  last_sent_on date,
  last_error   text
);

-- 画面から入れる設定(XのトークンやResendのキーなど)。環境変数があればそちらを優先する
create table if not exists app_config (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

-- 初回の30日分の取り込みが済んだ時刻(@名の変更とは無関係に、アカウントの番号で管理する)
alter table accounts add column if not exists backfilled_at timestamptz;

-- やりとり相手の表示名(誰かすぐわかるように)
alter table x_users add column if not exists name text;
