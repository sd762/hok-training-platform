import { useState } from 'react'
import { Lock, X } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import {
  EMAIL_SOURCE, addAlias, aliasUsage, autoMatches, createInst, nameOwner, removeAlias, setManual, syncChildren, updateInst,
  type Inst, type InstData,
} from './institutionsApi'

const msg = (e: unknown) => String((e as Error).message ?? e)

function Err({ text }: { text: string }) {
  return text ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{text}</p> : null
}

/** 新增或修改機構基本資料 */
export function EditDialog({ data, inst, onClose, onSaved }: {
  data: InstData; inst: Inst | null; onClose: () => void; onSaved: () => void
}) {
  const [f, setF] = useState({
    code: inst?.code ?? '', short_name: inst?.short_name ?? '', full_name: inst?.full_name ?? '',
    category: inst?.category ?? data.cats[0]?.code ?? '', parent: inst?.parent_id ? String(inst.parent_id) : '',
    sort_order: String(inst?.sort_order ?? Math.max(0, ...data.insts.filter((i) => !i.is_test).map((i) => i.sort_order)) + 1),
    is_active: inst?.is_active ?? true,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const parent = data.insts.find((i) => String(i.id) === f.parent)
  const staffCount = inst ? data.staff.filter((s) => s.institution_id === inst.id).length : 0
  const turningOff = !!inst?.is_active && !f.is_active

  const save = async () => {
    const code = f.code.trim(), short = f.short_name.trim(), full = f.full_name.trim(), sort = Number(f.sort_order)
    if (!code || !short) return setErr('代碼和簡稱必填')
    if (!f.sort_order.trim() || !Number.isInteger(sort)) return setErr('排序請填整數')
    for (const n of [code, short, full]) {
      const o = nameOwner(data, n, inst?.id)
      if (o) return setErr(`「${n}」已經是「${o.short_name}（${o.code}）」的名稱或別名，請換一個`)
    }
    if (turningOff && staffCount) return setErr(`還有 ${staffCount} 位在職人員屬於這個機構，請先到「人員與帳號」調整後再停用`)
    if (f.is_active && parent && !parent.is_active) return setErr(`所屬的「${parent.short_name}」已停用，請先啟用它`)
    setBusy(true); setErr('')
    try {
      const v = { short_name: short, full_name: full || null, category: parent?.category ?? f.category, sort_order: sort, is_active: f.is_active }
      if (inst) {
        await updateInst(inst.id, v)
        const child: { category?: string; is_active?: false } = {}
        if (v.category !== inst.category) child.category = v.category
        if (turningOff) child.is_active = false
        if (Object.keys(child).length && data.insts.some((i) => i.parent_id === inst.id)) await syncChildren(inst.id, child)
      } else {
        await createInst({ ...v, code, parent_id: parent?.id ?? null, for_staff: !parent })
      }
      onSaved()
    } catch (e) { setErr(msg(e)); setBusy(false) }
  }

  return (
    <Modal title={inst ? `修改「${inst.short_name}」` : '新增機構'} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <label>代碼<Input className="mt-1" value={f.code} disabled={!!inst} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="例：9C" /></label>
          <label>簡稱<Input className="mt-1" value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} /></label>
          {!inst && <p className="col-span-2 -mt-1 text-xs text-ink-muted">代碼建立後不能修改。</p>}
          <label className="col-span-2">正式名稱（表單抬頭用）<Input className="mt-1" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
          {(!inst || inst.parent_id) && (
            <label className="col-span-2">層級
              <Select className="mt-1" value={f.parent} disabled={!!inst} onChange={(e) => setF({ ...f, parent: e.target.value })}>
                <option value="">機構</option>
                {data.insts.filter((i) => !i.parent_id && !i.is_test && (i.is_active || i.id === inst?.parent_id)).map((i) => (
                  <option key={i.id} value={i.id}>「{i.short_name}」的樓層單位（只給消防抽考用）</option>
                ))}
              </Select>
            </label>
          )}
          <label>類別
            <Select className="mt-1" value={parent?.category ?? f.category} disabled={!!parent} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {data.cats.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </Select>
          </label>
          <label>排序<Input className="mt-1" inputMode="numeric" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} /></label>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />啟用</label>
        {turningOff && (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
            停用後，名冊和技術考的機構選單不再出現「{inst!.short_name}」，既有資料會保留。這個機構的管理帳號仍可登入，需要時請到「人員與帳號」停用。
          </p>
        )}
        <Err text={err} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>取消</Button>
          <Button size="sm" loading={busy} onClick={save}>儲存</Button>
        </div>
      </div>
    </Modal>
  )
}

/** 別名：舊系統或 Excel 裡的寫法 → 這個機構 */
export function AliasDialog({ data, inst, onClose, onChanged }: {
  data: InstData; inst: Inst; onClose: () => void; onChanged: () => Promise<void>
}) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState('')
  const list = data.aliases.filter((a) => a.institution_id === inst.id && a.source !== EMAIL_SOURCE)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr('')
    try { await fn(); await onChanged() } catch (e) { setErr(msg(e)) }
    setBusy(false)
  }
  const add = () => {
    const n = text.trim()
    if (!n) return
    const o = nameOwner(data, n, inst.id)
    if (o) return setErr(`「${n}」已經對應到「${o.short_name}（${o.code}）」`)
    if (list.some((a) => a.alias === n)) return setErr('這個別名已經有了')
    run(async () => { await addAlias(n, inst.id); setText('') })
  }
  const remove = (alias: string) => run(async () => {
    setPending('')
    const n = await aliasUsage(alias)
    if (n) throw new Error(`技術考還有 ${n} 筆資料使用「${alias}」，刪除後會找不到機構，所以不能刪`)
    await removeAlias(alias)
  })

  return (
    <Modal title={`「${inst.short_name}」的別名`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-ink-muted">匯入名冊或讀取舊資料時，寫成下列名稱都會認得是這個機構。</p>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {!list.length && <li className="p-3 text-ink-muted">還沒有別名</li>}
          {list.map((a) => (
            <li key={a.alias} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 break-words">{a.alias}</span>
              {a.alias === inst.tech_unit_name
                ? <span className="flex shrink-0 items-center gap-1 text-xs text-ink-muted"><Lock className="size-3.5" aria-hidden />技術考使用中</span>
                : pending === a.alias
                  ? <Button size="sm" variant="danger" disabled={busy} onClick={() => remove(a.alias)}>確定刪除</Button>
                  : <button aria-label={`刪除別名 ${a.alias}`} disabled={busy} onClick={() => { setErr(''); setPending(a.alias) }} className="rounded p-1 text-ink-muted hover:text-red-600"><X className="size-4" /></button>}
            </li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Input aria-label="新別名" value={text} onChange={(e) => setText(e.target.value)} placeholder="輸入新別名" />
          <Button size="sm" type="submit" loading={busy} className="shrink-0">新增</Button>
        </form>
        <Err text={err} />
      </div>
    </Modal>
  )
}

/** 機構條件：名冊自動判斷，另可手動勾選補充 */
export function ConditionDialog({ data, inst, onClose, onChanged }: {
  data: InstData; inst: Inst; onClose: () => void; onChanged: () => Promise<void>
}) {
  const { me } = useAuth()
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const toggle = async (code: string, on: boolean) => {
    setBusy(true); setErr('')
    try { await setManual(inst.id, code, on, me!.accountId); await onChanged() } catch (e) { setErr(msg(e)) }
    setBusy(false)
  }
  return (
    <Modal title={`「${inst.short_name}」的機構條件`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        {data.conds.map((c) => {
          const auto = autoMatches(data, inst.id, c)
          const manual = data.manual.some((m) => m.institution_id === inst.id && m.condition_code === c.code)
          return (
            <div key={c.code} className="space-y-2 rounded-lg border border-line p-4">
              <p className="font-medium">{c.name}：{auto.length || manual ? '符合' : '不符合'}</p>
              {c.description && <p className="text-xs text-ink-muted">{c.description}</p>}
              {c.designation_code && (
                <p>名冊自動判斷：{auto.length ? `符合（${auto.map((s) => s.display_name).join('、')}）` : '名冊裡沒有符合的在職人員'}</p>
              )}
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={manual} disabled={busy} onChange={(e) => toggle(c.code, e.target.checked)} />
                手動勾選為符合{c.designation_code && '（名冊還沒建好時使用）'}
              </label>
              {manual && c.designation_code && !auto.length && (
                <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">目前只靠手動勾選成立，和名冊不一致。名冊補上任務身分後，請取消勾選。</p>
              )}
            </div>
          )
        })}
        <Err text={err} />
      </div>
    </Modal>
  )
}
