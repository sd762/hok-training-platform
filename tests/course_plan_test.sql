-- 工單 14 測試（只在空白的本機測試庫執行，001～006、009、012 之後）
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.ck(n text, ok boolean) returns text language sql as $$ select case when ok then 'PASS ' else 'FAIL ' end || n $$;
create or replace function pg_temp.su(u int) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || u)::text, false); end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return null; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.inst(c text) returns bigint language sql as $$ select id from hok_training.institutions where code = c $$;
-- 1 生福課主管 2 3C機構管理者 3 5C查核者 4 管理層 5 個人(3C)
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || g)::uuid, 'u' || g || '@x' from generate_series(1, 5) g;
insert into hok_training.staff (id, employee_no, display_name, institution_id, job_title, is_active)
select ('10000000-0000-0000-0000-00000000000' || v.n)::uuid, 'S' || v.n, v.nm, pg_temp.inst(v.c), v.j, v.a
  from (values (1, '三C主任', '3C', 'director', true), (2, '三C進階', '3C', 'caregiver', true), (3, '五C進階離職', '5C', 'caregiver', false),
               (4, '五C防火', '5C', 'caregiver', true), (5, '三C感管', '3C', 'nurse', true)) v(n, nm, c, j, a);
insert into hok_training.staff_designations (staff_id, designation_code) values
  ('10000000-0000-0000-0000-000000000002', 'advanced_caregiver'), ('10000000-0000-0000-0000-000000000003', 'advanced_caregiver'),
  ('10000000-0000-0000-0000-000000000004', 'fire_manager'), ('10000000-0000-0000-0000-000000000005', 'infection_control');
insert into hok_training.accounts (id, kind, display_name, staff_id)
select ('00000000-0000-0000-0000-00000000000' || g)::uuid, case when g = 5 then 'personal' else 'manager' end::hok_training.account_kind, 'U' || g,
       case when g = 5 then '10000000-0000-0000-0000-000000000005'::uuid end from generate_series(1, 5) g;
insert into hok_training.account_roles (account_id, role, institution_id)
select ('00000000-0000-0000-0000-00000000000' || v.n)::uuid, v.r::hok_training.app_role, pg_temp.inst(v.c)
  from (values (1, 'program_manager', null), (2, 'institution_manager', '3C'), (3, 'institution_checker', '5C'), (4, 'executive', null)) v(n, r, c);
create temp table v (k text primary key, id bigint, t text); grant all on v to authenticated;
create or replace function pg_temp.cell(c text, i text, f text) returns text language sql as $$
  select r ->> f from jsonb_array_elements(hok_training.course_plan_preview((select id from v where k = 'p')) -> 'rows') r
   where (r ->> 'institution_id')::bigint = pg_temp.inst(c) and (r ->> 'item_id')::bigint = (select id from v where k = i) $$;

set role authenticated; select pg_temp.su(1);
insert into v values ('p', hok_training.course_plan_create(130));
select hok_training.course_plan_set_purpose((select id from v where k = 'p'), '目的') \g /dev/null
insert into v values ('a', hok_training.course_item_save((select id from v where k = 'p'),
  '{"title":"主管課","month":2,"hours":1.5,"lecturer":{"type":"manager"},"categories":["nursing_home","corporate","elder_care"]}'));
insert into v values ('b', hok_training.course_item_save((select id from v where k = 'p'),
  '{"title":"應變","month":4,"hours":1.5,"categories":["nursing_home","corporate","elder_care"],"lecturer":{"type":"cond","cond":"has_advanced_caregiver","then":{"type":"designation","code":"advanced_caregiver"},"else":{"type":"designation","code":"fire_manager"}}}',
  '[{"category":"nursing_home","hours":2}]'));
insert into v values ('c', hok_training.course_item_save((select id from v where k = 'p'),
  '{"title":"加開課","month":5,"hours":1,"lecturer":{"type":"text","text":"外聘"},"categories":[]}',
  jsonb_build_array(jsonb_build_object('institution_id', pg_temp.inst('3C'), 'is_included', true, 'hours', 3))));
insert into v values ('d', hok_training.course_item_save((select id from v where k = 'p'),
  '{"title":"老福課","month":6,"hours":1,"lecturer":{"type":"designation","code":"infection_control"},"categories":["elder_care"]}',
  jsonb_build_array(jsonb_build_object('category', 'elder_care', 'hours', 2, 'title', '老福版'), jsonb_build_object('institution_id', pg_temp.inst('3C'), 'title', '三C版'),
    jsonb_build_object('institution_id', pg_temp.inst('5C'), 'is_included', false))));
select pg_temp.ck('主管職稱依類別', pg_temp.cell('3C', 'a', 'lecturer') = '機構主任' and pg_temp.cell('三館', 'a', 'lecturer') = '業務負責人' and pg_temp.cell('護家', 'a', 'lecturer') = '機構主任');
select pg_temp.ck('主管帶出姓名、沒有人時空白', pg_temp.cell('3C', 'a', 'names') = '三C主任' and pg_temp.cell('5C', 'a', 'names') = '');
select pg_temp.ck('有進階照服員用進階照服員並帶出姓名', pg_temp.cell('3C', 'b', 'lecturer') = '進階照服員' and pg_temp.cell('3C', 'b', 'names') = '三C進階');
select pg_temp.ck('離職的不算，改用防火管理員', pg_temp.cell('5C', 'b', 'lecturer') = '防火管理員' and pg_temp.cell('5C', 'b', 'names') = '五C防火');
select pg_temp.ck('類別差異只影響該類別', pg_temp.cell('護家', 'b', 'hours') = '2.0' and pg_temp.cell('三館', 'b', 'hours') = '1.5');
select pg_temp.ck('專屬課只有加開的機構有', pg_temp.cell('3C', 'c', 'hours') = '3.0' and pg_temp.cell('3D', 'c', 'hours') is null);
select pg_temp.ck('機構設定優先於類別，未設定的欄位沿用類別', pg_temp.cell('3C', 'd', 'title') = '三C版' and pg_temp.cell('3C', 'd', 'hours') = '2.0' and pg_temp.cell('3D', 'd', 'title') = '老福版');
select pg_temp.ck('機構可排除、不適用的類別沒有', pg_temp.cell('5C', 'd', 'title') is null and pg_temp.cell('三館', 'd', 'title') is null);
select pg_temp.ck('樓層單位不產生計畫表', pg_temp.cell('1館6樓', 'a', 'title') is null);
select pg_temp.ck('講師規則不完整擋下', pg_temp.err($$select hok_training.course_item_save((select id from v where k = 'p'), '{"title":"x","month":1,"hours":1,"lecturer":{"type":"cond","cond":"a","then":{"type":"manager"}},"categories":[]}')$$) like '%lecturer%');
select pg_temp.ck('月份錯誤擋下', pg_temp.err($$select hok_training.course_item_save((select id from v where k = 'p'), '{"title":"x","month":13,"hours":1,"lecturer":{"type":"manager"},"categories":[]}')$$) like '%month%');
select pg_temp.ck('不認得的類別擋下', pg_temp.err($$select hok_training.course_item_save((select id from v where k = 'p'), '{"title":"x","month":1,"hours":1,"lecturer":{"type":"manager"},"categories":["zz"]}')$$) like '%類別%');
select pg_temp.ck('同年度不能重複建立', pg_temp.err('select hok_training.course_plan_create(130)') like '%已經存在%');
select pg_temp.ck('套用前機構看不到', hok_training.course_plan_view((select id from v where k = 'p')) = '[]');

insert into v values ('tok', null, hok_training.course_plan_preview((select id from v where k = 'p')) ->> 'token');
select pg_temp.ck('套用回傳機構數', hok_training.course_plan_apply((select id from v where k = 'p'), array[pg_temp.inst('3C'), pg_temp.inst('5C')], (select t from v where k = 'tok')) = 2);
select hok_training.course_item_save((select id from v where k = 'p'), jsonb_build_object('id', (select id from v where k = 'a'), 'title', '主管課改', 'month', 3, 'hours', 1, 'lecturer', '{"type":"manager"}'::jsonb, 'categories', '["elder_care"]'::jsonb)) \g /dev/null
select pg_temp.ck('預覽後母本有變就不能套用', pg_temp.err($$select hok_training.course_plan_apply((select id from v where k = 'p'), array[pg_temp.inst('3C')], (select t from v where k = 'tok'))$$) like '%重新預覽%');
select hok_training.course_item_delete((select id from v where k = 'c')) \g /dev/null
select pg_temp.su(2);
select pg_temp.ck('機構管理者只看到自己機構，且還是套用時的內容', (select jsonb_array_length(x) = 1 and x -> 0 ->> 'code' = '3C' and jsonb_array_length(x -> 0 -> 'rows') = 4 and x -> 0 -> 'rows' -> 0 ->> 'title' = '主管課' and x -> 0 ->> 'purpose' = '目的'
  from (select hok_training.course_plan_view((select id from v where k = 'p')) x) y));
select pg_temp.ck('機構管理者不能預覽、存課、套用、建年度', pg_temp.err('select hok_training.course_plan_preview(1)') like '%只有系統%' and pg_temp.err($$select hok_training.course_item_save(1, '{}')$$) like '%只有系統%'
  and pg_temp.err($$select hok_training.course_plan_apply(1, '{}', '')$$) like '%只有系統%' and pg_temp.err('select hok_training.course_plan_create(131)') like '%只有系統%' and pg_temp.err('select hok_training.course_item_delete(1)') like '%只有系統%' and pg_temp.err($$select hok_training.course_plan_set_purpose(1, '')$$) like '%只有系統%');
select pg_temp.ck('機構管理者讀不到母本與別家計畫', (select count(*) = 0 from hok_training.course_items) and (select count(*) = 0 from hok_training.course_plan_rows where institution_id <> pg_temp.inst('3C')) and (select count(*) = 4 from hok_training.course_plan_rows));
select pg_temp.ck('不能直接寫資料表', pg_temp.err($$update hok_training.course_plan_rows set title = 'x'$$) like '%permission denied%' and pg_temp.err($$insert into hok_training.course_plans (roc_year) values (140)$$) like '%permission denied%');
select pg_temp.ck('內部函式不能呼叫', pg_temp.err('select * from hok_training._course_render(1)') like '%permission denied%' and pg_temp.err('select hok_training._course_lecturer_names(null, 1)') like '%permission denied%');
select pg_temp.su(5);
select pg_temp.ck('個人帳號只看到自己機構', (select jsonb_array_length(x) = 1 and x -> 0 ->> 'code' = '3C' from (select hok_training.course_plan_view((select id from v where k = 'p')) x) y));
select pg_temp.su(4);
select pg_temp.ck('管理層看得到全部已套用、不能套用', jsonb_array_length(hok_training.course_plan_view((select id from v where k = 'p'))) = 2 and pg_temp.err($$select hok_training.course_plan_apply(1, '{}', '')$$) like '%只有系統%');
select pg_temp.su(1);
select hok_training.course_plan_apply((select id from v where k = 'p'), array[pg_temp.inst('3C')], hok_training.course_plan_preview((select id from v where k = 'p')) ->> 'token') \g /dev/null
select pg_temp.ck('再次套用：改的更新、刪的移除，另一家不變', (select count(*) = 3 and bool_or(title = '主管課改' and month = 3) from hok_training.course_plan_rows where institution_id = pg_temp.inst('3C'))
  and (select bool_or(title = '主管課') from hok_training.course_plan_rows where institution_id = pg_temp.inst('5C')));
insert into v values ('q', hok_training.course_plan_create(131, (select id from v where k = 'p')));
select pg_temp.ck('複製年度含差異設定、目的', (select count(*) = 3 from hok_training.course_items where plan_id = (select id from v where k = 'q')) and (select purpose = '目的' from hok_training.course_plans where roc_year = 131)
  and (select count(*) = 4 from hok_training.course_overrides o join hok_training.course_items i on i.id = o.item_id where i.plan_id = (select id from v where k = 'q')));
reset role; set role anon;
select pg_temp.ck('未登入不能讀', pg_temp.err('select hok_training.course_plan_view(1)') like '%permission denied%' and pg_temp.err('select * from hok_training.course_plans') like '%permission denied%');
reset role;
