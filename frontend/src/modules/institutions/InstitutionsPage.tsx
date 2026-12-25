// 機構管理：機構清單、別名、機構條件。系統管理者、生福課主管可維護。
import { useCallback, useEffect, useState } from 'react'
import { Building2, Loader2, Pencil, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/Button'
import { canManageSettings } from '@/lib/roles'
import { AliasDialog, ConditionDialog, EditDialog } from './InstDialogs'
import { EMAIL_SOURCE, autoMatches, loadInstData, type Inst, type InstData } from './institutionsApi'

type Dialog = { kind: 'new' } | { kind: 'edit' | 'alias' | 'cond'; id: number }

export default function InstitutionsPage() {
  const { me } = useAuth()
  const allowed = !!me && canManageSettings(me)
  const [data, setData] = useState<InstData | null>(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [showOff, setShowOff] = useState(false)

  const reload = useCallback(async () => {
    try { setData(await loadInstData()); setError('') } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { if (allowed) reload() }, [allowed, reload])

  if (!allowed) return <p className="rounded-xl border border-line bg-surface p-8 text-center text-ink-muted">只有系統管理者和生福課主管可以使用機構管理。</p>

  const current = dialog && dialog.kind !== 'new' ? data?.insts.find((i) => i.id === dialog.id) : undefined
  const close = () => setDialog(null)
  const offCount = data?.insts.filter((i) => !i.is_active).length ?? 0

  return (
    <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <Building2 className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">機構管理</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">讀取失敗：{error}</p>}
      {!data ? (!error && (
        <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>
      )) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-4">
            <Button size="sm" onClick={() => setDialog({ kind: 'new' })}><Plus className="size-4" aria-hidden />新增機構</Button>
            {offCount > 0 && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />顯示已停用（{offCount}）</label>
            )}
          </div>
          <div className="space-y-6">
            {data.cats.map((cat) => {
              const list = data.insts.filter((i) => !i.parent_id && i.category === cat.code && (showOff || i.is_active))
              if (!list.length) return null
              return (
                <section key={cat.code}>
                  <h2 className="mb-2 text-sm font-medium">{cat.name}<span className="ml-2 font-normal text-ink-muted">機構管理者職稱：{cat.manager_title}</span></h2>
                  <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full min-w-[820px] text-sm">
                      <thead className="bg-surface-muted text-left text-ink-muted">
                        <tr>
                          <th className="w-20 px-3 py-2 font-medium">代碼</th>
                          <th className="px-3 py-2 font-medium">名稱</th>
                          <th className="w-20 px-3 py-2 font-medium">在職</th>
                          <th className="w-32 px-3 py-2 font-medium">技術考名稱</th>
                          <th className="w-52 px-3 py-2 font-medium">機構條件</th>
                          <th className="w-28 px-3 py-2 font-medium">別名</th>
                        </tr>
                      </thead>
                      <tbody>{list.map((i) => <Row key={i.id} data={data} inst={i} showOff={showOff} open={setDialog} />)}</tbody>
                    </table>
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}
      {data && dialog?.kind === 'new' && <EditDialog data={data} inst={null} onClose={close} onSaved={() => { close(); reload() }} />}
      {data && current && dialog?.kind === 'edit' && <EditDialog data={data} inst={current} onClose={close} onSaved={() => { close(); reload() }} />}
      {data && current && dialog?.kind === 'alias' && <AliasDialog data={data} inst={current} onClose={close} onChanged={reload} />}
      {data && current && dialog?.kind === 'cond' && <ConditionDialog data={data} inst={current} onClose={close} onChanged={reload} />}
    </div>
  )
}

function Row({ data, inst: i, showOff, open }: { data: InstData; inst: Inst; showOff: boolean; open: (d: Dialog) => void }) {
  const kids = data.insts.filter((c) => c.parent_id === i.id && (showOff || c.is_active))
  const aliases = data.aliases.filter((a) => a.institution_id === i.id && a.source !== EMAIL_SOURCE)
  const met = data.conds.flatMap((c) => {
    const auto = autoMatches(data, i.id, c).length > 0
    const manual = data.manual.some((m) => m.institution_id === i.id && m.condition_code === c.code)
    return auto || manual ? [{ name: c.name, auto }] : []
  })
  const link = 'text-left text-brand-600 hover:underline'
  return (
    <tr className="border-t border-line align-top">
      <td className="px-3 py-2 font-medium">{i.code}</td>
      <td className="px-3 py-2">
        <span className={i.is_active ? '' : 'text-ink-muted'}>{i.short_name}</span>
        <button aria-label={`修改 ${i.short_name}`} onClick={() => open({ kind: 'edit', id: i.id })} className="ml-2 align-middle text-ink-muted hover:text-brand-600"><Pencil className="size-4" /></button>
        {i.is_test && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">測試</span>}
        {!i.is_active && <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs">已停用</span>}
        {i.full_name && <div className="text-xs text-ink-muted">{i.full_name}</div>}
        {kids.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-muted">樓層單位（消防用）：
            {kids.map((c) => <button key={c.id} className={link} onClick={() => open({ kind: 'edit', id: c.id })}>{c.short_name}{!c.is_active && '（已停用）'}</button>)}
          </div>
        )}
      </td>
      <td className="px-3 py-2">{data.staff.filter((s) => s.institution_id === i.id).length} 人</td>
      <td className="px-3 py-2">{i.tech_unit_name ?? '—'}</td>
      <td className="px-3 py-2">
        {met.map((c) => (
          <div key={c.name}>{c.name}<span className={`ml-1.5 rounded px-1.5 py-0.5 text-xs ${c.auto ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{c.auto ? '名冊自動' : '手動勾選'}</span></div>
        ))}
        <button className={link} onClick={() => open({ kind: 'cond', id: i.id })}>{met.length ? '查看' : '設定'}</button>
      </td>
      <td className="px-3 py-2"><button className={link} onClick={() => open({ kind: 'alias', id: i.id })}>{aliases.length} 個別名</button></td>
    </tr>
  )
}
