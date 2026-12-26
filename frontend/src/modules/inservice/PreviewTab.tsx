// 預覽與套用：列出母本和各機構目前計畫表的差異，確認後套用
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { applyPlan, loadInstPlans, loadPlans, loadPreview, loadRefs, oneLine, totalHours, type InstPlan, type Plan, type Preview, type Refs } from './api'
import { diffPlan, type Change } from './diff'
import { loadSessions } from './sessionsApi'

const KIND: Record<Change['kind'], { label: string; cls: string }> = {
  add: { label: '新增', cls: 'bg-green-100 text-green-800' },
  remove: { label: '移除', cls: 'bg-red-100 text-red-800' },
  edit: { label: '修改', cls: 'bg-amber-100 text-amber-900' },
  purpose: { label: '說明', cls: 'bg-slate-200 text-slate-800' },
  keep: { label: '已開課，保留', cls: 'bg-slate-200 text-slate-800' },
}

export default function PreviewTab({ plan }: { plan: Plan }) {
  const [d, setD] = useState<{ refs: Refs; preview: Preview; current: InstPlan[]; purpose: string; opened: Set<number> } | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const reload = useCallback(async () => {
    const [refs, preview, current, plans, sessions] = await Promise.all([loadRefs(), loadPreview(plan.id), loadInstPlans(plan.id), loadPlans(), loadSessions(plan.id)])
    setD({ refs, preview, current, purpose: plans.find((p) => p.id === plan.id)?.purpose ?? '', opened: new Set(sessions.map((s) => s.row_id)) })
  }, [plan.id])
  useEffect(() => { reload().catch((e) => setError((e as Error).message)) }, [reload])

  const list = useMemo(() => d?.refs.insts.map((inst) => {
    const rows = d.preview.rows.filter((r) => r.institution_id === inst.id)
    const cur = d.current.find((c) => c.institution_id === inst.id)
    return { inst, rows, cur, changes: diffPlan(rows, d.purpose, cur, d.opened), missing: rows.filter((r) => r.names === '') }
  }) ?? [], [d])
  const pending = list.filter((x) => !x.cur || x.changes.some((c) => c.kind !== 'keep'))
  // 預設勾選所有有差異的機構
  useEffect(() => { setPicked(new Set(pending.map((x) => x.inst.id))) }, [d]) // eslint-disable-line react-hooks/exhaustive-deps

  const apply = async () => {
    if (!d) return
    setBusy(true); setError(''); setNotice('')
    try {
      const n = await applyPlan(plan.id, [...picked], d.preview.token)
      setNotice(`已套用到 ${n} 家機構`)
    } catch (e) { setError((e as Error).message) }
    try { await reload() } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })

  if (!d) return error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
    : <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />比對中…</p>
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-muted">{pending.length ? `${pending.length} 家機構和母本不同。套用後，機構才會看到新的內容。` : '各機構的計畫表都和母本一致。'}</p>
        <Button className="ml-auto" loading={busy} disabled={!picked.size} onClick={apply}>套用到勾選的 {picked.size} 家</Button>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {list.map(({ inst, rows, cur, changes, missing }) => {
          const todo = changes.filter((c) => c.kind !== 'keep').length
          const same = cur && !todo
          return (
            <li key={inst.id} className="flex gap-3 p-4">
              <input type="checkbox" className="mt-1 size-4" aria-label={`套用到${inst.short_name}`} disabled={busy || !!same} checked={picked.has(inst.id)} onChange={() => toggle(inst.id)} />
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-medium">{inst.code}　{inst.short_name}{inst.is_test && '（測試）'}</span>
                  <span className="text-ink-muted">{rows.length} 堂、{totalHours(rows)} 小時</span>
                  <span className={same ? 'text-status-pass' : 'text-status-pending'}>{same ? '一致' : cur ? `${todo} 處不同` : '尚未套用'}</span>
                </div>
                {(cur ? changes.length > 0 : rows.length > 0) && (
                  <details className="mt-2" open={!!cur}>
                    <summary className="cursor-pointer text-brand-600">{cur ? '差異' : '課程清單'}</summary>
                    <ul className="mt-2 space-y-1.5">
                      {changes.map((c, i) => (
                        <li key={i}>
                          <span className={`mr-2 rounded px-1.5 py-0.5 text-xs ${KIND[c.kind].cls}`}>{KIND[c.kind].label}</span>{c.title}
                          {c.details.map((x) => <div key={x.label} className="ml-12 text-ink-muted">{x.label}：<s>{x.from}</s> → <span className="text-ink">{x.to}</span></div>)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {missing.length > 0 && (
                  <p className="mt-2 text-status-pending">名冊上沒有人擔任：{[...new Set(missing.map((r) => oneLine(r.lecturer)))].join('、')}</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
