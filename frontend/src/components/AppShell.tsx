import { useState } from 'react'
import { GraduationCap, KeyRound, LogOut } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { ChangePasswordForm } from '@/auth/ChangePassword'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, signOut } = useAuth()
  const [pwOpen, setPwOpen] = useState(false)
  if (!me) return null
  return (
    <div className="min-h-screen">
      <header className="bg-brand-600 text-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6 sm:py-4">
          <Link to="/" className="flex items-center gap-2 hover:opacity-90">
            <GraduationCap className="size-6 shrink-0" aria-hidden />
            <span className="font-semibold tracking-wide">清福長照集團 教育訓練整合平台</span>
          </Link>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
            <span className="text-sm">{me.displayName}</span>
            <button aria-label="變更密碼" onClick={() => setPwOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-sm transition-colors hover:bg-brand-800">
              <KeyRound className="size-4" aria-hidden />
              <span className="hidden sm:inline">變更密碼</span>
            </button>
            <button aria-label="登出" onClick={signOut}
              className="flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-sm transition-colors hover:bg-brand-800">
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">登出</span>
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      {pwOpen && (
        <Modal title="變更密碼" onClose={() => setPwOpen(false)}>
          <ChangePasswordForm onDone={() => setPwOpen(false)} />
        </Modal>
      )}
    </div>
  )
}
