// 技術考資料存取：讀寫原技術考資料表（public schema），格式與舊網站完全一致，舊網站看得到新平台建立的紀錄。
import { supabase, supabasePublic } from '@/lib/supabase'
import { DEFAULT_TEMPLATES, getUnitCategory, type Template } from './templates'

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

// ── 紀錄（紀錄庫、分析報表共用）：與舊網站相同，一次載入可見範圍內的全部紀錄 ──
export interface TechRecord {
  id: number; date: string; unit: string; unitCategory: string; institutionId: number | null
  auditName: string; target: string; jobTitle: string; auditor: string
  score: number; score2: number | null; isDual: boolean; technique: string
}

export async function loadRecords(): Promise<{ records: TechRecord[]; error?: string }> {
  const cols = 'id,institution_id,unit_text,date_text,audit_name,target_name,job_title,auditor_name,is_dual,score,score2,technique'
  const out: TechRecord[] = []
  const maxYear = new Date().getFullYear() + 1
  for (let page = 0; page < 100; page++) {
    const { data, error } = await supabase.from('tech_audit_records').select(cols)
      .order('id', { ascending: false }).range(page * 1000, page * 1000 + 999)
    if (error) return { records: out, error: error.message }
    for (const r of data ?? []) {
      const date = String(r.date_text ?? '')
      const y = parseInt(date.substring(0, 4))
      if (isNaN(y) || y > maxYear) continue // 舊網站同樣不顯示異常年份
      const unit = String(r.unit_text ?? '').trim()
      out.push({
        id: r.id, date, unit, unitCategory: getUnitCategory(unit), institutionId: r.institution_id,
        auditName: r.audit_name ?? '', target: r.target_name ?? '', jobTitle: r.job_title ?? '', auditor: r.auditor_name ?? '',
        score: Number(r.score ?? 0), score2: r.score2 == null ? null : Number(r.score2), isDual: !!r.is_dual, technique: r.technique ?? '',
      })
    }
    if ((data ?? []).length < 1000) break
  }
  return { records: out }
}

/** 刪除：先寫刪除軌跡（deletion_logs），再逐筆刪除並確認真的刪掉 */
export async function deleteRecords(recs: TechRecord[], actionType: '單筆刪除' | '批次刪除' | '清除重複') {
  const { data: u } = await supabase.auth.getUser()
  await supabasePublic.from('deletion_logs').insert(recs.map((r) => ({
    operator_email: u.user?.email || '未登入', action_type: actionType, target_unit: r.unit || '未指派單位',
    record_date: r.date || '', record_target: r.target || '', record_audit_name: r.auditName || '',
    record_score: String(r.score ?? ''), record_id: String(r.id),
  })))
  const ok: number[] = []; const failed: { id: number; message: string }[] = []
  for (const r of recs) {
    const { data, error } = await supabasePublic.from('audit_records').delete().eq('id', r.id).select('id')
    if (error) failed.push({ id: r.id, message: error.message })
    else if (!data?.length) failed.push({ id: r.id, message: '沒有刪除權限' })
    else ok.push(r.id)
  }
  return { ok, failed }
}

// ── 報表設定：與舊網站共用同一份瀏覽器設定（audit_settings_v1），同一台電腦切換新舊網站設定一致 ──
export interface ReportSettings {
  hiddenItems?: string[]; manualScores?: Record<string, string>; analysisTexts?: Record<string, string>
  customFrequencies?: Record<string, string>; customThresholds?: Record<string, string>; customSchedules?: Record<string, number[]>
}
const SETTINGS_KEY = 'audit_settings_v1'
export function readSettings(): ReportSettings {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {} } catch { return {} }
}
export function writeSettings(s: ReportSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch { /* 快取寫不進去不影響雲端資料 */ }
}

/** 匯出用：補上評分明細（checklist），一次 200 筆 */
export async function withChecklists(recs: TechRecord[]) {
  const map = new Map<number, unknown[]>()
  for (let i = 0; i < recs.length; i += 200) {
    const ids = recs.slice(i, i + 200).map((r) => r.id)
    const { data, error } = await supabase.from('tech_audit_records').select('id,checklist').in('id', ids)
    if (error) throw new Error(error.message)
    for (const r of data ?? []) map.set(r.id, Array.isArray(r.checklist) ? r.checklist : [])
  }
  return recs.map((r) => ({ ...r, checklist: map.get(r.id) ?? [] }))
}

/** 匯入用：分批新增（每批 100 筆），逐批回報成敗 */
export async function createMany(recs: NewRecord[], batchSize = 100) {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return { uploaded: 0, failed: ['登入已失效，請重新登入'] }
  let uploaded = 0; const failed: string[] = []
  for (let i = 0; i < recs.length; i += batchSize) {
    const batch = recs.slice(i, i + batchSize)
    const { error } = await supabasePublic.from('audit_records').insert(batch.map((rec) => ({
      audit_content: {
        date: rec.date, templateId: rec.templateId || null, auditName: rec.auditName, unitCategory: rec.unitCategory || '',
        unit: String(rec.unit || '').trim(), target: rec.target || '', jobTitle: rec.jobTitle || '', auditor: rec.auditor || '',
        score: rec.score, score2: rec.score2 || null, notes: rec.notes || '', isDual: !!rec.isDual, technique: rec.technique || '',
        checklist: rec.checklist || [],
      },
      user_id: u.user!.id,
    })))
    if (error) failed.push(error.message); else uploaded += batch.length
  }
  return { uploaded, failed }
}
