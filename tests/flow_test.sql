-- tests/flow_test.sql：權限與流程測試（只在空白測試庫執行）
\set ON_ERROR_STOP 0
\pset tuples_only on
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
-- 人員：一館 照服員新人、護理師新人、輔導員；清安員工
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),
 ('00000000-0000-0000-0000-0000000000a3'),('00000000-0000-0000-0000-0000000000a4'),
 ('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000b2'),('00000000-0000-0000-0000-0000000000b3'),('00000000-0000-0000-0000-0000000000b4');
insert into hok_training.staff (id, employee_no, display_name, institution_id, job_title) values
 ('10000000-0000-0000-0000-000000000001','N001','新人照服',(select id from hok_training.institutions where code='一館'),'caregiver'),
 ('10000000-0000-0000-0000-000000000002','N002','新人護理',(select id from hok_training.institutions where code='一館'),'nurse'),
 ('10000000-0000-0000-0000-000000000003','M001','輔導員',(select id from hok_training.institutions where code='一館'),'caregiver_lead'),
 ('10000000-0000-0000-0000-000000000004','Q001','清安員工',(select id from hok_training.institutions where code='3C'),'caregiver'),
 ('10000000-0000-0000-0000-000000000005','D001','一館業務負責人本人',(select id from hok_training.institutions where code='一館'),'director');
insert into hok_training.accounts (id, kind, staff_id, display_name) values
 ('00000000-0000-0000-0000-0000000000a1','personal','10000000-0000-0000-0000-000000000001','新人照服'),
 ('00000000-0000-0000-0000-0000000000a2','personal','10000000-0000-0000-0000-000000000002','新人護理'),
 ('00000000-0000-0000-0000-0000000000a3','personal','10000000-0000-0000-0000-000000000003','輔導員'),
 ('00000000-0000-0000-0000-0000000000a4','personal','10000000-0000-0000-0000-000000000004','清安員工'),
 ('00000000-0000-0000-0000-0000000000b1','manager','10000000-0000-0000-0000-000000000005','一館業務負責人'),
 ('00000000-0000-0000-0000-0000000000b2','manager',null,'一館照服組長（機構帳號）'),
 ('00000000-0000-0000-0000-0000000000b3','manager',null,'督導（負責3C）'),
 ('00000000-0000-0000-0000-0000000000b4','manager',null,'生福課主管');
insert into hok_training.account_roles (account_id, role, institution_id) values
 ('00000000-0000-0000-0000-0000000000b1','institution_manager',(select id from hok_training.institutions where code='一館')),
 ('00000000-0000-0000-0000-0000000000b2','institution_checker',(select id from hok_training.institutions where code='一館')),
 ('00000000-0000-0000-0000-0000000000b3','executive',(select id from hok_training.institutions where code='3C')),
 ('00000000-0000-0000-0000-0000000000b4','program_manager',null);
select '[檢查] 個人帳號給管理角色 → 應被擋';
insert into hok_training.account_roles (account_id, role) values ('00000000-0000-0000-0000-0000000000a3','program_manager');
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select '[一館業務負責人] 建立兩筆100項考核';
select hok_training.flow_create('assessment100',(select id from hok_training.institutions where code='一館'),'10000000-0000-0000-0000-000000000001','100項-新人照服');
select hok_training.flow_create('assessment100',(select id from hok_training.institutions where code='一館'),'10000000-0000-0000-0000-000000000002','100項-新人護理');
select hok_training.flow_assign(1,'10000000-0000-0000-0000-000000000003','mentor');
select hok_training.flow_assign(2,'10000000-0000-0000-0000-000000000003','mentor');
select '[檢查] 指派清安員工當一館輔導員 → 應被擋';
select hok_training.flow_assign(1,'10000000-0000-0000-0000-000000000004','co_mentor');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select '[輔導員] 本人未確認就送出 → 應被擋';
select hok_training.flow_act(1,'submit');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select '[新人照服] 本人確認：'||hok_training.flow_act(1,'self_confirm');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select '[新人護理] 本人確認：'||hok_training.flow_act(2,'self_confirm');
select '[新人護理] 偷確認別人的 → 應被擋'; select hok_training.flow_act(1,'self_confirm');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select '[輔導員] 送出照服：'||hok_training.flow_act(1,'submit')||'（應為 submitted＝待初審）';
select '[輔導員] 送出護理：'||hok_training.flow_act(2,'submit')||'（應為 pending_approval，略過初審）';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select '[照服組長] 初審照服：'||hok_training.flow_act(1,'pre_review');
select '[照服組長] 核定 → 應被擋'; select hok_training.flow_act(1,'approve');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select '[業務負責人] 核定照服：'||hok_training.flow_act(1,'approve');
select '[業務負責人] 退回護理（不填原因）→ 應被擋'; select hok_training.flow_act(2,'return');
select '[業務負責人] 退回護理：'||hok_training.flow_act(2,'return','評核第12項未填');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select '[輔導員] 改已核定的照服 → 應被擋'; select hok_training.flow_act(1,'submit');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
select '[督導-負責3C] 看得到的紀錄筆數：'||count(*)||'（應為 0）' from hok_training.work_items;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
select '[生福課主管] 看得到的紀錄筆數：'||count(*)||'（應為 2）' from hok_training.work_items;
select '[生福課主管] 重新開啟照服：'||hok_training.flow_act(1,'reopen','複查分數');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select '[新人照服] 看得到：'||string_agg(title, ',') from hok_training.work_items;
select '[新人照服看自己的簽核軌跡] '||string_agg(action||'／'||coalesce(signer, account_name), ' → ' order by at)
  from hok_training.work_item_trail(1);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select '[清安員工偷看一館的軌跡] 筆數：'||count(*)||'（應為 0）' from hok_training.work_item_trail(1);
