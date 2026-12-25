-- 008 技術考後台：讓新平台的系統管理者、生福課主管可維護題庫與「評核項目統一設定」
-- 只做加法：舊規則（is_admin() = sd@）原樣保留，另加 hok_ 規則。
drop policy if exists hok_audit_templates_write on public.audit_templates;
create policy hok_audit_templates_write on public.audit_templates for all to authenticated
  using ((select hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[])))
  with check ((select hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[])));

drop policy if exists hok_template_overrides_write on public.template_overrides;
create policy hok_template_overrides_write on public.template_overrides for all to authenticated
  using ((select hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[])))
  with check ((select hok_training.has_role(array['sys_admin', 'program_manager']::hok_training.app_role[])));
