// 新增／修改一堂課，含類別與機構的差異設定
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { deleteItem, saveItem, type Item, type Leaf, type Lecturer, type Override, type Refs } from './api'

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)
const area = 'w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200'

/** 表單用的差異設定；key 讓刪除中間一列時不會錯位 */
interface Draft { key: number; target: string; included: '' | 'yes' | 'no'; title: string; month: string; hours: string; lecturer: Lecturer | null }
let nextKey = 1
const toDraft = (o: Override): Draft => ({
  key: nextKey++, target: o.category ? `c:${o.category}` : `i:${o.institution_id}`, included: o.is_included == null ? '' : o.is_included ? 'yes' : 'no',
  title: o.title ?? '', month: o.month ? String(o.month) : '', hours: o.hours == null ? '' : String(Number(o.hours)), lecturer: o.lecturer,
})

function leafOk(l: Leaf) { return l.type === 'manager' || (l.type === 'text' ? !!l.text.trim() : !!l.code) }
function lecturerOk(l: Lecturer) { return l.type === 'cond' ? !!l.cond && leafOk(l.then) && leafOk(l.else) : leafOk(l) }
function hoursOk(s: string) { const n = Number(s); return s.trim() !== '' && n > 0 && n <= 24 && Number.isInteger(n * 10) }

export default function ItemDialog({ planId, item, refs, onClose, onSaved }: { planId: number; item: Item | null; refs: Refs; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [month, setMonth] = useState(String(item?.month ?? 1))
  const [order, setOrder] = useState(String(item?.sort_order ?? 1))
  const [hours, setHours] = useState(item ? String(Number(item.hours)) : '1')
  const [lecturer, setLecturer] = useState<Lecturer>(item?.lecturer ?? { type: 'manager' })
  const [cats, setCats] = useState<string[]>(item?.categories ?? refs.cats.map((c) => c.code))
  const [drafts, setDrafts] = useState<Draft[]>(() => (item?.course_overrides ?? []).map(toDraft))
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const patch = (key: number, v: Partial<Draft>) => setDrafts((l) => l.map((d) => (d.key === key ? { ...d, ...v } : d)))

  const validate = (): string => {
    if (!title.trim()) return '請填課題'
    if (!hoursOk(hours)) return '時數請填 0.1～24，最多一位小數'
    if (!/^\d+$/.test(order)) return '同月順序請填整數'
    if (!lecturerOk(lecturer)) return '請把講師填完整'
    const seen = new Set<string>()
    for (const d of drafts) {
      if (!d.target) return '差異設定請選類別或機構'
      if (seen.has(d.target)) return '同一個類別或機構只能有一筆差異設定'
      seen.add(d.target)
      if (d.hours && !hoursOk(d.hours)) return '差異設定的時數請填 0.1～24，最多一位小數'
      if (d.lecturer && !lecturerOk(d.lecturer)) return '請把差異設定的講師填完整'
      if (!d.included && !d.title.trim() && !d.month && !d.hours && !d.lecturer) return '有一筆差異設定沒有填任何內容，請填寫或刪除'
    }
    if (!cats.length && !drafts.some((d) => d.included === 'yes')) return '請勾選適用類別，或在差異設定加開給個別機構'
    return ''
  }
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await fn(); onSaved() } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const bad = validate()
    if (bad) { setError(bad); return }
    run(() => saveItem(planId, { id: item?.id, title: title.trim(), month: Number(month), sort_order: Number(order), hours: Number(hours), lecturer, categories: cats },
      drafts.map((d) => {
        const inst = d.target.startsWith('i:')
        return {
          category: inst ? null : d.target.slice(2), institution_id: inst ? Number(d.target.slice(2)) : null,
          is_included: inst && d.included ? d.included === 'yes' : null,
          title: d.title.trim() || null, month: d.month ? Number(d.month) : null, hours: d.hours ? Number(d.hours) : null, lecturer: d.lecturer,
        }
      })))
  }

  return (
    <Modal title={item ? '修改課程' : '新增課程'} onClose={() => { if (!busy) onClose() }}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <label className="block">課題<textarea className={`mt-1 ${area}`} rows={2} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="grid grid-cols-3 gap-3">
          <label>月份<Select className="mt-1" value={month} onChange={(e) => setMonth(e.target.value)}>{MONTHS.map((m) => <option key={m} value={m}>{m}月</option>)}</Select></label>
          <label>時數<Input className="mt-1" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
          <label>同月順序<Input className="mt-1" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value)} /></label>
        </div>
        <LecturerField label="講師" value={lecturer} refs={refs} onChange={setLecturer} />
        <fieldset>
          <legend>適用類別</legend>
          <div className="mt-1 flex gap-5">
            {refs.cats.map((c) => (
              <label key={c.code} className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={cats.includes(c.code)}
                onChange={(e) => setCats((l) => (e.target.checked ? [...l, c.code] : l.filter((x) => x !== c.code)))} />{c.name}</label>
            ))}
          </div>
        </fieldset>
        <section className="space-y-3">
          <div className="flex items-center"><h3 className="font-medium">差異設定</h3>
            <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setDrafts((l) => [...l, { key: nextKey++, target: '', included: '', title: '', month: '', hours: '', lecturer: null }])}>新增差異</Button></div>
          <p className="text-ink-muted">只有部分類別或機構不同時才需要。留空的欄位照母本；機構的設定優先於類別。</p>
          {drafts.map((d) => (
            <div key={d.key} role="group" aria-label="差異設定" className="space-y-3 rounded-lg border border-line p-3">
              <div className="flex gap-2">
                <Select aria-label="類別或機構" value={d.target} onChange={(e) => patch(d.key, { target: e.target.value, ...(e.target.value.startsWith('i:') ? {} : { included: '' as const }) })}>
                  <option value="">選類別或機構</option>
                  <optgroup label="類別">{refs.cats.map((c) => <option key={c.code} value={`c:${c.code}`}>{c.name}</option>)}</optgroup>
                  <optgroup label="機構">{refs.insts.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.code}　{i.short_name}</option>)}</optgroup>
                </Select>
                <button type="button" aria-label="刪除這筆差異" className="rounded-lg p-2 text-ink-muted hover:bg-surface-muted" onClick={() => setDrafts((l) => l.filter((x) => x.key !== d.key))}><Trash2 className="size-4" aria-hidden /></button>
              </div>
              {d.target.startsWith('i:') && (
                <Select aria-label="是否上這堂課" value={d.included} onChange={(e) => patch(d.key, { included: e.target.value as Draft['included'] })}>
                  <option value="">是否上課：照類別</option><option value="yes">加開這堂課</option><option value="no">不上這堂課</option>
                </Select>
              )}
              {d.included !== 'no' && (
                <>
                  <Input aria-label="差異課題" placeholder="課題：照母本" value={d.title} onChange={(e) => patch(d.key, { title: e.target.value })} />
                  <div className="grid grid-cols-2 gap-3">
                    <Select aria-label="差異月份" value={d.month} onChange={(e) => patch(d.key, { month: e.target.value })}><option value="">月份：照母本</option>{MONTHS.map((m) => <option key={m} value={m}>{m}月</option>)}</Select>
                    <Input aria-label="差異時數" inputMode="decimal" placeholder="時數：照母本" value={d.hours} onChange={(e) => patch(d.key, { hours: e.target.value })} />
                  </div>
                  <LecturerField label="差異講師" value={d.lecturer} refs={refs} onChange={(v) => patch(d.key, { lecturer: v })} onClear={() => patch(d.key, { lecturer: null })} />
                </>
              )}
            </div>
          ))}
        </section>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
        <div className="flex items-center gap-2">
          {item && (confirming
            ? <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => run(() => deleteItem(item.id))}>確定從母本刪除</Button>
            : <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>刪除課程</Button>)}
          <Button type="button" variant="outline" className="ml-auto" disabled={busy} onClick={onClose}>取消</Button>
          <Button loading={busy}>儲存</Button>
        </div>
      </form>
    </Modal>
  )
}

function LecturerField({ label, value, refs, onChange, onClear }: { label: string; value: Lecturer | null; refs: Refs; onChange: (v: Lecturer) => void; onClear?: () => void }) {
  const kind = value?.type ?? ''
  const firstDesignation: Leaf = { type: 'designation', code: refs.designations[0]?.code ?? '' }
  const pick = (t: string) => {
    if (t === '') onClear?.()
    else if (t === 'cond') onChange({ type: 'cond', cond: refs.conds[0]?.code ?? '', then: firstDesignation, else: firstDesignation })
    else onChange(newLeaf(t, refs))
  }
  return (
    <div className="space-y-2">
      <label className="block">{label}
        <Select className="mt-1" value={kind} onChange={(e) => pick(e.target.value)}>
          {onClear && <option value="">照母本</option>}
          <option value="manager">機構主管（機構主任／業務負責人）</option>
          <option value="designation">任務身分（可帶出姓名）</option>
          <option value="text">固定文字</option>
          <option value="cond">依機構條件決定</option>
        </Select>
      </label>
      {value && value.type !== 'cond' && <LeafDetail label={label} value={value} refs={refs} onChange={onChange} />}
      {value?.type === 'cond' && (
        <div className="space-y-2 rounded-lg bg-surface-muted p-3">
          <Select aria-label={`${label}條件`} value={value.cond} onChange={(e) => onChange({ ...value, cond: e.target.value })}>{refs.conds.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select>
          <LeafField label="符合時用" value={value.then} refs={refs} onChange={(v) => onChange({ ...value, then: v })} />
          <LeafField label="不符合時用" value={value.else} refs={refs} onChange={(v) => onChange({ ...value, else: v })} />
        </div>
      )}
    </div>
  )
}

function newLeaf(t: string, refs: Refs): Leaf {
  return t === 'text' ? { type: 'text', text: '' } : t === 'designation' ? { type: 'designation', code: refs.designations[0]?.code ?? '' } : { type: 'manager' }
}

function LeafField({ label, value, refs, onChange }: { label: string; value: Leaf; refs: Refs; onChange: (v: Leaf) => void }) {
  return (
    <div className="space-y-2">
      <label className="block">{label}
        <Select className="mt-1" value={value.type} onChange={(e) => onChange(newLeaf(e.target.value, refs))}>
          <option value="manager">機構主管</option><option value="designation">任務身分</option><option value="text">固定文字</option>
        </Select>
      </label>
      <LeafDetail label={label} value={value} refs={refs} onChange={onChange} />
    </div>
  )
}

function LeafDetail({ label, value, refs, onChange }: { label: string; value: Leaf; refs: Refs; onChange: (v: Leaf) => void }) {
  if (value.type === 'text') return <Input aria-label={`${label}文字`} placeholder="例：清福醫院藥師" value={value.text} onChange={(e) => onChange({ type: 'text', text: e.target.value })} />
  if (value.type === 'designation') {
    return <Select aria-label={`${label}身分`} value={value.code} onChange={(e) => onChange({ type: 'designation', code: e.target.value })}>{refs.designations.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</Select>
  }
  return null
}
