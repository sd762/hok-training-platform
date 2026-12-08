import { useState } from 'react'
import { BarChart3, BookOpen, ClipboardCheck, FileText, History, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { hasRole, isManager } from '@/lib/roles'
import FormTab from './FormTab'
import RecordsTab from './RecordsTab'

type Tab = 'form' | 'history' | 'chart' | 'manual' | 'admin'

/** 技術考稽核：分頁與舊技術考網站相同（現場考評／紀錄庫／分析報表／使用手冊／系統後台） */
export default function TechAuditPage() {
  const { me } = useAuth()
  const manager = !!me && isManager(me)
  const admin = !!me && hasRole(me, 'sys_admin', 'program_manager')
  const [tab, setTab] = useState<Tab>(manager ? 'form' : 'history')
  if (!me) return null

  const tabs: { key: Tab; label: string; icon: typeof FileText; show: boolean }[] = [
    { key: 'form', label: '現場考評', icon: FileText, show: manager },
    { key: 'history', label: '紀錄庫', icon: History, show: true },
    { key: 'chart', label: '分析報表', icon: BarChart3, show: manager },
    { key: 'manual', label: '使用手冊', icon: BookOpen, show: true },
    { key: 'admin', label: '系統後台', icon: Settings, show: admin },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ClipboardCheck className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">技術考稽核</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1.5">
        {tabs.filter((t) => t.show).map((t) => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex min-w-[88px] flex-1 items-center justify-center gap-2 rounded-lg py-3 font-medium transition-colors ${tab === t.key ? 'bg-brand-600 text-white shadow' : 'text-ink-muted hover:bg-surface-muted'}`}>
              <Icon className="size-5" aria-hidden />{t.label}
            </button>
          )
        })}
      </div>
      <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
        {tab === 'form' && <FormTab />}
        {tab === 'history' && <RecordsTab />}
        {(tab === 'chart' || tab === 'manual' || tab === 'admin') && (
          <p className="rounded-lg bg-surface-muted p-4 text-sm text-ink-muted">
            「{tabs.find((t) => t.key === tab)?.label}」正在從舊技術考網站搬過來，這段期間請先在舊網站使用。
          </p>
        )}
      </div>
    </div>
  )
}
