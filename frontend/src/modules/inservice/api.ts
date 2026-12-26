// 年度內訓公版：資料存取。寫入一律透過資料庫函式（012），函式內檢查權限。
import { supabase } from '@/lib/supabase'

export type Leaf = { type: 'text'; text: string } | { type: 'manager' } | { type: 'designation'; code: string }
export type Lecturer = Leaf | { type: 'cond'; cond: string; then: Leaf; else: Leaf }

export interface Plan { id: number; roc_year: number; purpose: string }
export interface Override {
  category: string | null; institution_id: number | null; is_included: boolean | null
  title: string | null; month: number | null; hours: number | null; lecturer: Lecturer | null
}
export interface Item {
  id: number; sort_order: number; title: string; month: number; hours: number; lecturer: Lecturer
  categories: string[]; course_overrides: Override[]
}
export interface Cat { code: string; name: string; manager_title: string }
export interface Inst { id: number; code: string; short_name: string; category: string; is_test: boolean }
export interface Named { code: string; name: string }
export interface Refs { cats: Cat[]; insts: Inst[]; designations: Named[]; conds: Named[] }
export interface Row {
  /** 已套用的計畫表才有；預覽沒有 */
  id?: number
  institution_id: number; item_id: number; sort_order: number; title: string; month: number; hours: number; lecturer: string
  /** 目前擔任的人員；固定文字的講師為 null，沒有人擔任為空字串 */
  names: string | null
}
export interface Preview { token: string; rows: Row[] }
export interface InstPlan {
  institution_id: number; code: string; short_name: string; full_name: string; category: string; is_test: boolean
  purpose: string; applied_at: string; rows: Row[]
}

function friendly(e: { code?: string; message: string }): Error {
  if (['PGRST202', 'PGRST205', '42P01'].includes(e.code ?? '')) return new Error('資料庫還沒有內訓的資料表，請系統管理者先執行 012_course_plan.sql')
  if (e.code === '23503') return new Error('資料已被其他紀錄使用，或所選的機構、類別不存在')
  if (e.code === '23514' && e.message.includes('violates check constraint')) return new Error('課程資料不完整，請檢查月份、時數和講師')
  return new Error(e.message)
}
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw friendly(error)
  return data as T
}

export async function loadPlans(): Promise<Plan[]> {
  const { data, error } = await supabase.from('course_plans').select('id,roc_year,purpose').order('roc_year', { ascending: false })
  if (error) throw friendly(error)
  return (data ?? []) as Plan[]
}

export async function loadItems(planId: number): Promise<Item[]> {
  const { data, error } = await supabase.from('course_items')
    .select('id,sort_order,title,month,hours,lecturer,categories,course_overrides(category,institution_id,is_included,title,month,hours,lecturer)')
    .eq('plan_id', planId).order('month').order('sort_order').order('id')
  if (error) throw friendly(error)
  return (data ?? []) as unknown as Item[]
}

export async function loadRefs(): Promise<Refs> {
  const [c, i, d, k] = await Promise.all([
    supabase.from('institution_categories').select('code,name,manager_title').order('sort_order'),
    supabase.from('institutions').select('id,code,short_name,category,is_test').is('parent_id', null).eq('for_staff', true).eq('is_active', true).order('sort_order').order('id'),
    supabase.from('designation_defs').select('code,name').eq('is_active', true).order('sort_order'),
    supabase.from('condition_defs').select('code,name').order('sort_order'),
  ])
  const err = c.error || i.error || d.error || k.error
  if (err) throw friendly(err)
  return { cats: c.data as Cat[], insts: i.data as Inst[], designations: d.data as Named[], conds: k.data as Named[] }
}

export const createPlan = (year: number, copyFrom: number | null) => rpc<number>('course_plan_create', { p_year: year, p_copy_from: copyFrom })
export const setPurpose = (planId: number, purpose: string) => rpc<null>('course_plan_set_purpose', { p_plan: planId, p_purpose: purpose })
export const saveItem = (planId: number, item: Omit<Item, 'id' | 'course_overrides'> & { id?: number }, overrides: Override[]) =>
  rpc<number>('course_item_save', { p_plan: planId, p_item: item, p_overrides: overrides })
export const deleteItem = (id: number) => rpc<null>('course_item_delete', { p_id: id })
export const loadPreview = (planId: number) => rpc<Preview>('course_plan_preview', { p_plan: planId })
export const applyPlan = (planId: number, institutions: number[], token: string) =>
  rpc<number>('course_plan_apply', { p_plan: planId, p_institutions: institutions, p_token: token })
export const loadInstPlans = (planId: number) => rpc<InstPlan[]>('course_plan_view', { p_plan: planId })

export const hoursText = (h: number) => `${Number(h)}小時`
export const totalHours = (rows: { hours: number }[]) => rows.reduce((s, r) => s + Number(r.hours), 0)
export const oneLine = (s: string) => s.replace(/\s*\n\s*/g, '')

/** 母本上的講師規則轉成文字 */
export function lecturerText(l: Lecturer, refs: Refs): string {
  if (l.type === 'text') return l.text
  if (l.type === 'manager') return '機構主管'
  if (l.type === 'designation') return refs.designations.find((d) => d.code === l.code)?.name ?? l.code
  return `${refs.conds.find((c) => c.code === l.cond)?.name ?? l.cond}用${lecturerText(l.then, refs)}，否則${lecturerText(l.else, refs)}`
}
