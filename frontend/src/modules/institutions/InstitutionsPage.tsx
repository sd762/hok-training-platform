import { useEffect, useState } from 'react'
import { Building2, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

interface Inst {
  id: number; code: string; short_name: string; full_name: string | null
  category: string; parent_id: number | null; is_test: boolean; is_active: boolean
  sort_order: number; tech_unit_name: string | null
}
interface Cat { code: string; name: string; manager_title: string; sort_order: number }

export default function InstitutionsPage() {
  const [insts, setInsts] = useState<Inst[]>([])
  const [cats, setCats] = useState<Cat[]>([])
  const [aliases, setAliases] = useState<Record<number, string[]>>({})
  const [conds, setConds] = useState<Record<number, string[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      supabase.from('institutions').select('*').order('sort_order'),
      supabase.from('institution_categories').select('*').order('sort_order'),
      supabase.from('institution_aliases').select('alias,institution_id,source'),
      supabase.from('institution_conditions').select('institution_id,condition_defs(name)'),
    ]).then(([i, c, a, d]) => {
      const err = i.error || c.error
      if (err) setError(err.message)
      setInsts((i.data ?? []) as Inst[])
      setCats((c.data ?? []) as Cat[])
      const am: Record<number, string[]> = {}
      for (const r of (a.data ?? []) as { alias: string; institution_id: number; source: string }[]) {
        if (r.source === 'tech_audit_email') continue // 帳號信箱不列在別名
        ;(am[r.institution_id] ??= []).push(r.alias)
      }
      setAliases(am)
      const cm: Record<number, string[]> = {}
      for (const r of (d.data ?? []) as unknown as { institution_id: number; condition_defs: { name: string } | null }[]) {
        if (r.condition_defs) (cm[r.institution_id] ??= []).push(r.condition_defs.name)
      }
      setConds(cm)
      setLoading(false)
    })
  }, [])

  const top = insts.filter((i) => i.parent_id == null)
  const children = (id: number) => insts.filter((i) => i.parent_id === id)

  return (
    <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <Building2 className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">機構管理</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      <p className="mb-4 text-sm text-ink-muted">目前為查看模式；新增、修改機構與設定機構條件會在工單 04 加上。</p>
      {error && <p className="mb-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-700">讀取失敗：{error}</p>}
      {loading ? (
        <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p>
      ) : (
        <div className="space-y-6">
          {[...cats, { code: '__none', name: '其他', manager_title: '', sort_order: 999 }].map((cat) => {
            const list = top.filter((i) => (cat.code === '__none' ? !cats.some((c) => c.code === i.category) : i.category === cat.code))
            if (!list.length) return null
            return (
              <section key={cat.code}>
                <h2 className="mb-2 text-sm font-medium">
                  {cat.name}
                  {cat.manager_title && <span className="ml-2 font-normal text-ink-muted">機構管理者職稱：{cat.manager_title}</span>}
                </h2>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead className="bg-surface-muted text-left text-ink-muted">
                      <tr>
                        <th className="w-20 px-3 py-2 font-medium">代碼</th>
                        <th className="px-3 py-2 font-medium">名稱</th>
                        <th className="px-3 py-2 font-medium">技術考名稱</th>
                        <th className="px-3 py-2 font-medium">機構條件</th>
                        <th className="px-3 py-2 font-medium">別名</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((i) => (
                        <tr key={i.id} className={'border-t border-line align-top ' + (i.is_active ? '' : 'opacity-50')}>
                          <td className="px-3 py-2 font-medium">{i.code}</td>
                          <td className="px-3 py-2">
                            {i.short_name}
                            {i.is_test && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">測試</span>}
                            {i.full_name && <div className="text-xs text-ink-muted">{i.full_name}</div>}
                            {children(i.id).length > 0 && (
                              <div className="mt-1 text-xs text-ink-muted">樓層單位（消防用）：{children(i.id).map((c) => c.short_name).join('、')}</div>
                            )}
                          </td>
                          <td className="px-3 py-2">{i.tech_unit_name ?? '—'}</td>
                          <td className="px-3 py-2">{conds[i.id]?.join('、') || <span className="text-ink-muted">—</span>}</td>
                          <td className="px-3 py-2 text-xs text-ink-muted">{aliases[i.id]?.join('、') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
