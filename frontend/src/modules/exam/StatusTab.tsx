// 應考狀況：每位在職同仁目前考到哪個階段、有沒有鎖定
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { supabase } from '@/lib/supabase'
import { friendly } from './errors'
import type { ExamState } from './take/api'

interface Row {
  staff_id: string; employee_no: string; display_name: string; institution_id: number; institution_name: string
  hire_date: string | null; st: ExamState; last_status: string | null; last_score: number | null; last_violation: boolean | null; last_submitted_at: string | null
}
const STAGE: Record<string, string> = { '1m': '滿1個月', '3m': '滿3個月', '1y': '滿1年' }
const STATE: Record<string, [string, string]> = {
  ready: ['可應考', 'bg-brand-50 text-brand-700'], in_progress: ['作答中', 'bg-brand-50 text-brand-700'],
  pending_review: ['待核對', 'bg-amber-100 text-amber-800'], flagged: ['存疑保留', 'bg-violet-100 text-violet-800'],
  locked: ['鎖定中', 'bg-red-100 text-red-700'], not_due_yet: ['未到期', 'bg-slate-100 text-slate-600'],
  no_hire_date: ['缺到職日', 'bg-amber-100 text-amber-800'], all_completed: ['全部完成', 'bg-green-100 text-green-800'], no_exam: ['無考科', 'bg-slate-100 text-slate-600'],
}
const RESULT: Record<string, string> = { failed: '不及格', pending_review: '及格待核對', flagged: '存疑', confirmed_passed: '通過', voided: '作廢' }
const date = (iso: string) => new Date(iso).toLocaleDateString('zh-TW')
const soon = (s: ExamState) => s.state === 'not_due_yet' && !!s.due_date && new Date(s.due_date + 'T00:00:00+08:00').getTime() - Date.now() <= 3 * 86400000

export default function StatusTab({ canEdit }: { canEdit: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [inst, setInst] = useState('')
  const [state, setState] = useState('')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<{ kind: 'stage' } | { kind: 'release'; row: Row } | null>(null)
  const [stage, setStage] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const all: Row[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.rpc('exam_staff_overview').range(from, from + 999)
      if (error) { setError(friendly(error).message); return }
      all.push(...(data as Row[]))
      if ((data as Row[]).length < 1000) break
    }
    setRows(all)
  }, [])
  useEffect(() => { reload() }, [reload])

  const insts = useMemo(() => [...new Map((rows ?? []).map((r) => [r.institution_id, r.institution_name]))], [rows])
  const list = (rows ?? []).filter((r) => (!inst || String(r.institution_id) === inst)
    && (!state || (state === 'soon' ? soon(r.st) : r.st.state === state))
    && (!q || r.employee_no.includes(q.toUpperCase()) || r.display_name.includes(q)))
  const chosen = list.filter((r) => picked.has(r.staff_id))

  const run = async (jobs: [string, Record<string, unknown>][]) => {
    setBusy(true); setError('')
    const failed: string[] = []
    for (const [fn, args] of jobs) {
      const { error } = await supabase.rpc(fn, args)
      if (error) failed.push(`${rows?.find((r) => r.staff_id === args.p_staff)?.display_name}：${friendly(error).message}`)
    }
    if (failed.length) setError(failed.join('；'))
    setPicked(new Set()); setDialog(null); setBusy(false)
    await reload()
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {insts.length > 1 && <Select aria-label="機構" className="w-40" value={inst} onChange={(e) => setInst(e.target.value)}><option value="">全部機構</option>{insts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</Select>}
        <Select aria-label="狀態" className="w-44" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">全部狀態</option><option value="soon">3 天內開放應考</option>
          {Object.entries(STATE).filter(([k]) => k !== 'no_exam').map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Input aria-label="搜尋工號或姓名" className="w-44" placeholder="工號或姓名" value={q} onChange={(e) => setQ(e.target.value.trim())} />
        <span className="text-ink-muted">{list.length} 人</span>
        {canEdit && <Button size="sm" variant="outline" className="ml-auto" disabled={!chosen.length} onClick={() => { setStage(''); setDialog({ kind: 'stage' }) }}>登記已合格階段（{chosen.length}）</Button>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-status-fail/5 p-3 text-status-fail">{error}</p>}
      {!rows ? !error && <p className="text-ink-muted"><Loader2 className="mr-2 inline size-5 animate-spin" aria-hidden />載入中…</p> : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[820px]">
            <thead className="bg-surface-muted text-left text-ink-muted"><tr>
              {canEdit && <th className="w-10 p-2 text-center"><input type="checkbox" aria-label="全選" checked={!!list.length && chosen.length === list.length} onChange={(e) => setPicked(new Set(e.target.checked ? list.map((r) => r.staff_id) : []))} /></th>}
              {['工號', '姓名', '機構', '到職日', '已合格階段', '目前狀態', '最近一次結果'].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {!list.length && <tr><td colSpan={8} className="p-6 text-center text-ink-muted">沒有符合的人員</td></tr>}
              {list.map((r) => {
                const [label, cls] = STATE[r.st.state] ?? [r.st.state, '']
                return (
                  <tr key={r.staff_id} className="border-t border-line align-top">
                    {canEdit && <td className="p-2 text-center"><input type="checkbox" aria-label={`選取 ${r.display_name}`} checked={picked.has(r.staff_id)} onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(r.staff_id)) n.add(r.staff_id); return n })} /></td>}
                    <td className="p-2">{r.employee_no}</td><td className="p-2">{r.display_name}</td><td className="p-2">{r.institution_name}</td>
                    <td className="p-2">{r.hire_date ?? '—'}</td>
                    <td className="p-2">{r.st.passed_stage ? STAGE[r.st.passed_stage] : '—'}</td>
                    <td className="p-2">
                      <span className={`rounded px-1.5 py-0.5 text-xs ${cls}`}>{label}</span>
                      <div className="mt-1 text-xs text-ink-muted">
                        {r.st.exam?.title}
                        {r.st.state === 'not_due_yet' && `，${r.st.due_date} 起可考`}
                        {r.st.state === 'locked' && `，${date(r.st.locked_until!)} 解鎖`}
                        {r.st.state === 'ready' && `，剩 ${r.st.attempts_left} 次`}
                      </div>
                      {canEdit && r.st.state === 'locked' && <button className="text-xs text-brand-600 hover:underline" onClick={() => setDialog({ kind: 'release', row: r })}>提前解除鎖定</button>}
                    </td>
                    <td className="p-2">{r.last_status ? <>{r.last_violation && r.last_status === 'failed' ? '監考中止' : `${RESULT[r.last_status]} ${r.last_score ?? ''} 分`}<div className="text-xs text-ink-muted">{date(r.last_submitted_at!)}</div></> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {dialog?.kind === 'stage' && (
        <Modal title={`登記已合格階段（${chosen.length} 人）`} onClose={() => setDialog(null)}>
          <div className="space-y-4 text-sm">
            <p className="text-ink-muted">給已在舊系統或紙本考過的同仁使用。登記後，系統會從下一個階段開始安排應考。</p>
            <Select aria-label="已合格階段" value={stage} onChange={(e) => setStage(e.target.value)}>
              <option value="">都還沒通過</option>{Object.entries(STAGE).map(([k, l]) => <option key={k} value={k}>{l}（含之前的階段）</option>)}
            </Select>
            <p className="max-h-32 overflow-y-auto">{chosen.map((r) => r.display_name).join('、')}</p>
            <Button size="sm" loading={busy} onClick={() => run(chosen.map((r) => ['exam_set_stage', { p_staff: r.staff_id, p_stage: stage }]))}>儲存</Button>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'release' && (
        <Modal title="提前解除鎖定" onClose={() => setDialog(null)}>
          <div className="space-y-4 text-sm">
            <p>解除後，{dialog.row.display_name} 可以馬上重新應考，並重新有 3 次機會。原本的不及格紀錄會保留。</p>
            <Button size="sm" loading={busy} onClick={() => run([['exam_release_lockout', { p_staff: dialog.row.staff_id }]])}>確定解除</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
