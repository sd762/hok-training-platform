import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

/** 變更密碼表單。forced＝管理者開帳號或重設密碼後，第一次登入必須先改密碼。 */
export function ChangePasswordForm({ forced, onDone }: { forced?: boolean; onDone?: () => void }) {
  const { refresh, signOut } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (pw.length < 8) return setErr('密碼至少 8 個字')
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr('密碼需同時包含英文字母和數字')
    if (pw !== pw2) return setErr('兩次輸入的密碼不一樣')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) {
      setBusy(false)
      return setErr(error.message.includes('different') ? '新密碼不能和原本的密碼相同' : '變更失敗：' + error.message)
    }
    await supabase.rpc('mark_password_changed')
    await refresh()
    setBusy(false)
    onDone?.()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {forced && <p className="rounded-lg bg-brand-50 p-3 text-sm text-brand-700">這是第一次登入（或密碼已由管理者重設），請先設定自己的新密碼。</p>}
      <label className="block text-sm">
        <span className="mb-1 block text-ink-muted">新密碼（至少 8 個字，含英文和數字）</span>
        <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-ink-muted">再輸入一次</span>
        <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </label>
      {err && <p className="text-sm text-brand-700">{err}</p>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} className="flex-1">確定變更</Button>
        {forced && <Button type="button" variant="outline" onClick={signOut}>登出</Button>}
      </div>
    </form>
  )
}

export function ForcedChangePasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted p-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8">
        <div className="mb-6 flex items-center gap-2">
          <KeyRound className="size-6 text-brand-600" aria-hidden />
          <h1 className="text-lg font-semibold">設定新密碼</h1>
        </div>
        <ChangePasswordForm forced />
      </div>
    </div>
  )
}
