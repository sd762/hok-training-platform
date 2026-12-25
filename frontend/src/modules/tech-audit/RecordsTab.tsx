// 紀錄庫（歷史歸檔庫）：自舊技術考系統搬入，分類為「機構 → 月份 → 稽核項目 → 技術子項」
import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Download, Folder, Loader2, Trash2, Upload, X } from 'lucide-react'
import { getUnitCategory, withStaffTag, type Template } from './templates'
import { createMany, deleteRecords, withChecklists, type TechRecord } from './data'
import { downloadImportTemplates, parseHistoryFiles } from './importExcel'
import { exportRecordsExcel } from './exportExcel'
import { ConfirmDialog, UnitFilter, matchUnit, type UnitFilterState } from './shared'

type Groups = Record<string, { totalCount: number; months: Record<string, { totalCount: number; items: Record<string, { count: number; subs: Record<string, TechRecord[]> }> }> }>

const parseAuditName = (name: string) => {
  const m = String(name || '').match(/^(.*?)\s*[（(]\s*(.+?)\s*[)）]\s*$/)
  if (m && m[1].trim()) return { base: m[1].trim(), sub: m[2].trim() }
  return { base: String(name || '未命名'), sub: '' }
}

export default function RecordsTab({ records, loading, templates, f, onDeleted, importUnits, importAll, onImported }: {
  records: TechRecord[]; loading: boolean; templates: Template[]; f: UnitFilterState; onDeleted: (ids: number[]) => void
  /** 可匯入的機構（技術考名稱）；importAll＝可匯入全部機構並可「自動判斷」 */
  importUnits: string[]; importAll: boolean; onImported: () => void
}) {
  const [showImport, setShowImport] = useState(false)
  const [importUnit, setImportUnit] = useState('')
  const [sortBy, setSortBy] = useState('date_desc')
  const [month, setMonth] = useState('')
  const [item, setItem] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<{ title?: string; text: string; onOk?: () => void; onCancel?: () => void } | null>(null)

  const filtered = useMemo(() => records.filter((r) =>
    (month ? r.date.startsWith(month) : true) && (item ? r.auditName === item : true) && matchUnit(r.unit, r.unitCategory, f),
  ), [records, month, item, f])

  const groups = useMemo(() => {
    const g: Groups = {}
    for (const r of filtered) {
      const u = r.unit || '未指派單位'
      const m = r.date.substring(0, 7) || '未知'
      const { base, sub } = parseAuditName(r.auditName)
      const U = (g[u] ??= { totalCount: 0, months: {} })
      const M = (U.months[m] ??= { totalCount: 0, items: {} })
      const I = (M.items[base] ??= { count: 0, subs: {} })
      ;(I.subs[sub] ??= []).push(r)
      I.count++; M.totalCount++; U.totalCount++
    }
    return g
  }, [filtered])

  const months = useMemo(() => [...new Set(records.map((r) => r.date.substring(0, 7)))].sort().reverse(), [records])
  const items = useMemo(() => [...new Set(records.map((r) => r.auditName))].sort(), [records])
  const tag = (name: string) => { const t = templates.find((x) => x.name === name); return t ? withStaffTag(name, t.targetStaff) : name }

  const sortRecs = (recs: TechRecord[]) => [...recs].sort((a, b) => {
    const z = (x: string, y: string) => (x || '').localeCompare(y || '', 'zh-TW')
    switch (sortBy) {
      case 'date_asc': return a.date.localeCompare(b.date)
      case 'name_asc': return z(a.target, b.target)
      case 'name_desc': return z(b.target, a.target)
      case 'job_asc': return z(a.jobTitle, b.jobTitle)
      case 'job_desc': return z(b.jobTitle, a.jobTitle)
      default: return b.date.localeCompare(a.date)
    }
  })

  const toggle = (k: string) => setOpen((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const toggleSel = (recs: TechRecord[]) => setSelected((p) => {
    const n = new Set(p); const all = recs.every((r) => n.has(r.id))
    recs.forEach((r) => (all ? n.delete(r.id) : n.add(r.id))); return n
  })

  const selInfo = useMemo(() => {
    if (!selected.size) return { units: [] as string[], hidden: 0 }
    const vis = new Set(filtered.map((r) => r.id)); const units = new Set<string>(); let hidden = 0
    records.forEach((r) => { if (!selected.has(r.id)) return; units.add(r.unit || '未指派單位'); if (!vis.has(r.id)) hidden++ })
    return { units: [...units], hidden }
  }, [selected, filtered, records])

  const doDelete = (recs: TechRecord[], type: '單筆刪除' | '批次刪除') => setDialog({
    title: '⚠️ 確認操作', text: type === '單筆刪除' ? '確定要刪除這筆資料？' : `確定要刪除選取的 ${recs.length} 筆資料？`,
    onOk: async () => {
      setDialog({ text: '刪除中…' })
      const { ok, failed } = await deleteRecords(recs, type)
      if (ok.length) onDeleted(ok)
      setSelected((p) => { const n = new Set(p); ok.forEach((id) => n.delete(id)); return n })
      setDialog(failed.length ? { title: '⚠️ 部分刪除失敗', text: `${ok.length} 筆刪除成功，${failed.length} 筆失敗（原因：${failed[0].message}），已保留在清單上。` } : null)
    },
  })

  // 匯出：有勾選就匯出勾選的，否則匯出目前篩選結果；跨機構或含畫面外勾選時先確認（同舊網站）
  const runExport = async () => {
    const targets = selected.size > 0 ? records.filter((r) => selected.has(r.id)) : filtered
    if (!targets.length) return setDialog({ text: '沒有資料可匯出！' })
    setDialog({ text: `正在準備 ${targets.length} 筆資料的報表…` })
    try {
      await exportRecordsExcel({ targets: await withChecklists(targets), filterMonth: month, templates, tagByAuditName: tag })
      setDialog(null)
    } catch (e) {
      setDialog({ title: '❌ 匯出失敗', text: String((e as Error)?.message ?? e) })
    }
  }
  const startExport = () => {
    if (selected.size > 0 && (selInfo.units.length > 1 || selInfo.hidden > 0)) {
      const parts = [`您目前勾選了 ${selected.size} 筆資料，涉及 ${selInfo.units.length} 個機構：\n${selInfo.units.join('、')}`]
      if (selInfo.hidden > 0) parts.push(`其中 ${selInfo.hidden} 筆不在目前畫面上（可能是先前勾選後換了機構或篩選條件）。`)
      parts.push('如果只想匯出目前這一家，請按「取消」，再按「取消全部勾選」重新勾選。\n\n確定要連同以上全部一起匯出？')
      return setDialog({ title: '⚠️ 確認匯出範圍', text: parts.join('\n\n'), onOk: runExport })
    }
    runExport()
  }

  const askUnit = (u: string, n: number) => new Promise<boolean>((resolve) => setDialog({
    title: '確認匯入機構', text: `是否確定將 ${n} 筆資料導入「${u}」？\n(確定後才會導入該機構)`,
    onOk: () => { setDialog(null); resolve(true) }, onCancel: () => { setDialog(null); resolve(false) },
  }))
  const runImport = async (files: File[]) => {
    const target = importUnit; setShowImport(false); setImportUnit('')
    if (!files.length) return
    try {
      const { allImported, skippedDupCount, failFiles } = await parseHistoryFiles(files, target, {
        templates, canViewAll: importAll, userUnit: importUnits.length === 1 ? importUnits[0] : '', existing: records, confirmUnit: askUnit,
      })
      // 只送出有權限的機構（後端也會擋）
      const ok = allImported.filter((r: { unit: string }) => importAll || importUnits.includes(r.unit))
      if (!ok.length) return setDialog({ text: failFiles > 0 ? `⚠️ 有 ${failFiles} 個檔案無法解析，無有效資料匯入。` : '所選檔案中沒有符合格式的資料。' })
      setDialog({ title: '⏳ 同步中', text: '資料解析完成，正在將歷史紀錄同步至雲端...' })
      const { uploaded, failed } = await createMany(ok.map((r: Record<string, unknown>) => ({ ...r, templateId: null, technique: '', unitCategory: getUnitCategory(String(r.unit)) })) as never)
      onImported()
      if (!failed.length) {
        let msg = `✅ 成功匯入並上傳 ${uploaded} 筆資料！`
        if (skippedDupCount > 0) msg += `\n⚠️ 已略過 ${skippedDupCount} 筆重複紀錄（同月份、同項目、同受測者）。`
        if (failFiles > 0) msg += `\n⚠️ 有 ${failFiles} 個檔案無法解析。`
        setDialog({ text: msg })
      } else {
        setDialog({ title: '⚠️ 部分匯入失敗', text: `⚠️ 成功上傳 ${uploaded} 筆，但有 ${failed.length} 批（每批最多 100 筆）失敗（原因：${failed[0]}）。已成功的部分不會遺失，請針對失敗的部分重新匯入。` })
      }
    } catch (e) {
      setDialog({ title: '❌ 錯誤', text: '匯入失敗：' + String((e as Error)?.message ?? e) })
    }
  }

  const chk = (recs: TechRecord[]) => (
    <td className="p-2 text-center" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" className="size-4 cursor-pointer" checked={recs.length > 0 && recs.every((r) => selected.has(r.id))} onChange={() => toggleSel(recs)} />
    </td>
  )
  const folder = (k: string, label: string, recs: TechRecord[], cls: string, pad: string, color: string) => (
    <tr className={`cursor-pointer ${cls}`} onClick={() => toggle(k)}>
      {chk(recs)}
      <td colSpan={5} className={`p-2.5 font-medium ${pad}`}>
        <span className="flex items-center gap-2">
          {open.has(k) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          <Folder className={`size-4 fill-current ${color}`} />{label}
        </span>
      </td>
    </tr>
  )
  const row = (r: TechRecord, pad: string) => (
    <tr key={r.id} className={`hover:bg-brand-50/40 ${selected.has(r.id) ? 'bg-blue-50/60' : ''}`}>
      <td className="p-2 text-center"><input type="checkbox" className="size-4 cursor-pointer" checked={selected.has(r.id)} onChange={() => toggleSel([r])} /></td>
      <td className={`p-2.5 text-ink-muted ${pad}`}>{r.date}</td>
      <td className="p-2.5 font-semibold text-brand-700">{r.target}
        {r.jobTitle && <span className="ml-1 rounded bg-surface-muted px-1 py-0.5 text-[10px] font-normal text-ink-muted">{r.jobTitle}</span>}</td>
      <td className="max-w-[220px] truncate p-2.5 text-ink-muted">{r.auditName}</td>
      <td className="p-2.5 text-center">
        {r.isDual ? (
          <span className="inline-flex gap-1 text-[10px] font-bold">
            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-700">遵:{r.score}%</span>
            <span className="rounded bg-teal-100 px-1.5 py-0.5 text-teal-700">正:{r.score2}%</span>
          </span>
        ) : (
          <span className={`inline-block rounded-full px-2 py-0.5 font-bold ${r.score < 80 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-700'}`}>{r.score}</span>
        )}
      </td>
      <td className="p-2.5 text-center">
        <button onClick={() => doDelete([r], '單筆刪除')} className="text-red-300 hover:text-red-600" title="刪除"><Trash2 className="size-4" /></button>
      </td>
    </tr>
  )

  const sel = 'rounded-lg border border-line bg-surface px-2 py-2 text-sm outline-none'
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">📂 歷史歸檔庫</h2>
        <div className="flex gap-2">
          {importUnits.length > 0 && (
            <button onClick={() => { setImportUnit(importUnits.length === 1 && !importAll ? importUnits[0] : ''); setShowImport(true) }}
              className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"><Upload className="size-4" />匯入歷史</button>
          )}
          <button onClick={() => { if (!selected.size) return setDialog({ text: '請先勾選資料！' }); doDelete(records.filter((r) => selected.has(r.id)), '批次刪除') }}
            className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-100"><Trash2 className="size-4" />批次刪除</button>
          <button onClick={startExport}
            className="flex items-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-xs font-medium text-white hover:bg-green-700"><Download className="size-4" />匯出報表</button>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted p-3">
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={sel + ' bg-brand-50 font-medium text-brand-700'}>
          <option value="date_desc">依日期排序 (新到舊)</option><option value="date_asc">依日期排序 (舊到新)</option>
          <option value="name_asc">依姓名排序 (筆畫少到多)</option><option value="name_desc">依姓名排序 (筆畫多到少)</option>
          <option value="job_asc">依職務排序 (筆畫少到多)</option><option value="job_desc">依職務排序 (筆畫多到少)</option>
        </select>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className={sel}><option value="">所有月份</option>{months.map((m) => <option key={m}>{m}</option>)}</select>
        <select value={item} onChange={(e) => setItem(e.target.value)} className={sel + ' max-w-[260px]'}><option value="">所有稽核項目</option>{items.map((i) => <option key={i}>{i}</option>)}</select>
        <UnitFilter f={f} />
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 text-xs">
          {selected.size > 0 && (selInfo.units.length > 1 || selInfo.hidden > 0) && (
            <span className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 font-medium text-amber-700" title={selInfo.units.join('、')}>
              ⚠ 跨 {selInfo.units.length} 個機構{selInfo.hidden > 0 ? `，含 ${selInfo.hidden} 筆不在目前畫面` : ''}
            </span>
          )}
          <span className={selected.size ? 'font-medium text-blue-700' : 'text-ink-muted'}>已選 {selected.size} 筆</span>
          {selected.size > 0 && <button onClick={() => setSelected(new Set())} className="rounded-lg border border-line bg-surface px-3 py-1.5 font-medium">✕ 取消全部勾選</button>}
        </div>
      </div>

      <div className="max-h-[640px] overflow-auto rounded-xl border border-line">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-surface-muted text-ink-muted">
            <tr>
              <th className="w-12 p-3 text-center"><input type="checkbox" className="size-4 cursor-pointer"
                checked={filtered.length > 0 && filtered.every((r) => selected.has(r.id))} onChange={() => toggleSel(filtered)} /></th>
              <th className="p-3">日期</th><th className="p-3">受測者</th><th className="p-3">項目</th><th className="p-3 text-center">分數</th><th className="p-3 text-center">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr><td colSpan={6} className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入紀錄中…</td></tr>
            ) : !filtered.length ? (
              <tr><td colSpan={6} className="py-10 text-center text-ink-muted">沒有符合條件的紀錄</td></tr>
            ) : Object.keys(groups).sort().map((u) => {
              const U = groups[u]; const uk = `unit_${u}`
              const uRecs = Object.values(U.months).flatMap((m) => Object.values(m.items).flatMap((i) => Object.values(i.subs).flat()))
              return (
                <Fragment key={uk}>
                  {folder(uk, `🏢 ${u} (${U.totalCount} 筆)`, uRecs, 'bg-slate-300/70 hover:bg-slate-300', '', 'text-indigo-600')}
                  {open.has(uk) && Object.keys(U.months).sort().reverse().map((m) => {
                    const M = U.months[m]; const mk = `${uk}_${m}`
                    const mRecs = Object.values(M.items).flatMap((i) => Object.values(i.subs).flat())
                    return (
                      <Fragment key={mk}>
                        {folder(mk, `${m} 月份紀錄 (${mRecs.length} 筆)`, mRecs, 'bg-slate-200/60 hover:bg-slate-200', 'pl-8', 'text-blue-600')}
                        {open.has(mk) && Object.entries(M.items).map(([base, I]) => {
                          const ik = `${mk}_${base}`; const subKeys = Object.keys(I.subs)
                          const onlySelf = subKeys.length === 1 && subKeys[0] === ''
                          const iRecs = Object.values(I.subs).flat()
                          return (
                            <Fragment key={ik}>
                              {folder(ik, `${tag(base)} (${I.count} 筆)`, iRecs, 'bg-slate-50 hover:bg-slate-100', 'pl-14', 'text-amber-500')}
                              {open.has(ik) && onlySelf && sortRecs(I.subs['']).map((r) => row(r, 'pl-20'))}
                              {open.has(ik) && !onlySelf && Object.entries(I.subs).map(([sub, recs]) => {
                                const sk = `${ik}_${sub}`
                                return (
                                  <Fragment key={sk}>
                                    {folder(sk, `${sub || '（未分類）'} (${recs.length} 筆)`, recs, 'bg-amber-50/40 hover:bg-amber-100/60', 'pl-20', 'text-orange-400')}
                                    {open.has(sk) && sortRecs(recs).map((r) => row(r, 'pl-28'))}
                                  </Fragment>
                                )
                              })}
                            </Fragment>
                          )
                        })}
                      </Fragment>
                    )
                  })}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-surface">
            <div className="flex items-center justify-between bg-blue-600 p-4 font-medium text-white">
              <span className="flex items-center gap-2"><Upload className="size-4" />匯入歷史紀錄</span>
              <button onClick={() => setShowImport(false)}><X className="size-5" /></button>
            </div>
            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">將此檔案資料歸屬於哪一間機構？</label>
                <select value={importUnit} onChange={(e) => setImportUnit(e.target.value)} className="w-full rounded-xl border border-line p-3 text-sm">
                  <option value="">-- 請先選擇機構 --</option>
                  {importAll && <option value="AUTO">🤖 自動判斷 (依檔案內容匯入多家機構)</option>}
                  {importUnits.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <label className={`flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed py-4 font-medium ${importUnit ? 'cursor-pointer border-blue-300 bg-blue-50 text-blue-700' : 'border-line text-ink-muted'}`}>
                <Upload className="size-5" />{importUnit ? '點擊選擇 Excel 檔案' : '請先選擇機構'}
                <input type="file" multiple accept=".xlsx,.xls" disabled={!importUnit} className="hidden"
                  onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; runImport(fs) }} />
              </label>
              <div className="border-t border-line pt-3">
                <p className="mb-2 text-xs leading-relaxed text-ink-muted">不確定檔案格式？先下載範本，每個考核一張工作表，欄位已對齊系統格式，照著填即可避免匯入錯誤。</p>
                <button onClick={() => downloadImportTemplates(templates).catch((e) => setDialog({ text: '產生範本失敗：' + String(e?.message ?? e) }))}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-green-300 bg-green-50 py-2.5 text-sm font-medium text-green-700 hover:bg-green-100">
                  <Download className="size-4" />下載各考核匯入範本 (Excel)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {dialog && (
        <ConfirmDialog title={dialog.title} text={dialog.text}
          onOk={dialog.onOk ?? (() => setDialog(null))} onCancel={dialog.onCancel ?? (dialog.onOk ? () => setDialog(null) : undefined)} />
      )}
    </div>
  )
}
