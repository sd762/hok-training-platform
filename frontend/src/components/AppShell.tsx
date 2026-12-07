import { GraduationCap, LogOut } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, signOut } = useAuth()
  if (!me) return null
  return (
    <div className="min-h-screen">
      <header className="bg-brand-600 text-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-4">
          <Link to="/" className="flex items-center gap-2 hover:opacity-90">
            <GraduationCap className="size-6 shrink-0" aria-hidden />
            <span className="font-semibold tracking-wide">清福長照集團 教育訓練整合平台</span>
          </Link>
          <div className="ml-auto flex items-center gap-4">
            <span className="text-sm">{me.displayName}</span>
            <button onClick={signOut}
              className="flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-sm transition-colors hover:bg-brand-800">
              <LogOut className="size-4" aria-hidden />
              登出
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  )
}
