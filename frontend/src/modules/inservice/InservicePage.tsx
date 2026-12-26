// 在職內訓：各機構計畫表、開課紀錄（所有人看自己範圍）；同仁在「我的課程」簽到；課程母本、預覽與套用（系統管理者、生福課主管）
import { useCallback, useEffect, useState } from 'react'
import { Loader2, NotebookPen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { canManageSettings } from '@/lib/roles'
import { createPlan, loadPlans, type Plan } from './api'
import MasterTab from './MasterTab'
import MySessions from './MySessions'
import PlansTab from './PlansTab'
import PreviewTab from './PreviewTab'
import SessionsTab from './SessionsTab'

type Tab = 'sessions' | 'plans' | 'master' | 'preview'
const thisYear = () => new Date().getFullYear() - 1911

export default function InservicePage() {
  const { me } = useAuth()
  const canEdit = !!me && canManageSettings(me)
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [planId, setPlanId] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>('sessions')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async (select?: number) => {
    try {
      const list = await loadPlans()
      setPlans(list); setError('')
      setPlanId((cur) => select ?? (list.some((p) => p.id === cur) ? cur : (list.find((p) => p.roc_year === thisYear()) ?? list[0])?.id ?? null))
    } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { reload() }, [reload])

  if (!me) return null
  const plan = plans?.find((p) => p.id === planId)
  const personal = me.kind === 'personal'
  const tabs: [Tab, string][] = [
    ['sessions', personal ? '我的課程' : '開課紀錄'], ['plans', personal ? '年度計畫' : '各機構計畫表'],
    ...(canEdit ? [['master', '課程母本'], ['preview', '預覽與套用']] as [Tab, string][] : []),
  ]
  // 管理層只能看；機構帳號只能開自己機構的課（資料庫函式會再檢查一次）
  const canOpen = (inst: number) => canEdit || me.roles.some((r) => (r.role === 'institution_manager' || r.role === 'institution_checker') && r.institutionId === inst)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <NotebookPen className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">在職內訓</h1>
        {!!plans?.length && (
          <Select aria-label="年度" className="w-auto" value={planId ?? ''} onChange={(e) => setPlanId(Number(e.target.value))}>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.roc_year} 年度</option>)}
          </Select>
        )}
        {canEdit && plans && <Button size="sm" variant="outline" onClick={() => setCreating(true)}>建立年度</Button>}
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      {plan && (
        <div className="flex gap-1 rounded-xl border border-line bg-surface p-1.5">
          {tabs.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k}
              className={`flex-1 rounded-lg py-2.5 text-sm font-medium sm:text-base ${tab === k ? 'bg-brand-600 text-white' : 'text-ink-muted hover:bg-surface-muted'}`}>{l}</button>
          ))}
        </div>
      )}
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
          : !plans ? <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>
            : !plan ? <p className="py-10 text-center text-ink-muted">還沒有任何年度的課程計畫。{canEdit && '請按上方「建立年度」。'}</p>
              : tab === 'master' && canEdit ? <MasterTab key={plan.id} plan={plan} onPlanChanged={() => reload()} />
                : tab === 'preview' && canEdit ? <PreviewTab key={plan.id} plan={plan} />
                  : tab === 'plans' ? <PlansTab key={plan.id} plan={plan} personal={personal} />
                    : personal ? <MySessions key={plan.id} plan={plan} lang={me.staff?.langCode ?? 'zh-TW'} />
                      : <SessionsTab key={plan.id} plan={plan} canOpen={canOpen} />}
      </div>
      {creating && plans && <CreateDialog plans={plans} onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); setTab('master'); reload(id) }} />}
    </div>
  )
}

function CreateDialog({ plans, onClose, onDone }: { plans: Plan[]; onClose: () => void; onDone: (id: number) => void }) {
  const [year, setYear] = useState(String(plans.length ? plans[0].roc_year + 1 : thisYear()))
  const [from, setFrom] = useState(plans.length ? String(plans[0].id) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const y = Number(year)
    if (!Number.isInteger(y) || y < 100 || y > 200) { setError('請填民國年，例：116'); return }
    setBusy(true); setError('')
    try { onDone(await createPlan(y, from ? Number(from) : null)) } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <Modal title="建立年度" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm">年度（民國）<Input className="mt-1" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} /></label>
        <label className="block text-sm">課程來源
          <Select className="mt-1" value={from} onChange={(e) => setFrom(e.target.value)}>
            {plans.map((p) => <option key={p.id} value={p.id}>複製 {p.roc_year} 年度</option>)}
            <option value="">空白，從頭建立</option>
          </Select>
        </label>
        <p className="text-sm text-ink-muted">建立後只有母本，套用之後各機構才看得到。</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button loading={busy}>建立</Button></div>
      </form>
    </Modal>
  )
}
