-- 測試資料：系統管理者、生福課主管、3C 機構管理者、4 位人員
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); i3c bigint; i5c bigint;
begin
  select id into i3c from hok_training.institutions where code='3C';
  select id into i5c from hok_training.institutions where code='5C';
  insert into auth.users(id,email) values (a,'admin@x.com'),(b,'pm@x.com'),(c,'m3c@x.com');
  insert into hok_training.accounts(id,kind,display_name) values (a,'manager','管理者'),(b,'manager','主管'),(c,'manager','3C主任');
  insert into hok_training.account_roles(account_id,role) values (a,'sys_admin'),(b,'program_manager');
  insert into hok_training.account_roles(account_id,role,institution_id) values (c,'institution_manager',i3c);
  insert into hok_training.staff(employee_no,display_name,institution_id) values ('A001','王小明',i3c),('B001','陳小華',i5c);
end $$;
create temp table ids as select (select id from auth.users where email='admin@x.com') adm, (select id from auth.users where email='pm@x.com') pm, (select id from auth.users where email='m3c@x.com') m3c;
grant select on ids to authenticated;
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;

-- 1) 3C 機構管理者匯入：一列本機構正確、一列他機構、一列錯誤多項
select pg_temp.as_user(m3c) from ids; set role authenticated;
select jsonb_pretty(hok_training.staff_import('[
 {"row":2,"employee_no":"a002","display_name":"林美麗","institution":"清安養老院","job_title":"照服員","lang":"越南","designations":"感管專責、防火管理員","hire_date":"2025-03-01"},
 {"row":3,"employee_no":"C001","display_name":"外機構","institution":"5C"},
 {"row":4,"employee_no":"王 x","display_name":"","institution":"不存在","job_title":"廚師","lang":"日文","designations":"隊長","hire_date":"abc"},
 {"row":5,"employee_no":"B001","display_name":"陳小華","institution":"3C"}
]'));
reset role;
select employee_no, display_name, lang_code, (select string_agg(designation_code, ',') from hok_training.staff_designations d where d.staff_id=s.id) from hok_training.staff s order by 1;

-- 2) 3C 管理者幫 A002 開帳號、管不到 B001
select pg_temp.as_user(m3c) from ids; set role authenticated;
select hok_training.admin_create_personal_account((select id from hok_training.staff where employee_no='A002'), 'Pass1234') is not null as created_a002;
do $$ begin perform hok_training.admin_create_personal_account((select id from hok_training.staff where employee_no='B001'), 'Pass1234'); raise notice 'TEST FAIL should not create B001';
exception when others then raise notice 'TEST PASS 擋住: %', sqlerrm; end $$;
do $$ begin perform hok_training.admin_create_personal_account((select id from hok_training.staff where employee_no='A002'), 'Pass1234'); raise notice 'TEST FAIL dup';
exception when others then raise notice 'TEST PASS 重複擋住: %', sqlerrm; end $$;
do $$ begin perform hok_training.admin_create_manager_account('x@y.com','x','Pass1234'); raise notice 'TEST FAIL mgr';
exception when others then raise notice 'TEST PASS 管理帳號擋住: %', sqlerrm; end $$;
select login, kind, must_change_password from hok_training.admin_list_accounts();
select count(*) as visible_staff from hok_training.staff;
reset role;
select email, encrypted_password = extensions.crypt('Pass1234', encrypted_password) as pw_ok, (select count(*) from auth.identities i where i.user_id=u.id) idn from auth.users u where email like '%local';

-- 3) 重設密碼、停用
select pg_temp.as_user(m3c) from ids; set role authenticated;
select hok_training.admin_reset_password((select id from hok_training.accounts where kind='personal' limit 1), 'NewPass99');
select hok_training.admin_set_account_active((select id from hok_training.accounts where kind='personal' limit 1), false);
do $$ begin perform hok_training.admin_reset_password((select adm from ids), 'Hack1234'); raise notice 'TEST FAIL reset admin';
exception when others then raise notice 'TEST PASS 不能重設管理帳號: %', sqlerrm; end $$;
do $$ begin perform hok_training._auth_upsert_user('h@h.com','Hack1234'); raise notice 'TEST FAIL internal callable';
exception when others then raise notice 'TEST PASS 內部函式不能直接呼叫: %', sqlerrm; end $$;
reset role;
select email, encrypted_password = extensions.crypt('NewPass99', encrypted_password) pw_new, banned_until from auth.users where email like '%local';

-- 4) 系統管理者：建管理帳號、指派角色、離職匯入連帶停用
select pg_temp.as_user(adm) from ids; set role authenticated;
select hok_training.admin_create_manager_account('Sup@hok6.com.tw','督導甲','Pass1234') is not null as mgr_created;
select hok_training.admin_grant_role((select id from hok_training.accounts where display_name='督導甲'), 'executive', (select id from hok_training.institutions where code='3C'));
do $$ begin perform hok_training.admin_grant_role((select id from hok_training.accounts where kind='personal' limit 1), 'executive'); raise notice 'TEST FAIL role on personal';
exception when others then raise notice 'TEST PASS 個人帳號不能有角色: %', sqlerrm; end $$;
select hok_training.admin_set_account_active((select id from hok_training.accounts where kind='personal' limit 1), true);
select jsonb_pretty(hok_training.staff_import('[{"row":2,"employee_no":"A002","display_name":"林美麗","institution":"3C","is_active":"離職"}]'));
reset role;
select a.is_active, u.banned_until from hok_training.accounts a join auth.users u on u.id=a.id where a.kind='personal';
select r.role, i.code from hok_training.account_roles r join hok_training.accounts a on a.id=r.account_id left join hok_training.institutions i on i.id=r.institution_id where a.display_name='督導甲';
