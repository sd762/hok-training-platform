// 開課紀錄（管理帳號）：依機構列出計畫表上的課和各場次
import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { loadInstPlans, oneLine, type InstPlan, type Plan, type Row } from './api'
import SessionDetail from './SessionDetail'
import SessionDialog from './SessionDialog'
import { loadSessions, rocDate, timeRange, type Session } from './sessionsApi'

export default function SessionsTab({ plan, canOpen }: { plan: Plan; canOpen: (institutionId: number) => boolean }) {
  const [insts, setInsts] = useState<InstPlan[] | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [instId, setInstId] = useState<number | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [adding, setAdding] = useState<Row | null>(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([loadInstPlans(plan.id), loadSessions(plan.id)])
      setInsts(p); setSessions(s); setError('')
      setInstId((cur) => (p.some((x) => x.institution_id === cur) ? cur : p[0]?.institution_id ?? null))
    } catch (e) { setError((e as Error).message) }
  }, [plan.id])
  useEffect(() => { reload() }, [reload])

  const alert = error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
  if (!insts) return alert || <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>
  const inst = insts.find((p) => p.institution_id === instId)
  if (!inst) return <p className="py-10 text-center text-ink-muted">{plan.roc_year} 年度的課程計畫還沒有套用到機構，套用後才能開課。</p>

  const open = sessions.find((s) => s.id === openId)
  const openRow = open && inst.rows.find((r) => r.id === open.row_id)
  if (open && openRow) {
    return <>{alert}<SessionDetail key={open.id} session={open} inst={inst} row={openRow} year={plan.roc_year} onBack={() => setOpenId(null)} onChanged={reload} /></>
  }

  const mine = sessions.filter((s) => s.institution_id === inst.institution_id)
  const opened = inst.rows.filter((r) => mine.some((s) => s.row_id === r.id)).length
  return (
    <div className="space-y-4">
      {alert}
      <div className="flex flex-wrap items-center gap-3">
        {insts.length > 1 && (
          <Select aria-label="機構" className="w-auto" value={inst.institution_id} onChange={(e) => setInstId(Number(e.target.value))}>
            {insts.map((p) => <option key={p.institution_id} value={p.institution_id}>{p.code}　{p.short_name}</option>)}
          </Select>
        )}
        <p className="text-sm text-ink-muted">共 {inst.rows.length} 堂，已開課 {opened} 堂</p>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {inst.rows.map((r) => {
          const list = mine.filter((s) => s.row_id === r.id)
          return (
            <li key={r.item_id} className="p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="w-10 text-sm text-ink-muted">{r.month}月</span>
                <span className="min-w-0 flex-1 basis-52 font-medium">{oneLine(r.title)}</span>
                {canOpen(inst.institution_id) && <Button size="sm" variant={list.length ? 'ghost' : 'outline'} onClick={() => setAdding(r)}>{list.length ? '再開一場' : '開課'}</Button>}
              </div>
              {list.map((s) => (
                <button key={s.id} onClick={() => setOpenId(s.id)} className="mt-2 flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-surface-muted px-3 py-2.5 text-left text-sm hover:bg-line/60 sm:ml-13 sm:w-auto">
                  <span className="font-medium">{rocDate(s.held_on)}　{timeRange(s)}</span>
                  <span>簽到 {s.signed} 人{!!s.scans && '＋手簽'}</span><span>教材 {s.materials}</span><span>照片 {s.photos}</span>
                  <span className={s.closed ? 'text-status-pass' : 'text-status-pending'}>{s.closed ? '已結案' : '未結案'}</span>
                </button>
              ))}
            </li>
          )
        })}
      </ul>
      {adding && <SessionDialog row={adding} year={plan.roc_year} onClose={() => setAdding(null)} onDone={async (id) => { setAdding(null); await reload(); setOpenId(id) }} />}
    </div>
  )
}
