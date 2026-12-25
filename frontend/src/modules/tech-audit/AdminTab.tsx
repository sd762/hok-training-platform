// 系統後台：自舊技術考系統搬入。帳號管理改由新平台「人員與帳號」統一處理。
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabasePublic } from '@/lib/supabase'
import { DEFAULT_TEMPLATES, MAIN_CATEGORIES, SUB_CATEGORIES, type Template, type TplItem } from './templates'
import { deleteRecords, readSettings, withChecklists, type TechRecord } from './data'
import { ConfirmDialog } from './shared'

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const card = 'rounded-2xl border border-line p-6'
const h3 = 'mb-2 flex items-center gap-2 font-semibold'
const note = 'mb-3 text-xs leading-relaxed text-ink-muted'

export default function AdminTab({ records, templates, onChanged }: {
  records: TechRecord[]; templates: Template[]; onChanged: () => void
}) {
  const [dialog, setDialog] = useState<{ title?: string; text: string; onOk?: () => void } | null>(null)
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <h3 className={h3}>👤 帳號與人員名單</h3>
          <p className={note}>新平台的帳號、角色與人員名冊統一在「人員與帳號」管理（各系統共用同一份名冊），這裡不再各自建立帳號。</p>
          <Link to="/m/staff" className="inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm text-white">前往人員與帳號</Link>
        </div>
        <TemplateUpload templates={templates} onChanged={onChanged} setDialog={setDialog} />
        <Backup records={records} setDialog={setDialog} />
        <Dedupe records={records} onChanged={onChanged} setDialog={setDialog} />
      </div>
      <TplSettings onChanged={onChanged} />
      <DeletionLogs />
      {dialog && <ConfirmDialog title={dialog.title} text={dialog.text}
        onOk={dialog.onOk ?? (() => setDialog(null))} onCancel={dialog.onOk ? () => setDialog(null) : undefined} />}
    </div>
  )
}

type SetDialog = (d: { title?: string; text: string; onOk?: () => void } | null) => void

function loadScript(global: string, src: string) {
  const w = window as unknown as Record<string, unknown>
  if (w[global]) return Promise.resolve()
  return new Promise<void>((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => fail(new Error('無法載入 ' + src)); document.head.appendChild(s)
  })
}

/** 匯入新表單題庫（Word／Excel：第一欄項目、第二欄配分），規則同舊網站；存入雲端題庫，各機構共用 */
function TemplateUpload({ templates, onChanged, setDialog }: { templates: Template[]; onChanged: () => void; setDialog: SetDialog }) {
  const [main, setMain] = useState(MAIN_CATEGORIES[0])
  const [sub, setSub] = useState(SUB_CATEGORIES[0])
  const custom = templates.filter((t) => !DEFAULT_TEMPLATES.some((d) => d.id === t.id))

  const upload = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase()
    const name = file.name.replace(/\.[^/.]+$/, '')
    const buf = await file.arrayBuffer()
    const items: TplItem[] = []
    const push = (n: string, scoreCell: unknown) => {
      const m = String(scoreCell ?? '').match(/\d+/)
      if (n && m) items.push({ id: Math.random().toString(36).slice(2, 11), name: n, maxScore: Number(m[0]), score: Number(m[0]), note: '', mode: 'full' })
    }
    try {
      if (ext === 'docx') {
        await loadScript('mammoth', 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.4.21/mammoth.browser.min.js')
        const r = await (window as any).mammoth.convertToHtml({ arrayBuffer: buf })
        new DOMParser().parseFromString(r.value, 'text/html').querySelectorAll('tr').forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('td, th')).map((c) => (c.textContent || '').trim())
          push(cells[0], cells[1])
        })
      } else if (ext === 'xlsx' || ext === 'xls') {
        await loadScript('XLSX', 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js')
        const X = (window as any).XLSX
        const wb = X.read(new Uint8Array(buf), { type: 'array' })
        const rows: unknown[][] = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 })
        rows.forEach((row) => push(String(row[0] || ''), row[1]))
      }
    } catch { return setDialog({ text: '解析發生錯誤。' }) }
    if (!items.length) return setDialog({ text: '⚠️ 未能辨識評分細項，請確認格式。' })
    const { error } = await supabasePublic.from('audit_templates').insert({
      id: 'tpl_' + Date.now(), name, main_category: main, sub_category: sub, target_staff: '-', responsible: '-',
      frequency: '-', schedule: [], threshold: 90, is_dual: false, items, is_custom: true,
    })
    if (error) return setDialog({ title: '❌ 儲存失敗', text: error.message })
    onChanged()
    setDialog({ text: `✅ 成功匯入「${name}」，共 ${items.length} 個評分細項！各機構重新整理後即可在現場考評選用。` })
  }

  const remove = (t: Template) => setDialog({
    title: '⚠️ 確認操作', text: `確定要刪除自訂表單「${t.name}」？（已建立的紀錄不受影響）`,
    onOk: async () => {
      const { error } = await supabasePublic.from('audit_templates').delete().eq('id', t.id)
      if (error) return setDialog({ title: '❌ 刪除失敗', text: error.message })
      onChanged(); setDialog(null)
    },
  })

  return (
    <div className={card}>
      <h3 className={h3}>📄 匯入新表單題庫</h3>
      <p className={note}>上傳 Word（表格）或 Excel：第一欄為評分項目、第二欄為配分。表單名稱取檔名。</p>
      <div className="mb-3 flex gap-2">
        <select value={main} onChange={(e) => setMain(e.target.value)} className="flex-1 rounded-lg border border-line p-2 text-sm">{MAIN_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={sub} onChange={(e) => setSub(e.target.value)} className="flex-1 rounded-lg border border-line p-2 text-sm">{SUB_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 py-3 text-center text-sm font-medium text-blue-700">
        選擇 .docx / .xlsx 檔案
        <input type="file" accept=".docx,.xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f) }} />
      </label>
      {custom.length > 0 && (
        <div className="mt-3 space-y-1">
          <div className="text-xs text-ink-muted">自訂表單：</div>
          {custom.map((t) => (
            <div key={t.id} className="flex items-center justify-between rounded-lg bg-surface-muted px-3 py-1.5 text-sm">
              <span>{t.name}</span>
              <button onClick={() => remove(t)} className="text-xs text-red-500 hover:underline">刪除</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 資料備份：匯出目前可見範圍的全部紀錄（含評分明細）與報表設定為 JSON */
function Backup({ records, setDialog }: { records: TechRecord[]; setDialog: SetDialog }) {
  const run = async () => {
    setDialog({ text: `正在打包 ${records.length} 筆紀錄…` })
    try {
      const full = await withChecklists(records)
      const blob = new Blob([JSON.stringify({ records: full, reportSettings: readSettings() }, null, 2)], { type: 'application/json' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
      a.download = `清福稽核系統備份_${new Date().toISOString().split('T')[0]}.json`; a.click(); URL.revokeObjectURL(a.href)
      setDialog(null)
    } catch (e) { setDialog({ title: '❌ 備份失敗', text: String((e as Error)?.message ?? e) }) }
  }
  return (
    <div className={card}>
      <h3 className={h3}>💾 資料備份</h3>
      <p className={note}>把紀錄（含評分明細）與報表設定下載成 JSON 備份檔。資料正本在雲端，備份供留存用；如需還原，請聯絡系統管理者處理，避免重複匯入。</p>
      <button onClick={run} className="rounded-lg bg-slate-700 px-4 py-2 text-sm text-white">下載 JSON 備份</button>
    </div>
  )
}

/** 清除重複：同機構＋同月份＋同稽核項目＋同受測者，每組保留評分項目最完整的一筆（同舊網站） */
function Dedupe({ records, onChanged, setDialog }: { records: TechRecord[]; onChanged: () => void; setDialog: SetDialog }) {
  const run = () => setDialog({
    title: '⚠️ 清除重複紀錄',
    text: '系統將掃描所有紀錄，找出「同月份 + 同稽核項目 + 同受測者」的重複資料，每組僅保留評分項目最完整的一筆（checklist 最多），其餘全數刪除。\n\n建議操作前先備份資料，此操作無法復原。確定繼續？',
    onOk: async () => {
      setDialog({ text: '掃描中…' })
      const g: Record<string, TechRecord[]> = {}
      records.forEach((r) => { (g[`${r.unit}__${r.date.substring(0, 7)}__${r.auditName}__${r.target.trim()}`] ??= []).push(r) })
      const dupGroups = Object.values(g).filter((x) => x.length > 1)
      if (!dupGroups.length) return setDialog({ text: '✅ 目前沒有重複紀錄，資料庫乾淨！' })
      const full = await withChecklists(dupGroups.flat())
      const len = new Map(full.map((r) => [r.id, r.checklist.length]))
      const toDelete = dupGroups.flatMap((grp) => [...grp].sort((a, b) => (len.get(b.id) || 0) - (len.get(a.id) || 0)).slice(1))
      const { ok, failed } = await deleteRecords(toDelete, '清除重複')
      onChanged()
      setDialog(failed.length
        ? { title: '⚠️ 部分清除失敗', text: `⚠️ ${ok.length} 筆清除成功，但有 ${failed.length} 筆刪除失敗（原因：${failed[0].message}），已保留在清單上，請稍後重試。` }
        : { text: `✅ 清除完成！共刪除 ${ok.length} 筆重複紀錄，每組均保留最完整的一筆。` })
    },
  })
  return (
    <div className={card}>
      <h3 className={h3}>🧹 資料清理</h3>
      <p className={note}>找出同機構、同月份、同稽核項目、同受測者的重複紀錄，每組保留最完整的一筆，其餘刪除並留下刪除軌跡。</p>
      <button onClick={run} className="rounded-lg bg-amber-500 px-4 py-2 text-sm text-white">清除重複紀錄</button>
    </div>
  )
}

interface TplRow { id: string; name: string; frequency: string; threshold: string | number; targetStaff: string; responsible: string; schedule: number[] }

/** 評核項目統一設定（存 template_overrides，對所有機構一致生效） */
function TplSettings({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<TplRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const load = async () => {
    setLoading(true); setMsg('')
    const { data, error } = await supabasePublic.from('template_overrides').select('*')
    if (error) setMsg('讀取失敗：' + error.message)
    const ov: Record<string, any> = {}
    for (const o of data ?? []) ov[(o as any).tpl_id] = o
    setRows(DEFAULT_TEMPLATES.map((t) => {
      const o = ov[t.id] || {}
      return {
        id: t.id, name: t.name,
        frequency: o.frequency != null && o.frequency !== '' ? o.frequency : t.frequency || '',
        threshold: o.threshold != null ? o.threshold : t.threshold ?? '',
        targetStaff: o.target_staff != null && o.target_staff !== '' ? o.target_staff : t.targetStaff || '',
        responsible: o.responsible != null && o.responsible !== '' ? o.responsible : t.responsible || '',
        schedule: Array.isArray(o.schedule) ? o.schedule : t.schedule || [],
      }
    }))
    setLoading(false)
  }
  const upd = (id: string, patch: Partial<TplRow>) => setRows((r) => r && r.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  const save = async (row: TplRow) => {
    setMsg('')
    const { error } = await supabasePublic.from('template_overrides').upsert({
      tpl_id: row.id, frequency: row.frequency || null, schedule: row.schedule || [],
      threshold: row.threshold === '' || row.threshold == null ? null : Number(row.threshold),
      target_staff: row.targetStaff || null, responsible: row.responsible || null,
    }, { onConflict: 'tpl_id' })
    if (error) return setMsg('❌ 儲存失敗：' + error.message)
    setMsg(`✅ 已儲存「${row.name}」，各機構帳號重新整理後即生效。`); onChanged()
  }
  const editRow = editId && rows ? rows.find((r) => r.id === editId) : null
  const inp = 'w-full rounded border border-line p-1 text-center outline-none focus:border-blue-400'
  return (
    <div className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">🛠️ 評核項目統一設定</h3>
        <button onClick={load} disabled={loading} className="rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-medium text-blue-700 disabled:opacity-50">
          {loading ? '載入中...' : rows ? '🔄 重新載入' : '📋 載入項目設定'}
        </button>
      </div>
      <p className={note}>統一修改各評核項目的「監測頻率／表定月份／閾值／被稽核人員／負責人」。儲存後對<b>所有機構一致生效</b>（新舊網站都套用）。</p>
      {msg && <div className="mb-3 rounded-lg border border-line bg-surface-muted p-3 text-xs font-medium">{msg}</div>}
      {rows && (
        <div className="max-h-[500px] overflow-auto rounded-xl border border-line">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 z-10 bg-surface-muted font-medium text-ink-muted">
              <tr><th className="min-w-[150px] p-2">項目</th><th className="w-24 p-2 text-center">監測頻率</th><th className="w-14 p-2 text-center">閾值</th>
                <th className="w-28 p-2 text-center">被稽核人員</th><th className="w-24 p-2 text-center">負責人</th><th className="w-44 p-2 text-center">表定月份</th><th className="w-14 p-2 text-center">儲存</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-muted">
                  <td className="p-2 font-medium">{r.name}</td>
                  <td className="p-1"><input value={r.frequency} onChange={(e) => upd(r.id, { frequency: e.target.value })} className={inp} /></td>
                  <td className="p-1"><input type="number" value={r.threshold} onChange={(e) => upd(r.id, { threshold: e.target.value })} className={inp} /></td>
                  <td className="p-1"><input value={r.targetStaff} onChange={(e) => upd(r.id, { targetStaff: e.target.value })} className={inp} /></td>
                  <td className="p-1"><input value={r.responsible} onChange={(e) => upd(r.id, { responsible: e.target.value })} className={inp} /></td>
                  <td className="p-1 text-center"><button onClick={() => setEditId(r.id)} className="rounded-full bg-surface-muted px-2 py-1 text-[10px] hover:bg-blue-100">
                    {r.schedule.length ? r.schedule.map((m) => m + '月').join('、') : '未設定'}</button></td>
                  <td className="p-1 text-center"><button onClick={() => save(r)} className="whitespace-nowrap rounded bg-blue-600 px-2 py-1 font-medium text-white">儲存</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditId(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <div><h3 className="text-lg font-semibold">📅 表定監測月份</h3><p className="mt-1 text-xs text-ink-muted">{editRow.name}</p></div>
            <div className="grid grid-cols-4 gap-2">
              {MONTHS.map((m) => {
                const on = editRow.schedule.includes(m)
                return <button key={m} onClick={() => upd(editRow.id, { schedule: on ? editRow.schedule.filter((x) => x !== m) : [...editRow.schedule, m].sort((a, b) => a - b) })}
                  className={`rounded-lg border py-2 text-sm font-medium ${on ? 'border-slate-700 bg-slate-700 text-white' : 'border-line text-ink-muted'}`}>{m}月</button>
              })}
            </div>
            <p className="text-[11px] text-amber-600">關閉後記得回該列按「儲存」才會寫入雲端。</p>
            <div className="flex justify-end"><button onClick={() => setEditId(null)} className="rounded-xl bg-brand-600 px-5 py-2 text-sm text-white">完成</button></div>
          </div>
        </div>
      )}
    </div>
  )
}

interface Log { id: number; deleted_at: string; operator_email: string; action_type: string; target_unit: string; record_date: string; record_target: string; record_audit_name: string; record_score: string }

/** 刪除紀錄查察（依機構分類） */
function DeletionLogs() {
  const [logs, setLogs] = useState<Log[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const load = async () => {
    setLoading(true); setErr('')
    const { data, error } = await supabasePublic.from('deletion_logs').select('*').order('deleted_at', { ascending: false }).limit(5000)
    if (error) setErr('讀取刪除紀錄失敗：' + error.message)
    setLogs((data ?? []) as Log[]); setLoading(false)
  }
  const byUnit = useMemo(() => {
    const g: Record<string, Log[]> = {}
    ;(logs ?? []).forEach((l) => { (g[l.target_unit || '未指派單位'] ??= []).push(l) })
    return Object.keys(g).sort((a, b) => a.localeCompare(b, 'zh-TW')).map((k) => [k, g[k]] as const)
  }, [logs])
  return (
    <div className={card}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">🗑️ 刪除紀錄查察（依機構分類）</h3>
        <button onClick={load} disabled={loading} className="rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:opacity-50">{loading ? '載入中...' : '🔄 載入 / 重新整理刪除紀錄'}</button>
      </div>
      <p className={note}>記錄所有「單筆刪除 / 批次刪除 / 清除重複 / 刪除帳號」動作（新舊網站都會寫入），依機構分開顯示，方便逐一查核。</p>
      {err && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs font-medium text-amber-700">{err}</div>}
      {logs && !logs.length && <div className="py-8 text-center text-sm text-ink-muted">尚無刪除紀錄。</div>}
      <div className="space-y-3">
        {byUnit.map(([unit, ls]) => (
          <div key={unit} className="overflow-hidden rounded-xl border border-line">
            <button onClick={() => setOpen((p) => ({ ...p, [unit]: !p[unit] }))} className="flex w-full items-center justify-between bg-surface-muted px-4 py-3 text-left hover:bg-slate-200">
              <span className="font-medium">🏢 {unit} <span className="text-xs font-normal text-rose-600">（{ls.length} 筆刪除）</span></span>
              <span className="text-xs text-ink-muted">{open[unit] ? '▲ 收合' : '▼ 展開'}</span>
            </button>
            {open[unit] && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-surface-muted text-ink-muted"><tr>
                    <th className="whitespace-nowrap p-2">刪除時間</th><th className="p-2">操作者</th><th className="p-2">動作</th><th className="whitespace-nowrap p-2">考評日期</th>
                    <th className="p-2">受測者</th><th className="p-2">稽核項目</th><th className="p-2 text-center">分數</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {ls.map((l) => (
                      <tr key={l.id}>
                        <td className="whitespace-nowrap p-2 text-ink-muted">{l.deleted_at ? new Date(l.deleted_at).toLocaleString() : ''}</td>
                        <td className="whitespace-nowrap p-2">{l.operator_email}</td>
                        <td className="p-2"><span className="whitespace-nowrap rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-600">{l.action_type}</span></td>
                        <td className="whitespace-nowrap p-2 text-ink-muted">{l.record_date}</td>
                        <td className="whitespace-nowrap p-2 font-medium">{l.record_target}</td>
                        <td className="p-2">{l.record_audit_name}</td>
                        <td className="p-2 text-center">{l.record_score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
