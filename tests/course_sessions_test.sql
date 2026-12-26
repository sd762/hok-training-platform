-- 工單 15 測試（只在空白的本機測試庫執行，001～006、009、012、013 之後）
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.ck(n text, ok boolean) returns text language sql as $$ select case when ok then 'PASS ' else 'FAIL ' end || n $$;
create or replace function pg_temp.su(u int) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || u)::text, false); end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return null; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.inst(c text) returns bigint language sql as $$ select id from hok_training.institutions where code = c $$;
-- 1 生福課主管 2 3C機構管理者 3 5C查核者 4 管理層 5 個人(3C) 6 個人(5C) 7 3C查核者 8 離職個人(3C)
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || g)::uuid, 'u' || g || '@x' from generate_series(1, 8) g;
insert into hok_training.staff (id, employee_no, display_name, institution_id, job_title, is_active)
select ('10000000-0000-0000-0000-00000000000' || v.n)::uuid, 'S' || v.n, v.nm, pg_temp.inst(v.c), 'caregiver', v.a
  from (values (5, '三C甲', '3C', true), (6, '五C乙', '5C', true), (8, '三C離職', '3C', false), (9, '三C丙', '3C', true)) v(n, nm, c, a);
insert into hok_training.accounts (id, kind, display_name, staff_id)
select ('00000000-0000-0000-0000-00000000000' || g)::uuid, case when g in (5, 6, 8) then 'personal' else 'manager' end::hok_training.account_kind, 'U' || g,
       case when g in (5, 6, 8) then ('10000000-0000-0000-0000-00000000000' || g)::uuid when g = 2 then '10000000-0000-0000-0000-000000000009'::uuid end from generate_series(1, 8) g;
insert into hok_training.account_roles (account_id, role, institution_id)
select ('00000000-0000-0000-0000-00000000000' || v.n)::uuid, v.r::hok_training.app_role, pg_temp.inst(v.c)
  from (values (1, 'program_manager', null), (2, 'institution_manager', '3C'), (3, 'institution_checker', '5C'), (4, 'executive', null), (7, 'institution_checker', '3C')) v(n, r, c);
create temp table v (k text primary key, id bigint, t text); grant all on v to authenticated;
create or replace function pg_temp.id(x text) returns bigint language sql as $$ select id from v where k = x $$;
create or replace function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Asia/Taipei')::date $$;
-- 開課內容；預設今天整天，簽到時間一定是開放的
create or replace function pg_temp.s(extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('title', '感控課', 'held_on', pg_temp.today(), 'start_time', '00:00', 'end_time', '23:59', 'location', '餐廳', 'lecturer', '感控專責', 'hours', 1.5) || extra $$;
create or replace function pg_temp.past() returns date language sql as $$ select make_date(extract(year from pg_temp.today())::int, 1, 1) $$;
create or replace function pg_temp.apply(c text) returns void language plpgsql as $$ begin
  perform hok_training.course_plan_apply(pg_temp.id('p'), array[pg_temp.inst(c)], hok_training.course_plan_preview(pg_temp.id('p')) ->> 'token'); end $$;
create or replace function pg_temp.one(p bigint) returns jsonb language sql as $$
  select x from jsonb_array_elements(hok_training.course_session_list(pg_temp.id('p'))) x where (x ->> 'id')::bigint = p $$;
grant select, insert, delete on storage.objects to authenticated;

set role authenticated; select pg_temp.su(1);
insert into v values ('p', hok_training.course_plan_create(extract(year from pg_temp.today())::int - 1911));
insert into v values ('a', hok_training.course_item_save(pg_temp.id('p'), '{"title":"感控","month":3,"hours":1.5,"lecturer":{"type":"text","text":"感控專責"},"categories":["elder_care"]}'));
insert into v values ('b', hok_training.course_item_save(pg_temp.id('p'), '{"title":"消防","month":4,"hours":1,"lecturer":{"type":"text","text":"消防員"},"categories":["elder_care"]}'));
select pg_temp.apply('3C'), pg_temp.apply('5C') \g /dev/null
insert into v select 'row' || case when institution_id = pg_temp.inst('3C') then '3' else '5' end || case when item_id = pg_temp.id('a') then 'a' else 'b' end, id from hok_training.course_plan_rows;

select pg_temp.su(7);
insert into v values ('s', hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s()));
select pg_temp.ck('機構查核者可以開課', pg_temp.one(pg_temp.id('s')) ->> 'title' = '感控課' and pg_temp.one(pg_temp.id('s')) ->> 'can_close' = 'false');
select pg_temp.ck('不能開別家的課', pg_temp.err('select hok_training.course_session_save(pg_temp.id(''row5a''), pg_temp.s())') like '%權限%');
select pg_temp.ck('日期要在該年度', pg_temp.err($$select hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s('{"held_on":"2024-05-01"}'))$$) like '%年度內%');
select pg_temp.ck('結束要晚於開始', pg_temp.err($$select hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s('{"end_time":"00:00"}'))$$) like '%晚於%');
select pg_temp.ck('缺欄位擋下', pg_temp.err($$select hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s('{"lecturer":" "}'))$$) like '%請填寫%');
select hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s(jsonb_build_object('id', pg_temp.id('s'), 'location', '空橋'))) \g /dev/null
select pg_temp.ck('可以修改', pg_temp.one(pg_temp.id('s')) ->> 'location' = '空橋');
select pg_temp.su(4);
select pg_temp.ck('管理層看得到、不能開課', pg_temp.one(pg_temp.id('s')) ->> 'can_edit' = 'false' and pg_temp.err('select hok_training.course_session_save(pg_temp.id(''row3a''), pg_temp.s())') like '%權限%');
select pg_temp.su(3);
select pg_temp.ck('別家機構看不到', pg_temp.one(pg_temp.id('s')) is null and pg_temp.err('select hok_training.course_session_detail(pg_temp.id(''s''))') like '%權限%');

-- 檔案
select pg_temp.su(7);
insert into v values ('f1', null, pg_temp.id('s') || '/material/11111111-1111-1111-1111-111111111111.pdf'), ('f2', null, pg_temp.id('s') || '/photo/22222222-2222-2222-2222-222222222222.jpg');
select pg_temp.ck('沒有上傳成功不能登記', pg_temp.err($$select hok_training.course_file_add((select t from v where k = 'f1'), 'a.pdf')$$) like '%上傳成功%');
insert into storage.objects (bucket_id, name) select 'course-files', t from v where k in ('f1', 'f2');
insert into v select 'id' || k, hok_training.course_file_add(t, k || '.x') from v where k in ('f1', 'f2');
select pg_temp.ck('路徑格式不對擋下', pg_temp.err($$insert into storage.objects (bucket_id, name) values ('course-files', pg_temp.id('s') || '/other/x.pdf')$$) like '%row-level security%');
select pg_temp.su(3);
select pg_temp.ck('別家不能上傳、讀不到檔案', pg_temp.err($$insert into storage.objects (bucket_id, name) values ('course-files', pg_temp.id('s') || '/photo/33333333-3333-3333-3333-333333333333.jpg')$$) like '%row-level security%'
  and (select count(*) = 0 from storage.objects));

-- 簽到
select pg_temp.su(5);
select pg_temp.ck('同仁看得到自己機構的場次，沒有人數', pg_temp.one(pg_temp.id('s')) ->> 'checkin' = 'open' and pg_temp.one(pg_temp.id('s')) ->> 'signed' is null);
select pg_temp.ck('同仁只讀得到教材', (select count(*) = 1 and bool_and(name like '%/material/%') from storage.objects) and jsonb_array_length(hok_training.course_session_detail(pg_temp.id('s')) -> 'files') = 1);
select hok_training.course_check_in(pg_temp.id('s')) \g /dev/null
select pg_temp.ck('簽到後看得到自己的時間', pg_temp.one(pg_temp.id('s')) ->> 'my_signed_at' is not null);
select hok_training.course_check_in_cancel(pg_temp.id('s')) \g /dev/null
select pg_temp.ck('可以自己取消', pg_temp.one(pg_temp.id('s')) ->> 'my_signed_at' is null);
select hok_training.course_check_in(pg_temp.id('s')), hok_training.course_check_in(pg_temp.id('s')) \g /dev/null
select pg_temp.ck('同仁看不到名單', hok_training.course_session_detail(pg_temp.id('s')) -> 'signed' = '[]' and hok_training.course_session_detail(pg_temp.id('s')) -> 'unsigned' = '[]');
select pg_temp.ck('同仁不能開課、結案', pg_temp.err('select hok_training.course_session_save(pg_temp.id(''row3a''), pg_temp.s())') like '%權限%' and pg_temp.err('select hok_training.course_session_close(pg_temp.id(''s''))') like '%權限%');
select pg_temp.su(6);
select pg_temp.ck('別家同仁不能簽到', pg_temp.err('select hok_training.course_check_in(pg_temp.id(''s''))') like '%所屬機構%');
select pg_temp.su(8);
select pg_temp.ck('離職不能簽到', pg_temp.err('select hok_training.course_check_in(pg_temp.id(''s''))') like '%工號登入%');
select pg_temp.su(2);
select pg_temp.ck('管理帳號不能簽到', pg_temp.err('select hok_training.course_check_in(pg_temp.id(''s''))') like '%工號登入%');
select pg_temp.ck('名單：重複按只有一筆，未簽到只列在職', (select jsonb_array_length(d -> 'signed') = 1 and d -> 'signed' -> 0 ->> 'name' = '三C甲' and jsonb_array_length(d -> 'unsigned') = 1 and d -> 'unsigned' -> 0 ->> 'name' = '三C丙'
  from hok_training.course_session_detail(pg_temp.id('s')) d));
select pg_temp.ck('有人簽到後不能改日期、不能刪除', pg_temp.err($$select hok_training.course_session_save(null, pg_temp.s(jsonb_build_object('id', pg_temp.id('s'), 'held_on', pg_temp.past())))$$) like '%上課日期%'
  and pg_temp.err('select hok_training.course_session_delete(pg_temp.id(''s''))') like '%不能刪除%');
select pg_temp.ck('課程還沒結束不能結案', pg_temp.err('select hok_training.course_session_close(pg_temp.id(''s''))') like '%還沒結束%');

-- 過去的課：不能線上簽到，可上傳掃描檔後結案
insert into v values ('o', hok_training.course_session_save(pg_temp.id('row3a'), pg_temp.s(jsonb_build_object('held_on', pg_temp.past(), 'start_time', '00:00', 'end_time', '00:01'))));
select pg_temp.ck('同一堂課可以分兩場', (select count(*) = 2 from jsonb_array_elements(hok_training.course_session_list(pg_temp.id('p'))) x where (x ->> 'row_id')::bigint = pg_temp.id('row3a')));
select pg_temp.ck('沒有簽到資料不能結案', pg_temp.err('select hok_training.course_session_close(pg_temp.id(''o''))') like '%還沒有簽到%');
select pg_temp.su(5);
select pg_temp.ck('過了時間不能簽到', pg_temp.err('select hok_training.course_check_in(pg_temp.id(''o''))') like '%不是簽到時間%');
select pg_temp.su(7);
insert into v values ('f3', null, pg_temp.id('o') || '/signin/44444444-4444-4444-4444-444444444444.pdf');
insert into storage.objects (bucket_id, name) select 'course-files', t from v where k = 'f3';
insert into v select 'idf3', hok_training.course_file_add(t, '簽到單.pdf') from v where k = 'f3';
select pg_temp.ck('查核者不能結案', pg_temp.err('select hok_training.course_session_close(pg_temp.id(''o''))') like '%可以結案%');
select pg_temp.su(2);
select hok_training.course_session_close(pg_temp.id('o')) \g /dev/null
select pg_temp.ck('結案後鎖定', pg_temp.one(pg_temp.id('o')) ->> 'closed' = 'true' and pg_temp.err($$select hok_training.course_session_save(null, pg_temp.s(jsonb_build_object('id', pg_temp.id('o'))))$$) like '%已結案%'
  and pg_temp.err('select hok_training.course_file_delete(pg_temp.id(''idf3''))') like '%已結案%' and not hok_training.course_can_write_file((select t from v where k = 'f3')));
select pg_temp.ck('重新開啟要填原因', pg_temp.err('select hok_training.course_session_reopen(pg_temp.id(''o''), '''')') like '%原因%');
select hok_training.course_session_reopen(pg_temp.id('o'), '補照片') \g /dev/null
select pg_temp.ck('重新開啟後可編輯', pg_temp.one(pg_temp.id('o')) ->> 'closed' = 'false');
select pg_temp.ck('有檔案不能刪場次', pg_temp.err('select hok_training.course_session_delete(pg_temp.id(''o''))') like '%先刪除%');
select pg_temp.ck('刪除檔案回傳路徑', hok_training.course_file_delete(pg_temp.id('idf3')) = (select t from v where k = 'f3'));
select hok_training.course_session_delete(pg_temp.id('o')) \g /dev/null
select pg_temp.ck('開錯的場次可以刪除', pg_temp.one(pg_temp.id('o')) is null);

-- 重新套用母本
select pg_temp.su(1);
select hok_training.course_item_save(pg_temp.id('p'), jsonb_build_object('id', pg_temp.id('a'), 'title', '感控改', 'month', 9, 'hours', 2, 'lecturer', '{"type":"manager"}'::jsonb, 'categories', '["elder_care"]'::jsonb)) \g /dev/null
select pg_temp.apply('3C'), pg_temp.apply('5C') \g /dev/null
select pg_temp.ck('已開課的課不被更新，沒開課的照母本', (select title = '感控' and month = 3 from hok_training.course_plan_rows where id = pg_temp.id('row3a')) and (select title = '感控改' and month = 9 from hok_training.course_plan_rows where id = pg_temp.id('row5a')));
select hok_training.course_item_delete(pg_temp.id('a')), hok_training.course_item_delete(pg_temp.id('b')) \g /dev/null
select pg_temp.apply('3C'), pg_temp.apply('5C') \g /dev/null
select pg_temp.ck('母本刪課：已開課的保留，其他移除', (select array_agg(id) = array[pg_temp.id('row3a')] from hok_training.course_plan_rows));

select pg_temp.ck('不能直接讀寫資料表', pg_temp.err('select * from hok_training.course_attendance') like '%permission denied%' and pg_temp.err('delete from hok_training.course_sessions') like '%permission denied%');
select pg_temp.ck('內部函式不能呼叫', pg_temp.err('select hok_training._course_session_for_edit(1)') like '%permission denied%' and pg_temp.err('select hok_training._course_closed(1)') like '%permission denied%');
reset role; set role anon;
select pg_temp.ck('未登入不能讀、不能簽到', pg_temp.err('select hok_training.course_session_list(1)') like '%permission denied%' and pg_temp.err('select hok_training.course_check_in(1)') like '%permission denied%');
reset role;
