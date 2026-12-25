-- 工單 09 測試（只在空白的本機測試庫執行，001～010 之後）
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.ck(n text, ok boolean) returns text language sql as $$ select case when ok then 'PASS ' else 'FAIL ' end || n $$;
create or replace function pg_temp.su(u int) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || u)::text, false); end $$;
create or replace function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return null; exception when others then return sqlerrm; end $$;
-- 1 主管 2 3C機構管理者 3 5C機構管理者 4 3C查核者 5 台籍 6 越籍 7 未滿一個月 8 沒到職日 9 主管本人工號
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || g)::uuid, 'u' || g || '@x' from generate_series(1, 9) g;
insert into hok_training.staff (id, employee_no, display_name, lang_code, institution_id, hire_date)
select ('10000000-0000-0000-0000-00000000000' || v.n)::uuid, 'S' || v.n, 'S' || v.n, v.l, (select id from hok_training.institutions where code = v.c), v.h
  from (values (5, 'zh-TW', '3C', current_date - 60), (6, 'vi', '5C', current_date - 60), (7, 'id', '3C', current_date - 5), (8, 'zh-TW', '3C', null::date), (9, 'zh-TW', '3C', current_date - 60)) v(n, l, c, h);
insert into hok_training.accounts (id, kind, display_name, staff_id)
select ('00000000-0000-0000-0000-00000000000' || g)::uuid, case when g <= 4 then 'manager' else 'personal' end::hok_training.account_kind, 'U' || g,
       case when g >= 5 then ('10000000-0000-0000-0000-00000000000' || g)::uuid when g = 1 then '10000000-0000-0000-0000-000000000009'::uuid end from generate_series(1, 9) g;
insert into hok_training.account_roles (account_id, role, institution_id)
select ('00000000-0000-0000-0000-00000000000' || v.n)::uuid, v.r::hok_training.app_role, (select id from hok_training.institutions where code = v.c)
  from (values (1, 'program_manager', null), (2, 'institution_manager', '3C'), (3, 'institution_manager', '5C'), (4, 'institution_checker', '3C')) v(n, r, c);
insert into hok_training.exam_questions (exam_def_id, lang_code, text, options_json, answer_json, explanation, audio_path)
select d.id, l, l || ' Q' || g, '["A","B","C","D"]', to_jsonb(array[g % 4]), 'SECRET', case when l = 'vi' and g > 50 then d.id || '/a' || g || '.mp3' end
  from hok_training.exam_defs d, unnest(array['zh-TW', 'vi']) l, generate_series(1, 56) g where d.stage_code = '1m' and (l = 'vi' or g <= 50);
-- 幫應考人作答：p_right 題答對，其餘答錯（用考卷正解換算成畫面位置）
create or replace function pg_temp.ans(p_attempt bigint, p_right int) returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_array((select i from generate_series(0, 3) i where ((q -> 'option_order' -> i) = (q -> 'answer_original' -> 0)) = (n <= p_right) limit 1)) order by n)
    from hok_training.exam_papers p, jsonb_array_elements(p.questions) with ordinality t(q, n) where p.attempt_id = p_attempt $$;
create temp table r (k text primary key, v jsonb); grant all on r to authenticated;

set role authenticated;
select pg_temp.su(5);
select pg_temp.ck('滿一個月可應考', hok_training.exam_my_status() ->> 'state' = 'ready');
insert into r select 's1', hok_training.exam_start();
select pg_temp.ck('25 題', jsonb_array_length(v -> 'questions') = 25) from r where k = 's1';
select pg_temp.ck('回傳不含正解、解析、原始順序', v::text !~ 'answer_original|SECRET|option_order|explanation') from r where k = 's1';
select pg_temp.ck('重新整理是同一份考卷', hok_training.exam_start() = v) from r where k = 's1';
select pg_temp.ck('考卷表讀不到', pg_temp.err('select * from hok_training.exam_papers') like '%permission denied%');
select pg_temp.ck('題庫讀不到', (select count(*) = 0 from hok_training.exam_questions));
select pg_temp.ck('不能自己改成績', pg_temp.err('update hok_training.exam_attempts set score = 100') like '%permission denied%');
select pg_temp.ck('不能呼叫內部函式', pg_temp.err($$select hok_training._exam_state('10000000-0000-0000-0000-000000000006')$$) like '%permission denied%');
select pg_temp.ck('不能自己審查', pg_temp.err('select hok_training.exam_review(1, ''confirm'')') like '%可以審查%');
insert into r select 'f1', hok_training.exam_submit((select (v ->> 'attempt_id')::bigint from r where k = 's1'), pg_temp.ans(1, 19));
select pg_temp.ck('答對 19 題 76 分不及格', (v ->> 'score')::int = 76 and not (v ->> 'passed')::boolean and (v -> 'retry' ->> 'attempts_left')::int = 2) from r where k = 'f1';
select pg_temp.ck('不能重複送出', pg_temp.err('select hok_training.exam_submit(1, ''[]'')') like '%已經結束%');
insert into r select 's2', hok_training.exam_start();
select pg_temp.ck('第 2 次避開第 1 次的題目', not exists (select 1 from r a, r b, jsonb_array_elements(a.v -> 'questions') x, jsonb_array_elements(b.v -> 'questions') y
   where a.k = 's1' and b.k = 's2' and x -> 'question_id' = y -> 'question_id'));
select pg_temp.ck('離開畫面第 1 次只警告', (hok_training.exam_report_event(2, 'tab_switch') ->> 'aborted')::boolean = false);
select pg_temp.ck('快照不能掛到別人的考卷', pg_temp.err('select hok_training.exam_report_event(2, ''scheduled'', ''999/x.jpg'')') like '%路徑不符%');
select pg_temp.ck('離開畫面第 2 次中止', (hok_training.exam_report_event(2, 'tab_switch') ->> 'aborted')::boolean);
insert into r select 's3', hok_training.exam_start();
select hok_training.exam_report_event(3, 'warning') is null, hok_training.exam_report_event(3, 'warning') is null \g /dev/null
select pg_temp.ck('臉消失第 3 次中止', (hok_training.exam_report_event(3, 'warning') ->> 'aborted')::boolean);
select pg_temp.ck('3 次未過鎖 7 天', hok_training.exam_my_status() ->> 'state' = 'locked' and (hok_training.exam_my_status() ->> 'locked_until')::timestamptz > now() + interval '6 days 23 hours');
select pg_temp.ck('鎖定時不能開始', pg_temp.err('select hok_training.exam_start()') is not null);
select pg_temp.ck('不能替自己解除', pg_temp.err($$select hok_training.exam_release_lockout('10000000-0000-0000-0000-000000000005')$$) is not null);

select pg_temp.su(2);
select pg_temp.ck('機構管理者不能解除、不能審查', pg_temp.err($$select hok_training.exam_release_lockout('10000000-0000-0000-0000-000000000005')$$) is not null);
select pg_temp.ck('機構管理者看得到本機構作答', (select count(*) = 3 from hok_training.exam_attempts));
select pg_temp.ck('機構管理者看不到題庫', (select count(*) = 0 from hok_training.exam_questions));
select pg_temp.ck('應考狀況只列本機構', (select count(*) = 4 and bool_and(institution_name = '清安') from hok_training.exam_staff_overview()));
select pg_temp.ck('管理帳號不能應考', pg_temp.err('select hok_training.exam_start()') like '%工號帳號%');
select pg_temp.su(3); select pg_temp.ck('別家機構看不到', (select count(*) = 0 from hok_training.exam_attempts) and (select count(*) = 1 from hok_training.exam_staff_overview()));
select pg_temp.su(4); select pg_temp.ck('機構查核者看不到成績', (select count(*) = 0 from hok_training.exam_attempts) and (select count(*) = 0 from hok_training.exam_staff_overview()));

select pg_temp.su(1);
select hok_training.exam_release_lockout('10000000-0000-0000-0000-000000000005') \g /dev/null
select pg_temp.su(5);
select pg_temp.ck('解除後重新 3 次', hok_training.exam_my_status() @> '{"state":"ready","attempts_left":3,"cycle_no":1}');
insert into r select 's4', hok_training.exam_start();
insert into r select 'p4', hok_training.exam_submit(4, pg_temp.ans(4, 20));
select pg_temp.ck('答對 20 題 80 分及格待審', (v ->> 'score')::int = 80 and (v ->> 'passed')::boolean and hok_training.exam_my_status() ->> 'state' = 'pending_review') from r where k = 'p4';
select pg_temp.su(1);
select pg_temp.ck('存疑須填原因', pg_temp.err('select hok_training.exam_review(4, ''flag'', '' '')') like '%原因%');
select pg_temp.ck('流程不能繞過審查', pg_temp.err('select hok_training.flow_act((select max(id) from hok_training.work_items), ''approve'')') like '%及格審查%');
select hok_training.exam_review(4, 'flag', '照片不清楚') \g /dev/null
select hok_training.exam_review(4, 'void', '非本人') \g /dev/null
select pg_temp.su(5);
select pg_temp.ck('作廢不扣次數', hok_training.exam_my_status() @> '{"state":"ready","attempts_left":3}');
insert into r select 's5', hok_training.exam_start();
insert into r select 'p5', hok_training.exam_submit(5, pg_temp.ans(5, 25));
select pg_temp.su(1);
select hok_training.exam_review(5, 'confirm') \g /dev/null
select pg_temp.ck('簽核軌跡', (select string_agg(action, ',') = 'submit,approve' from hok_training.work_item_trail((select max(id) from hok_training.work_items))));
select pg_temp.su(5);
select pg_temp.ck('通過後進入 3 個月階段', hok_training.exam_my_status() @> '{"state":"not_due_yet","passed_stage":"1m"}');

select pg_temp.su(6);
insert into r select 's6', hok_training.exam_start();
select pg_temp.ck('越南文 20 題一般＋5 題語音', (select count(*) = 25 and count(*) filter (where q ->> 'audio_path' is not null) = 5 from jsonb_array_elements(v -> 'questions') q)) from r where k = 's6';
select pg_temp.ck('只能讀自己考卷的音檔', (select bool_and(hok_training.exam_can_read_media(q ->> 'audio_path')) from jsonb_array_elements(v -> 'questions') q where q ->> 'audio_path' is not null)
   and not hok_training.exam_can_read_media('nope.mp3')) from r where k = 's6';
insert into storage.objects (bucket_id, name) select 'exam-proctoring', (v ->> 'attempt_id') || '/1.jpg' from r where k = 's6';
select pg_temp.ck('不能存到別人的快照夾', pg_temp.err('insert into storage.objects (bucket_id, name) values (''exam-proctoring'', ''1/x.jpg'')') like '%row-level security%');
select pg_temp.ck('應考人看不到快照', (select count(*) = 0 from storage.objects));
select pg_temp.su(5); select pg_temp.ck('別人的音檔讀不到', not hok_training.exam_can_read_media(q ->> 'audio_path')) from r, jsonb_array_elements(v -> 'questions') q where k = 's6' and q ->> 'audio_path' is not null limit 1;
select pg_temp.su(7); select pg_temp.ck('未滿一個月', hok_training.exam_my_status() ->> 'state' = 'not_due_yet');
select pg_temp.su(8); select pg_temp.ck('沒有到職日', hok_training.exam_my_status() ->> 'state' = 'no_hire_date');
select pg_temp.su(9); insert into r select 's9', hok_training.exam_start();
insert into r select 'p9', hok_training.exam_submit((v ->> 'attempt_id')::bigint, pg_temp.ans((v ->> 'attempt_id')::bigint, 25)) from r where k = 's9';
select pg_temp.su(1);
select pg_temp.ck('不能審查自己的測驗', pg_temp.err(format('select hok_training.exam_review(%s, ''confirm'')', v ->> 'attempt_id')) like '%自己%') from r where k = 's9';
select pg_temp.ck('主管看得到快照', (select count(*) = 1 from storage.objects));
select pg_temp.ck('報表以人計', (select sum(staff_count) = 2 and max(total_attempts) = 6 from hok_training.report_exam_results()));
select pg_temp.ck('次數分布', (select string_agg(attempt_bucket || status || staff_count, '/') = '1次pending_review1/4次以上confirmed_passed1' from hok_training.report_exam_attempts()));
select pg_temp.su(3); select pg_temp.ck('別家機構報表為空', (select count(*) = 0 from hok_training.report_exam_results()) and (select count(*) = 0 from hok_training.report_exam_questions(1)));
reset role;
