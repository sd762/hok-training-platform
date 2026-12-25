// 人員與帳號：資料存取。寫入一律透過資料庫函式（009），函式內檢查權限。
import { supabase } from '@/lib/supabase'

export interface Inst { id: number; code: string; short_name: string }
export interface JobTitle { code: string; name: string }
export interface Designation { code: string; name: string }
export interface Staff {
  id: string; employee_no: string; display_name: string; name_native: string | null
  lang_code: 'zh-TW' | 'vi' | 'id'; institution_id: number | null; job_title: string | null
  hire_date: string | null; birth_date: string | null; is_active: boolean
  designations: string[]
}
export interface Account {
  id: string; kind: 'personal' | 'manager'; staff_id: string | null; display_name: string; is_active: boolean
  must_change_password: boolean; login: string; last_sign_in_at: string | null; created_at: string
}

export const LANG_LABEL: Record<string, string> = { 'zh-TW': '中文', vi: '越南', id: '印尼' }

export async function loadRefs() {
  const [i, j, d] = await Promise.all([
    supabase.from('institutions').select('id,code,short_name').is('parent_id', null).eq('for_staff', true).eq('is_active', true).order('sort_order'),
    supabase.from('job_titles').select('code,name').eq('is_active', true).order('sort_order'),
    supabase.from('designation_defs').select('code,name').eq('is_active', true).order('sort_order'),
  ])
  return { institutions: (i.data ?? []) as Inst[], jobTitles: (j.data ?? []) as JobTitle[], designations: (d.data ?? []) as Designation[] }
}

export async function loadStaff(): Promise<Staff[]> {
  const out: Staff[] = []
  for (let page = 0; page < 50; page++) {
    const { data, error } = await supabase.from('staff')
      .select('id,employee_no,display_name,name_native,lang_code,institution_id,job_title,hire_date,birth_date,is_active,staff_designations(designation_code)')
      .order('employee_no').range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(error.message)
    for (const r of data ?? []) {
      const { staff_designations, ...rest } = r as unknown as Staff & { staff_designations: { designation_code: string }[] }
      out.push({ ...rest, designations: (staff_designations ?? []).map((x) => x.designation_code) })
    }
    if ((data ?? []).length < 1000) break
  }
  return out
}

export async function loadAccounts(): Promise<Account[]> {
  const { data, error } = await supabase.rpc('admin_list_accounts')
  if (error) throw new Error(error.message)
  return (data ?? []) as Account[]
}

export interface ImportRow {
  row: number; employee_no: string; display_name: string; name_native?: string; lang?: string; institution: string
  job_title?: string; designations?: string; hire_date?: string; birth_date?: string; is_active?: string
}
export interface ImportResult { row: number; ok: boolean; employee_no: string; action?: string; message?: string }

/** 新增／修改人員也走匯入函式，驗證規則一致 */
export async function importStaff(rows: ImportRow[]): Promise<ImportResult[]> {
  const out: ImportResult[] = []
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error } = await supabase.rpc('staff_import', { p_rows: rows.slice(i, i + 200) })
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as ImportResult[]))
  }
  return out
}

/** 產生初始密碼：8 碼英數，排除容易看錯的 0 O 1 l I */
export function genPassword(len = 8) {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', digits = '23456789'
  const all = letters + digits
  const buf = new Uint32Array(len)
  crypto.getRandomValues(buf)
  const chars = Array.from(buf, (n) => all[n % all.length])
  chars[0] = letters[buf[0] % letters.length]
  chars[len - 1] = digits[buf[len - 1] % digits.length]
  return chars.join('')
}

export async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

/** 日期統一成 YYYY-MM-DD：支援 Excel 日期、西元 2025/3/1、民國 1140301、114/3/1、114.3.1 */
export function normalizeDate(v: unknown): string {
  if (v == null || v === '') return ''
  if (v instanceof Date && !isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  }
  const s = String(v).trim()
  const fmt = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (m) return fmt(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{2,3})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (m) return fmt(+m[1] + 1911, +m[2], +m[3])
  m = s.match(/^(\d{2,3})(\d{2})(\d{2})$/)
  if (m && s.length <= 7) return fmt(+m[1] + 1911, +m[2], +m[3])
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (m) return fmt(+m[1], +m[2], +m[3])
  return s // 交給資料庫判斷，看不懂會回中文錯誤
}
