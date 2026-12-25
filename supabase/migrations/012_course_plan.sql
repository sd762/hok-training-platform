-- 012_course_plan.sql
-- 工單 14：年度內訓公版課程計畫。可重複執行。只新增物件，不更動 001～011 與技術考的資料表。
-- 不依賴 011（寄信）；011 沒執行也可以執行本檔。
--
-- 作法：一年一份母本（course_plans＋course_items），各類別、各機構只記與母本不同處（course_overrides）。
--   預覽 course_plan_preview() 算出各機構應有的計畫表 → 確認差異後 course_plan_apply() 存成各機構的正式計畫表（course_plan_rows）。
--   改母本不會直接影響機構看到的內容，套用後才會。
--
-- 講師規則（jsonb）：
--   {"type":"text","text":"清福醫院藥師"}                 固定文字
--   {"type":"manager"}                                   機構主管（老福、護家＝機構主任，法人＝業務負責人）
--   {"type":"designation","code":"infection_control"}     任務身分，可帶出該機構擔任此身分的人員
--   {"type":"cond","cond":"has_advanced_caregiver","then":{…},"else":{…}}   依機構條件二選一

------------------------------------------------------------
-- 一、資料表
------------------------------------------------------------
create or replace function hok_training.course_lecturer_ok(p jsonb)
returns boolean language plpgsql immutable set search_path = hok_training, public as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  return case p ->> 'type'
    when 'text' then coalesce(btrim(p ->> 'text'), '') <> ''
    when 'manager' then true
    when 'designation' then coalesce(p ->> 'code', '') <> ''
    when 'cond' then coalesce(p ->> 'cond', '') <> ''
      and coalesce(p -> 'then' ->> 'type', '') in ('text', 'manager', 'designation') and hok_training.course_lecturer_ok(p -> 'then')
      and coalesce(p -> 'else' ->> 'type', '') in ('text', 'manager', 'designation') and hok_training.course_lecturer_ok(p -> 'else')
    else false end;
end $$;

create table if not exists hok_training.course_plans (
  id         bigint generated always as identity primary key,
  roc_year   int not null unique check (roc_year between 100 and 200),   -- 民國年
  purpose    text not null default '',                                   -- 計畫表上的「目的、辦法」
  created_at timestamptz not null default now()
);

create table if not exists hok_training.course_items (
  id         bigint generated always as identity primary key,
  plan_id    bigint not null references hok_training.course_plans(id) on delete cascade,
  sort_order int not null default 0,                                     -- 同一個月內的順序
  title      text not null check (btrim(title) <> ''),
  month      int not null check (month between 1 and 12),
  hours      numeric(4,1) not null check (hours > 0 and hours <= 24),
  lecturer   jsonb not null check (hok_training.course_lecturer_ok(lecturer)),
  categories text[] not null default '{}'                                -- 適用類別；空＝只給個別機構加開
);
create index if not exists course_items_plan on hok_training.course_items (plan_id);

-- 與母本不同處：欄位空白＝照母本。機構的設定優先於類別的設定。
create table if not exists hok_training.course_overrides (
  id             bigint generated always as identity primary key,
  item_id        bigint not null references hok_training.course_items(id) on delete cascade,
  category       text references hok_training.institution_categories(code),
  institution_id bigint references hok_training.institutions(id) on delete cascade,
  is_included    boolean,                                                -- 只用於機構：true＝加開、false＝不上
  title          text check (title is null or btrim(title) <> ''),
  month          int check (month between 1 and 12),
  hours          numeric(4,1) check (hours > 0 and hours <= 24),
  lecturer       jsonb check (lecturer is null or hok_training.course_lecturer_ok(lecturer)),
  check (num_nonnulls(category, institution_id) = 1),
  check (institution_id is not null or is_included is null)
);
create unique index if not exists course_overrides_uniq
  on hok_training.course_overrides (item_id, coalesce(category, ''), coalesce(institution_id, 0));

-- 已套用到各機構的正式計畫表（工單 15 的開課紀錄接在這張表）
create table if not exists hok_training.course_plan_applies (
  plan_id        bigint not null references hok_training.course_plans(id),
  institution_id bigint not null references hok_training.institutions(id),
  purpose        text not null,
  applied_at     timestamptz not null default now(),
  applied_by     uuid references hok_training.accounts(id) on delete set null,
  primary key (plan_id, institution_id)
);
create table if not exists hok_training.course_plan_rows (
  id             bigint generated always as identity primary key,
  plan_id        bigint not null,
  institution_id bigint not null,
  item_id        bigint not null,   -- 母本課程編號。刻意不設外鍵：母本刪課後，套用前機構的計畫表仍保留原內容
  sort_order     int not null,
  title          text not null,
  month          int not null,
  hours          numeric(4,1) not null,
  lecturer       text not null,     -- 計畫表上顯示的講師
  lecturer_ref   jsonb not null,    -- 判斷後的講師規則，用來帶出目前擔任的人員
  foreign key (plan_id, institution_id) references hok_training.course_plan_applies (plan_id, institution_id),
  unique (plan_id, institution_id, item_id)
);

------------------------------------------------------------
-- 二、內部函式
------------------------------------------------------------
-- 依機構條件選出實際的講師規則
create or replace function hok_training._course_lecturer_pick(p jsonb, p_institution bigint)
returns jsonb language sql stable security definer set search_path = hok_training, public as $$
  select case when p ->> 'type' = 'cond'
    then case when hok_training.inst_has(p_institution, p ->> 'cond') then p -> 'then' else p -> 'else' end
    else p end;
$$;

create or replace function hok_training._course_lecturer_text(p jsonb, p_institution bigint)
returns text language sql stable security definer set search_path = hok_training, public as $$
  select case p ->> 'type'
    when 'text' then p ->> 'text'
    -- 護家的職稱登記為「機構主任／業務負責人」，計畫表沿用現行寫法取第一個
    when 'manager' then (select split_part(c.manager_title, '／', 1) from hok_training.institutions i
                           join hok_training.institution_categories c on c.code = i.category where i.id = p_institution)
    when 'designation' then coalesce((select name from hok_training.designation_defs where code = p ->> 'code'), p ->> 'code')
  end;
$$;

-- 該機構目前擔任此身分的在職人員；固定文字的講師回傳 null
create or replace function hok_training._course_lecturer_names(p jsonb, p_institution bigint)
returns text language sql stable security definer set search_path = hok_training, public as $$
  select case p ->> 'type'
    when 'manager' then (select coalesce(string_agg(s.display_name, '、' order by s.employee_no), '') from hok_training.staff s
                          where s.institution_id = p_institution and s.is_active and s.job_title = 'director')
    when 'designation' then (select coalesce(string_agg(s.display_name, '、' order by s.employee_no), '') from hok_training.staff s
                               join hok_training.staff_designations d on d.staff_id = s.id and d.designation_code = p ->> 'code'
                              where s.institution_id = p_institution and s.is_active)
  end;
$$;

-- 由母本算出每個機構的計畫表
create or replace function hok_training._course_render(p_plan bigint)
returns table (institution_id bigint, item_id bigint, sort_order int, title text, month int, hours numeric, lecturer text, lecturer_ref jsonb)
language sql stable security definer set search_path = hok_training, public as $$
  select x.inst, x.item, x.sort_order, x.title, x.month, x.hours, hok_training._course_lecturer_text(x.ref, x.inst), x.ref
    from (select i.id as inst, c.id as item, c.sort_order,
                 coalesce(oi.title, oc.title, c.title) as title,
                 coalesce(oi.month, oc.month, c.month) as month,
                 coalesce(oi.hours, oc.hours, c.hours) as hours,
                 hok_training._course_lecturer_pick(coalesce(oi.lecturer, oc.lecturer, c.lecturer), i.id) as ref
            from hok_training.course_items c
            cross join hok_training.institutions i
            left join hok_training.course_overrides oi on oi.item_id = c.id and oi.institution_id = i.id
            left join hok_training.course_overrides oc on oc.item_id = c.id and oc.category = i.category
           where c.plan_id = p_plan and i.parent_id is null and i.for_staff and i.is_active
             and coalesce(oi.is_included, i.category = any(c.categories))) x;
$$;

-- 預覽內容的指紋：套用時比對，確保套用的就是看過的內容
create or replace function hok_training._course_token(p_plan bigint)
returns text language sql stable security definer set search_path = hok_training, public as $$
  select md5(coalesce((select purpose from hok_training.course_plans where id = p_plan), '') || '|' ||
    coalesce((select string_agg(r::text, '|' order by r.institution_id, r.item_id) from hok_training._course_render(p_plan) r), ''));
$$;

create or replace function hok_training._course_require_write()
returns void language plpgsql stable security definer set search_path = hok_training, public as $$
begin
  if not hok_training.can_write() then
    raise exception '只有系統管理者和生福課主管可以維護內訓公版' using errcode = 'insufficient_privilege';
  end if;
end $$;

------------------------------------------------------------
-- 三、前端使用的函式
------------------------------------------------------------
-- 儲存一堂課與它的差異設定（整組取代）；p_item 沒有 id＝新增
create or replace function hok_training.course_item_save(p_plan bigint, p_item jsonb, p_overrides jsonb default '[]')
returns bigint language plpgsql volatile security definer set search_path = hok_training, public as $$
declare v_id bigint := (p_item ->> 'id')::bigint; v_cats text[];
begin
  perform hok_training._course_require_write();
  select coalesce(array_agg(x), '{}') into v_cats from jsonb_array_elements_text(coalesce(p_item -> 'categories', '[]')) x;
  if exists (select 1 from unnest(v_cats) c where c not in (select code from hok_training.institution_categories)) then
    raise exception '適用類別不正確' using errcode = 'check_violation';
  end if;
  if v_id is null then
    insert into hok_training.course_items (plan_id, sort_order, title, month, hours, lecturer, categories)
    values (p_plan, coalesce((p_item ->> 'sort_order')::int, 0), btrim(p_item ->> 'title'), (p_item ->> 'month')::int,
            (p_item ->> 'hours')::numeric, p_item -> 'lecturer', v_cats)
    returning id into v_id;
  else
    update hok_training.course_items set sort_order = coalesce((p_item ->> 'sort_order')::int, 0), title = btrim(p_item ->> 'title'),
           month = (p_item ->> 'month')::int, hours = (p_item ->> 'hours')::numeric, lecturer = p_item -> 'lecturer', categories = v_cats
     where id = v_id and plan_id = p_plan;
    if not found then raise exception '找不到這堂課，可能已被刪除，請重新整理' using errcode = 'no_data_found'; end if;
    delete from hok_training.course_overrides where item_id = v_id;
  end if;
  insert into hok_training.course_overrides (item_id, category, institution_id, is_included, title, month, hours, lecturer)
  select v_id, o ->> 'category', (o ->> 'institution_id')::bigint, (o ->> 'is_included')::boolean, nullif(btrim(o ->> 'title'), ''),
         (o ->> 'month')::int, (o ->> 'hours')::numeric, case when jsonb_typeof(o -> 'lecturer') = 'object' then o -> 'lecturer' end
    from jsonb_array_elements(coalesce(p_overrides, '[]')) o;
  return v_id;
end $$;

create or replace function hok_training.course_item_delete(p_id bigint)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
begin
  perform hok_training._course_require_write();
  delete from hok_training.course_items where id = p_id;
end $$;

-- 建立年度母本；p_copy_from 有值＝複製該年度的課程與差異設定
create or replace function hok_training.course_plan_create(p_year int, p_copy_from bigint default null)
returns bigint language plpgsql volatile security definer set search_path = hok_training, public as $$
declare v_id bigint; r record; v_item bigint;
begin
  perform hok_training._course_require_write();
  if exists (select 1 from hok_training.course_plans where roc_year = p_year) then
    raise exception '% 年度的母本已經存在', p_year using errcode = 'unique_violation';
  end if;
  insert into hok_training.course_plans (roc_year, purpose)
  values (p_year, coalesce((select purpose from hok_training.course_plans where id = p_copy_from), '')) returning id into v_id;
  for r in select * from hok_training.course_items where plan_id = p_copy_from order by id loop
    insert into hok_training.course_items (plan_id, sort_order, title, month, hours, lecturer, categories)
    values (v_id, r.sort_order, r.title, r.month, r.hours, r.lecturer, r.categories) returning id into v_item;
    insert into hok_training.course_overrides (item_id, category, institution_id, is_included, title, month, hours, lecturer)
    select v_item, category, institution_id, is_included, title, month, hours, lecturer
      from hok_training.course_overrides where item_id = r.id;
  end loop;
  return v_id;
end $$;

create or replace function hok_training.course_plan_set_purpose(p_plan bigint, p_purpose text)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
begin
  perform hok_training._course_require_write();
  update hok_training.course_plans set purpose = coalesce(p_purpose, '') where id = p_plan;
end $$;

create or replace function hok_training.course_plan_preview(p_plan bigint)
returns jsonb language plpgsql stable security definer set search_path = hok_training, public as $$
begin
  perform hok_training._course_require_write();
  return jsonb_build_object('token', hok_training._course_token(p_plan),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('institution_id', r.institution_id, 'item_id', r.item_id, 'sort_order', r.sort_order,
        'title', r.title, 'month', r.month, 'hours', r.hours, 'lecturer', r.lecturer,
        'names', hok_training._course_lecturer_names(r.lecturer_ref, r.institution_id)) order by r.month, r.sort_order, r.item_id)
      from hok_training._course_render(p_plan) r), '[]'));
end $$;

-- 套用到指定機構；p_token 是預覽時取得的指紋，內容變了就要重新預覽
create or replace function hok_training.course_plan_apply(p_plan bigint, p_institutions bigint[], p_token text)
returns int language plpgsql volatile security definer set search_path = hok_training, public as $$
declare v_n int;
begin
  perform hok_training._course_require_write();
  perform 1 from hok_training.course_plans where id = p_plan for update;
  if not found then raise exception '找不到這個年度的母本' using errcode = 'no_data_found'; end if;
  if p_token is distinct from hok_training._course_token(p_plan) then
    -- 不要用 serialization_failure（40001）：Supabase 的 API 會一直自動重試，畫面會卡住
    raise exception '預覽之後，母本或名冊又有變動。請重新預覽差異再套用';
  end if;
  insert into hok_training.course_plan_applies (plan_id, institution_id, purpose, applied_at, applied_by)
  select p_plan, i.id, p.purpose, now(), auth.uid()
    from hok_training.institutions i, hok_training.course_plans p
   where p.id = p_plan and i.id = any(p_institutions) and i.parent_id is null and i.for_staff and i.is_active
  on conflict (plan_id, institution_id) do update set purpose = excluded.purpose, applied_at = excluded.applied_at, applied_by = excluded.applied_by;
  get diagnostics v_n = row_count;
  delete from hok_training.course_plan_rows t
   where t.plan_id = p_plan and t.institution_id = any(p_institutions)
     and not exists (select 1 from hok_training._course_render(p_plan) r where r.institution_id = t.institution_id and r.item_id = t.item_id);
  insert into hok_training.course_plan_rows (plan_id, institution_id, item_id, sort_order, title, month, hours, lecturer, lecturer_ref)
  select p_plan, r.institution_id, r.item_id, r.sort_order, r.title, r.month, r.hours, r.lecturer, r.lecturer_ref
    from hok_training._course_render(p_plan) r where r.institution_id = any(p_institutions)
  on conflict (plan_id, institution_id, item_id) do update set sort_order = excluded.sort_order, title = excluded.title,
    month = excluded.month, hours = excluded.hours, lecturer = excluded.lecturer, lecturer_ref = excluded.lecturer_ref;
  return v_n;
end $$;

-- 已套用的計畫表：管理帳號看負責的機構，個人帳號看自己的機構
create or replace function hok_training._course_visible_institutions()
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.viewable_institutions()
      || coalesce((select array_agg(institution_id) from hok_training.staff
                    where id = hok_training.my_staff_id() and is_active and institution_id is not null), '{}');
$$;

create or replace function hok_training.course_plan_view(p_plan bigint)
returns jsonb language sql stable security definer set search_path = hok_training, public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'institution_id', i.id, 'code', i.code, 'short_name', i.short_name, 'full_name', coalesce(i.full_name, i.short_name), 'category', i.category,
      'is_test', i.is_test, 'purpose', a.purpose, 'applied_at', a.applied_at,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'institution_id', r.institution_id, 'item_id', r.item_id, 'sort_order', r.sort_order,
                  'title', r.title, 'month', r.month, 'hours', r.hours, 'lecturer', r.lecturer,
                  'names', hok_training._course_lecturer_names(r.lecturer_ref, r.institution_id)) order by r.month, r.sort_order, r.item_id)
                from hok_training.course_plan_rows r where r.plan_id = a.plan_id and r.institution_id = a.institution_id), '[]')
    ) order by i.sort_order, i.id), '[]')
    from hok_training.course_plan_applies a join hok_training.institutions i on i.id = a.institution_id
   where a.plan_id = p_plan and a.institution_id = any(hok_training._course_visible_institutions());
$$;

------------------------------------------------------------
-- 四、權限：寫入一律透過上面的函式
------------------------------------------------------------
do $$
declare t text; f record;
begin
  foreach t in array array['course_plans', 'course_items', 'course_overrides', 'course_plan_applies', 'course_plan_rows'] loop
    execute format('alter table hok_training.%I enable row level security', t);
    execute format('revoke all on hok_training.%I from public, anon, authenticated', t);
    execute format('grant select on hok_training.%I to authenticated', t);
    execute format('grant all on hok_training.%I to service_role', t);
    execute format('drop policy if exists %1$s_read on hok_training.%1$s', t);
  end loop;
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'hok_training' and (p.proname like 'course\_%' or p.proname like '\_course\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname like 'course\_%' or f.proname = '_course_visible_institutions' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
create policy course_plans_read on hok_training.course_plans for select to authenticated using (true);
create policy course_items_read on hok_training.course_items for select to authenticated using (hok_training.can_write());
create policy course_overrides_read on hok_training.course_overrides for select to authenticated using (hok_training.can_write());
create policy course_plan_applies_read on hok_training.course_plan_applies for select to authenticated
  using (institution_id = any(hok_training._course_visible_institutions()));
create policy course_plan_rows_read on hok_training.course_plan_rows for select to authenticated
  using (institution_id = any(hok_training._course_visible_institutions()));
