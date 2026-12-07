-- 007_tech_audit_bridge.sql
-- 技術考既有資料表接上新平台（工單 06）。原則：只做加法。
--   * 不改、不刪技術考既有的欄位、資料與權限規則；舊網站照常運作。
--   * 新增的權限規則一律以 hok_ 開頭，只讓「新平台的角色」依新規則存取，不放寬舊帳號原本的範圍。
--   * 機構以名稱文字記在 audit_content->>'unit'，透過 institution_aliases 換成機構代碼。
-- 可重複執行。

------------------------------------------------------------
-- 一、機構 ⇄ 技術考的單位名稱
------------------------------------------------------------
alter table hok_training.institutions add column if not exists tech_unit_name text;
comment on column hok_training.institutions.tech_unit_name is
  '技術考 audit_content->>''unit'' 使用的機構名稱；新平台寫入技術考紀錄時用這個名稱，舊網站才看得到';

update hok_training.institutions i set tech_unit_name = v.name
  from (values
    ('3C', '清安養老院'), ('3D', '清景養老院'), ('3E', '清涼養老院'),
    ('5C', '清平養老院'), ('5D', '清風養老院'), ('5E', '清清養老院'),
    ('6C', '清心養老院'), ('6D', '清照養老院'), ('6E', '清水養老院'),
    ('7C', '清氣養老院'), ('7D', '清日養老院'), ('7E', '清泉養老院'),
    ('8C', '清福養老院'), ('8D', '清春養老院'), ('8E', '清山養老院'),
    ('一館', '清福一館'), ('二館', '清福二館'), ('三館', '清福三館'),
    ('護家', '清福護理之家'), ('TEST', '測試機構')
  ) v(code, name)
 where i.code = v.code;

-- 單位名稱 → 機構 id（找不到回 null）
create or replace function hok_training.tech_unit_institution(p_unit text)
returns bigint language sql stable security definer set search_path = hok_training, public as $$
  select institution_id from hok_training.institution_aliases where alias = btrim(coalesce(p_unit, ''));
$$;
grant execute on function hok_training.tech_unit_institution(text) to authenticated;

------------------------------------------------------------
-- 二、技術考既有帳號在新平台的角色（決策 2026-12-07）
--   19 個機構信箱 → 管理帳號＋機構查核者；生福課 6 個 → 管理帳號＋管理層（未指定機構＝全院）
--   只在新平台加角色，不改 auth.users、不改舊系統的 app_metadata。
------------------------------------------------------------
insert into hok_training.accounts (id, kind, display_name)
select u.id, 'manager', i.short_name || '（機構帳號）'
  from auth.users u
  join hok_training.institution_aliases a on a.alias = lower(u.email) and a.source = 'tech_audit_email'
  join hok_training.institutions i on i.id = a.institution_id
on conflict (id) do nothing;

insert into hok_training.account_roles (account_id, role, institution_id)
select u.id, 'institution_checker', a.institution_id
  from auth.users u
  join hok_training.institution_aliases a on a.alias = lower(u.email) and a.source = 'tech_audit_email'
on conflict do nothing;

insert into hok_training.accounts (id, kind, display_name)
select u.id, 'manager', '生福課 ' || split_part(u.email, '@', 1)
  from auth.users u
 where lower(u.email) in ('nd2@hok6.com.tw', 'nd3@hok6.com.tw', 'nd5@hok6.com.tw',
                          'nd6@hok.com.tw', 'nd7@hok6.com.tw', 'sw1@hok6.com.tw')
on conflict (id) do nothing;

insert into hok_training.account_roles (account_id, role)
select u.id, 'executive'
  from auth.users u
 where lower(u.email) in ('nd2@hok6.com.tw', 'nd3@hok6.com.tw', 'nd5@hok6.com.tw',
                          'nd6@hok.com.tw', 'nd7@hok6.com.tw', 'sw1@hok6.com.tw')
on conflict do nothing;

------------------------------------------------------------
-- 三、新平台角色存取技術考資料表的權限（加法，與舊規則並存）
------------------------------------------------------------
-- 可寫技術考紀錄的新平台角色（管理層唯讀，不在其中）
create or replace function hok_training.tech_writable_institutions()
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.my_institutions(array['sys_admin', 'program_manager',
                                            'institution_manager', 'institution_checker']::hok_training.app_role[]);
$$;
grant execute on function hok_training.tech_writable_institutions() to authenticated;

-- audit_records
drop policy if exists hok_audit_records_select on public.audit_records;
create policy hok_audit_records_select on public.audit_records for select to authenticated
  using (hok_training.tech_unit_institution(audit_content ->> 'unit') = any((select hok_training.viewable_institutions())::bigint[]));

drop policy if exists hok_audit_records_insert on public.audit_records;
create policy hok_audit_records_insert on public.audit_records for insert to authenticated
  with check (user_id = auth.uid()
              and hok_training.tech_unit_institution(audit_content ->> 'unit') = any((select hok_training.tech_writable_institutions())::bigint[]));

drop policy if exists hok_audit_records_update on public.audit_records;
create policy hok_audit_records_update on public.audit_records for update to authenticated
  using (hok_training.tech_unit_institution(audit_content ->> 'unit') = any((select hok_training.tech_writable_institutions())::bigint[]))
  with check (hok_training.tech_unit_institution(audit_content ->> 'unit') = any((select hok_training.tech_writable_institutions())::bigint[]));

drop policy if exists hok_audit_records_delete on public.audit_records;
create policy hok_audit_records_delete on public.audit_records for delete to authenticated
  using (hok_training.tech_unit_institution(audit_content ->> 'unit') = any((select hok_training.tech_writable_institutions())::bigint[]));

-- audit_personnel：過渡期仍給舊網站用；新平台只讀（名冊以 hok_training.staff 為準）
drop policy if exists hok_audit_personnel_select on public.audit_personnel;
create policy hok_audit_personnel_select on public.audit_personnel for select to authenticated
  using (hok_training.tech_unit_institution(unit) = any((select hok_training.viewable_institutions())::bigint[]));

-- deletion_logs：新平台的系統管理者、生福課主管、管理層可讀
drop policy if exists hok_deletion_logs_select on public.deletion_logs;
create policy hok_deletion_logs_select on public.deletion_logs for select to authenticated
  using ((select hok_training.has_role(array['sys_admin', 'program_manager', 'executive']::hok_training.app_role[])));

------------------------------------------------------------
-- 四、新平台讀技術考紀錄用的檢視表（沿用資料表權限：security_invoker）
------------------------------------------------------------
-- 安全轉換：舊資料可能有 2026-02-30、「85分」這類寫法，轉不過就回空值，不讓整張檢視表報錯
create or replace function hok_training.try_date(p text) returns date language plpgsql immutable as $$
begin return p::date; exception when others then return null; end $$;
create or replace function hok_training.try_num(p text) returns numeric language plpgsql immutable as $$
begin return nullif(btrim(p), '')::numeric; exception when others then return null; end $$;
create or replace function hok_training.try_bool(p text) returns boolean language plpgsql immutable as $$
begin return p::boolean; exception when others then return null; end $$;
grant execute on function hok_training.try_date(text), hok_training.try_num(text), hok_training.try_bool(text) to authenticated;
create or replace view hok_training.tech_audit_records
with (security_invoker = true) as
select r.id,
       r.created_at,
       r.user_id                                   as created_by,
       i.id                                        as institution_id,
       i.code                                      as institution_code,
       i.short_name                                as institution_name,
       coalesce(i.is_test, false)                  as is_test,
       r.audit_content ->> 'unit'                  as unit_text,
       r.audit_content ->> 'date'                  as date_text,
       case when hok_training.try_date(r.audit_content ->> 'date') between date '2020-01-01' and current_date + 31
            then hok_training.try_date(r.audit_content ->> 'date') end as audit_date,
       r.audit_content ->> 'auditName'             as audit_name,
       r.audit_content ->> 'templateId'            as template_id,
       r.audit_content ->> 'technique'             as technique,
       r.audit_content ->> 'target'                as target_name,
       r.audit_content ->> 'jobTitle'              as job_title,
       r.audit_content ->> 'auditor'               as auditor_name,
       hok_training.try_bool(r.audit_content ->> 'isDual') as is_dual,
       hok_training.try_num(r.audit_content ->> 'score')  as score,
       hok_training.try_num(r.audit_content ->> 'score2') as score2,
       r.audit_content -> 'checklist'              as checklist,
       r.audit_content ->> 'notes'                 as notes
  from public.audit_records r
  left join hok_training.institutions i on i.id = hok_training.tech_unit_institution(r.audit_content ->> 'unit');
comment on view hok_training.tech_audit_records is
  '技術考稽核紀錄（唯讀檢視）。audit_date 只收 2020-01-01～今天＋31 天的合理日期，其餘為空，原值見 date_text。';
grant select on hok_training.tech_audit_records to authenticated;
