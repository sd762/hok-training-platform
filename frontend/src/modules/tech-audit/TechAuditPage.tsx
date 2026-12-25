import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, BookOpen, ClipboardCheck, FileText, History, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { hasRole, isManager } from '@/lib/roles'
import FormTab from './FormTab'
import RecordsTab from './RecordsTab'
import ChartTab from './ChartTab'
import ManualTab from './ManualTab'
import AdminTab from './AdminTab'
import { getUnitCategory, type Template } from './templates'
import { loadRecords, loadTechUnits, loadTemplates, type TechRecord, type TechUnit } from './data'
import type { UnitFilterState } from './shared'

type Tab = 'form' | 'history' | 'chart' | 'manual' | 'admin'

/** 技術考稽核：分頁與舊技術考網站相同（現場考評／紀錄庫／分析報表／使用手冊／系統後台） */
export default function TechAuditPage() {
  const { me } = useAuth()
  const manager = !!me && isManager(me)
  const admin = !!me && hasRole(me, 'sys_admin', 'program_manager')
  const global = !!me && hasRole(me, 'sys_admin', 'program_manager', 'executive')
  const [tab, setTab] = useState<Tab>(manager ? 'form' : 'manual')

  const [records, setRecords] = useState<TechRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState('')
  const [stale, setStale] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [units, setUnits] = useState<TechUnit[]>([])
  const [category, setCategory] = useState('')
  const [unit, setUnit] = useState('')

  const reload = useCallback(() => {
    setLoading(true)
    loadRecords().then(({ records, error }) => { setRecords(records); setLoadErr(error ?? ''); setLoading(false); setStale(false) })
  }, [])
  const reloadTemplates = useCallback(() => { loadTemplates().then(setTemplates) }, [])
  useEffect(() => {
    reload()
    reloadTemplates()
    loadTechUnits().then(setUnits)
  }, [reload, reloadTemplates])
  useEffect(() => { if (stale && tab !== 'form') reload() }, [stale, tab, reload])

  // 只管一個機構的帳號：篩選固定在自己機構（同舊網站機構帳號）
  const lockedUnit = useMemo(() => {
    if (!me || global) return null
    const ids = [...new Set(me.roles.map((g) => g.institutionId).filter((x): x is number => x != null))]
    if (ids.length !== 1) return null
    return units.find((u) => u.id === ids[0])?.techUnitName ?? null
  }, [me, global, units])
  useEffect(() => {
    if (lockedUnit) { setCategory(getUnitCategory(lockedUnit)); setUnit(lockedUnit) }
  }, [lockedUnit])

  // 可匯入歷史的機構：系統管理者、生福課主管＝全部；機構管理者、查核者＝自己的機構
  const writeAll = !!me && hasRole(me, 'sys_admin', 'program_manager')
  const importUnits = useMemo(() => {
    if (!me) return []
    if (writeAll) return units.map((u) => u.techUnitName)
    const ids = new Set(me.roles.filter((g) => g.role === 'institution_manager' || g.role === 'institution_checker').map((g) => g.institutionId))
    return units.filter((u) => ids.has(u.id)).map((u) => u.techUnitName)
  }, [me, writeAll, units])

  const f: UnitFilterState = useMemo(() => ({ category, unit, setCategory, setUnit, locked: !!lockedUnit }), [category, unit, lockedUnit])

  if (!me) return null
  const tabs: { key: Tab; label: string; icon: typeof FileText; show: boolean }[] = [
    { key: 'form', label: '現場考評', icon: FileText, show: manager },
    { key: 'history', label: '紀錄庫', icon: History, show: manager },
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
      {loadErr && <p className="rounded-lg bg-brand-50 p-3 text-sm text-brand-700">紀錄讀取不完整：{loadErr}</p>}
      <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
        {!manager && tab !== 'manual' && (
          <p className="rounded-lg bg-surface-muted p-4 text-sm text-ink-muted">
            個人帳號查看「自己被評核的紀錄」，需要先把技術考受評人員對上新平台名冊（工單 03）。
          </p>
        )}
        {manager && tab === 'form' && <FormTab onSaved={() => setStale(true)} />}
        {manager && tab === 'history' && (
          <RecordsTab records={records} loading={loading} templates={templates} f={f}
            onDeleted={(ids) => setRecords((p) => p.filter((r) => !ids.includes(r.id)))}
            importUnits={importUnits} importAll={writeAll} onImported={reload} />
        )}
        {manager && tab === 'chart' && <ChartTab records={records} templates={templates} f={f} scopeUnit={lockedUnit} />}
        {tab === 'manual' && <ManualTab />}
        {admin && tab === 'admin' && <AdminTab records={records} templates={templates} onChanged={() => { reload(); reloadTemplates() }} />}
      </div>
    </div>
  )
}
