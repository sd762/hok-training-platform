// 課程母本：一年一份，各類別、各機構只記與母本不同處
import { useCallback, useEffect, useState } from 'react'
import { Download, Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { hoursText, lecturerText, loadItems, loadRefs, setPurpose, type Item, type Override, type Plan, type Refs } from './api'
import { exportMaster } from './exportExcel'
import ItemDialog from './ItemDialog'

export default function MasterTab({ plan, onPlanChanged }: { plan: Plan; onPlanChanged: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [refs, setRefs] = useState<Refs | null>(null)
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [purpose, setPurposeText] = useState(plan.purpose)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async () => { setItems(await loadItems(plan.id)) }, [plan.id])
  useEffect(() => {
    Promise.all([reload(), loadRefs().then(setRefs)]).catch((e) => setError((e as Error).message))
  }, [reload])

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  if (!items || !refs) return error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
    : <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>

  const overrideText = (o: Override) => {
    const who = o.category ? refs.cats.find((c) => c.code === o.category)?.name : refs.insts.find((i) => i.id === o.institution_id)?.short_name ?? '（已停用的機構）'
    const parts = [
      o.is_included === true && '加開', o.is_included === false && '不上', o.title && `課題「${o.title}」`, o.month && `${o.month}月`,
      o.hours != null && hoursText(o.hours), o.lecturer && `講師 ${lecturerText(o.lecturer, refs)}`,
    ].filter(Boolean)
    return `${who}：${parts.join('、')}`
  }

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-ink-muted">修改母本不會直接影響各機構，要到「預覽與套用」套用後才生效。</p>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={busy || !items.length} onClick={() => run(() => exportMaster(items, refs, plan.roc_year, (i) => lecturerText(i.lecturer, refs)))}><Download className="size-4" aria-hidden />匯出總表</Button>
          <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />新增課程</Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-muted text-left">
              <th className="px-3 py-2">月份</th><th className="px-3 py-2">課題</th><th className="px-3 py-2">時數</th><th className="px-3 py-2">講師</th>
              {refs.cats.map((c) => <th key={c.code} className="px-2 py-2 text-center">{c.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b border-line align-top">
                <td className="whitespace-nowrap px-3 py-2">{i.month}月</td>
                <td className="px-3 py-2">
                  <button className="whitespace-pre-line text-left text-brand-600 hover:underline" onClick={() => setEditing(i)}>{i.title}</button>
                  {i.course_overrides.map((o, k) => <div key={k} className="mt-0.5 text-xs text-ink-muted">{overrideText(o)}</div>)}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{hoursText(i.hours)}</td>
                <td className="px-3 py-2">{lecturerText(i.lecturer, refs)}</td>
                {refs.cats.map((c) => <td key={c.code} className="px-2 py-2 text-center">{i.categories.includes(c.code) ? 'V' : ''}</td>)}
              </tr>
            ))}
            {!items.length && <tr><td colSpan={4 + refs.cats.length} className="px-3 py-8 text-center text-ink-muted">還沒有課程，請按「新增課程」。</td></tr>}
          </tbody>
          {items.length > 0 && (
            <tfoot><tr><td colSpan={4} className="px-3 py-2 text-right font-medium">課程數</td>
              {refs.cats.map((c) => <td key={c.code} className="px-2 py-2 text-center font-medium">{items.filter((i) => i.categories.includes(c.code)).length}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
      <section>
        <label className="block font-medium" htmlFor="purpose">目的、辦法說明</label>
        <p className="mb-2 text-sm text-ink-muted">印在每家機構計畫表的抬頭下方。</p>
        <textarea id="purpose" rows={9} value={purpose} onChange={(e) => setPurposeText(e.target.value)}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200" />
        <Button size="sm" className="mt-2" loading={busy} disabled={purpose === plan.purpose} onClick={() => run(async () => { await setPurpose(plan.id, purpose); onPlanChanged() })}>儲存說明</Button>
      </section>
      {editing && <ItemDialog planId={plan.id} item={editing === 'new' ? null : editing} refs={refs} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); run(reload) }} />}
    </div>
  )
}
