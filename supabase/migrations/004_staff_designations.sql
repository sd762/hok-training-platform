-- 004_staff_designations.sql
-- 員工任務身分：除了本身職務類別（staff.job_title），每人可再掛多個任務身分，
-- 例：感管專責、進階照服員、防火管理員。
-- 機構條件可設定「由任務身分自動判斷」：機構內有在職同仁掛著該身分，就算符合。可重複執行。

create table if not exists hok_training.designation_defs (
  code        text primary key,             -- infection_control／advanced_caregiver／fire_manager
  name        text not null unique,
  sort_order  int  not null default 0,
  is_active   boolean not null default true
);

create table if not exists hok_training.staff_designations (
  staff_id         uuid not null references hok_training.staff(id) on delete cascade,
  designation_code text not null references hok_training.designation_defs(code),
  since            date,                    -- 擔任起日（選填）
  note             text,
  created_at       timestamptz not null default now(),
  primary key (staff_id, designation_code)
);

insert into hok_training.designation_defs (code, name, sort_order) values
  ('infection_control',  '感管專責',   1),
  ('advanced_caregiver', '進階照服員', 2),
  ('fire_manager',       '防火管理員', 3)
on conflict (code) do update set name = excluded.name, sort_order = excluded.sort_order;

-- 機構條件可指定「由哪個任務身分自動判斷」
alter table hok_training.condition_defs
  add column if not exists designation_code text references hok_training.designation_defs(code);
comment on column hok_training.condition_defs.designation_code is
  '有值時：機構內有在職同仁掛此任務身分即視為符合（另可手動勾選補充）';

update hok_training.condition_defs
   set designation_code = 'advanced_caregiver',
       description = '內訓「緊急災害應變暨意外事件處理」講師：有進階照服員的機構用進階照服員，沒有的用防火管理員。依名冊自動判斷（12/07 確認）'
 where code = 'has_advanced_caregiver';

-- 改寫：手動勾選 或 名冊自動判斷，任一成立即符合（樓層單位看所屬館別，含館內各樓層人員）
create or replace function hok_training.inst_has(p_institution bigint, p_condition text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  with top as (select coalesce(parent_id, id) as id from hok_training.institutions where id = p_institution)
  select exists (select 1 from hok_training.institution_conditions c, top
                  where c.condition_code = p_condition and c.institution_id = top.id)
      or exists (select 1
                   from hok_training.condition_defs d
                   join hok_training.staff_designations s on s.designation_code = d.designation_code
                   join hok_training.staff p on p.id = s.staff_id and p.is_active, top
                  where d.code = p_condition
                    and p.institution_id = any(hok_training.inst_family(top.id)));
$$;

alter table hok_training.designation_defs   enable row level security;
alter table hok_training.staff_designations enable row level security;
grant select, insert, update, delete on hok_training.designation_defs, hok_training.staff_designations to authenticated;
grant all on hok_training.designation_defs, hok_training.staff_designations to service_role;

drop policy if exists designation_defs_read on hok_training.designation_defs;
create policy designation_defs_read on hok_training.designation_defs for select to authenticated using (true);
drop policy if exists designation_defs_write on hok_training.designation_defs;
create policy designation_defs_write on hok_training.designation_defs for all to authenticated
  using (hok_training.can_write()) with check (hok_training.can_write());

-- 看得到這個人，就看得到他的任務身分（沿用 staff 的可見範圍）
drop policy if exists staff_designations_read on hok_training.staff_designations;
create policy staff_designations_read on hok_training.staff_designations for select to authenticated
  using (exists (select 1 from hok_training.staff p where p.id = staff_id));
drop policy if exists staff_designations_write on hok_training.staff_designations;
create policy staff_designations_write on hok_training.staff_designations for all to authenticated
  using (hok_training.can_write()) with check (hok_training.can_write());
