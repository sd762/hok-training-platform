-- 010_exam.sql
-- 工單 09：教育訓練測考（題庫、出題評分、監考、及格審查、報表）。規則沿用教育訓練 v2。可重複執行。
--
-- 出題與評分全部在資料庫函式內進行，正解不會送到瀏覽器（送出後的結果頁才會顯示）。
-- 只新增物件；不更動技術考與 001～009 的資料表內容。
--
-- 規則（v2 定案，常數集中在 _exam_state／exam_start／exam_report_event）：
--   每份 25 題；越南文、印尼文的語音題滿 5 題時抽 20 題一般＋5 題語音。
--   同一輪最多 3 次，3 次都沒過鎖 7 天；第 2 次避開上次考過的題目。
--   偵測不到臉累計 3 次、離開畫面累計 2 次，自動中止並計一次不及格。
--   及格後由生福課主管審查，確認通過才算完成該階段。

------------------------------------------------------------
-- 一、資料表
------------------------------------------------------------
create or replace function hok_training.exam_question_ok(p_options jsonb, p_answer jsonb, p_images jsonb)
returns boolean language sql immutable as $$
  select case when jsonb_typeof(p_options) <> 'array' or jsonb_typeof(p_answer) <> 'array' then false
    else jsonb_array_length(p_options) >= 2 and jsonb_array_length(p_answer) >= 1
     and not exists (select 1 from jsonb_array_elements_text(p_answer) a
                      where a !~ '^[0-9]+$' or a::int >= jsonb_array_length(p_options))
     and (p_images is null or (jsonb_typeof(p_images) = 'array' and jsonb_array_length(p_images) = jsonb_array_length(p_options)))
    end;
$$;

create table if not exists hok_training.exam_defs (
  id          bigint generated always as identity primary key,
  stage_code  text not null unique check (stage_code in ('1m', '3m', '1y')),
  title       text not null,
  pass_score  int  not null default 80 check (pass_score between 1 and 100),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
insert into hok_training.exam_defs (stage_code, title) values
  ('1m', '到職滿1個月測驗'), ('3m', '到職滿3個月測驗'), ('1y', '到職滿1年測驗')
on conflict (stage_code) do nothing;

create table if not exists hok_training.exam_questions (
  id                 bigint generated always as identity primary key,
  exam_def_id        bigint not null references hok_training.exam_defs(id),
  lang_code          text not null check (lang_code in ('zh-TW', 'vi', 'id')),  -- 三語題庫各自獨立
  q_type             text not null default 'single' check (q_type in ('single', 'multiple')),
  score              int  not null default 4 check (score > 0),
  text               text not null,
  options_json       jsonb not null,
  answer_json        jsonb not null,           -- 正解在 options_json 的位置（0 起算）
  explanation        text,
  audio_path         text,
  image_path         text,
  option_images_json jsonb,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  constraint exam_question_valid check (hok_training.exam_question_ok(options_json, answer_json, option_images_json)),
  constraint exam_audio_lang check (audio_path is null or lang_code in ('vi', 'id'))
);
create index if not exists exam_questions_pool on hok_training.exam_questions (exam_def_id, lang_code);

create table if not exists hok_training.exam_attempts (
  id                 bigint generated always as identity primary key,
  staff_id           uuid not null references hok_training.staff(id),
  exam_def_id        bigint not null references hok_training.exam_defs(id),
  lang_code          text not null,
  status             text not null default 'in_progress'
                     check (status in ('in_progress', 'failed', 'pending_review', 'confirmed_passed', 'flagged', 'voided')),
  score              int,
  pass_score_at_time int not null,
  aborted_reason     text,                     -- proctoring_violations／tab_switch；空＝正常評分
  started_at         timestamptz not null default now(),
  submitted_at       timestamptz,
  reviewed_at        timestamptz,
  reviewed_by        uuid references hok_training.accounts(id),
  review_note        text,
  work_item_id       bigint references hok_training.work_items(id)
);
create unique index if not exists exam_one_in_progress
  on hok_training.exam_attempts (staff_id, exam_def_id) where status = 'in_progress';
create index if not exists exam_attempts_staff on hok_training.exam_attempts (staff_id, exam_def_id, submitted_at desc);
create index if not exists exam_attempts_status on hok_training.exam_attempts (status);

-- 考卷快照（含正解）：任何人都不能直接讀，只有函式可以存取
create table if not exists hok_training.exam_papers (
  attempt_id bigint primary key references hok_training.exam_attempts(id) on delete cascade,
  questions  jsonb not null,
  media      text[] not null default '{}'      -- 本卷用到的音檔、圖片路徑
);

create table if not exists hok_training.exam_answers (
  id          bigint generated always as identity primary key,
  attempt_id  bigint not null references hok_training.exam_attempts(id) on delete cascade,
  question_id bigint references hok_training.exam_questions(id) on delete set null,
  exam_def_id bigint not null references hok_training.exam_defs(id),
  lang_code   text not null,
  is_correct  boolean not null
);
create index if not exists exam_answers_attempt on hok_training.exam_answers (attempt_id);
create index if not exists exam_answers_question on hok_training.exam_answers (question_id);

create table if not exists hok_training.exam_events (
  id           bigint generated always as identity primary key,
  attempt_id   bigint not null references hok_training.exam_attempts(id) on delete cascade,
  event_type   text not null check (event_type in ('warning', 'scheduled', 'tab_switch', 'no_detector')),
  storage_path text,
  occurred_at  timestamptz not null default now()
);
create index if not exists exam_events_attempt on hok_training.exam_events (attempt_id);

-- 已合格階段（沒有列＝三個階段都還沒通過）
create table if not exists hok_training.exam_progress (
  staff_id     uuid primary key references hok_training.staff(id) on delete cascade,
  passed_stage text check (passed_stage in ('1m', '3m', '1y')),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references hok_training.accounts(id)
);

create table if not exists hok_training.exam_lockout_releases (
  id                 bigint generated always as identity primary key,
  staff_id           uuid not null references hok_training.staff(id) on delete cascade,
  exam_def_id        bigint not null references hok_training.exam_defs(id),
  released_at        timestamptz not null default now(),
  released_by        uuid references hok_training.accounts(id),
  prior_locked_until timestamptz not null
);

------------------------------------------------------------
-- 二、權限
------------------------------------------------------------
-- 可看測考結果的機構：機構查核者（共用信箱帳號）不含在內，同 v2 規則
create or replace function hok_training.exam_institutions()
returns bigint[] language sql stable security definer set search_path = hok_training, public as $$
  select hok_training.my_institutions(array['sys_admin', 'executive', 'program_manager', 'institution_manager']::hok_training.app_role[]);
$$;

do $$
declare t text;
begin
  foreach t in array array['exam_defs', 'exam_questions', 'exam_attempts', 'exam_papers', 'exam_answers',
                           'exam_events', 'exam_progress', 'exam_lockout_releases'] loop
    execute format('alter table hok_training.%I enable row level security', t);
    execute format('revoke all on hok_training.%I from public, anon, authenticated', t);
    execute format('grant all on hok_training.%I to service_role', t);
  end loop;
end $$;

grant select, update on hok_training.exam_defs to authenticated;
grant select, insert, update, delete on hok_training.exam_questions to authenticated;
grant select on hok_training.exam_attempts, hok_training.exam_answers, hok_training.exam_events to authenticated;

drop policy if exists exam_defs_read on hok_training.exam_defs;
create policy exam_defs_read on hok_training.exam_defs for select to authenticated using (true);
drop policy if exists exam_defs_write on hok_training.exam_defs;
create policy exam_defs_write on hok_training.exam_defs for update to authenticated
  using (hok_training.can_write()) with check (hok_training.can_write());

drop policy if exists exam_questions_all on hok_training.exam_questions;
create policy exam_questions_all on hok_training.exam_questions for all to authenticated
  using ((select hok_training.can_write())) with check ((select hok_training.can_write()));

drop policy if exists exam_attempts_read on hok_training.exam_attempts;
create policy exam_attempts_read on hok_training.exam_attempts for select to authenticated using (
  staff_id = (select hok_training.my_staff_id())
  or exists (select 1 from hok_training.staff s where s.id = staff_id
              and s.institution_id = any((select hok_training.exam_institutions())::bigint[])));

drop policy if exists exam_answers_read on hok_training.exam_answers;
create policy exam_answers_read on hok_training.exam_answers for select to authenticated using (
  exists (select 1 from hok_training.exam_attempts a join hok_training.staff s on s.id = a.staff_id
           where a.id = attempt_id and s.institution_id = any((select hok_training.exam_institutions())::bigint[])));

drop policy if exists exam_events_read on hok_training.exam_events;
create policy exam_events_read on hok_training.exam_events for select to authenticated using (
  exists (select 1 from hok_training.exam_attempts a join hok_training.staff s on s.id = a.staff_id
           where a.id = attempt_id and s.institution_id = any((select hok_training.exam_institutions())::bigint[])));

------------------------------------------------------------
-- 三、應考狀態（內部）
------------------------------------------------------------
create or replace function hok_training._exam_state(p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path = hok_training, public as $$
declare
  c_max   constant int := 3;          -- 同一輪最多次數
  c_lock  constant interval := '7 days';
  s       hok_training.staff;
  e       hok_training.exam_defs;
  v_passed text; v_next text; v_block text; v_due date; v_rel timestamptz;
  v_fails int := 0; v_last timestamptz; v_until timestamptz; v_in int; v_prog bigint;
  r       record;
  base    jsonb;
begin
  select * into s from hok_training.staff where id = p_staff;
  if not found or not s.is_active then return '{"state":"inactive"}'; end if;
  select passed_stage into v_passed from hok_training.exam_progress where staff_id = p_staff;
  v_next := case coalesce(v_passed, '') when '' then '1m' when '1m' then '3m' when '3m' then '1y' end;
  base := jsonb_build_object('passed_stage', v_passed);
  if v_next is null then return base || '{"state":"all_completed"}'; end if;

  select * into e from hok_training.exam_defs where stage_code = v_next and is_active;
  if not found then return base || '{"state":"no_exam"}'; end if;
  base := base || jsonb_build_object('exam', jsonb_build_object('id', e.id, 'title', e.title,
                                     'stage_code', e.stage_code, 'pass_score', e.pass_score));

  select status into v_block from hok_training.exam_attempts
   where staff_id = p_staff and exam_def_id = e.id and status in ('pending_review', 'flagged') limit 1;
  if v_block is not null then return base || jsonb_build_object('state', v_block); end if;

  if s.hire_date is null then return base || '{"state":"no_hire_date"}'; end if;
  v_due := (s.hire_date + case v_next when '1m' then interval '1 month' when '3m' then interval '3 months'
                                      else interval '12 months' end)::date;
  base := base || jsonb_build_object('due_date', v_due);
  if (now() at time zone 'Asia/Taipei')::date < v_due then return base || '{"state":"not_due_yet"}'; end if;

  -- 連續不及格次數：只算最近一次解除管制之後；遇到非不及格（例：作廢）就中斷
  select max(released_at) into v_rel from hok_training.exam_lockout_releases where staff_id = p_staff and exam_def_id = e.id;
  for r in select status, submitted_at from hok_training.exam_attempts
            where staff_id = p_staff and exam_def_id = e.id and submitted_at is not null
              and (v_rel is null or submitted_at > v_rel)
            order by submitted_at desc, id desc loop
    exit when r.status <> 'failed';
    v_last := coalesce(v_last, r.submitted_at);
    v_fails := v_fails + 1;
  end loop;
  v_in := v_fails % c_max;
  if v_fails > 0 and v_in = 0 then
    v_until := v_last + c_lock;
    if now() < v_until then
      return base || jsonb_build_object('state', 'locked', 'locked_until', v_until, 'attempts_left', 0);
    end if;
  end if;

  select id into v_prog from hok_training.exam_attempts where staff_id = p_staff and exam_def_id = e.id and status = 'in_progress';
  return base || jsonb_build_object('state', case when v_prog is null then 'ready' else 'in_progress' end,
    'attempts_left', c_max - v_in, 'cycle_no', v_in + 1, 'attempt_id', v_prog);
end $$;

-- 應考人：只限個人帳號（工號登入）本人
create or replace function hok_training._exam_me()
returns uuid language plpgsql stable security definer set search_path = hok_training, public as $$
declare v uuid;
begin
  select a.staff_id into v from hok_training.accounts a join hok_training.staff s on s.id = a.staff_id and s.is_active
   where a.id = auth.uid() and a.is_active and a.kind = 'personal';
  if v is null then raise exception '請用本人的工號帳號登入應考' using errcode = 'insufficient_privilege'; end if;
  return v;
end $$;

------------------------------------------------------------
-- 四、應考：查詢、開始／續答、送出、監考事件
------------------------------------------------------------
create or replace function hok_training.exam_my_status()
returns jsonb language sql stable security definer set search_path = hok_training, public as $$
  select hok_training._exam_state(hok_training._exam_me());
$$;

-- 從一個題池抽題；p_avoid＝要優先避開的題目，避開後不夠抽就用整個題池
create or replace function hok_training._exam_pick(p_exam bigint, p_lang text, p_audio boolean, p_count int, p_avoid bigint[])
returns bigint[] language plpgsql volatile security definer set search_path = hok_training, public as $$
declare ids bigint[];
begin
  select array_agg(id) into ids from (
    select id from hok_training.exam_questions
     where exam_def_id = p_exam and lang_code = p_lang and is_active and (audio_path is not null) = p_audio
       and not (id = any(coalesce(p_avoid, '{}'))) order by random() limit p_count) x;
  if coalesce(cardinality(ids), 0) < p_count then
    select array_agg(id) into ids from (
      select id from hok_training.exam_questions
       where exam_def_id = p_exam and lang_code = p_lang and is_active and (audio_path is not null) = p_audio
       order by random() limit p_count) x;
  end if;
  return coalesce(ids, '{}');
end $$;

-- 給應考人的題目：去掉正解、解析、原始選項順序
create or replace function hok_training._exam_public_questions(p_questions jsonb)
returns jsonb language sql immutable as $$
  select jsonb_agg(q - 'answer_original' - 'explanation' - 'option_order' order by n)
    from jsonb_array_elements(p_questions) with ordinality t(q, n);
$$;

create or replace function hok_training.exam_start()
returns jsonb language plpgsql volatile security definer set search_path = hok_training, public as $$
declare
  c_total constant int := 25;
  c_audio constant int := 5;
  me uuid := hok_training._exam_me();
  st jsonb; v_exam bigint; v_lang text; v_id bigint; v_q jsonb; v_avoid bigint[]; ids bigint[];
  n_reg int; n_aud int; need_reg int := c_total; split boolean;
begin
  perform pg_advisory_xact_lock(hashtext('exam:' || me::text)); -- 連點兩次不會開出兩份考卷
  st := hok_training._exam_state(me);
  if st ->> 'state' not in ('ready', 'in_progress') then
    raise exception '目前不能開始測驗，請回上一頁查看應考狀態';
  end if;
  v_exam := (st -> 'exam' ->> 'id')::bigint;

  if st ->> 'state' = 'in_progress' then
    v_id := (st ->> 'attempt_id')::bigint;
    select questions into v_q from hok_training.exam_papers where attempt_id = v_id;
    return jsonb_build_object('attempt_id', v_id, 'exam', st -> 'exam', 'questions', hok_training._exam_public_questions(v_q));
  end if;

  select lang_code into v_lang from hok_training.staff where id = me;
  select count(*) filter (where audio_path is null), count(*) filter (where audio_path is not null) into n_reg, n_aud
    from hok_training.exam_questions where exam_def_id = v_exam and lang_code = v_lang and is_active;
  split := v_lang in ('vi', 'id') and n_aud >= c_audio;
  if split then need_reg := c_total - c_audio; end if;
  if n_reg < need_reg then
    raise exception '題庫不足，暫時無法出題（一般題需要 % 題，目前 % 題），請聯繫管理者', need_reg, n_reg;
  end if;

  -- 同一輪第 2 次：避開上一次考過的題目
  if (st ->> 'cycle_no')::int = 2 then
    select array_agg((q ->> 'question_id')::bigint) into v_avoid
      from hok_training.exam_papers p, jsonb_array_elements(p.questions) q
     where p.attempt_id = (select id from hok_training.exam_attempts
                            where staff_id = me and exam_def_id = v_exam and submitted_at is not null
                            order by submitted_at desc, id desc limit 1);
  end if;
  ids := hok_training._exam_pick(v_exam, v_lang, false, need_reg, v_avoid);
  if split then ids := ids || hok_training._exam_pick(v_exam, v_lang, true, c_audio, v_avoid); end if;

  -- 題目順序、選項順序各自打亂；選項圖片跟著選項走
  select jsonb_agg(jsonb_build_object(
           'question_id', q.id, 'type', q.q_type, 'score', q.score, 'text', q.text, 'explanation', coalesce(q.explanation, ''),
           'options', (select jsonb_agg(q.options_json -> i order by n) from unnest(o.ord) with ordinality u(i, n)),
           'option_images', case when q.option_images_json is null then null
                            else (select jsonb_agg(q.option_images_json -> i order by n) from unnest(o.ord) with ordinality u(i, n)) end,
           'option_order', to_jsonb(o.ord), 'answer_original', q.answer_json,
           'audio_path', q.audio_path, 'image_path', q.image_path) order by random())
    into v_q
    from hok_training.exam_questions q
    cross join lateral (select array_agg(i order by random()) as ord
                          from generate_series(0, jsonb_array_length(q.options_json) - 1) i where q.id is not null) o
   where q.id = any(ids);

  insert into hok_training.exam_attempts (staff_id, exam_def_id, lang_code, pass_score_at_time)
  values (me, v_exam, v_lang, (st -> 'exam' ->> 'pass_score')::int) returning id into v_id;
  insert into hok_training.exam_papers (attempt_id, questions, media)
  select v_id, v_q, coalesce(array_agg(distinct m) filter (where m is not null), '{}')
    from (select q ->> 'audio_path' as m from jsonb_array_elements(v_q) q
          union all select q ->> 'image_path' from jsonb_array_elements(v_q) q
          union all select im from jsonb_array_elements(v_q) q,
                    lateral jsonb_array_elements_text(case when jsonb_typeof(q -> 'option_images') = 'array' then q -> 'option_images' else '[]' end) im) x;
  return jsonb_build_object('attempt_id', v_id, 'exam', st -> 'exam', 'questions', hok_training._exam_public_questions(v_q));
end $$;

-- p_answers：每題一個陣列，內容是「畫面上的選項位置」
create or replace function hok_training.exam_submit(p_attempt bigint, p_answers jsonb)
returns jsonb language plpgsql volatile security definer set search_path = hok_training, public as $$
declare
  me uuid := hok_training._exam_me();
  a hok_training.exam_attempts; v_q jsonb; v_score int; v_pass boolean; st jsonb; v_inst bigint; v_title text; v_item bigint;
begin
  select * into a from hok_training.exam_attempts where id = p_attempt and staff_id = me for update;
  if not found then raise exception '找不到這次作答'; end if;
  if a.status <> 'in_progress' then raise exception '這次作答已經結束，不能再送出'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception '作答內容格式錯誤'; end if;
  select questions into v_q from hok_training.exam_papers where attempt_id = p_attempt;

  select jsonb_agg(q || jsonb_build_object('selected_original', to_jsonb(sel),
                     'is_correct', sel = (select array_agg(distinct x::int order by x::int) from jsonb_array_elements_text(q -> 'answer_original') x)) order by n)
    into v_q
    from (select q, n, coalesce((select array_agg(distinct (q -> 'option_order' ->> d::int)::int order by (q -> 'option_order' ->> d::int)::int)
                                   from jsonb_array_elements_text(case when jsonb_typeof(p_answers -> (n - 1)::int) = 'array'
                                                                       then p_answers -> (n - 1)::int else '[]' end) d
                                  where d ~ '^[0-9]{1,3}$' and q -> 'option_order' -> d::int is not null), '{}'::int[]) as sel
            from jsonb_array_elements(v_q) with ordinality t(q, n)) g;

  select round(100.0 * coalesce(sum((q ->> 'score')::int) filter (where (q ->> 'is_correct')::boolean), 0)
               / greatest(sum((q ->> 'score')::int), 1)) into v_score from jsonb_array_elements(v_q) q;
  v_pass := v_score >= a.pass_score_at_time;

  -- 及格：掛一筆待核定的流程紀錄，簽核軌跡與其他模組一致
  if v_pass then
    select s.institution_id, d.title into v_inst, v_title from hok_training.staff s, hok_training.exam_defs d
     where s.id = me and d.id = a.exam_def_id;
    if v_inst is not null then
      insert into hok_training.work_items (work_type, institution_id, subject_staff_id, title, status, ref_table, ref_id, created_by)
      values ('exam', v_inst, me, v_title, 'pending_approval', 'hok_training.exam_attempts', a.id::text, auth.uid()) returning id into v_item;
      perform hok_training.log_event(v_item, 'submit', null, 'pending_approval', '得分 ' || v_score);
    end if;
  end if;

  update hok_training.exam_attempts set score = v_score, status = case when v_pass then 'pending_review' else 'failed' end,
         submitted_at = now(), work_item_id = v_item where id = p_attempt;
  update hok_training.exam_papers set questions = v_q where attempt_id = p_attempt;
  insert into hok_training.exam_answers (attempt_id, question_id, exam_def_id, lang_code, is_correct)
  select p_attempt, eq.id, a.exam_def_id, a.lang_code, (q ->> 'is_correct')::boolean
    from jsonb_array_elements(v_q) q left join hok_training.exam_questions eq on eq.id = (q ->> 'question_id')::bigint;

  if not v_pass then st := hok_training._exam_state(me); end if;
  return jsonb_build_object('score', v_score, 'passed', v_pass, 'questions', v_q, 'retry', st);
end $$;

-- 監考事件。是否中止由這裡判定，不採信前端。
create or replace function hok_training.exam_report_event(p_attempt bigint, p_type text, p_path text default null)
returns jsonb language plpgsql volatile security definer set search_path = hok_training, public as $$
declare me uuid := hok_training._exam_me(); a hok_training.exam_attempts; v_limit int; v_n int;
begin
  if p_type is null or p_type not in ('warning', 'scheduled', 'tab_switch', 'no_detector') then raise exception '未知的監考事件'; end if;
  if p_path is not null and split_part(p_path, '/', 1) <> p_attempt::text then raise exception '快照路徑不符'; end if;
  select * into a from hok_training.exam_attempts where id = p_attempt and staff_id = me for update;
  if not found then raise exception '找不到這次作答'; end if;
  if a.status <> 'in_progress' then return jsonb_build_object('aborted', a.aborted_reason is not null, 'ignored', true); end if;
  insert into hok_training.exam_events (attempt_id, event_type, storage_path) values (p_attempt, p_type, p_path);
  v_limit := case p_type when 'warning' then 3 when 'tab_switch' then 2 end;
  if v_limit is null then return '{"aborted":false}'; end if;
  select count(*) into v_n from hok_training.exam_events where attempt_id = p_attempt and event_type = p_type;
  if v_n < v_limit then return jsonb_build_object('aborted', false, 'count', v_n); end if;
  update hok_training.exam_attempts set status = 'failed', submitted_at = now(),
         aborted_reason = case p_type when 'warning' then 'proctoring_violations' else 'tab_switch' end where id = p_attempt;
  return jsonb_build_object('aborted', true, 'count', v_n);
end $$;

------------------------------------------------------------
-- 五、管理：及格審查、解除管制、設定已合格階段、應考狀況
------------------------------------------------------------
-- 測考的流程狀態只能從及格審查改，避免兩邊狀態不一致
create or replace function hok_training.exam_guard_work_item()
returns trigger language plpgsql as $$
begin
  if old.work_type = 'exam' and new.status is distinct from old.status
     and coalesce(current_setting('hok_training.exam_review', true), '') <> 'on' then
    raise exception '教育訓練測考請在「及格審查」處理';
  end if;
  return new;
end $$;
drop trigger if exists exam_guard on hok_training.work_items;
create trigger exam_guard before update on hok_training.work_items
  for each row execute function hok_training.exam_guard_work_item();

-- p_action：confirm 確認通過（待核對或存疑）／flag 標記存疑／void 作廢重考（只限存疑）
create or replace function hok_training.exam_review(p_attempt bigint, p_action text, p_note text default null)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare a hok_training.exam_attempts; v_new text; v_note text := nullif(btrim(p_note), ''); v_from hok_training.work_status; v_to hok_training.work_status;
begin
  if not hok_training.can_write() then raise exception '只有生福課主管、系統管理者可以審查' using errcode = 'insufficient_privilege'; end if;
  select * into a from hok_training.exam_attempts where id = p_attempt for update;
  if not found then raise exception '找不到這次作答'; end if;
  if a.staff_id = hok_training.my_staff_id() then raise exception '不能審查自己的測驗'; end if;
  if p_action = 'confirm' and a.status in ('pending_review', 'flagged') then v_new := 'confirmed_passed';
  elsif p_action = 'flag' and a.status = 'pending_review' then v_new := 'flagged';
  elsif p_action = 'void' and a.status = 'flagged' then v_new := 'voided';
  else raise exception '這筆作答的狀態已經改變，請重新整理'; end if;
  if p_action in ('flag', 'void') and v_note is null then raise exception '請填寫原因'; end if;

  update hok_training.exam_attempts set status = v_new, reviewed_at = now(), reviewed_by = auth.uid(),
         review_note = coalesce(v_note, review_note) where id = p_attempt;

  if p_action = 'confirm' then
    insert into hok_training.exam_progress as p (staff_id, passed_stage, updated_by)
    select a.staff_id, d.stage_code, auth.uid() from hok_training.exam_defs d where d.id = a.exam_def_id
    on conflict (staff_id) do update set passed_stage = excluded.passed_stage, updated_at = now(), updated_by = excluded.updated_by
      where array_position(array['1m', '3m', '1y'], excluded.passed_stage) > coalesce(array_position(array['1m', '3m', '1y'], p.passed_stage), 0);
  end if;

  if a.work_item_id is not null then
    select status into v_from from hok_training.work_items where id = a.work_item_id;
    v_to := case p_action when 'confirm' then 'approved' when 'void' then 'returned' else v_from::text end::hok_training.work_status;
    perform set_config('hok_training.exam_review', 'on', true);
    update hok_training.work_items set status = v_to where id = a.work_item_id;
    perform set_config('hok_training.exam_review', '', true);
    perform hok_training.log_event(a.work_item_id, case p_action when 'confirm' then 'approve' else p_action end, v_from, v_to, v_note);
  end if;
end $$;

-- 確認通過後監考快照可刪：前端刪掉檔案後呼叫這支清掉路徑（事件紀錄保留）
create or replace function hok_training.exam_clear_snapshots(p_paths text[])
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
begin
  if not hok_training.can_write() then raise exception '沒有權限' using errcode = 'insufficient_privilege'; end if;
  update hok_training.exam_events e set storage_path = null from hok_training.exam_attempts a
   where a.id = e.attempt_id and a.status = 'confirmed_passed' and e.storage_path = any(p_paths);
end $$;

create or replace function hok_training.exam_release_lockout(p_staff uuid)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
declare st jsonb;
begin
  if not hok_training.can_write() then raise exception '只有生福課主管、系統管理者可以解除管制' using errcode = 'insufficient_privilege'; end if;
  perform pg_advisory_xact_lock(hashtext('exam:' || p_staff::text));
  st := hok_training._exam_state(p_staff);
  if st ->> 'state' <> 'locked' then raise exception '這位同仁目前沒有鎖定'; end if;
  insert into hok_training.exam_lockout_releases (staff_id, exam_def_id, released_by, prior_locked_until)
  values (p_staff, (st -> 'exam' ->> 'id')::bigint, auth.uid(), (st ->> 'locked_until')::timestamptz);
end $$;

-- 舊制已考過的同仁：直接登記已合格階段（空＝都還沒通過）
create or replace function hok_training.exam_set_stage(p_staff uuid, p_stage text)
returns void language plpgsql volatile security definer set search_path = hok_training, public as $$
begin
  if not hok_training.can_write() then raise exception '只有生福課主管、系統管理者可以設定' using errcode = 'insufficient_privilege'; end if;
  if exists (select 1 from hok_training.exam_attempts where staff_id = p_staff and status in ('in_progress', 'pending_review', 'flagged')) then
    raise exception '這位同仁有作答中或待審查的測驗，請先處理完再設定';
  end if;
  insert into hok_training.exam_progress (staff_id, passed_stage, updated_by) values (p_staff, nullif(p_stage, ''), auth.uid())
  on conflict (staff_id) do update set passed_stage = excluded.passed_stage, updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function hok_training.exam_staff_overview()
returns table (staff_id uuid, employee_no text, display_name text, institution_id bigint, institution_name text, lang_code text,
               hire_date date, st jsonb, last_status text, last_score int, last_violation boolean, last_submitted_at timestamptz)
language sql stable security definer set search_path = hok_training, public as $$
  select s.id, s.employee_no, s.display_name, i.id, i.short_name, s.lang_code, s.hire_date, hok_training._exam_state(s.id),
         l.status, l.score, l.aborted_reason is not null, l.submitted_at
    from hok_training.staff s
    join hok_training.institutions i on i.id = s.institution_id
    left join lateral (select * from hok_training.exam_attempts a where a.staff_id = s.id and a.submitted_at is not null
                        order by a.submitted_at desc, a.id desc limit 1) l on true
   where s.is_active and s.institution_id = any((select hok_training.exam_institutions())::bigint[])
   order by i.sort_order, s.employee_no;
$$;

------------------------------------------------------------
-- 六、報表（security invoker：看得到什麼由呼叫者的權限決定）
--    測試機構不計入，除非單獨選它。年、半年、季以台灣時間計。
------------------------------------------------------------
create or replace function hok_training.report_exam_staff(p_institution_id bigint default null, p_lang_code text default null)
returns table (institution_id bigint, institution_name text, lang_code text, total_count bigint, active_count bigint, avg_age numeric)
language sql stable set search_path = hok_training, public as $$
  select i.id, i.short_name, s.lang_code, count(*), count(*) filter (where s.is_active),
         round((avg(date_part('year', age(current_date, s.birth_date))) filter (where s.birth_date is not null))::numeric, 1)
    from hok_training.staff s join hok_training.institutions i on i.id = s.institution_id
   where i.id = any((select hok_training.exam_institutions())::bigint[])
     and (i.id = p_institution_id or (p_institution_id is null and not i.is_test))
     and (p_lang_code is null or s.lang_code = p_lang_code)
   group by i.id, i.short_name, i.sort_order, s.lang_code order by i.sort_order, s.lang_code;
$$;

create or replace function hok_training.report_exam_age(p_institution_id bigint default null, p_lang_code text default null)
returns table (lang_code text, age_bucket text, count bigint)
language sql stable set search_path = hok_training, public as $$
  select s.lang_code, case when age(current_date, s.birth_date) < interval '30 years' then '20-29'
                           when age(current_date, s.birth_date) < interval '40 years' then '30-39'
                           when age(current_date, s.birth_date) < interval '50 years' then '40-49'
                           when age(current_date, s.birth_date) < interval '60 years' then '50-59' else '60+' end, count(*)
    from hok_training.staff s join hok_training.institutions i on i.id = s.institution_id
   where s.is_active and s.birth_date is not null
     and i.id = any((select hok_training.exam_institutions())::bigint[])
     and (i.id = p_institution_id or (p_institution_id is null and not i.is_test))
     and (p_lang_code is null or s.lang_code = p_lang_code)
   group by 1, 2 order by 2, 1;
$$;

create or replace function hok_training.report_exam_questions(p_exam_def_id bigint, p_lang_code text default null)
returns table (question_id bigint, question_text text, lang_code text, total_answers bigint, correct_answers bigint, accuracy_pct numeric)
language sql stable set search_path = hok_training, public as $$
  select x.question_id, q.text, x.lang_code, count(*), count(*) filter (where x.is_correct),
         round(100.0 * count(*) filter (where x.is_correct) / count(*), 1)
    from hok_training.exam_answers x
    join hok_training.exam_attempts a on a.id = x.attempt_id
    join hok_training.staff s on s.id = a.staff_id
    join hok_training.institutions i on i.id = s.institution_id and not i.is_test
    left join hok_training.exam_questions q on q.id = x.question_id
   where x.exam_def_id = p_exam_def_id and (p_lang_code is null or x.lang_code = p_lang_code)
   group by x.question_id, q.text, x.lang_code order by 6, 1;
$$;

-- 以「人」計：同一人同一階段只取最終結果（通過＞待核對、存疑＞不及格＞作廢，同級取最新）
create or replace function hok_training._exam_final(p_institution_id bigint, p_year int, p_half int, p_quarter int, p_stage_code text, p_lang_code text)
returns table (institution_id bigint, institution_name text, sort_order int, stage_code text, lang_code text, status text, score int,
               attempt_count bigint, is_final boolean, raw_status text)
language sql stable set search_path = hok_training, public as $$
  select i.id, i.short_name, i.sort_order, e.stage_code, a.lang_code,
         case when a.status = 'failed' and a.aborted_reason is not null then 'failed_violation'
              when a.status = 'failed' then 'failed_score' else a.status end,
         a.score, count(*) over (partition by a.staff_id, e.stage_code),
         row_number() over (partition by a.staff_id, e.stage_code
           order by case a.status when 'confirmed_passed' then 1 when 'pending_review' then 2 when 'flagged' then 2 when 'failed' then 3 else 4 end,
                    a.submitted_at desc) = 1, a.status
    from hok_training.exam_attempts a
    join hok_training.staff s on s.id = a.staff_id
    join hok_training.institutions i on i.id = s.institution_id
    join hok_training.exam_defs e on e.id = a.exam_def_id
    cross join lateral (select a.submitted_at at time zone 'Asia/Taipei' as t) l
   where a.submitted_at is not null
     and i.id = any((select hok_training.exam_institutions())::bigint[])
     and (i.id = p_institution_id or (p_institution_id is null and not i.is_test))
     and (p_year is null or date_part('year', l.t) = p_year)
     and (p_half is null or ceil(date_part('month', l.t) / 6.0) = p_half)
     and (p_quarter is null or ceil(date_part('month', l.t) / 3.0) = p_quarter)
     and (p_stage_code is null or e.stage_code = p_stage_code)
     and (p_lang_code is null or a.lang_code = p_lang_code);
$$;

create or replace function hok_training.report_exam_results(p_institution_id bigint default null, p_year int default null, p_half int default null,
  p_quarter int default null, p_stage_code text default null, p_lang_code text default null)
returns table (institution_id bigint, institution_name text, stage_code text, lang_code text, status text, staff_count bigint,
               avg_score numeric, avg_attempts numeric, total_attempts bigint, attempt_pass_rate numeric)
language sql stable set search_path = hok_training, public as $$
  with f as (select * from hok_training._exam_final(p_institution_id, p_year, p_half, p_quarter, p_stage_code, p_lang_code)),
       g as (select f.institution_id, f.stage_code, f.lang_code, count(*) n,
                    round(100.0 * count(*) filter (where raw_status = 'confirmed_passed') / count(*), 1) rate from f group by 1, 2, 3)
  select f.institution_id, f.institution_name, f.stage_code, f.lang_code, f.status, count(*), round(avg(f.score), 1),
         round(avg(f.attempt_count), 1), g.n, g.rate
    from f join g using (institution_id, stage_code, lang_code)
   where f.is_final
   group by f.institution_id, f.institution_name, f.sort_order, f.stage_code, f.lang_code, f.status, g.n, g.rate
   order by f.sort_order, f.stage_code, f.lang_code, f.status;
$$;

create or replace function hok_training.report_exam_attempts(p_institution_id bigint default null, p_year int default null, p_half int default null,
  p_quarter int default null, p_stage_code text default null, p_lang_code text default null)
returns table (attempt_bucket text, status text, staff_count bigint)
language sql stable set search_path = hok_training, public as $$
  select case when attempt_count >= 4 then '4次以上' else attempt_count || '次' end, status, count(*)
    from hok_training._exam_final(p_institution_id, p_year, p_half, p_quarter, p_stage_code, p_lang_code)
   where is_final group by 1, 2 order by 1, 2;
$$;

------------------------------------------------------------
-- 七、檔案（全部非公開）
------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('exam-audio',      'exam-audio',      false, 20971520, array['audio/*', 'video/webm', 'video/mp4']),
  ('exam-images',     'exam-images',     false, 10485760, array['image/*']),
  ('exam-proctoring', 'exam-proctoring', false, 1048576,  array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 應考人只能讀自己考卷用到的音檔、圖片（作答中，或送出後一小時內看結果）
create or replace function hok_training.exam_can_read_media(p_path text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.exam_attempts a join hok_training.exam_papers p on p.attempt_id = a.id
                  where a.staff_id = hok_training.my_staff_id() and p_path = any(p.media)
                    and (a.status = 'in_progress' or a.submitted_at > now() - interval '1 hour'));
$$;
-- 監考快照只能存到自己作答中的那次
create or replace function hok_training.exam_can_add_snapshot(p_path text)
returns boolean language sql stable security definer set search_path = hok_training, public as $$
  select exists (select 1 from hok_training.exam_attempts where id::text = split_part(p_path, '/', 1)
                  and staff_id = hok_training.my_staff_id() and status = 'in_progress');
$$;

drop policy if exists hok_exam_media_admin on storage.objects;
create policy hok_exam_media_admin on storage.objects for all to authenticated
  using (bucket_id in ('exam-audio', 'exam-images') and hok_training.can_write())
  with check (bucket_id in ('exam-audio', 'exam-images') and hok_training.can_write());
drop policy if exists hok_exam_media_read on storage.objects;
create policy hok_exam_media_read on storage.objects for select to authenticated
  using (bucket_id in ('exam-audio', 'exam-images') and hok_training.exam_can_read_media(name));
drop policy if exists hok_exam_snapshot_add on storage.objects;
create policy hok_exam_snapshot_add on storage.objects for insert to authenticated
  with check (bucket_id = 'exam-proctoring' and hok_training.exam_can_add_snapshot(name));
drop policy if exists hok_exam_snapshot_read on storage.objects;
create policy hok_exam_snapshot_read on storage.objects for select to authenticated
  using (bucket_id = 'exam-proctoring' and hok_training.can_write());
drop policy if exists hok_exam_snapshot_delete on storage.objects;
create policy hok_exam_snapshot_delete on storage.objects for delete to authenticated
  using (bucket_id = 'exam-proctoring' and hok_training.can_write());

------------------------------------------------------------
-- 八、函式授權：底線開頭的是內部函式，不開放
------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'hok_training' and (p.proname like 'exam\_%' or p.proname like '\_exam\_%' or p.proname like 'report\_exam\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like '\_%' or f.proname = '_exam_final' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
