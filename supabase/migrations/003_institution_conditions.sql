-- 003_institution_conditions.sql
-- 機構條件：每家機構可勾選的條件（例：有進階照服員）。
-- 內訓公版、新人訓練等「依機構條件決定內容」的規則都查這張表，
-- 條件改變時只要在系統設定畫面改勾選，不用改公版。可重複執行。

create table if not exists hok_training.condition_defs (
  code        text primary key,             -- has_advanced_caregiver
  name        text not null,                -- 有進階照服員
  description text,
  sort_order  int  not null default 0
);

create table if not exists hok_training.institution_conditions (
  institution_id bigint not null references hok_training.institutions(id) on delete cascade,
  condition_code text   not null references hok_training.condition_defs(code) on delete cascade,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references hok_training.accounts(id),
  primary key (institution_id, condition_code)
);
comment on table hok_training.institution_conditions is '有一列＝該機構符合此條件；沒有＝不符合。';

insert into hok_training.condition_defs (code, name, description, sort_order) values
  ('has_advanced_caregiver', '有進階照服員',
   '內訓「緊急災害應變暨意外事件處理」講師：有進階照服員的機構用進階照服員，沒有的用防火管理員（12/07 確認）', 1)
on conflict (code) do update set name = excluded.name, description = excluded.description;

-- 查詢某機構是否符合條件（樓層單位看所屬館別）
create or replace function hok_training.inst_has(p_institution bigint, p_condition text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (
    select 1 from hok_training.institution_conditions c
     where c.condition_code = p_condition
       and c.institution_id = (select coalesce(parent_id, id) from hok_training.institutions where id = p_institution)
  );
$$;
grant execute on function hok_training.inst_has(bigint, text) to authenticated;

alter table hok_training.condition_defs         enable row level security;
alter table hok_training.institution_conditions enable row level security;
grant select, insert, update, delete on hok_training.condition_defs, hok_training.institution_conditions to authenticated;
grant all on hok_training.condition_defs, hok_training.institution_conditions to service_role;

do $$
declare t text;
begin
  foreach t in array array['condition_defs', 'institution_conditions'] loop
    execute format('drop policy if exists %1$s_read on hok_training.%1$s', t);
    execute format('create policy %1$s_read on hok_training.%1$s for select to authenticated using (true)', t);
    execute format('drop policy if exists %1$s_write on hok_training.%1$s', t);
    execute format('create policy %1$s_write on hok_training.%1$s for all to authenticated
                    using (hok_training.can_write()) with check (hok_training.can_write())', t);
  end loop;
end $$;
