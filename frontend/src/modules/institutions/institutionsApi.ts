// 機構管理：資料存取。寫入權限由資料庫規則把關（系統管理者、生福課主管）。
import { supabase, supabasePublic } from '@/lib/supabase'
import { loadStaff, type Staff } from '@/modules/staff/staffApi'

export interface Inst {
  id: number; code: string; short_name: string; full_name: string | null
  category: string; parent_id: number | null; for_staff: boolean; is_test: boolean; is_active: boolean
  sort_order: number; tech_unit_name: string | null
}
export interface Cat { code: string; name: string; manager_title: string; sort_order: number }
export interface Alias { alias: string; institution_id: number; source: string }
export interface CondDef { code: string; name: string; description: string | null; designation_code: string | null }
export interface Manual { institution_id: number; condition_code: string }
export interface InstData {
  insts: Inst[]; cats: Cat[]; aliases: Alias[]; conds: CondDef[]; manual: Manual[]; staff: Staff[]
}
/** 技術考帳號信箱的對應，不當成一般別名顯示或修改 */
export const EMAIL_SOURCE = 'tech_audit_email'

export function friendly(e: { code?: string; message: string }): Error {
  if (e.code === '23505') return new Error('代碼或別名已經有人使用，請換一個')
  if (e.code === '42501') return new Error('您沒有修改機構資料的權限')
  return new Error(e.message)
}

export async function loadInstData(): Promise<InstData> {
  const [i, c, a, d, m, staff] = await Promise.all([
    supabase.from('institutions').select('*').order('sort_order').order('id'),
    supabase.from('institution_categories').select('*').order('sort_order'),
    supabase.from('institution_aliases').select('alias,institution_id,source').order('alias'),
    supabase.from('condition_defs').select('code,name,description,designation_code').order('sort_order'),
    supabase.from('institution_conditions').select('institution_id,condition_code'),
    loadStaff(),
  ])
  const err = i.error || c.error || a.error || d.error || m.error
  if (err) throw friendly(err)
  return {
    insts: (i.data ?? []) as Inst[], cats: (c.data ?? []) as Cat[], aliases: (a.data ?? []) as Alias[],
    conds: (d.data ?? []) as CondDef[], manual: (m.data ?? []) as Manual[], staff: staff.filter((s) => s.is_active),
  }
}

/** 依名冊符合條件的在職人員（與資料庫 inst_has() 的自動判斷規則相同） */
export function autoMatches(d: InstData, instId: number, cond: CondDef): Staff[] {
  if (!cond.designation_code) return []
  return d.staff.filter((s) => s.institution_id === instId && s.designations.includes(cond.designation_code!))
}

/** 這個名稱是否已被其他機構使用；有的話回傳該機構 */
export function nameOwner(d: InstData, name: string, exceptId?: number): Inst | undefined {
  const n = name.trim()
  if (!n) return undefined
  return d.insts.find((i) => i.id !== exceptId && [i.code, i.short_name, i.full_name].includes(n))
    ?? d.insts.find((i) => i.id !== exceptId && d.aliases.some((a) => a.alias === n && a.institution_id === i.id))
}

export type InstInput = Pick<Inst, 'code' | 'short_name' | 'full_name' | 'category' | 'parent_id' | 'for_staff' | 'sort_order' | 'is_active'>

export async function createInst(v: InstInput) {
  const { error } = await supabase.from('institutions').insert(v)
  if (error) throw friendly(error)
}

export async function updateInst(id: number, v: Partial<InstInput>) {
  // 沒有權限時資料庫不會報錯、只會更新 0 筆，所以要確認真的有改到
  const { data, error } = await supabase.from('institutions').update(v).eq('id', id).select('id')
  if (error) throw friendly(error)
  if (!data?.length) throw new Error('沒有存入：您可能沒有修改機構資料的權限')
}

/** 樓層單位的類別跟著所屬館別；館別停用時樓層一併停用 */
export async function syncChildren(parentId: number, v: { category?: string; is_active?: false }) {
  const { error } = await supabase.from('institutions').update(v).eq('parent_id', parentId)
  if (error) throw friendly(error)
}

export async function addAlias(alias: string, institutionId: number) {
  const { error } = await supabase.from('institution_aliases').insert({ alias, institution_id: institutionId, source: 'name' })
  if (error) throw friendly(error)
}

/** 技術考的舊紀錄靠別名找到機構；還有紀錄或名單在用的別名不能刪 */
export async function aliasUsage(alias: string): Promise<number> {
  const [r, p] = await Promise.all([
    supabasePublic.from('audit_records').select('id', { count: 'exact', head: true }).eq('audit_content->>unit', alias),
    supabasePublic.from('audit_personnel').select('id', { count: 'exact', head: true }).eq('unit', alias),
  ])
  if (r.error || p.error || r.count == null || p.count == null) throw new Error('無法確認技術考是否還在使用這個別名，先不刪除，請稍後再試')
  return r.count + p.count
}

export async function removeAlias(alias: string) {
  const { data, error } = await supabase.from('institution_aliases').delete().eq('alias', alias).select('alias')
  if (error) throw friendly(error)
  if (!data?.length) throw new Error('沒有刪除：您可能沒有修改機構資料的權限')
}

export async function setManual(institutionId: number, code: string, on: boolean, accountId: string) {
  const t = supabase.from('institution_conditions')
  const { data, error } = on
    ? await t.insert({ institution_id: institutionId, condition_code: code, updated_by: accountId }).select('condition_code')
    : await t.delete().eq('institution_id', institutionId).eq('condition_code', code).select('condition_code')
  if (error) throw friendly(error)
  if (!data?.length) throw new Error('沒有存入：您可能沒有修改機構資料的權限')
}
