import { useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, Loader2, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { supabase } from '@/lib/supabase'
import { hasRole, isManager } from '@/lib/roles'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'

interface Row {
  id: number
  institution_id: number | null
  institution_code: string | null
  institution_name: string | null
  audit_date: string | null
  date_text: string | null
  audit_name: string | null
  technique: string | null
  target_name: string | null
  job_title: string | null
  auditor_name: string | null
  is_dual: boolean | null
  score: number | null
  score2: number | null
  checklist: unknown
  notes: string | null
}

interface Inst { id: number; code: string; short_name: string; is_test: boolean }

const PAGE = 50
const COLS = 'id,institution_id,institution_code,institution_name,audit_date,date_text,audit_name,technique,target_name,job_title,auditor_name,is_dual,score,score2,checklist,notes'

export default function TechAuditPage() {
  const { me } = useAuth()
  const [insts, setInsts] = useState<Inst[]>([])
  const [inst, setInst] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [kw, setKw] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<Row | null>(null)

  // 可選的機構：全院角色看全部；其他只看自己被指定的機構
  const scoped = useMemo(() => {
    if (!me) return null
    if (hasRole(me, 'sys_admin', 'program_manager', 'executive')) return null
    return new Set(me.roles.map((g) => g.institutionId).filter((x): x is number => x != null))
  }, [me])

  useEffect(() => {
    supabase.from('institutions').select('id,code,short_name,is_test')
      .is('parent_id', null).eq('is_active', true).order('sort_order')
      .then(({ data }) => {
        const list = (data ?? []) as Inst[]
        setInsts(scoped ? list.filter((i) => scoped.has(i.id)) : list)
        if (scoped && scoped.size === 1) setInst(String([...scoped][0]))
      })
  }, [scoped])

  useEffect(() => { setPage(0) }, [inst, from, to, kw])

  useEffect(() => {
    if (!me || !isManager(me)) return
    let cancel = false
    setLoading(true)
    setError('')
    const t = setTimeout(async () => {
      let q = supabase.from('tech_audit_records').select(COLS, { count: 'exact' })
      if (inst) q = q.eq('institution_id', Number(inst))
      else q = q.eq('is_test', false)
      if (from) q = q.gte('audit_date', from)
      if (to) q = q.lte('audit_date', to)
      const k = kw.trim().replace(/[,()*%\\]/g, '')
      if (k) q = q.or(`target_name.ilike.*${k}*,auditor_name.ilike.*${k}*,technique.ilike.*${k}*,audit_name.ilike.*${k}*`)
      const { data, count, error } = await q
        .order('audit_date', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .range(page * PAGE, page * PAGE + PAGE - 1)
      if (cancel) return
      if (error) setError(error.message)
      setRows((data ?? []) as Row[])
      setTotal(count ?? null)
      setLoading(false)
    }, 250)
    return () => { cancel = true; clearTimeout(t) }
  }, [me, inst, from, to, kw, page])

  if (!me) return null

  if (!isManager(me)) {
    return (
      <Shell>
        <p className="text-sm text-ink-muted">
          個人帳號查看「自己被評核的紀錄」，需要先把技術考的受評人員對上新平台名冊（工單 03、07）。完成後這裡會列出您的紀錄。
        </p>
      </Shell>
    )
  }

  const pages = total != null ? Math.max(1, Math.ceil(total / PAGE)) : 1

  return (
    <Shell>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">
          <span className="mb-1 block text-ink-muted">機構</span>
          <Select value={inst} onChange={(e) => setInst(e.target.value)}>
            {(!scoped || scoped.size !== 1) && <option value="">全部機構（不含測試）</option>}
            {insts.map((i) => <option key={i.id} value={i.id}>{i.code}　{i.short_name}</option>)}
          </Select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-muted">日期起</span>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-muted">日期迄</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-ink-muted">關鍵字（受評者、評核者、技術）</span>
          <Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="例：王小明、鼻胃管" />
        </label>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-ink-muted">
        <span>{loading ? '查詢中…' : total != null ? `共 ${total.toLocaleString()} 筆` : ''}</span>
        <span className="text-xs">新增與修改目前仍在原技術考網站進行（工單 07）</span>
      </div>

      {error && <p className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-700">讀取失敗：{error}</p>}

      <div className="mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-surface-muted text-left text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-medium">日期</th>
              <th className="px-3 py-2 font-medium">機構</th>
              <th className="px-3 py-2 font-medium">技術</th>
              <th className="px-3 py-2 font-medium">受評者</th>
              <th className="px-3 py-2 font-medium">職稱</th>
              <th className="px-3 py-2 font-medium">評核者</th>
              <th className="px-3 py-2 text-right font-medium">分數</th>
            </tr>
          </thead>
          <tbody>
            {loading && !rows.length ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-ink-muted">
                <Loader2 className="mr-2 inline size-4 animate-spin" />載入中…
              </td></tr>
            ) : !rows.length ? (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-ink-muted">沒有符合條件的紀錄</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} onClick={() => setDetail(r)}
                className="cursor-pointer border-t border-line hover:bg-brand-50/50">
                <td className="whitespace-nowrap px-3 py-2">{r.audit_date ?? <span className="text-ink-muted">{r.date_text || '—'}</span>}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.institution_name ?? '—'}</td>
                <td className="px-3 py-2">{r.technique || r.audit_name || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.target_name || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.job_title || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.auditor_name || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {r.score ?? '—'}{r.is_dual && r.score2 != null ? ` / ${r.score2}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}
            className="rounded-lg border border-line px-3 py-1 disabled:opacity-40">上一頁</button>
          <span className="text-ink-muted">{page + 1} / {pages}</span>
          <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}
            className="rounded-lg border border-line px-3 py-1 disabled:opacity-40">下一頁</button>
        </div>
      )}

      {detail && <Detail row={detail} onClose={() => setDetail(null)} />}
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <ClipboardCheck className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">技術考稽核</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      {children}
    </div>
  )
}

interface CheckItem { label: string; value: string }

/** 舊系統 checklist 格式不一，盡量整理成「項目／結果」 */
function toItems(c: unknown): CheckItem[] {
  if (!c) return []
  const fmt = (v: unknown): string => {
    if (v === true) return '✔'
    if (v === false) return '✘'
    if (v == null) return ''
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>
      const val = o.checked ?? o.passed ?? o.result ?? o.value ?? o.score
      return val !== undefined ? fmt(val) : JSON.stringify(v)
    }
    return String(v)
  }
  if (Array.isArray(c)) {
    return c.map((x, i) => {
      if (x && typeof x === 'object') {
        const o = x as Record<string, unknown>
        const label = String(o.item ?? o.label ?? o.name ?? o.title ?? o.text ?? `第 ${i + 1} 項`)
        return { label, value: fmt(x) }
      }
      return { label: `第 ${i + 1} 項`, value: fmt(x) }
    })
  }
  if (typeof c === 'object') return Object.entries(c as Record<string, unknown>).map(([k, v]) => ({ label: k, value: fmt(v) }))
  return [{ label: '內容', value: String(c) }]
}

function Detail({ row, onClose }: { row: Row; onClose: () => void }) {
  const items = toItems(row.checklist)
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="my-8 w-full max-w-2xl rounded-xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div>
            <h2 className="text-lg font-semibold">{row.technique || row.audit_name || '稽核紀錄'}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {row.audit_date ?? row.date_text ?? '日期不明'}　{row.institution_name}
            </p>
          </div>
          <button onClick={onClose} className="ml-auto rounded p-1 hover:bg-surface-muted" aria-label="關閉"><X className="size-5" /></button>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-muted">受評者</dt><dd>{row.target_name || '—'}（{row.job_title || '—'}）</dd>
          <dt className="text-ink-muted">評核者</dt><dd>{row.auditor_name || '—'}</dd>
          <dt className="text-ink-muted">分數</dt><dd>{row.score ?? '—'}{row.is_dual && row.score2 != null ? ` / 複評 ${row.score2}` : ''}</dd>
        </dl>
        {items.length > 0 && (
          <div className="mt-5 max-h-[50vh] overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} className="border-t border-line first:border-t-0">
                    <td className="px-3 py-2">{it.label}</td>
                    <td className="w-28 px-3 py-2 text-right">{it.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {row.notes && <p className="mt-4 whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm">{row.notes}</p>}
      </div>
    </div>
  )
}
