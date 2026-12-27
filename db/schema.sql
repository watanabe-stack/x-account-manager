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

-- クライアント(取引先)。アカウントを振り分け、クライアントごとに閲覧用リンクを持つ
create table if not exists clients (
  id         serial primary key,
  name       text not null,
  view_token text unique,                      -- 閲覧用リンクの合言葉(nullなら閲覧ページは止まっている)
  created_at timestamptz not null default now()
);
alter table accounts add column if not exists client_id int references clients(id) on delete set null;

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

-- 各投稿の最新の数字(以前はビューで毎回全件から計算していたが、データが増えると遅くなるので表に持つ)
do $$ begin
  if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'post_latest') then
    drop view post_latest;
  end if;
end $$;
create table if not exists post_latest (
  post_id     text primary key references posts(id) on delete cascade,
  captured_at timestamptz not null,
  impressions int not null default 0,
  likes       int not null default 0,
  reposts     int not null default 0,
  replies     int not null default 0,
  quotes      int not null default 0,
  bookmarks   int not null default 0
);
create or replace function post_latest_sync() returns trigger language plpgsql as $$
begin
  insert into post_latest values (new.post_id, new.captured_at, new.impressions, new.likes, new.reposts, new.replies, new.quotes, new.bookmarks)
  on conflict (post_id) do update set captured_at = excluded.captured_at, impressions = excluded.impressions, likes = excluded.likes,
    reposts = excluded.reposts, replies = excluded.replies, quotes = excluded.quotes, bookmarks = excluded.bookmarks
  where post_latest.captured_at <= excluded.captured_at;
  return null;
end $$;
create or replace trigger post_metrics_latest after insert on post_metrics for each row execute function post_latest_sync();
-- 切り替え時に一度だけ、これまでの記録から作る
insert into post_latest
  select distinct on (post_id) post_id, captured_at, impressions, likes, reposts, replies, quotes, bookmarks
  from post_metrics where not exists (select 1 from post_latest) order by post_id, captured_at desc
  on conflict (post_id) do nothing;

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
-- 答え合わせ: 仮説・見る指標・目標(%)・判定日
alter table measures add column if not exists hypothesis text;
alter table measures add column if not exists metric text;
alter table measures add column if not exists target_pct numeric;
alter table measures add column if not exists check_day date;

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

-- 安全対策: Supabaseが自動で用意する外部向けAPIから表を読めないようにする(アプリ自身は所有者として接続するので影響なし)
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 初回だけ: クライアントがまだ1件もなければ、今の登録を2社に分ける(2026-12 わたなべさんの指定)。
--   管理アカウント → 「DAMZグループ」(以前の全体用の閲覧リンクは、このクライアントのリンクとして引き継ぐ)
--   競合・ベンチマークに登録していたもの → 2社目のクライアントの管理アカウント
-- 名前は仮。画面から変えられる。
do $$
declare c1 int; c2 int;
begin
  if not exists (select 1 from clients) and exists (select 1 from accounts) then
    if exists (select 1 from accounts where not is_competitor) then
      insert into clients (name, view_token) values ('DAMZグループ', (select value from app_config where key = 'VIEW_TOKEN')) returning id into c1;
      update accounts set client_id = c1 where not is_competitor;
    end if;
    if exists (select 1 from accounts where is_competitor) then
      insert into clients (name) values ('クライアント2') returning id into c2;
      update accounts set client_id = c2, is_competitor = false where is_competitor;
    end if;
    delete from app_config where key = 'VIEW_TOKEN';
  end if;
end $$;
