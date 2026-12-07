-- 006_workflow.sql
-- 全平台共用流程：指派 → 填寫 → 本人確認 → 初審 → 核定 → 存查
-- 各模組的紀錄（新人訓練、100 項考核、技術考、內訓開課、測考、消防）都掛一筆 work_item，
-- 流程狀態、指派、每一關的簽核都記在這裡；模組資料表只放自己的內容。
-- 狀態只能透過 flow_* 函式改變（伺服器端檢查身分與順序），前端不能直接改。可重複執行。
--
-- 規則（2026-12-07 定案）：
--   初審：受評者為照服員 → 機構查核者（照服組長）；其他職務 → 略過初審，直接由機構管理者負責。
--   核定：機構內到機構管理者即結案；教育訓練測考由生福課主管審查。
--   生福課主管可退回重審、重新開啟；管理層唯讀。

do $$ begin
  create type hok_training.work_status as enum (
    'assigned',      -- 已指派／填寫中
    'returned',      -- 退回（填寫中）
    'submitted',     -- 已送出，待初審
    'pending_approval', -- 待核定
    'approved'       -- 已核定（鎖定）
  );
exception when duplicate_object then null; end $$;

create table if not exists hok_training.work_types (
  code              text primary key,       -- onboarding／assessment100／tech_audit／inservice／exam／fire_exam
  name              text not null,
  needs_self_confirm boolean not null default true,  -- 需受評者本人確認
  needs_pre_review   boolean not null default true,  -- 需初審（只對照服員生效）
  approver          hok_training.app_role not null default 'institution_manager'
);

insert into hok_training.work_types (code, name, needs_self_confirm, needs_pre_review, approver) values
  ('onboarding',   '新進員工職前訓練',     true,  true,  'institution_manager'),
  ('assessment100','新進員工100項教學考核', true,  true,  'institution_manager'),
  ('tech_audit',   '技術考稽核',           true,  false, 'institution_manager'),
  ('inservice',    '在職內訓開課',         false, false, 'institution_manager'),
  ('exam',         '教育訓練測考',         false, false, 'program_manager'),
  ('fire_exam',    '夜間消防抽考',         false, false, 'institution_manager')
on conflict (code) do update set name = excluded.name, needs_self_confirm = excluded.needs_self_confirm,
  needs_pre_review = excluded.needs_pre_review, approver = excluded.approver;

create table if not exists hok_training.work_items (
  id                bigint generated always as identity primary key,
  work_type         text not null references hok_training.work_types(code),
  institution_id    bigint not null references hok_training.institutions(id),
  subject_staff_id  uuid references hok_training.staff(id),   -- 受評者／受訓者（開課紀錄可為空）
  title             text not null,
  status            hok_training.work_status not null default 'assigned',
  self_confirmed_at timestamptz,
  ref_table         text,                    -- 模組資料表（例：public.audit_records）
  ref_id            text,                    -- 模組資料列 id
  created_by        uuid references hok_training.accounts(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists work_items_inst on hok_training.work_items (institution_id, work_type, status);
create index if not exists work_items_subject on hok_training.work_items (subject_staff_id);

create table if not exists hok_training.work_assignments (
  work_item_id bigint not null references hok_training.work_items(id) on delete cascade,
  staff_id     uuid   not null references hok_training.staff(id),
  duty         text   not null check (duty in ('mentor', 'co_mentor', 'evaluator', 'instructor')),
  assigned_by  uuid references hok_training.accounts(id),
  assigned_at  timestamptz not null default now(),
  primary key (work_item_id, staff_id, duty)
);

create table if not exists hok_training.work_events (
  id             bigint generated always as identity primary key,
  work_item_id   bigint not null references hok_training.work_items(id) on delete cascade,
  action         text not null,              -- create／assign／self_confirm／submit／pre_review／approve／return／reopen
  account_id     uuid references hok_training.accounts(id),
  actor_staff_id uuid references hok_training.staff(id),     -- 簽章人（帳號對到的人員）
  from_status    hok_training.work_status,
  to_status      hok_training.work_status,
  note           text,
  at             timestamptz not null default now()
);
comment on table hok_training.work_events is '每一關誰、何時、做了什麼。列印表單的簽章／核章欄由此帶出。';

drop trigger if exists work_items_updated_at on hok_training.work_items;
create trigger work_items_updated_at before update on hok_training.work_items
  for each row execute function hok_training.set_updated_at();

------------------------------------------------------------
-- 判斷函式
------------------------------------------------------------
create or replace function hok_training.is_sys_admin()
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.has_role(array['sys_admin']::hok_training.app_role[]);
$$;

-- 對某機構是否具有角色（含全院角色）
create or replace function hok_training.has_role_at(p_role hok_training.app_role, p_institution bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select p_institution = any(hok_training.my_institutions(array[p_role]))
$$;

create or replace function hok_training.is_assigned(p_item bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.work_assignments
                  where work_item_id = p_item and staff_id = hok_training.my_staff_id());
$$;

create or replace function hok_training.can_view_item(p_item bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.work_items w where w.id = p_item and (
           w.subject_staff_id = hok_training.my_staff_id()
           or hok_training.is_assigned(w.id)
           or w.institution_id = any(hok_training.viewable_institutions())));
$$;

create or replace function hok_training.log_event(p_item bigint, p_action text,
  p_from hok_training.work_status, p_to hok_training.work_status, p_note text)
returns void language sql security definer set search_path = hok_training, public as $$
  insert into hok_training.work_events (work_item_id, action, account_id, actor_staff_id, from_status, to_status, note)
  values (p_item, p_action, auth.uid(), hok_training.my_staff_id(), p_from, p_to, p_note);
$$;

------------------------------------------------------------
-- 流程操作
------------------------------------------------------------
-- 建立：機構管理者（本機構）、生福課主管、系統管理者
create or replace function hok_training.flow_create(p_type text, p_institution bigint, p_subject uuid, p_title text,
  p_ref_table text default null, p_ref_id text default null)
returns bigint language plpgsql security definer set search_path = hok_training, public as $$
declare v_id bigint;
begin
  if not (hok_training.has_role_at('institution_manager', p_institution)
          or hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[])) then
    raise exception '只有機構管理者、生福課主管可以建立' using errcode = 'insufficient_privilege';
  end if;
  insert into hok_training.work_items (work_type, institution_id, subject_staff_id, title, ref_table, ref_id, created_by)
  values (p_type, p_institution, p_subject, p_title, p_ref_table, p_ref_id, auth.uid()) returning id into v_id;
  perform hok_training.log_event(v_id, 'create', null, 'assigned', null);
  return v_id;
end $$;

-- 指派：機構管理者（本機構）；被指派者須為同機構在職人員
create or replace function hok_training.flow_assign(p_item bigint, p_staff uuid, p_duty text)
returns void language plpgsql security definer set search_path = hok_training, public as $$
declare w hok_training.work_items;
begin
  select * into w from hok_training.work_items where id = p_item for update;
  if not found then raise exception '找不到這筆紀錄'; end if;
  if not (hok_training.has_role_at('institution_manager', w.institution_id) or hok_training.is_sys_admin()) then
    raise exception '只有機構管理者可以指派' using errcode = 'insufficient_privilege';
  end if;
  if w.status = 'approved' then raise exception '已核定的紀錄不能再指派'; end if;
  if not exists (select 1 from hok_training.staff where id = p_staff and is_active
                  and institution_id = (select coalesce(parent_id, id) from hok_training.institutions where id = w.institution_id)) then
    raise exception '被指派的人必須是本機構在職人員';
  end if;
  insert into hok_training.work_assignments (work_item_id, staff_id, duty, assigned_by)
  values (p_item, p_staff, p_duty, auth.uid()) on conflict do nothing;
  perform hok_training.log_event(p_item, 'assign', w.status, w.status, p_duty);
end $$;

-- 本人確認／送出／初審／核定／退回／重新開啟
create or replace function hok_training.flow_act(p_item bigint, p_action text, p_note text default null)
returns hok_training.work_status language plpgsql security definer set search_path = hok_training, public as $$
declare
  w   hok_training.work_items;
  t   hok_training.work_types;
  nxt hok_training.work_status;
  subject_is_caregiver boolean;
  is_im boolean; is_pm boolean;
begin
  select * into w from hok_training.work_items where id = p_item for update;
  if not found then raise exception '找不到這筆紀錄'; end if;
  select * into t from hok_training.work_types where code = w.work_type;
  select coalesce(job_title = 'caregiver', false) into subject_is_caregiver from hok_training.staff where id = w.subject_staff_id;
  subject_is_caregiver := coalesce(subject_is_caregiver, false);
  is_im := hok_training.has_role_at('institution_manager', w.institution_id) or hok_training.is_sys_admin();
  is_pm := hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[]);

  if p_action = 'self_confirm' then
    if w.subject_staff_id is null or w.subject_staff_id is distinct from hok_training.my_staff_id() then
      raise exception '只有受評者本人可以確認' using errcode = 'insufficient_privilege';
    end if;
    if w.status not in ('assigned', 'returned') then raise exception '目前狀態不能確認'; end if;
    update hok_training.work_items set self_confirmed_at = now() where id = p_item;
    perform hok_training.log_event(p_item, 'self_confirm', w.status, w.status, p_note);
    return w.status;

  elsif p_action = 'submit' then
    if not hok_training.is_assigned(p_item) then
      raise exception '只有被指派的人可以送出' using errcode = 'insufficient_privilege';
    end if;
    if w.status not in ('assigned', 'returned') then raise exception '目前狀態不能送出'; end if;
    if t.needs_self_confirm and w.subject_staff_id is not null and w.self_confirmed_at is null then
      raise exception '受評者本人尚未確認，不能送出';
    end if;
    nxt := case when t.needs_pre_review and subject_is_caregiver then 'submitted' else 'pending_approval' end;

  elsif p_action = 'pre_review' then
    if w.status <> 'submitted' then raise exception '目前狀態不需要初審'; end if;
    if not (hok_training.has_role_at('institution_checker', w.institution_id) or is_im) then
      raise exception '只有本機構的機構查核者或機構管理者可以初審' using errcode = 'insufficient_privilege';
    end if;
    nxt := 'pending_approval';

  elsif p_action = 'approve' then
    if w.status <> 'pending_approval' then raise exception '目前狀態不能核定'; end if;
    if not ((t.approver = 'institution_manager' and is_im) or (t.approver = 'program_manager' and is_pm)) then
      raise exception '沒有核定權限' using errcode = 'insufficient_privilege';
    end if;
    nxt := 'approved';

  elsif p_action = 'return' then
    if coalesce(btrim(p_note), '') = '' then raise exception '退回須填寫原因'; end if;
    if w.status = 'submitted' and (hok_training.has_role_at('institution_checker', w.institution_id) or is_im or is_pm) then null;
    elsif w.status = 'pending_approval' and (is_im or is_pm) then null;
    else raise exception '目前狀態不能退回，或沒有退回權限' using errcode = 'insufficient_privilege';
    end if;
    nxt := 'returned';

  elsif p_action = 'reopen' then
    if w.status <> 'approved' then raise exception '只有已核定的紀錄需要重新開啟'; end if;
    if coalesce(btrim(p_note), '') = '' then raise exception '重新開啟須填寫原因'; end if;
    if not (is_im or is_pm) then raise exception '只有機構管理者、生福課主管可以重新開啟' using errcode = 'insufficient_privilege'; end if;
    nxt := 'returned';

  else
    raise exception '未知的操作：%', p_action;
  end if;

  update hok_training.work_items set status = nxt,
         self_confirmed_at = case when nxt = 'returned' then null else self_confirmed_at end
   where id = p_item;
  perform hok_training.log_event(p_item, p_action, w.status, nxt, p_note);
  return nxt;
end $$;

-- 簽核軌跡（含簽核者姓名）：看得到這份紀錄的人，就看得到這份紀錄上每一關的簽核者。
-- 列印表單的簽章／核章欄由此帶出。
create or replace function hok_training.work_item_trail(p_item bigint)
returns table (at timestamptz, action text, from_status hok_training.work_status, to_status hok_training.work_status,
               signer text, account_name text, note text)
language sql stable security definer set search_path = hok_training, public as $$
  select e.at, e.action, e.from_status, e.to_status, s.display_name, a.display_name, e.note
    from hok_training.work_events e
    left join hok_training.staff s on s.id = e.actor_staff_id
    left join hok_training.accounts a on a.id = e.account_id
   where e.work_item_id = p_item and hok_training.can_view_item(p_item)
   order by e.id;
$$;

grant execute on all functions in schema hok_training to authenticated;

------------------------------------------------------------
-- RLS：可看＝受評者本人、被指派者、管理角色範圍內；寫入只能透過 flow_* 函式
------------------------------------------------------------
alter table hok_training.work_types       enable row level security;
alter table hok_training.work_items       enable row level security;
alter table hok_training.work_assignments enable row level security;
alter table hok_training.work_events      enable row level security;

revoke insert, update, delete on hok_training.work_items, hok_training.work_assignments, hok_training.work_events from authenticated;
grant select on hok_training.work_types, hok_training.work_items, hok_training.work_assignments, hok_training.work_events to authenticated;
grant insert, update, delete on hok_training.work_types to authenticated;
grant all on hok_training.work_types, hok_training.work_items, hok_training.work_assignments, hok_training.work_events to service_role;

drop policy if exists work_types_read on hok_training.work_types;
create policy work_types_read on hok_training.work_types for select to authenticated using (true);
drop policy if exists work_types_write on hok_training.work_types;
create policy work_types_write on hok_training.work_types for all to authenticated
  using (hok_training.can_write()) with check (hok_training.can_write());

drop policy if exists work_items_read on hok_training.work_items;
create policy work_items_read on hok_training.work_items for select to authenticated
  using (hok_training.can_view_item(id));
drop policy if exists work_assignments_read on hok_training.work_assignments;
create policy work_assignments_read on hok_training.work_assignments for select to authenticated
  using (hok_training.can_view_item(work_item_id));
drop policy if exists work_events_read on hok_training.work_events;
create policy work_events_read on hok_training.work_events for select to authenticated
  using (hok_training.can_view_item(work_item_id));
