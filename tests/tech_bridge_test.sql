-- 模擬技術考正式環境（表結構、函式、權限規則照 2026-12-07 盤點），再套用 007，確認舊行為不變、新角色正確
\set ON_ERROR_STOP 0
\pset tuples_only on
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated;
create table public.audit_records (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(), audit_content jsonb, created_at timestamptz not null default now());
create table public.audit_personnel (id uuid primary key default gen_random_uuid(), name text not null, unit text, category text, created_at timestamptz default now());
create table public.deletion_logs (id bigserial primary key, operator_email text, action_type text, record_id text, deleted_at timestamptz default now());
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(auth.jwt() ->> 'email', '') = 'sd@hok6.com.tw' $$;
create function public.current_unit() returns text language sql stable as $$ select btrim(coalesce(auth.jwt() -> 'app_metadata' ->> 'unit', '')) $$;
create function public.can_view_all() returns boolean language sql stable as $$ select public.is_admin() or btrim(coalesce(auth.jwt() -> 'app_metadata' ->> 'unit', '')) = '生福課' $$;
alter table public.audit_records enable row level security; alter table public.audit_personnel enable row level security; alter table public.deletion_logs enable row level security;
create policy audit_records_select on public.audit_records for select to authenticated using (can_view_all() OR (btrim(COALESCE((audit_content ->> 'unit'::text), ''::text)) = current_unit()));
create policy audit_records_insert on public.audit_records for insert to authenticated with check ((user_id = auth.uid()) AND (can_view_all() OR (btrim(COALESCE((audit_content ->> 'unit'::text), ''::text)) = current_unit())));
create policy audit_records_update on public.audit_records for update to authenticated using (can_view_all() OR (btrim(COALESCE((audit_content ->> 'unit'::text), ''::text)) = current_unit())) with check (can_view_all() OR (btrim(COALESCE((audit_content ->> 'unit'::text), ''::text)) = current_unit()));
create policy audit_records_delete on public.audit_records for delete to authenticated using (can_view_all() OR (btrim(COALESCE((audit_content ->> 'unit'::text), ''::text)) = current_unit()));
create policy audit_personnel_select on public.audit_personnel for select to authenticated using (can_view_all() OR (btrim(COALESCE(unit, ''::text)) = current_unit()));
create policy deletion_logs_insert on public.deletion_logs for insert to authenticated with check (true);
create policy deletion_logs_select on public.deletion_logs for select to authenticated using (can_view_all());
grant select, insert, update, delete on public.audit_records, public.audit_personnel, public.deletion_logs to authenticated;
grant usage, select on sequence public.deletion_logs_id_seq to authenticated;

-- 帳號：舊機構帳號（清山）、舊生福課、sd@、新平台測試帳號
insert into auth.users(id,email) values
 ('a0000000-0000-0000-0000-000000000001','hok6@hok2.com.tw'),
 ('a0000000-0000-0000-0000-000000000002','nd2@hok6.com.tw'),
 ('a0000000-0000-0000-0000-000000000004','test-manager@staff.hok-training.local'),
 ('a0000000-0000-0000-0000-000000000005','test-exec@staff.hok-training.local');
insert into hok_training.accounts(id,kind,display_name) values
 ('a0000000-0000-0000-0000-000000000004','manager','測試機構管理者'),('a0000000-0000-0000-0000-000000000005','manager','測試管理層');
insert into hok_training.account_roles(account_id,role,institution_id) values
 ('a0000000-0000-0000-0000-000000000004','institution_manager',(select id from hok_training.institutions where code='TEST')),
 ('a0000000-0000-0000-0000-000000000005','executive',(select id from hok_training.institutions where code='TEST'));
insert into public.audit_records(user_id, audit_content) values
 ('a0000000-0000-0000-0000-000000000001','{"unit":"清山養老院","date":"2026-12-01","score":90,"target":"甲","auditName":"洗手"}'),
 ('a0000000-0000-0000-0000-000000000001','{"unit":"清山養老院","date":"2029-07-13","score":80,"target":"乙","auditName":"洗手"}'),
 ('a0000000-0000-0000-0000-000000000001','{"unit":"清安養老院","date":"2026-11-01","score":70,"target":"丙","auditName":"約束"}'),
 ('a0000000-0000-0000-0000-000000000001','{"unit":"測試機構","date":"2026-11-02","score":60,"target":"丁","auditName":"約束"}');
insert into public.audit_personnel(name,unit,category) values ('甲','清山養老院','照服類'),('丁','測試機構','照服類');

create or replace function pg_temp.as_jwt(sub text, email text, unit text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', sub, false),
         set_config('request.jwt.claims', json_build_object('sub',sub,'email',email,'app_metadata',json_build_object('unit',unit))::text, false) $$;
create or replace function pg_temp.seen() returns text language sql as $$
  select coalesce(string_agg(audit_content->>'unit'||':'||(audit_content->>'target'), ',' order by audit_content->>'target'),'(無)') from public.audit_records $$;

\echo '== 套用 007 之前（舊規則）'
set role authenticated;
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000001','hok6@hok2.com.tw','清山養老院'); select '清山機構帳號 看得到 '||pg_temp.seen();
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000002','nd2@hok6.com.tw','生福課'); select '生福課 看得到 '||pg_temp.seen();
reset role;
\i /home/claude/t/007_tech_audit_bridge.sql
\i /home/claude/t/007_tech_audit_bridge.sql
\echo '== 套用 007 之後（連跑兩次）'
select '舊帳號轉入新平台：'||string_agg(a.display_name||'='||r.role, '、') from hok_training.accounts a join hok_training.account_roles r on r.account_id=a.id where a.id in ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002');
set role authenticated;
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000001','hok6@hok2.com.tw','清山養老院'); select '清山機構帳號 看得到 '||pg_temp.seen()||'（應與之前相同）';
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000002','nd2@hok6.com.tw','生福課'); select '生福課 看得到 '||pg_temp.seen()||'（應與之前相同）';
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000004','test-manager@staff.hok-training.local',null); select '測試機構管理者 看得到 '||pg_temp.seen()||'（應只有測試機構）';
select '測試機構管理者 檢視表：'||string_agg(institution_code||' '||target_name||' '||coalesce(audit_date::text,'日期異常'), ',') from hok_training.tech_audit_records;
\echo '[測試機構管理者] 寫入清山的紀錄 → 應被擋'
insert into public.audit_records(user_id, audit_content) values ('a0000000-0000-0000-0000-000000000004','{"unit":"清山養老院","target":"X"}');
insert into public.audit_records(user_id, audit_content) values ('a0000000-0000-0000-0000-000000000004','{"unit":"測試機構","target":"新平台寫入","date":"2026-12-07"}');
select '[測試機構管理者] 寫入測試機構：成功；清山帳號看不到它？ ';
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000001','hok6@hok2.com.tw','清山養老院'); select '  清山機構帳號 看得到 '||pg_temp.seen();
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000005','test-exec@staff.hok-training.local',null); select '測試管理層 看得到 '||pg_temp.seen();
\echo '[測試管理層] 修改紀錄 → 應改不到（0 筆）'
with u as (update public.audit_records set audit_content = audit_content || '{"notes":"x"}' returning 1) select '  更新筆數 '||count(*) from u;
select pg_temp.as_jwt('a0000000-0000-0000-0000-000000000001','hok6@hok2.com.tw','清山養老院');
select '清山機構帳號（新角色）檢視表筆數：'||count(*) from hok_training.tech_audit_records;
select '清山 audit_personnel：'||string_agg(name, ',') from public.audit_personnel;
reset role;
select '舊規則條數（應仍為 7）：'||count(*) from pg_policies where schemaname='public' and policyname not like 'hok_%';
insert into public.audit_records(user_id, audit_content) values ('a0000000-0000-0000-0000-000000000001','{"unit":"測試機構","date":"2026-02-30","score":"85分","isDual":"是","target":"壞資料"}');
select '壞資料在檢視表：'||target_name||' 日期='||coalesce(audit_date::text,'空')||' 分數='||coalesce(score::text,'空')||' 原日期='||date_text from hok_training.tech_audit_records where target_name='壞資料';
