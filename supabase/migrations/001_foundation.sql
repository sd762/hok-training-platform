-- 001_foundation.sql
-- 教育訓練整合平台：核心資料（機構、別名、職稱、人員、登入帳號、管理角色）與共用權限函式
-- 所有物件放在獨立 schema hok_training；技術考既有的 public 資料表不在本檔範圍。
-- 部署時須在 Supabase「API 設定 → Exposed schemas」加入 hok_training。可重複執行。
--
-- 帳號規則（2026-12-07 定案）：
--   個人帳號（工號登入）：一人一個，做個人作業（考試、被評核、簽到、填問卷、替被指派的人評核）。
--   管理帳號（信箱登入）：做管理作業；可對到某位人員（如機構主任本人），也可是機構共用帳號。
--   管理角色只能給管理帳號；個人資料一律記在「人員」身上。

create schema if not exists hok_training;
grant usage on schema hok_training to authenticated, service_role;

------------------------------------------------------------
-- 一、列舉
------------------------------------------------------------
do $$ begin
  create type hok_training.account_kind as enum ('personal', 'manager');
exception when duplicate_object then null; end $$;

do $$ begin
  create type hok_training.app_role as enum (
    'sys_admin',            -- 系統管理者：全部
    'executive',            -- 管理層：督導（限指定機構）、副院長、院長（全院）；唯讀、可列印
    'program_manager',      -- 生福課主管：全院；內容維護與審核（公版、題庫、評核表）、存查、可退回重審
    'institution_manager',  -- 機構管理者：本機構；指派、核定（顯示職稱：老福＝機構主任、法人＝業務負責人）
    'institution_checker'   -- 機構查核者：本機構；照服組長，初審照服身分的紀錄
  );
exception when duplicate_object then null; end $$;

------------------------------------------------------------
-- 二、機構
------------------------------------------------------------
create table if not exists hok_training.institution_categories (
  code          text primary key,           -- nursing_home／corporate／elder_care
  name          text not null unique,       -- 護家／法人／老福（內訓公版用語）
  manager_title text not null,              -- 機構管理者在此類別的職稱
  sort_order    int  not null default 0
);

create table if not exists hok_training.institutions (
  id          bigint generated always as identity primary key,
  code        text not null unique,         -- 3C、5E、一館、1館6樓、護家（同體檢系統）
  short_name  text not null,
  full_name   text,                         -- 表單抬頭用的正式名稱
  category    text not null references hok_training.institution_categories(code),
  parent_id   bigint references hok_training.institutions(id),  -- 樓層單位（只給夜間消防抽考）
  for_staff   boolean not null default true,
  is_test     boolean not null default false, -- 測試機構：功能測試用，報表與評鑑統計一律排除
  sort_order  int  not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table hok_training.institutions add column if not exists is_test boolean not null default false;

create table if not exists hok_training.institution_aliases (
  alias          text primary key,          -- 清安養老院、清安、3C清安、hok8@hok1.com.tw、2C…
  institution_id bigint not null references hok_training.institutions(id) on delete cascade,
  source         text not null default 'name'
);

------------------------------------------------------------
-- 三、職稱（本身職務類別）
------------------------------------------------------------
create table if not exists hok_training.job_titles (
  code        text primary key,             -- caregiver＝照服員（照服組長初審的依據）
  name        text not null unique,
  sort_order  int  not null default 0,
  is_active   boolean not null default true
);

------------------------------------------------------------
-- 四、人員（全平台唯一名冊來源；各模組不另外上傳名單）
------------------------------------------------------------
create table if not exists hok_training.staff (
  id             uuid primary key default gen_random_uuid(),
  employee_no    text not null unique,      -- 工號
  display_name   text not null,
  name_native    text,
  lang_code      text not null default 'zh-TW' check (lang_code in ('zh-TW', 'vi', 'id')),
  institution_id bigint references hok_training.institutions(id),
  job_title      text references hok_training.job_titles(code),
  hire_date      date,
  birth_date     date,
  contact_email  text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
comment on table hok_training.staff is '全平台唯一的人員名冊。考試、評核、訓練紀錄一律記在人員上。';

------------------------------------------------------------
-- 五、登入帳號與管理角色
------------------------------------------------------------
create table if not exists hok_training.accounts (
  id           uuid primary key references auth.users(id) on delete cascade,
  kind         hok_training.account_kind not null,
  staff_id     uuid references hok_training.staff(id) on delete set null,
  display_name text not null,               -- 管理帳號顯示名稱，例：清山養老院（機構帳號）
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint personal_needs_staff check (kind = 'manager' or staff_id is not null)
);
create unique index if not exists accounts_one_personal_per_staff
  on hok_training.accounts (staff_id) where kind = 'personal';

create table if not exists hok_training.account_roles (
  id             bigint generated always as identity primary key,
  account_id     uuid not null references hok_training.accounts(id) on delete cascade,
  role           hok_training.app_role not null,
  institution_id bigint references hok_training.institutions(id), -- null＝全院
  created_at     timestamptz not null default now()
);
create unique index if not exists account_roles_uniq
  on hok_training.account_roles (account_id, role, coalesce(institution_id, 0));

create or replace function hok_training.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists staff_updated_at on hok_training.staff;
create trigger staff_updated_at before update on hok_training.staff
  for each row execute function hok_training.set_updated_at();

-- 管理角色只能給管理帳號；機構層級角色一定要指定機構
create or replace function hok_training.check_account_role()
returns trigger language plpgsql as $$
begin
  if (select kind from hok_training.accounts where id = new.account_id) <> 'manager' then
    raise exception '管理角色只能設定在管理帳號（信箱登入），個人工號帳號不能有管理角色'
      using errcode = 'check_violation';
  end if;
  if new.role in ('institution_manager', 'institution_checker') and new.institution_id is null then
    raise exception '機構管理者、機構查核者必須指定機構' using errcode = 'check_violation';
  end if;
  if new.role in ('sys_admin', 'program_manager') and new.institution_id is not null then
    raise exception '系統管理者、生福課主管為全院角色，不指定機構' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists account_roles_check on hok_training.account_roles;
create trigger account_roles_check before insert or update on hok_training.account_roles
  for each row execute function hok_training.check_account_role();

------------------------------------------------------------
-- 六、權限函式（security definer，供 RLS 與流程使用）
------------------------------------------------------------
create or replace function hok_training.has_role(roles hok_training.app_role[])
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.account_roles r join hok_training.accounts a on a.id = r.account_id
                  where r.account_id = auth.uid() and a.is_active and r.role = any(roles));
$$;

-- 目前登入者本人（個人帳號，或對到人員的管理帳號）
create or replace function hok_training.my_staff_id()
returns uuid language sql stable security definer set search_path = hok_training, public as $$
  select staff_id from hok_training.accounts where id = auth.uid() and is_active;
$$;

create or replace function hok_training.can_write()
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[]);
$$;

create or replace function hok_training.inst_family(p bigint)
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select coalesce(array_agg(id), '{}') from hok_training.institutions where id = p or parent_id = p;
$$;

-- 目前登入者以指定角色可涵蓋的機構（含樓層單位）；角色未指定機構＝全院
create or replace function hok_training.my_institutions(roles hok_training.app_role[])
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select coalesce(array_agg(distinct f), '{}')
    from hok_training.account_roles r
    join hok_training.accounts a on a.id = r.account_id and a.is_active,
         lateral unnest(case when r.institution_id is null
                             then (select array_agg(id) from hok_training.institutions)
                             else hok_training.inst_family(r.institution_id) end) f
   where r.account_id = auth.uid() and r.role = any(roles);
$$;

-- 可「看」的機構：所有管理角色
create or replace function hok_training.viewable_institutions()
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.my_institutions(array['sys_admin', 'executive', 'program_manager',
                                            'institution_manager', 'institution_checker']::hok_training.app_role[]);
$$;

grant execute on all functions in schema hok_training to authenticated;

------------------------------------------------------------
-- 七、RLS
------------------------------------------------------------
alter table hok_training.institution_categories enable row level security;
alter table hok_training.institutions           enable row level security;
alter table hok_training.institution_aliases    enable row level security;
alter table hok_training.job_titles             enable row level security;
alter table hok_training.staff                  enable row level security;
alter table hok_training.accounts               enable row level security;
alter table hok_training.account_roles          enable row level security;

grant select, insert, update, delete on all tables in schema hok_training to authenticated;
grant all on all tables in schema hok_training to service_role;

do $$
declare t text;
begin
  foreach t in array array['institution_categories', 'institutions', 'institution_aliases', 'job_titles'] loop
    execute format('drop policy if exists %1$s_read on hok_training.%1$s', t);
    execute format('create policy %1$s_read on hok_training.%1$s for select to authenticated using (true)', t);
    execute format('drop policy if exists %1$s_write on hok_training.%1$s', t);
    execute format('create policy %1$s_write on hok_training.%1$s for all to authenticated
                    using (hok_training.can_write()) with check (hok_training.can_write())', t);
  end loop;
end $$;

-- 人員：本人；管理角色看其範圍內機構的人。寫入：生福課主管以上全院、機構管理者本機構。
drop policy if exists staff_read on hok_training.staff;
create policy staff_read on hok_training.staff for select to authenticated using (
  id = hok_training.my_staff_id()
  or institution_id = any(hok_training.viewable_institutions())
);
drop policy if exists staff_write on hok_training.staff;
create policy staff_write on hok_training.staff for all to authenticated
  using (hok_training.can_write()
         or institution_id = any(hok_training.my_institutions(array['institution_manager']::hok_training.app_role[])))
  with check (hok_training.can_write()
         or institution_id = any(hok_training.my_institutions(array['institution_manager']::hok_training.app_role[])));

-- 帳號與角色：本人看自己的；系統管理者管理全部（建帳號另由伺服器端函式處理）
drop policy if exists accounts_read on hok_training.accounts;
create policy accounts_read on hok_training.accounts for select to authenticated
  using (id = auth.uid() or hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[]));
drop policy if exists accounts_write on hok_training.accounts;
create policy accounts_write on hok_training.accounts for all to authenticated
  using (hok_training.has_role(array['sys_admin']::hok_training.app_role[]))
  with check (hok_training.has_role(array['sys_admin']::hok_training.app_role[]));

drop policy if exists account_roles_read on hok_training.account_roles;
create policy account_roles_read on hok_training.account_roles for select to authenticated
  using (account_id = auth.uid() or hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[]));
drop policy if exists account_roles_write on hok_training.account_roles;
create policy account_roles_write on hok_training.account_roles for all to authenticated
  using (hok_training.has_role(array['sys_admin']::hok_training.app_role[]))
  with check (hok_training.has_role(array['sys_admin']::hok_training.app_role[]));
