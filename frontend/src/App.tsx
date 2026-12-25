import { useEffect, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { AuthProvider } from '@/auth/AuthProvider'
import { useAuth } from '@/auth/useAuth'
import { AppShell } from '@/components/AppShell'
import LoginPage from '@/pages/LoginPage'
import HomePage from '@/pages/HomePage'
import ModulePlaceholder from '@/modules/ModulePlaceholder'
import TechAuditPage from '@/modules/tech-audit/TechAuditPage'
import StaffPage from '@/modules/staff/StaffPage'
import { ForcedChangePasswordPage } from '@/auth/ChangePassword'
import ExamPage from '@/modules/exam/ExamPage'
import TakePage from '@/modules/exam/take/TakePage'
import InstitutionsPage from '@/modules/institutions/InstitutionsPage'
import InservicePage from '@/modules/inservice/InservicePage'

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AuthProvider>
  )
}

function AppRoutes() {
  const { me, loading } = useAuth()
  const navigate = useNavigate()
  const last = useRef<string | null>(null)

  // 登入換人或登出時把網址重設回首頁（HashRouter 不會自動重設）
  useEffect(() => {
    const id = me?.accountId ?? null
    if (id !== last.current && (id || last.current)) navigate('/', { replace: true })
    last.current = id
  }, [me, navigate])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-ink-muted">
        <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
        載入中…
      </div>
    )
  }
  if (!me) return <LoginPage />
  if (me.mustChangePassword) return <ForcedChangePasswordPage />

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/m/tech-audit" element={<TechAuditPage />} />
        <Route path="/m/institutions" element={<InstitutionsPage />} />
        <Route path="/m/inservice" element={<InservicePage />} />
        <Route path="/m/staff" element={<StaffPage />} />
        <Route path="/m/exam" element={<ExamPage />} />
        <Route path="/m/exam/take" element={me.kind === 'personal' ? <TakePage /> : <Navigate to="/m/exam" replace />} />
        <Route path="/m/:key" element={<ModulePlaceholder />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}
