-- 002_seed_reference.sql
-- 參考資料：機構類別、機構（代碼同體檢系統）、別名、職稱。可重複執行（on conflict）。
-- 來源：data/機構代碼對照.csv；院名對代碼依體檢 039_line_bed_facility.sql。

insert into hok_training.institution_categories (code, name, manager_title, sort_order) values
  ('nursing_home', '護家', '機構主任／業務負責人', 1),
  ('corporate',    '法人', '業務負責人', 2),
  ('elder_care',   '老福', '機構主任', 3)
on conflict (code) do update set name = excluded.name, manager_title = excluded.manager_title,
  sort_order = excluded.sort_order;

-- 館別與機構（先建上層）
insert into hok_training.institutions (code, short_name, full_name, category, for_staff, sort_order) values
  ('3C', '清安', '新北市私立清安養老院老人長期照顧中心(養護型)', 'elder_care', true, 1),
  ('3D', '清景', '新北市私立清景養老院老人長期照顧中心(養護型)', 'elder_care', true, 2),
  ('3E', '清涼', '新北市私立清涼養老院老人長期照顧中心(養護型)', 'elder_care', true, 3),
  ('5C', '清平', '新北市私立清平養老院老人長期照顧中心(養護型)', 'elder_care', true, 4),
  ('5D', '清風', '新北市私立清風養老院老人長期照顧中心(養護型)', 'elder_care', true, 5),
  ('5E', '清清', '新北市私立清清養老院老人長期照顧中心(養護型)', 'elder_care', true, 6),
  ('6C', '清心', '新北市私立清心養老院老人長期照顧中心(養護型)', 'elder_care', true, 7),
  ('6D', '清照', '新北市私立清照養老院老人長期照顧中心(養護型)', 'elder_care', true, 8),
  ('6E', '清水', '新北市私立清水養老院老人長期照顧中心(養護型)', 'elder_care', true, 9),
  ('7C', '清氣', '新北市私立清氣養老院老人長期照顧中心(養護型)', 'elder_care', true, 10),
  ('7D', '清日', '新北市私立清日養老院老人長期照顧中心(養護型)', 'elder_care', true, 11),
  ('7E', '清泉', '新北市私立清泉養老院老人長期照顧中心(養護型)', 'elder_care', true, 12),
  ('8C', '清福', '新北市私立清福養老院老人長期照顧中心(養護型)', 'elder_care', true, 13),
  ('8D', '清春', '新北市私立清春養老院老人長期照顧中心(養護型)', 'elder_care', true, 14),
  ('8E', '清山', '新北市私立清山養老院老人長期照顧中心(養護型)', 'elder_care', true, 15),
  ('一館', '清福一館', '清福長照社團法人附設新北市私立清福一館住宿長照機構', 'corporate', true, 16),
  ('二館', '清福二館', '清田長照社團法人附設新北市私立清福二館住宿長照機構', 'corporate', true, 19),
  ('三館', '清福三館', '清福長照社團法人附設新北市私立清福三館住宿長照機構', 'corporate', true, 20),
  ('護家', '清福護理之家', '新北市私立清福護理之家', 'nursing_home', true, 23)
on conflict (code) do update set short_name = excluded.short_name, full_name = excluded.full_name,
  category = excluded.category, sort_order = excluded.sort_order;

-- 測試機構（保留給新系統功能測試；技術考既有 18 筆測試紀錄也歸在這裡）
insert into hok_training.institutions (code, short_name, full_name, category, for_staff, is_test, sort_order)
values ('TEST', '測試機構', '測試機構（功能測試用）', 'elder_care', true, true, 99)
on conflict (code) do update set short_name = excluded.short_name, is_test = true;

-- 樓層單位（法人館）
insert into hok_training.institutions (code, short_name, category, parent_id, for_staff, sort_order)
select v.code, v.short_name, v.category, p.id, false, v.sort_order
  from (values
  ('1館6樓', '一館6樓', 'corporate', '一館', 17),
  ('1館7樓', '一館7樓', 'corporate', '一館', 18),
  ('3館2樓', '三館2樓', 'corporate', '三館', 21),
  ('3館3樓', '三館3樓', 'corporate', '三館', 22)
  ) v(code, short_name, category, parent_code, sort_order)
  join hok_training.institutions p on p.code = v.parent_code
on conflict (code) do update set short_name = excluded.short_name, parent_id = excluded.parent_id;

-- 別名（舊系統寫法 → 代碼）
insert into hok_training.institution_aliases (alias, institution_id, source)
select v.alias, i.id, v.source
  from (values
  ('3C清安', '3C', 'name'),
  ('新北市私立清安養老院老人長期照顧中心(養護型)', '3C', 'name'),
  ('清安', '3C', 'name'),
  ('清安養老院', '3C', 'name'),
  ('hok8@hok1.com.tw', '3C', 'tech_audit_email'),
  ('3D清景', '3D', 'name'),
  ('新北市私立清景養老院老人長期照顧中心(養護型)', '3D', 'name'),
  ('清景', '3D', 'name'),
  ('清景養老院', '3D', 'name'),
  ('hok14@hok6.com.tw', '3D', 'tech_audit_email'),
  ('3E清涼', '3E', 'name'),
  ('新北市私立清涼養老院老人長期照顧中心(養護型)', '3E', 'name'),
  ('清涼', '3E', 'name'),
  ('清涼養老院', '3E', 'name'),
  ('hok13@hok6.com.tw', '3E', 'tech_audit_email'),
  ('5C清平', '5C', 'name'),
  ('新北市私立清平養老院老人長期照顧中心(養護型)', '5C', 'name'),
  ('清平', '5C', 'name'),
  ('清平養老院', '5C', 'name'),
  ('hok4@hok2.com.tw', '5C', 'tech_audit_email'),
  ('5D清風', '5D', 'name'),
  ('新北市私立清風養老院老人長期照顧中心(養護型)', '5D', 'name'),
  ('清風', '5D', 'name'),
  ('清風養老院', '5D', 'name'),
  ('hok15@hok6.com.tw', '5D', 'tech_audit_email'),
  ('5E清清', '5E', 'name'),
  ('新北市私立清清養老院老人長期照顧中心(養護型)', '5E', 'name'),
  ('清清', '5E', 'name'),
  ('清清養老院', '5E', 'name'),
  ('hok12@hok6.com.tw', '5E', 'tech_audit_email'),
  ('6C清心', '6C', 'name'),
  ('新北市私立清心養老院老人長期照顧中心(養護型)', '6C', 'name'),
  ('清心', '6C', 'name'),
  ('清心養老院', '6C', 'name'),
  ('hok3@hok2.com.tw', '6C', 'tech_audit_email'),
  ('6D清照', '6D', 'name'),
  ('新北市私立清照養老院老人長期照顧中心(養護型)', '6D', 'name'),
  ('清照', '6D', 'name'),
  ('清照養老院', '6D', 'name'),
  ('hok10@hok3.com.tw', '6D', 'tech_audit_email'),
  ('6E清水', '6E', 'name'),
  ('新北市私立清水養老院老人長期照顧中心(養護型)', '6E', 'name'),
  ('清水', '6E', 'name'),
  ('清水養老院', '6E', 'name'),
  ('hok11@hok3.com.tw', '6E', 'tech_audit_email'),
  ('7C清氣', '7C', 'name'),
  ('新北市私立清氣養老院老人長期照顧中心(養護型)', '7C', 'name'),
  ('清氣', '7C', 'name'),
  ('清氣養老院', '7C', 'name'),
  ('hok2@hok6.com.tw', '7C', 'tech_audit_email'),
  ('7D清日', '7D', 'name'),
  ('新北市私立清日養老院老人長期照顧中心(養護型)', '7D', 'name'),
  ('清日', '7D', 'name'),
  ('清日養老院', '7D', 'name'),
  ('hok7@hok1.com.tw', '7D', 'tech_audit_email'),
  ('7E清泉', '7E', 'name'),
  ('新北市私立清泉養老院老人長期照顧中心(養護型)', '7E', 'name'),
  ('清泉', '7E', 'name'),
  ('清泉養老院', '7E', 'name'),
  ('hok9@hok3.com.tw', '7E', 'tech_audit_email'),
  ('8C清福', '8C', 'name'),
  ('新北市私立清福養老院老人長期照顧中心(養護型)', '8C', 'name'),
  ('清福', '8C', 'name'),
  ('清福養老院', '8C', 'name'),
  ('hok1@hok2.com.tw', '8C', 'tech_audit_email'),
  ('8D清春', '8D', 'name'),
  ('新北市私立清春養老院老人長期照顧中心(養護型)', '8D', 'name'),
  ('清春', '8D', 'name'),
  ('清春養老院', '8D', 'name'),
  ('hok5@hok2.com.tw', '8D', 'tech_audit_email'),
  ('8E清山', '8E', 'name'),
  ('新北市私立清山養老院老人長期照顧中心(養護型)', '8E', 'name'),
  ('清山', '8E', 'name'),
  ('清山養老院', '8E', 'name'),
  ('hok6@hok2.com.tw', '8E', 'tech_audit_email'),
  ('清福一館', '一館', 'name'),
  ('清福長照社團法人附設新北市私立清福一館住宿長照機構', '一館', 'name'),
  ('hok16@hok6.com.tw', '一館', 'tech_audit_email'),
  ('一館6樓', '1館6樓', 'name'),
  ('一館7樓', '1館7樓', 'name'),
  ('清福二館', '二館', 'name'),
  ('清田長照社團法人附設新北市私立清福二館住宿長照機構', '二館', 'name'),
  ('hok17@hok6.com.tw', '二館', 'tech_audit_email'),
  ('清福三館', '三館', 'name'),
  ('清福長照社團法人附設新北市私立清福三館住宿長照機構', '三館', 'name'),
  ('hok18@hok6.com.tw', '三館', 'tech_audit_email'),
  ('三館2樓', '3館2樓', 'name'),
  ('三館3樓', '3館3樓', 'name'),
  ('新北市私立清福護理之家', '護家', 'name'),
  ('清福護家', '護家', 'name'),
  ('清福護理之家', '護家', 'name'),
  ('護理之家', '護家', 'name'),
  ('hok2f@hok6.com.tw', '護家', 'tech_audit_email'),
  ('測試機構', 'TEST', 'name'),
  ('Test', 'TEST', 'name'),
  ('2C', '護家', 'name'),
  ('2D', '護家', 'name'),
  ('2樓', '護家', 'name'),
  ('本館2樓', '護家', 'name')
  ) v(alias, code, source)
  join hok_training.institutions i on i.code = v.code
on conflict (alias) do update set institution_id = excluded.institution_id, source = excluded.source;

-- 職稱（新人訓練、100 項考核依此分版；名稱可在系統內修改）
insert into hok_training.job_titles (code, name, sort_order) values
  ('director', '機構長', 1), ('nurse', '護理師', 2), ('caregiver_lead', '照服組長', 3),
  ('caregiver', '照服員', 4), ('social_worker', '社工', 5), ('admin', '行政人員', 6),
  ('kitchen', '廚工', 7), ('other', '其他', 99)
on conflict (code) do update set name = excluded.name, sort_order = excluded.sort_order;
