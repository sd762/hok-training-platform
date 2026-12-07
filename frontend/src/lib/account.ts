/**
 * 登入帳號 ⇄ Supabase Auth 信箱
 * - 輸入含 @：管理帳號（信箱登入），原樣使用
 * - 否則視為工號：轉成 <工號小寫>@<內部網域>（決策紀錄 2026-12-07）
 * 內部網域是保留用途的 .local，不會寄信到外部。
 */
const DOMAIN = import.meta.env.VITE_ACCOUNT_DOMAIN || 'staff.hok-training.local'

export function toLoginEmail(input: string): string {
  const v = input.trim()
  return v.includes('@') ? v.toLowerCase() : `${v.toLowerCase()}@${DOMAIN}`
}

export function isEmployeeNo(input: string): boolean {
  return !input.includes('@')
}
