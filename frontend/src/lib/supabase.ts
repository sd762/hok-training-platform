import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !anonKey) {
  throw new Error('缺少 Supabase 連線設定，請確認 .env 已填入 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY')
}

/** 新平台的資料一律在 hok_training schema；技術考既有的 public 表另用 supabasePublic */
export const supabase = createClient(url, anonKey, { db: { schema: 'hok_training' } })

/** 讀寫技術考既有資料表（public.audit_* 等），共用同一個登入狀態 */
export const supabasePublic = supabase.schema('public')
