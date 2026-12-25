// 各機構計畫表：已套用的內容，可匯出現行格式的 Excel
import { useEffect, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { hoursText, loadInstPlans, totalHours, type InstPlan, type Plan } from './api'
import { exportInstPlans } from './exportExcel'

export default function PlansTab({ plan, personal }: { plan: Plan; personal: boolean }) {
  const [list, setList] = useState<InstPlan[] | null>(null)
  const [instId, setInstId] = useState<number | null>(null)
  const [withNames, setWithNames] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let on = true
    loadInstPlans(plan.id).then((d) => { if (on) { setList(d); setInstId(d[0]?.institution_id ?? null) } }).catch((e) => { if (on) setError((e as Error).message) })
    return () => { on = false }
  }, [plan.id])

  const download = async (plans: InstPlan[]) => {
    setBusy(true); setError('')
    try { await exportInstPlans(plans, plan.roc_year, withNames) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  if (!list) return error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
    : <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>
  const cur = list.find((p) => p.institution_id === instId)
  if (!cur) return <p className="py-10 text-center text-ink-muted">{plan.roc_year} 年度的課程計畫還沒有套用到{personal ? '您的機構' : '機構'}。</p>
  const real = list.filter((p) => !p.is_test)

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {list.length > 1 && (
          <Select aria-label="機構" className="w-auto" value={instId ?? ''} onChange={(e) => setInstId(Number(e.target.value))}>
            {list.map((p) => <option key={p.institution_id} value={p.institution_id}>{p.code}　{p.short_name}</option>)}
          </Select>
        )}
        {!personal && (
          <>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={withNames} onChange={(e) => setWithNames(e.target.checked)} />Excel 講師欄加上姓名</label>
            <div className="ml-auto flex gap-2">
              <Button size="sm" loading={busy} onClick={() => download([cur])}><Download className="size-4" aria-hidden />匯出這家</Button>
              {real.length > 1 && <Button size="sm" variant="outline" disabled={busy} onClick={() => download(real)}>匯出全部 {real.length} 家</Button>}
            </div>
          </>
        )}
      </div>
      <div>
        <h2 className="text-center text-lg font-semibold">{cur.full_name}</h2>
        <p className="text-center font-medium">{plan.roc_year} 年度院內課程計畫表</p>
      </div>
      {cur.purpose && <p className="whitespace-pre-wrap rounded-lg bg-surface-muted p-4 text-sm leading-relaxed">{cur.purpose}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead><tr className="border-b border-line bg-surface-muted text-left"><th className="px-3 py-2">課題</th><th className="px-3 py-2">月份</th><th className="px-3 py-2">時間</th><th className="px-3 py-2">講師</th></tr></thead>
          <tbody>
            {cur.rows.map((r) => (
              <tr key={r.item_id} className="border-b border-line">
                <td className="whitespace-pre-line px-3 py-2">{r.title}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.month}月</td>
                <td className="whitespace-nowrap px-3 py-2">{hoursText(r.hours)}</td>
                <td className="px-3 py-2"><span className="whitespace-pre-line">{r.lecturer}</span>
                  {r.names ? <div className="text-ink-muted">{r.names}</div> : r.names === '' && !personal && <div className="text-status-pending">名冊上沒有人擔任</div>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4} className="px-3 py-2 text-center font-medium">共 {cur.rows.length} 堂，合計 {totalHours(cur.rows)} 小時</td></tr></tfoot>
        </table>
      </div>
    </div>
  )
}
