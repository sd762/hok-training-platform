-- 009_accounts_admin.sql
-- 工單 03：建帳號、重設密碼、停用、名冊匯入。全部寫成資料庫函式（security definer），
-- 由函式自己檢查呼叫者權限；前端不放任何可繞過權限的金鑰。可重複執行。
--
-- 權限：
--   人員（名冊）與個人帳號：系統管理者、生福課主管＝全院；機構管理者＝自己機構
--   管理帳號（信箱登入）與管理角色：只有系統管理者

alter table hok_training.accounts add column if not exists must_change_password boolean not null default false;
comment on column hok_training.accounts.must_change_password is '管理者建立或重設密碼後為 true，本人登入改密碼後清除';

-- 安全轉日期（與 007 相同定義；這裡再宣告一次，讓 009 可獨立執行）
create or replace function hok_training.try_date(p text) returns date language plpgsql immutable as $$
begin return p::date; exception when others then return null; end $$;

-- 工號帳號的內部信箱網域（與前端 VITE_ACCOUNT_DOMAIN 相同）
create or replace function hok_training.account_domain()
returns text language sql immutable as $$ select 'staff.hok-training.local' $$;

-- 呼叫者能否管理某機構的人員
create or replace function hok_training.can_manage_staff_in(p_institution bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.can_write()
      or (p_institution is not null
          and p_institution = any(hok_training.my_institutions(array['institution_manager']::hok_training.app_role[])));
$$;

-- 內部：建立 auth 使用者（已存在同信箱時回傳既有 id，並更新密碼）
create or replace function hok_training._auth_upsert_user(p_email text, p_password text)
returns uuid language plpgsql security definer set search_path = hok_training, public, extensions as $$
declare uid uuid;
begin
  if length(coalesce(p_password, '')) < 8 then
    raise exception '密碼至少 8 個字' using errcode = 'check_violation';
  end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
            extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text,
            jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true),
            'email', null, now(), now());
  else
    update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
                          banned_until = null, updated_at = now()
     where id = uid;
  end if;
  return uid;
end $$;
revoke all on function hok_training._auth_upsert_user(text, text) from public, anon, authenticated;

-- 為一位人員開個人帳號（工號登入）。p_password 由前端產生、只顯示給管理者一次。
create or replace function hok_training.admin_create_personal_account(p_staff uuid, p_password text)
returns uuid language plpgsql security definer set search_path = hok_training, public as $$
declare s hok_training.staff; uid uuid;
begin
  select * into s from hok_training.staff where id = p_staff;
  if not found then raise exception '找不到這位人員'; end if;
  if not hok_training.can_manage_staff_in(s.institution_id) then
    raise exception '沒有管理這位人員的權限' using errcode = 'insufficient_privilege';
  end if;
  if not s.is_active then raise exception '這位人員已離職，不能開帳號'; end if;
  if exists (select 1 from hok_training.accounts where staff_id = s.id and kind = 'personal') then
    raise exception '工號 % 已經有帳號', s.employee_no;
  end if;
  uid := hok_training._auth_upsert_user(lower(s.employee_no) || '@' || hok_training.account_domain(), p_password);
  if exists (select 1 from hok_training.accounts where id = uid) then
    raise exception '登入信箱 % 已被其他帳號使用', lower(s.employee_no) || '@' || hok_training.account_domain();
  end if;
  insert into hok_training.accounts (id, kind, staff_id, display_name, must_change_password)
  values (uid, 'personal', s.id, s.display_name, true);
  return uid;
end $$;

-- 建立管理帳號（信箱登入），只有系統管理者。p_staff 可選：對到名冊上的本人，讓他也能做個人作業。
create or replace function hok_training.admin_create_manager_account(p_email text, p_name text, p_password text, p_staff uuid default null)
returns uuid language plpgsql security definer set search_path = hok_training, public as $$
declare uid uuid;
begin
  if not hok_training.has_role(array['sys_admin']::hok_training.app_role[]) then
    raise exception '只有系統管理者可以建立管理帳號' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception '信箱格式不正確'; end if;
  if lower(p_email) like '%@' || hok_training.account_domain() then raise exception '這是工號帳號專用網域，管理帳號請用一般信箱'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception '請輸入顯示名稱'; end if;
  if exists (select 1 from auth.users u join hok_training.accounts a on a.id = u.id where lower(u.email) = lower(p_email)) then
    raise exception '信箱 % 已經有帳號', lower(p_email);
  end if;
  uid := hok_training._auth_upsert_user(p_email, p_password);
  insert into hok_training.accounts (id, kind, staff_id, display_name, must_change_password)
  values (uid, 'manager', p_staff, btrim(p_name), true);
  return uid;
end $$;

-- 呼叫者能否管理某帳號：管理帳號＝系統管理者；個人帳號＝能管理該人員的機構
create or replace function hok_training._can_manage_account(p_account uuid)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select case a.kind
           when 'manager' then hok_training.has_role(array['sys_admin']::hok_training.app_role[])
           else hok_training.can_manage_staff_in((select institution_id from hok_training.staff where id = a.staff_id))
         end
    from hok_training.accounts a where a.id = p_account;
$$;

-- 重設密碼（本人下次登入需改密碼）
create or replace function hok_training.admin_reset_password(p_account uuid, p_password text)
returns void language plpgsql security definer set search_path = hok_training, public, extensions as $$
begin
  if not coalesce(hok_training._can_manage_account(p_account), false) then
    raise exception '沒有管理這個帳號的權限' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(p_password, '')) < 8 then raise exception '密碼至少 8 個字'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_account;
  update hok_training.accounts set must_change_password = true where id = p_account;
end $$;

-- 停用／啟用帳號（停用＝無法登入，資料保留）
create or replace function hok_training.admin_set_account_active(p_account uuid, p_active boolean)
returns void language plpgsql security definer set search_path = hok_training, public as $$
begin
  if not coalesce(hok_training._can_manage_account(p_account), false) then
    raise exception '沒有管理這個帳號的權限' using errcode = 'insufficient_privilege';
  end if;
  if p_account = auth.uid() and not p_active then raise exception '不能停用自己的帳號'; end if;
  update hok_training.accounts set is_active = p_active where id = p_account;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end, updated_at = now()
   where id = p_account;
end $$;

-- 本人改完密碼後呼叫
create or replace function hok_training.mark_password_changed()
returns void language sql security definer set search_path = hok_training, public as $$
  update hok_training.accounts set must_change_password = false where id = auth.uid();
$$;

-- 管理角色指派／移除（系統管理者）；規則檢查沿用 account_roles 的觸發器
create or replace function hok_training.admin_grant_role(p_account uuid, p_role hok_training.app_role, p_institution bigint default null)
returns void language plpgsql security definer set search_path = hok_training, public as $$
begin
  if not hok_training.has_role(array['sys_admin']::hok_training.app_role[]) then
    raise exception '只有系統管理者可以指派管理角色' using errcode = 'insufficient_privilege';
  end if;
  insert into hok_training.account_roles (account_id, role, institution_id) values (p_account, p_role, p_institution)
  on conflict do nothing;
end $$;

create or replace function hok_training.admin_revoke_role(p_role_id bigint)
returns void language plpgsql security definer set search_path = hok_training, public as $$
declare r hok_training.account_roles;
begin
  if not hok_training.has_role(array['sys_admin']::hok_training.app_role[]) then
    raise exception '只有系統管理者可以移除管理角色' using errcode = 'insufficient_privilege';
  end if;
  select * into r from hok_training.account_roles where id = p_role_id;
  if r.account_id = auth.uid() and r.role = 'sys_admin'
     and (select count(*) from hok_training.account_roles where role = 'sys_admin') <= 1 then
    raise exception '至少要保留一位系統管理者';
  end if;
  delete from hok_training.account_roles where id = p_role_id;
end $$;

-- 帳號清單（含登入信箱、最後登入），給人員與帳號畫面使用；只回傳呼叫者可管理的帳號
create or replace function hok_training.admin_list_accounts()
returns table (id uuid, kind hok_training.account_kind, staff_id uuid, display_name text, is_active boolean,
               must_change_password boolean, login text, last_sign_in_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = hok_training, public as $$
  select a.id, a.kind, a.staff_id, a.display_name, a.is_active, a.must_change_password,
         case when a.kind = 'personal' then split_part(u.email, '@', 1) else u.email end,
         u.last_sign_in_at, a.created_at
    from hok_training.accounts a join auth.users u on u.id = a.id
   where coalesce(hok_training._can_manage_account(a.id), false)
      or (a.kind = 'manager' and hok_training.can_write());
$$;

-- 名冊匯入：p_rows 為陣列，每列 {row, employee_no, display_name, name_native, lang, institution, job_title,
--   designations, hire_date, birth_date, is_active}。以工號為準：沒有就新增、有就更新。
--   designations 欄位有出現（即使空白）就整組取代；沒出現則不動。
-- 回傳每列結果 {row, ok, action, message}。全部列都檢查，錯誤列不寫入、其他列照常寫入。
create or replace function hok_training.staff_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = hok_training, public as $$
declare
  r jsonb; res jsonb := '[]'::jsonb; rn int;
  v_no text; v_name text; v_inst bigint; v_job text; v_lang text; v_hire date; v_birth date; v_active boolean;
  v_desig text[]; d text; v_code text; v_existing hok_training.staff; v_id uuid; v_action text; errs text[];
begin
  if not (hok_training.can_write()
          or cardinality(hok_training.my_institutions(array['institution_manager']::hok_training.app_role[])) > 0) then
    raise exception '沒有匯入名冊的權限' using errcode = 'insufficient_privilege';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    rn := coalesce((r ->> 'row')::int, 0);
    errs := '{}';
    v_no := upper(btrim(coalesce(r ->> 'employee_no', '')));
    v_name := btrim(coalesce(r ->> 'display_name', ''));
    if v_no = '' then errs := array_append(errs, '工號空白'); elsif v_no !~ '^[A-Z0-9_-]+$' then errs := array_append(errs, format('工號「%s」只能有英文、數字', v_no)); end if;
    if v_name = '' then errs := array_append(errs, '姓名空白'); end if;

    -- 機構：代碼、名稱或別名皆可
    v_inst := null;
    if coalesce(btrim(r ->> 'institution'), '') = '' then errs := array_append(errs, '機構空白');
    else
      select i.id into v_inst from hok_training.institutions i
       where i.code = btrim(r ->> 'institution') or i.short_name = btrim(r ->> 'institution') or i.full_name = btrim(r ->> 'institution')
       limit 1;
      if v_inst is null then
        select institution_id into v_inst from hok_training.institution_aliases where alias = btrim(r ->> 'institution');
      end if;
      if v_inst is null then errs := array_append(errs, format('找不到機構「%s」', r ->> 'institution'));
      elsif exists (select 1 from hok_training.institutions where id = v_inst and parent_id is not null) then
        select parent_id into v_inst from hok_training.institutions where id = v_inst; -- 樓層單位歸到所屬館別
      end if;
      if v_inst is not null and not hok_training.can_manage_staff_in(v_inst) then
        errs := array_append(errs, '沒有管理這個機構人員的權限');
      end if;
    end if;

    -- 職務類別：代碼或名稱
    v_job := null;
    if coalesce(btrim(r ->> 'job_title'), '') <> '' then
      select code into v_job from hok_training.job_titles where code = btrim(r ->> 'job_title') or name = btrim(r ->> 'job_title');
      if v_job is null then errs := array_append(errs, format('找不到職務類別「%s」', r ->> 'job_title')); end if;
    end if;

    -- 語言
    v_lang := case lower(btrim(coalesce(r ->> 'lang', '')))
                when '' then 'zh-TW' when 'zh-tw' then 'zh-TW' when '中文' then 'zh-TW' when '華語' then 'zh-TW'
                when 'vi' then 'vi' when '越南' then 'vi' when '越南語' then 'vi' when '越南文' then 'vi'
                when 'id' then 'id' when '印尼' then 'id' when '印尼語' then 'id' when '印尼文' then 'id'
                else null end;
    if v_lang is null then errs := array_append(errs, format('語言「%s」請填 中文、越南、印尼', r ->> 'lang')); end if;

    -- 日期（前端已轉成 YYYY-MM-DD；空白＝不填）
    v_hire := null; v_birth := null;
    if coalesce(r ->> 'hire_date', '') <> '' then
      v_hire := hok_training.try_date(r ->> 'hire_date');
      if v_hire is null then errs := array_append(errs, format('到職日「%s」看不懂', r ->> 'hire_date')); end if;
    end if;
    if coalesce(r ->> 'birth_date', '') <> '' then
      v_birth := hok_training.try_date(r ->> 'birth_date');
      if v_birth is null then errs := array_append(errs, format('生日「%s」看不懂', r ->> 'birth_date')); end if;
    end if;
    v_active := case lower(btrim(coalesce(r ->> 'is_active', ''))) when '離職' then false when 'false' then false when '否' then false else true end;

    -- 任務身分：以、，, 或空白分隔
    v_desig := null;
    if r ? 'designations' then
      v_desig := '{}';
      foreach d in array regexp_split_to_array(btrim(coalesce(r ->> 'designations', '')), '[、，,;；\s]+') loop
        continue when d = '';
        select code into v_code from hok_training.designation_defs where name = d or code = d;
        if v_code is null then errs := array_append(errs, format('找不到任務身分「%s」（可填：感管專責、進階照服員、防火管理員）', d));
        else v_desig := v_desig || v_code; end if;
      end loop;
    end if;

    -- 工號已存在但在別的機構、而呼叫者管不到：不能搬走
    select * into v_existing from hok_training.staff where employee_no = v_no;
    if found and not hok_training.can_manage_staff_in(v_existing.institution_id) then
      errs := array_append(errs, format('工號 %s 已在其他機構的名冊，請聯絡生福課', v_no));
    end if;

    if cardinality(errs) > 0 then
      res := res || jsonb_build_object('row', rn, 'ok', false, 'employee_no', v_no, 'message', array_to_string(errs, '；'));
      continue;
    end if;

    begin
      if v_existing.id is null then
        insert into hok_training.staff (employee_no, display_name, name_native, lang_code, institution_id, job_title, hire_date, birth_date, is_active)
        values (v_no, v_name, nullif(btrim(r ->> 'name_native'), ''), v_lang, v_inst, v_job, v_hire, v_birth, v_active)
        returning id into v_id;
        v_action := '新增';
      else
        update hok_training.staff set display_name = v_name,
               name_native = coalesce(nullif(btrim(r ->> 'name_native'), ''), name_native),
               lang_code = case when coalesce(r ->> 'lang', '') = '' then lang_code else v_lang end,
               institution_id = v_inst, job_title = coalesce(v_job, job_title),
               hire_date = coalesce(v_hire, hire_date), birth_date = coalesce(v_birth, birth_date),
               is_active = v_active
         where id = v_existing.id returning id into v_id;
        v_action := '更新';
      end if;
      if v_desig is not null then
        delete from hok_training.staff_designations where staff_id = v_id and designation_code <> all(v_desig);
        insert into hok_training.staff_designations (staff_id, designation_code)
        select v_id, unnest(v_desig) on conflict do nothing;
      end if;
      if not v_active then  -- 離職：個人帳號一併停用
        update hok_training.accounts set is_active = false where staff_id = v_id and kind = 'personal';
        update auth.users set banned_until = 'infinity' where id in (select id from hok_training.accounts where staff_id = v_id and kind = 'personal');
      end if;
      res := res || jsonb_build_object('row', rn, 'ok', true, 'employee_no', v_no, 'action', v_action);
    exception when others then
      res := res || jsonb_build_object('row', rn, 'ok', false, 'employee_no', v_no, 'message', sqlerrm);
    end;
    v_existing := null;
  end loop;
  return res;
end $$;

-- 管理者可讀名冊上人員對應的帳號狀態（accounts_read 原本只有系統管理者、生福課主管）
drop policy if exists accounts_read_inst on hok_training.accounts;
create policy accounts_read_inst on hok_training.accounts for select to authenticated
  using (kind = 'personal' and staff_id in (select id from hok_training.staff
          where institution_id = any(hok_training.my_institutions(array['institution_manager']::hok_training.app_role[]))));

-- 任務身分：機構管理者也可維護自己機構人員的任務身分
drop policy if exists staff_designations_write on hok_training.staff_designations;
create policy staff_designations_write on hok_training.staff_designations for all to authenticated
  using (exists (select 1 from hok_training.staff p where p.id = staff_id and hok_training.can_manage_staff_in(p.institution_id)))
  with check (exists (select 1 from hok_training.staff p where p.id = staff_id and hok_training.can_manage_staff_in(p.institution_id)));

revoke all on function hok_training._can_manage_account(uuid) from public;
grant execute on function hok_training._can_manage_account(uuid) to authenticated;
grant execute on function
  hok_training.can_manage_staff_in(bigint), hok_training.admin_create_personal_account(uuid, text),
  hok_training.admin_create_manager_account(text, text, text, uuid), hok_training.admin_reset_password(uuid, text),
  hok_training.admin_set_account_active(uuid, boolean), hok_training.mark_password_changed(),
  hok_training.admin_grant_role(uuid, hok_training.app_role, bigint), hok_training.admin_revoke_role(bigint),
  hok_training.admin_list_accounts(), hok_training.staff_import(jsonb), hok_training.account_domain()
  to authenticated;
