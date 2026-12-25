// 教育訓練測考：個人帳號看自己的應考狀態；管理帳號看應考狀況、審查、題庫、報表
import { lazy, Suspense, useState } from 'react'
import { GraduationCap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { canManageSettings, hasRole } from '@/lib/roles'
import MyExam from './take/MyExam'

const StatusTab = lazy(() => import('./StatusTab'))
const ReviewTab = lazy(() => import('./review/ReviewTab'))
const QuestionsPage = lazy(() => import('./questions/QuestionsPage'))
const ReportsPage = lazy(() => import('./reports/ReportsPage'))

type Tab = 'status' | 'review' | 'questions' | 'reports'

export default function ExamPage() {
  const { me } = useAuth()
  const [tab, setTab] = useState<Tab>('status')
  if (!me) return null
  if (me.kind === 'personal') return <MyExam />
  const canEdit = canManageSettings(me)
  if (!hasRole(me, 'sys_admin', 'executive', 'program_manager', 'institution_manager')) {
    return <p className="rounded-xl border border-line bg-surface p-8 text-center text-ink-muted">這個帳號不能查看測考成績。要應考請用本人的工號帳號登入。</p>
  }
  const tabs: [Tab, string][] = [['status', '應考狀況'], ...(canEdit ? [['review', '及格審查'], ['questions', '題庫管理']] as [Tab, string][] : []), ['reports', '分析報表']]
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 print:hidden">
        <GraduationCap className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">教育訓練測考</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      <div className="flex gap-1 rounded-xl border border-line bg-surface p-1.5 print:hidden">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-lg py-2.5 text-sm font-medium sm:text-base ${tab === k ? 'bg-brand-600 text-white' : 'text-ink-muted hover:bg-surface-muted'}`}>{l}</button>
        ))}
      </div>
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <Suspense fallback={<p className="text-ink-muted">載入中…</p>}>
          {tab === 'status' && <StatusTab canEdit={canEdit} />}
          {tab === 'review' && <ReviewTab />}
          {tab === 'questions' && <QuestionsPage />}
          {tab === 'reports' && <ReportsPage />}
        </Suspense>
      </div>
    </div>
  )
}
