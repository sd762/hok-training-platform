-- 013_course_sessions.sql
-- 工單 15：開課紀錄、簽到、教材與照片佐證。需先執行 012。可重複執行。只新增物件，不更動 001～012 與技術考的資料表。
--
-- 作法：
--   一筆開課（course_sessions）接在機構計畫表的一堂課（course_plan_rows）；同一堂課可分多場。
--   已開課的課，重新套用母本時保持原樣，不更新也不刪除（由 course_plan_rows 的觸發程序擋下，不必改 012）。
--   結案狀態記在共用流程 work_items（work_type = inservice，核定＝結案），結案後鎖定，重新開啟須填原因。
--   簽到一律由本人以個人帳號操作；系統不提供代簽。沒有帳號的人在印出的簽到單手簽，再上傳掃描檔。
--   資料表不直接開放讀寫，一律透過 course_* 函式。
--
-- 權限：
--   開課、上傳：本機構的機構管理者與機構查核者、生福課主管、系統管理者
--   結案、重新開啟：本機構的機構管理者、生福課主管、系統管理者
--   查看、列印：管理角色範圍內。同仁看得到自己機構的場次與教材，看不到名單和照片

------------------------------------------------------------
-- 一、資料表
------------------------------------------------------------
create table if not exists hok_training.course_sessions (
  id             bigint generated always as identity primary key,
  row_id         bigint not null references hok_training.course_plan_rows(id) on delete restrict,
  plan_id        bigint not null references hok_training.course_plans(id),
  institution_id bigint not null references hok_training.institutions(id),
  work_item_id   bigint not null unique references hok_training.work_items(id),
  title          text not null check (btrim(title) <> ''),
  held_on        date not null check (held_on >= date '2020-01-01'),
  start_time     time not null,
  end_time       time not null,
  location       text not null default '',
  lecturer       text not null check (btrim(lecturer) <> ''),
  hours          numeric(4,1) not null check (hours > 0 and hours <= 24),
  created_by     uuid references hok_training.accounts(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists course_sessions_row on hok_training.course_sessions (row_id);
create index if not exists course_sessions_plan on hok_training.course_sessions (plan_id, institution_id);

create table if not exists hok_training.course_attendance (
  session_id bigint not null references hok_training.course_sessions(id),
  staff_id   uuid   not null references hok_training.staff(id),
  signed_at  timestamptz not null default now(),
  account_id uuid references hok_training.accounts(id) on delete set null,
  primary key (session_id, staff_id)
);
create index if not exists course_attendance_staff on hok_training.course_attendance (staff_id);

create table if not exists hok_training.course_files (
  id          bigint generated always as identity primary key,
  session_id  bigint not null references hok_training.course_sessions(id),
  kind        text not null check (kind in ('material', 'photo', 'signin')),  -- 教材／照片佐證／手簽簽到單掃描檔
  path        text not null unique,                                          -- Storage 路徑：<場次>/<類別>/<uuid>.<副檔名>
  file_name   text not null,
  uploaded_by uuid references hok_training.accounts(id) on delete set null,
  uploaded_at timestamptz not null default now()
);
create index if not exists course_files_session on hok_training.course_files (session_id);

-- 已開課的課保持原樣：套用時略過更新與刪除
create or replace function hok_training._course_row_keep_opened()
returns trigger language plpgsql security definer set search_path = hok_training, public as $$
begin
  if exists (select 1 from hok_training.course_sessions where row_id = old.id) then return null; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists course_plan_rows_keep_opened on hok_training.course_plan_rows;
create trigger course_plan_rows_keep_opened before update or delete on hok_training.course_plan_rows
  for each row execute function hok_training._course_row_keep_opened();

------------------------------------------------------------
-- 二、判斷函式
------------------------------------------------------------
create or replace function hok_training._course_can_edit(p_institution bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select p_institution = any(hok_training.my_institutions(
    array['sys_admin', 'program_manager', 'institution_manager', 'institution_checker']::hok_training.app_role[]));
$$;
create or replace function hok_training._course_can_close(p_institution bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select p_institution = any(hok_training.my_institutions(
    array['sys_admin', 'program_manager', 'institution_manager']::hok_training.app_role[]));
$$;
create or replace function hok_training._course_closed(p_session bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.course_sessions s join hok_training.work_items w on w.id = s.work_item_id
                  where s.id = p_session and w.status = 'approved');
$$;
-- 登入者本人；只有個人帳號能簽到
create or replace function hok_training._course_personal_staff()
returns uuid language sql stable security definer set search_path = hok_training, public as $$
  select a.staff_id from hok_training.accounts a join hok_training.staff s on s.id = a.staff_id and s.is_active
   where a.id = auth.uid() and a.is_active and a.kind = 'personal';
$$;
-- 同仁看得到的場次：自己機構的，或自己簽到過的
create or replace function hok_training._course_mine(p_session bigint)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.course_sessions s join hok_training.staff me on me.id = hok_training._course_personal_staff()
                  where s.id = p_session and (s.institution_id = me.institution_id
                     or exists (select 1 from hok_training.course_attendance a where a.session_id = s.id and a.staff_id = me.id)));
$$;
-- 簽到時間（台灣時間）：上課前 30 分鐘到下課後 60 分鐘
create or replace function hok_training._course_checkin_state(p_on date, p_start time, p_end time)
returns text language sql stable set search_path = hok_training, public as $$
  select case when n < p_on + p_start - interval '30 minutes' then 'before'
              when n > p_on + p_end + interval '60 minutes' then 'after' else 'open' end
    from (select now() at time zone 'Asia/Taipei' as n) x;
$$;

-- 取出場次並鎖定，確認可以編輯
create or replace function hok_training._course_session_for_edit(p_id bigint)
returns hok_training.course_sessions language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions;
begin
  select * into s from hok_training.course_sessions where id = p_id for update;
  if not found or not hok_training._course_can_edit(s.institution_id) then
    raise exception '找不到這場課，或您沒有編輯權限' using errcode = 'insufficient_privilege';
  end if;
  if hok_training._course_closed(p_id) then raise exception '這場課已結案，要修改請先重新開啟'; end if;
  return s;
end $$;

------------------------------------------------------------
-- 三、開課
------------------------------------------------------------
-- p 沒有 id＝新開一場；欄位：title、held_on、start_time、end_time、location、lecturer、hours
create or replace function hok_training.course_session_save(p_row bigint, p jsonb)
returns bigint language plpgsql volatile security definer set search_path = hok_training, public as $$
declare
  v_id bigint := (p ->> 'id')::bigint; r hok_training.course_plan_rows; s hok_training.course_sessions; v_item bigint;
  v_title text := btrim(coalesce(p ->> 'title', '')); v_lecturer text := btrim(coalesce(p ->> 'lecturer', ''));
  v_on date := (p ->> 'held_on')::date; v_start time := (p ->> 'start_time')::time; v_end time := (p ->> 'end_time')::time;
  v_hours numeric := (p ->> 'hours')::numeric; v_year int;
begin
  if v_title = '' or v_lecturer = '' or v_on is null or v_start is null or v_end is null or v_hours is null then
    raise exception '請填寫課程名稱、日期、時間、時數和講師' using errcode = 'check_violation';
  end if;
  if v_end <= v_start then raise exception '結束時間要晚於開始時間' using errcode = 'check_violation'; end if;
  if v_id is null then
    -- 鎖住這一列，避免同時套用母本把它刪掉
    select * into r from hok_training.course_plan_rows where id = p_row for update;
    if not found or not hok_training._course_can_edit(r.institution_id) then
      raise exception '找不到這堂課，或您沒有這家機構的開課權限' using errcode = 'insufficient_privilege';
    end if;
  else
    s := hok_training._course_session_for_edit(v_id);
    select * into r from hok_training.course_plan_rows where id = s.row_id;
  end if;
  select roc_year into v_year from hok_training.course_plans where id = r.plan_id;
  if extract(year from v_on)::int - 1911 <> v_year then
    raise exception '上課日期要在 % 年度內', v_year using errcode = 'check_violation';
  end if;
  if v_id is null then
    insert into hok_training.work_items (work_type, institution_id, title, ref_table, created_by)
    values ('inservice', r.institution_id, v_title, 'hok_training.course_sessions', auth.uid()) returning id into v_item;
    insert into hok_training.course_sessions (row_id, plan_id, institution_id, work_item_id, title, held_on, start_time, end_time, location, lecturer, hours, created_by)
    values (r.id, r.plan_id, r.institution_id, v_item, v_title, v_on, v_start, v_end, btrim(coalesce(p ->> 'location', '')), v_lecturer, v_hours, auth.uid())
    returning id into v_id;
    update hok_training.work_items set ref_id = v_id::text where id = v_item;
    perform hok_training.log_event(v_item, 'create', null, 'assigned', null);
  else
    if v_on <> s.held_on and exists (select 1 from hok_training.course_attendance where session_id = v_id) then
      raise exception '已經有人簽到，不能再改上課日期';
    end if;
    update hok_training.course_sessions set title = v_title, held_on = v_on, start_time = v_start, end_time = v_end,
           location = btrim(coalesce(p ->> 'location', '')), lecturer = v_lecturer, hours = v_hours where id = v_id;
    update hok_training.work_items set title = v_title where id = s.work_item_id;
  end if;
  return v_id;
end $$;

-- 刪除開錯的場次：沒有人簽到、沒有檔案時才可以
create or replace function hok_training.course_session_delete(p_id bigint)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions;
begin
  s := hok_training._course_session_for_edit(p_id);
  if exists (select 1 from hok_training.course_attendance where session_id = p_id) then raise exception '已經有人簽到，不能刪除'; end if;
  if exists (select 1 from hok_training.course_files where session_id = p_id) then raise exception '請先刪除這場課的教材和照片'; end if;
  delete from hok_training.course_sessions where id = p_id;
  delete from hok_training.work_items where id = s.work_item_id;
end $$;

-- 結案／重新開啟
create or replace function hok_training.course_session_close(p_id bigint)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions; v_from hok_training.work_status;
begin
  s := hok_training._course_session_for_edit(p_id);
  if not hok_training._course_can_close(s.institution_id) then
    raise exception '只有機構管理者、生福課主管可以結案' using errcode = 'insufficient_privilege';
  end if;
  if (now() at time zone 'Asia/Taipei') < s.held_on + s.end_time then raise exception '課程還沒結束，不能結案'; end if;
  if not exists (select 1 from hok_training.course_attendance where session_id = p_id)
     and not exists (select 1 from hok_training.course_files where session_id = p_id and kind = 'signin') then
    raise exception '還沒有簽到紀錄，也沒有上傳手簽的簽到單，不能結案';
  end if;
  select status into v_from from hok_training.work_items where id = s.work_item_id for update;
  update hok_training.work_items set status = 'approved' where id = s.work_item_id;
  perform hok_training.log_event(s.work_item_id, 'approve', v_from, 'approved', null);
end $$;

create or replace function hok_training.course_session_reopen(p_id bigint, p_note text)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions;
begin
  select * into s from hok_training.course_sessions where id = p_id for update;
  if not found or not hok_training._course_can_close(s.institution_id) then
    raise exception '只有機構管理者、生福課主管可以重新開啟' using errcode = 'insufficient_privilege';
  end if;
  perform hok_training.flow_act(s.work_item_id, 'reopen', p_note);
end $$;

------------------------------------------------------------
-- 四、簽到（本人）
------------------------------------------------------------
create or replace function hok_training.course_check_in(p_id bigint)
returns timestamptz language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions; v_me uuid := hok_training._course_personal_staff(); v_at timestamptz;
begin
  if v_me is null then raise exception '請用自己的工號登入簽到' using errcode = 'insufficient_privilege'; end if;
  select * into s from hok_training.course_sessions where id = p_id for share;
  if not found or s.institution_id is distinct from (select institution_id from hok_training.staff where id = v_me) then
    raise exception '這場課不是您所屬機構的課程' using errcode = 'insufficient_privilege';
  end if;
  select signed_at into v_at from hok_training.course_attendance where session_id = p_id and staff_id = v_me;
  if found then return v_at; end if;
  if hok_training._course_closed(p_id) or hok_training._course_checkin_state(s.held_on, s.start_time, s.end_time) <> 'open' then
    raise exception '現在不是簽到時間（上課前 30 分鐘到下課後 1 小時）';
  end if;
  insert into hok_training.course_attendance (session_id, staff_id, account_id) values (p_id, v_me, auth.uid())
  on conflict do nothing;
  select signed_at into v_at from hok_training.course_attendance where session_id = p_id and staff_id = v_me;
  return v_at;
end $$;

-- 按錯可以在簽到時間內自己取消
create or replace function hok_training.course_check_in_cancel(p_id bigint)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions;
begin
  select * into s from hok_training.course_sessions where id = p_id for share;
  if not found or hok_training._course_closed(p_id) or hok_training._course_checkin_state(s.held_on, s.start_time, s.end_time) <> 'open' then
    raise exception '簽到時間已過，不能取消';
  end if;
  delete from hok_training.course_attendance where session_id = p_id and staff_id = hok_training._course_personal_staff();
end $$;

------------------------------------------------------------
-- 五、檔案
------------------------------------------------------------
create or replace function hok_training._course_path_session(p_path text)
returns bigint language sql immutable set search_path = hok_training, public as $$
  select case when p_path ~ '^\d{1,15}/(material|photo|signin)/[0-9a-f-]{36}\.[a-z0-9]{1,5}$' then split_part(p_path, '/', 1)::bigint end;
$$;
-- 供 Storage 權限規則使用
create or replace function hok_training.course_can_write_file(p_path text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.course_sessions s where s.id = hok_training._course_path_session(p_path)
                  and hok_training._course_can_edit(s.institution_id) and not hok_training._course_closed(s.id));
$$;
create or replace function hok_training.course_can_read_file(p_path text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.course_sessions s where s.id = hok_training._course_path_session(p_path)
                  and (s.institution_id = any(hok_training.viewable_institutions())
                       or (split_part(p_path, '/', 2) = 'material' and hok_training._course_mine(s.id))));
$$;

create or replace function hok_training.course_file_add(p_path text, p_name text)
returns bigint language plpgsql volatile security definer set search_path = hok_training, public as $$
declare v_id bigint; v_session bigint := hok_training._course_path_session(p_path);
begin
  if v_session is null then raise exception '檔案路徑不正確' using errcode = 'check_violation'; end if;
  perform hok_training._course_session_for_edit(v_session);
  if not exists (select 1 from storage.objects where bucket_id = 'course-files' and name = p_path) then
    raise exception '檔案沒有上傳成功，請再試一次';
  end if;
  insert into hok_training.course_files (session_id, kind, path, file_name, uploaded_by)
  values (v_session, split_part(p_path, '/', 2), p_path, coalesce(nullif(btrim(p_name), ''), '未命名'), auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- 回傳路徑，前端接著刪除 Storage 裡的檔案
create or replace function hok_training.course_file_delete(p_id bigint)
returns text language plpgsql volatile security definer set search_path = hok_training, public as $$
declare f hok_training.course_files;
begin
  select * into f from hok_training.course_files where id = p_id;
  if not found then raise exception '這個檔案已經刪除'; end if;
  perform hok_training._course_session_for_edit(f.session_id);
  delete from hok_training.course_files where id = p_id;
  return f.path;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('course-files', 'course-files', false, 52428800, array['application/pdf', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

------------------------------------------------------------
-- 六、讀取
------------------------------------------------------------
create or replace function hok_training.course_session_list(p_plan bigint)
returns jsonb language sql stable security definer set search_path = hok_training, public as $$
  with me as (select hok_training._course_personal_staff() as staff, hok_training.viewable_institutions() as insts)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'row_id', s.row_id, 'institution_id', s.institution_id, 'title', s.title, 'held_on', s.held_on,
      'start_time', to_char(s.start_time, 'HH24:MI'), 'end_time', to_char(s.end_time, 'HH24:MI'), 'location', s.location,
      'lecturer', s.lecturer, 'hours', s.hours, 'closed', w.status = 'approved',
      'checkin', case when w.status = 'approved' then 'after' else hok_training._course_checkin_state(s.held_on, s.start_time, s.end_time) end,
      'my_signed_at', (select a.signed_at from hok_training.course_attendance a where a.session_id = s.id and a.staff_id = me.staff),
      'can_edit', hok_training._course_can_edit(s.institution_id), 'can_close', hok_training._course_can_close(s.institution_id),
      'signed', case when s.institution_id = any(me.insts) then (select count(*) from hok_training.course_attendance a where a.session_id = s.id) end,
      'photos', case when s.institution_id = any(me.insts) then (select count(*) from hok_training.course_files f where f.session_id = s.id and f.kind = 'photo') end,
      'scans', case when s.institution_id = any(me.insts) then (select count(*) from hok_training.course_files f where f.session_id = s.id and f.kind = 'signin') end,
      'materials', (select count(*) from hok_training.course_files f where f.session_id = s.id and f.kind = 'material')
    ) order by s.held_on, s.start_time, s.id), '[]')
    from hok_training.course_sessions s join hok_training.work_items w on w.id = s.work_item_id, me
   where s.plan_id = p_plan and (s.institution_id = any(me.insts) or hok_training._course_mine(s.id));
$$;

-- 單場內容。名單、照片、掃描檔只給管理角色；同仁只拿到教材
create or replace function hok_training.course_session_detail(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = hok_training, public as $$
declare s hok_training.course_sessions; v_mgr boolean;
begin
  select * into s from hok_training.course_sessions where id = p_id;
  v_mgr := found and s.institution_id = any(hok_training.viewable_institutions());
  if s.id is null or not (v_mgr or hok_training._course_mine(p_id)) then
    raise exception '找不到這場課，或您沒有查看權限' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'path', f.path, 'file_name', f.file_name) order by f.id), '[]')
                from hok_training.course_files f where f.session_id = p_id and (v_mgr or f.kind = 'material')),
    'signed', case when v_mgr then (select coalesce(jsonb_agg(jsonb_build_object('employee_no', p.employee_no, 'name', p.display_name, 'at', a.signed_at) order by a.signed_at, p.employee_no), '[]')
                from hok_training.course_attendance a join hok_training.staff p on p.id = a.staff_id where a.session_id = p_id) else '[]' end,
    'unsigned', case when v_mgr then (select coalesce(jsonb_agg(jsonb_build_object('employee_no', p.employee_no, 'name', p.display_name) order by p.employee_no), '[]')
                from hok_training.staff p where p.institution_id = s.institution_id and p.is_active
                 and not exists (select 1 from hok_training.course_attendance a where a.session_id = p_id and a.staff_id = p.id)) else '[]' end);
end $$;

------------------------------------------------------------
-- 七、權限
------------------------------------------------------------
do $$
declare t text; f record;
begin
  foreach t in array array['course_sessions', 'course_attendance', 'course_files'] loop
    execute format('alter table hok_training.%I enable row level security', t);
    execute format('revoke all on hok_training.%I from public, anon, authenticated', t);
    execute format('grant all on hok_training.%I to service_role', t);
  end loop;
  -- 只處理本檔的函式，012 的授權不動
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'hok_training' and p.proname in (
              '_course_row_keep_opened', '_course_can_edit', '_course_can_close', '_course_closed', '_course_personal_staff', '_course_mine',
              '_course_checkin_state', '_course_session_for_edit', '_course_path_session',
              'course_session_save', 'course_session_delete', 'course_session_close', 'course_session_reopen', 'course_check_in', 'course_check_in_cancel',
              'course_can_write_file', 'course_can_read_file', 'course_file_add', 'course_file_delete', 'course_session_list', 'course_session_detail') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname like 'course\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

drop policy if exists hok_course_files_read on storage.objects;
create policy hok_course_files_read on storage.objects for select to authenticated
  using (bucket_id = 'course-files' and hok_training.course_can_read_file(name));
drop policy if exists hok_course_files_add on storage.objects;
create policy hok_course_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'course-files' and hok_training.course_can_write_file(name));
drop policy if exists hok_course_files_delete on storage.objects;
create policy hok_course_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'course-files' and hok_training.course_can_write_file(name));
