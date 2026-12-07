-- tests/test_accounts.sql
-- 建立各角色的測試帳號（全部歸在「測試機構 TEST」），並把 sd@hok6.com.tw 設為系統管理者。
-- 只改第一行的密碼，其他不用動。可重複執行：已存在的帳號不會重建、不會改密碼。
-- 測試帳號沒有技術考舊系統的單位設定，所以看不到、也改不到技術考既有的資料。
do $$
declare
  pw  text := '在這裡輸入測試密碼';
  dom text := 'staff.hok-training.local';
  test_inst bigint := (select id from hok_training.institutions where code = 'TEST');
  r   record;
  uid uuid;
  sid uuid;
  admin_id uuid;
begin
  if pw = '在這裡輸入測試密碼' or length(pw) < 8 then
    raise exception '請先把上面的「在這裡輸入測試密碼」改成測試用密碼（至少 8 碼）';
  end if;
  if test_inst is null then raise exception '找不到測試機構 TEST，請先執行 002'; end if;

  for r in select * from (values
      ('TEST-001',     '測試照服新人',   'caregiver',      'personal', null::text),
      ('TEST-002',     '測試護理新人',   'nurse',          'personal', null),
      ('TEST-003',     '測試輔導員',     'caregiver_lead', 'personal', null),
      ('TEST-004',     '測試照服員',     'caregiver',      'personal', null),
      ('test-checker', '測試機構查核者', null,             'manager',  'institution_checker'),
      ('test-manager', '測試機構管理者', null,             'manager',  'institution_manager'),
      ('test-program', '測試生福課主管', null,             'manager',  'program_manager'),
      ('test-exec',    '測試管理層',     null,             'manager',  'executive')
    ) v(code, name, job, kind, role)
  loop
    uid := null;
    select id into uid from auth.users where email = lower(r.code) || '@' || dom;
    if uid is null then
      uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                              raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                              confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
              lower(r.code) || '@' || dom, extensions.crypt(pw, extensions.gen_salt('bf')), now(),
              '{"provider":"email","providers":["email"],"test_account":true}'::jsonb, '{}'::jsonb, now(), now(),
              '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text,
              jsonb_build_object('sub', uid::text, 'email', lower(r.code) || '@' || dom, 'email_verified', true),
              'email', now(), now(), now());
    end if;

    sid := null;
    if r.kind = 'personal' then
      insert into hok_training.staff (employee_no, display_name, institution_id, job_title)
      values (r.code, r.name, test_inst, r.job)
      on conflict (employee_no) do update set display_name = excluded.display_name
      returning id into sid;
    end if;

    insert into hok_training.accounts (id, kind, staff_id, display_name)
    values (uid, r.kind::hok_training.account_kind, sid, r.name)
    on conflict (id) do nothing;

    if r.role is not null then
      insert into hok_training.account_roles (account_id, role, institution_id)
      values (uid, r.role::hok_training.app_role, case when r.role = 'program_manager' then null else test_inst end)
      on conflict do nothing;
    end if;
  end loop;

  -- 系統管理者：sd@hok6.com.tw（技術考既有帳號，只在新平台加上角色，不改舊系統設定）
  select id into admin_id from auth.users where email = 'sd@hok6.com.tw';
  if admin_id is not null then
    insert into hok_training.accounts (id, kind, display_name) values (admin_id, 'manager', '系統管理者')
    on conflict (id) do nothing;
    insert into hok_training.account_roles (account_id, role) values (admin_id, 'sys_admin') on conflict do nothing;
  end if;
end $$;

select a.display_name as 帳號名稱, a.kind as 種類, u.email as 登入信箱, s.employee_no as 工號,
       coalesce(string_agg(r.role::text, ','), '') as 角色
  from hok_training.accounts a join auth.users u on u.id = a.id
  left join hok_training.staff s on s.id = a.staff_id
  left join hok_training.account_roles r on r.account_id = a.id
 group by 1, 2, 3, 4 order by 2, 4, 3;
