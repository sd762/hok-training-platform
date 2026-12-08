// 技術考資料存取：讀寫原技術考資料表（public schema），格式與舊網站完全一致，舊網站看得到新平台建立的紀錄。
import { supabase, supabasePublic } from '@/lib/supabase'
import { DEFAULT_TEMPLATES, type Template } from './templates'

export interface TechUnit { id: number; code: string; shortName: string; techUnitName: string; isTest: boolean }

export async function loadTechUnits(): Promise<TechUnit[]> {
  const { data } = await supabase.from('institutions')
    .select('id,code,short_name,tech_unit_name,is_test,sort_order')
    .is('parent_id', null).eq('is_active', true).not('tech_unit_name', 'is', null).order('sort_order')
  return (data ?? []).map((r) => ({
    id: r.id, code: r.code, shortName: r.short_name, techUnitName: r.tech_unit_name, isTest: !!r.is_test,
  }))
}

/** 題庫＝程式內建預設題庫＋雲端自訂題庫，再套用後台「統一設定」（與舊網站相同順序） */
export async function loadTemplates(): Promise<Template[]> {
  const [tplRes, ovRes] = await Promise.all([
    supabasePublic.from('audit_templates').select('*'),
    supabasePublic.from('template_overrides').select('*'),
  ])
  const cloud: Template[] = (tplRes.data ?? []).map((t: Record<string, any>) => ({
    id: t.id, name: t.name, mainCategory: t.main_category, subCategory: t.sub_category,
    targetStaff: t.target_staff, responsible: t.responsible, frequency: t.frequency,
    schedule: t.schedule ?? [], threshold: t.threshold, isDual: t.is_dual, items: t.items ?? [],
  }))
  const ov: Record<string, Record<string, any>> = {}
  for (const o of ovRes.data ?? []) ov[(o as any).tpl_id] = o as any
  const custom = cloud.filter((c) => !DEFAULT_TEMPLATES.some((d) => d.id === c.id))
  return [...DEFAULT_TEMPLATES, ...custom].map((t) => {
    const o = ov[t.id]
    if (!o) return t
    return {
      ...t,
      frequency: o.frequency != null && o.frequency !== '' ? o.frequency : t.frequency,
      schedule: Array.isArray(o.schedule) ? o.schedule : t.schedule,
      threshold: o.threshold != null ? o.threshold : t.threshold,
      targetStaff: o.target_staff != null && o.target_staff !== '' ? o.target_staff : t.targetStaff,
      responsible: o.responsible != null && o.responsible !== '' ? o.responsible : t.responsible,
    }
  })
}

export type PersonnelCat = '護理類' | '照服類' | '行政類'
export const PERSONNEL_CATS: PersonnelCat[] = ['護理類', '照服類', '行政類']
export type Personnel = Record<string, string[]>

/** 暫用技術考原名單（audit_personnel）；統一名冊上線後改讀 hok_training.staff（工單 03） */
export async function loadPersonnel(techUnitName: string): Promise<Personnel> {
  const { data } = await supabasePublic.from('audit_personnel').select('category,name').eq('unit', techUnitName)
  const m: Personnel = {}
  for (const p of data ?? []) {
    const list = (m[p.category] ??= [])
    if (!list.includes(p.name)) list.push(p.name)
  }
  return m
}

/** 同機構＋同月份＋同稽核項目＋同受測者＝重複（與舊網站規則相同） */
export async function findExistingTargets(institutionId: number, month: string, auditName: string, targets: string[]) {
  if (!targets.length) return new Set<string>()
  const { data } = await supabase.from('tech_audit_records').select('target_name')
    .eq('institution_id', institutionId).eq('audit_name', auditName)
    .like('date_text', `${month}%`).in('target_name', targets)
  return new Set((data ?? []).map((r) => String(r.target_name).trim()))
}

export interface NewRecord {
  date: string; templateId: string | null; auditName: string; unitCategory: string; unit: string
  target: string; jobTitle: string; auditor: string; score: number | string; score2: number | string | null
  notes: string; isDual: boolean; technique: string; checklist: unknown[]
}

export async function createRecord(rec: NewRecord): Promise<{ ok: true; id: number } | { ok: false; message: string }> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return { ok: false, message: '登入已失效，請重新登入' }
  const { data, error } = await supabasePublic.from('audit_records').insert({
    audit_content: {
      date: rec.date, templateId: rec.templateId || null, auditName: rec.auditName,
      unitCategory: rec.unitCategory || '', unit: rec.unit.trim(), target: rec.target || '',
      jobTitle: rec.jobTitle || '', auditor: rec.auditor || '', score: rec.score, score2: rec.score2 || null,
      notes: rec.notes || '', isDual: !!rec.isDual, technique: rec.technique || '', checklist: rec.checklist || [],
    },
    user_id: u.user.id,
  }).select('id').single()
  if (error) return { ok: false, message: error.message }
  return { ok: true, id: data.id }
}
