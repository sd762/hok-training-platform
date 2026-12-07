-- 005_staff_institution_level.sql
-- 上課、名冊、報表一律使用「機構」層級（一館、三館不分樓層）。
-- 樓層單位（1館6樓、1館7樓、3館2樓、3館3樓）只給夜間消防抽考使用。
-- 本檔：人員所屬機構、管理角色的機構範圍只能是機構層級。可重複執行。

comment on column hok_training.institutions.parent_id is
  '樓層單位指向所屬館別。樓層單位只用於夜間消防抽考；上課、名冊、報表一律用機構層級。';

create or replace function hok_training.check_staff_institution()
returns trigger language plpgsql as $$
begin
  if new.institution_id is not null and not exists (
       select 1 from hok_training.institutions
        where id = new.institution_id and parent_id is null and for_staff) then
    raise exception '人員所屬機構必須是機構層級（例：一館），不能是樓層單位（例：1館6樓）'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists staff_institution_level on hok_training.staff;
create trigger staff_institution_level before insert or update of institution_id on hok_training.staff
  for each row execute function hok_training.check_staff_institution();

create or replace function hok_training.check_role_institution()
returns trigger language plpgsql as $$
begin
  if new.institution_id is not null and exists (
       select 1 from hok_training.institutions where id = new.institution_id and parent_id is not null) then
    raise exception '角色的機構範圍必須是機構層級，不能是樓層單位' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists account_roles_institution_level on hok_training.account_roles;
create trigger account_roles_institution_level before insert or update of institution_id on hok_training.account_roles
  for each row execute function hok_training.check_role_institution();
