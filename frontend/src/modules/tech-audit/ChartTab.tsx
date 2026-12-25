// 分析報表（年度管理總表）：自舊技術考系統搬入，計算方式、自動分析文字與舊網站相同
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, EyeOff } from 'lucide-react'
import { withStaffTag, type Template } from './templates'
import { readSettings, writeSettings, type ReportSettings, type TechRecord } from './data'
import { exportChartExcel } from './exportExcel'
import { ConfirmDialog, UnitFilter, matchUnit, type UnitFilterState } from './shared'

interface Cell { val: number | string; count: number; manual: boolean }
interface Row {
  id: string; itemName: string; displayName: string; targetStaff: string; responsible: string; frequency: string
  schedule: number[]; threshold: number; isDual: boolean; mAvgs: Cell[]; avg: number | string
  analysisText: string; autoAnalysisText: string; isHidden: boolean
}
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

export default function ChartTab({ records, templates, f, scopeUnit }: {
  records: TechRecord[]; templates: Template[]; f: UnitFilterState; scopeUnit: string | null
}) {
  const [settings, setSettings] = useState<ReportSettings>(readSettings)
  useEffect(() => { writeSettings(settings) }, [settings])

  const years = useMemo(() => {
    const cy = new Date().getFullYear()
    const ys = [...new Set(records.map((r) => r.date.substring(0, 4)))].filter((y) => y.length === 4 && parseInt(y) <= cy + 1).sort().reverse()
    return ys.length ? ys : [String(cy)]
  }, [records])
  const [year, setYear] = useState('')
  const selectedYear = years.includes(year) ? year : years[0]

  // 手動補分依「機構（或機構類別）」分開存；機構帳號固定為自己機構（同舊網站）
  const scope = scopeUnit ?? (f.unit || f.category || 'ALL')

  const build = useCallback((category: string) => {
    const hidden = settings.hiddenItems || []
    const manual = settings.manualScores || {}
    const texts = settings.analysisTexts || {}
    const freqs = settings.customFrequencies || {}
    const thresholds = settings.customThresholds || {}
    const all: Row[] = templates.filter((t) => t.mainCategory === category).map((tpl) => {
      const yr = records.filter((r) => r.date.startsWith(selectedYear) && r.auditName.includes(tpl.name) && matchUnit(r.unit, r.unitCategory, f))
      const mAvgs: Cell[] = Array(13).fill(null).map(() => ({ val: '', count: 0, manual: false }))
      let sum = 0, sum2 = 0, count = 0
      if (tpl.isDual) {
        const C = Array(13).fill(0), A = Array(13).fill(0), N = Array(13).fill(0)
        yr.forEach((r) => { const m = parseInt(r.date.split('-')[1]); if (m) { C[m] += Number(r.score || 0); A[m] += Number(r.score2 || 0); N[m]++ } })
        for (const m of MONTHS) {
          const key = `${selectedYear}_${scope}_${tpl.id}_${m}`
          if (manual[key]) {
            mAvgs[m] = { val: manual[key], count: 0, manual: true }
            const p = manual[key].split('/'); if (p[1]) { sum += Number(p[0]); sum2 += Number(p[1]); count++ }
          } else if (N[m] > 0) {
            const c = Math.round((C[m] / N[m]) * 10) / 10, a = Math.round((A[m] / N[m]) * 10) / 10
            mAvgs[m] = { val: `${c}/${a}`, count: N[m], manual: false }; sum += c; sum2 += a; count++
          }
        }
      } else {
        const S = Array(13).fill(0), N = Array(13).fill(0)
        yr.forEach((r) => { const m = parseInt(r.date.split('-')[1]); if (m) { S[m] += Number(r.score); N[m]++ } })
        for (const m of MONTHS) {
          const key = `${selectedYear}_${scope}_${tpl.id}_${m}`
          if (manual[key]) { const v = Number(manual[key]); mAvgs[m] = { val: v, count: 0, manual: true }; sum += v; count++ }
          else if (N[m] > 0) { const v = Math.round((S[m] / N[m]) * 10) / 10; mAvgs[m] = { val: v, count: N[m], manual: false }; sum += v; count++ }
        }
      }
      const avg = count > 0 ? (tpl.isDual ? `${Math.round((sum / count) * 10) / 10}/${Math.round((sum2 / count) * 10) / 10}` : Math.round((sum / count) * 10) / 10) : '-'
      const th = thresholds[tpl.id] !== undefined ? Number(thresholds[tpl.id]) : (tpl.threshold || 90)
      return {
        id: tpl.id, itemName: tpl.name, displayName: withStaffTag(tpl.name, tpl.targetStaff),
        targetStaff: tpl.targetStaff || '-', responsible: tpl.responsible || '-', frequency: freqs[tpl.id] || tpl.frequency || '',
        schedule: settings.customSchedules?.[`${selectedYear}_${tpl.id}`] || tpl.schedule || [],
        threshold: th, isDual: !!tpl.isDual, mAvgs, avg,
        analysisText: texts[`${selectedYear}_${tpl.id}`] || '', autoAnalysisText: autoAnalysis(tpl, mAvgs, sum, sum2, count, th),
        isHidden: hidden.includes(tpl.id),
      }
    })
    return { visible: all.filter((i) => !i.isHidden), hidden: all.filter((i) => i.isHidden) }
  }, [records, templates, settings, selectedYear, scope, f])

  const care = useMemo(() => build('照護品質類技術考'), [build])
  const equip = useMemo(() => build('儀器操作類技術考'), [build])
  const yearRecs = records.filter((r) => r.date.startsWith(selectedYear) && matchUnit(r.unit, r.unitCategory, f))
  const [notice, setNotice] = useState('')

  const patch = (k: keyof ReportSettings, key: string, value: string | null) => setSettings((p) => {
    const n = { ...((p[k] as Record<string, unknown>) || {}) }
    if (value === null || value === '') delete n[key]; else n[key] = value
    return { ...p, [k]: n }
  })
  const handlers: Handlers = {
    manual: (id, m, v) => patch('manualScores', `${selectedYear}_${scope}_${id}_${m}`, v),
    frequency: (id, v) => patch('customFrequencies', id, v),
    threshold: (id, v) => patch('customThresholds', id, v),
    analysis: (id, v) => patch('analysisTexts', `${selectedYear}_${id}`, v),
    clearAnalysis: (id) => patch('analysisTexts', `${selectedYear}_${id}`, null),
    hide: (id) => setSettings((p) => ({ ...p, hiddenItems: [...(p.hiddenItems || []), id] })),
    restore: (id) => setSettings((p) => ({ ...p, hiddenItems: (p.hiddenItems || []).filter((x) => x !== id) })),
    schedule: (id, m, cur) => setSettings((p) => {
      const key = `${selectedYear}_${id}`
      const s = new Set(p.customSchedules?.[key] ?? cur)
      if (s.has(m)) s.delete(m); else s.add(m)
      return { ...p, customSchedules: { ...(p.customSchedules || {}), [key]: [...s].sort((a, b) => a - b) } }
    }),
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 text-center md:grid-cols-2">
        <div className="rounded-3xl border border-line p-8"><p className="mb-2 text-xs font-medium tracking-widest text-ink-muted">年度考評量</p>
          <p className="text-5xl font-bold">{yearRecs.length}</p></div>
        <div className="rounded-3xl border border-line p-8"><p className="mb-2 text-xs font-medium tracking-widest text-ink-muted">平均達標率概況</p>
          <p className="text-5xl font-bold text-brand-600">{yearRecs.length ? (yearRecs.reduce((a, c) => a + c.score, 0) / yearRecs.length).toFixed(1) : 0}%</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
        <span className="text-sm font-medium">報表條件：</span>
        <select value={selectedYear} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-line px-2 py-2 text-sm font-medium text-brand-700">
          {years.map((y) => <option key={y} value={y}>{y} 年度</option>)}
        </select>
        <UnitFilter f={f} />
        <div className="ml-auto flex flex-col items-end gap-3 text-xs text-ink-muted md:flex-row md:items-center">
          <span className="flex items-center gap-1"><span className="size-3 border border-line bg-slate-200" /> 灰底: 表定監測月份</span>
          <span className="font-medium text-blue-600">雙指標分數顯示為：遵從率/正確率</span>
          <button onClick={async () => {
            try {
              await exportChartExcel({ careReportData: care, equipReportData: equip, selectedYear, currentUnit: scopeUnit || f.unit || '清福護理之家' })
            } catch (e) { setNotice('匯出失敗：' + String((e as Error)?.message ?? e)) }
          }}
            className="flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 font-medium text-white hover:bg-green-700"><Download className="size-4" />匯出分析總表</button>
        </div>
      </div>
      <ReportTable title="📈 照護品質監測年度管理總表" data={care} h={handlers} />
      <ReportTable title="🔧 儀器操作監測年度管理總表" data={equip} h={handlers} />
      <p className="text-xs text-ink-muted">手動補分、閾值、頻率、表定月與分析文字存在這台電腦的瀏覽器，與舊技術考網站共用同一份設定。</p>
      {notice && <ConfirmDialog text={notice} onOk={() => setNotice('')} />}
    </div>
  )
}

interface Handlers {
  manual: (id: string, m: number, v: string) => void; frequency: (id: string, v: string) => void
  threshold: (id: string, v: string) => void; analysis: (id: string, v: string) => void
  clearAnalysis: (id: string) => void; hide: (id: string) => void; restore: (id: string) => void
  schedule: (id: string, m: number, cur: number[]) => void
}

function ReportTable({ title, data, h }: { title: string; data: { visible: Row[]; hidden: Row[] }; h: Handlers }) {
  const [editId, setEditId] = useState<string | null>(null)
  const editRow = editId ? data.visible.find((r) => r.id === editId) : null
  const cellInp = 'w-full rounded border border-transparent bg-transparent py-1.5 text-center text-xs font-medium outline-none hover:border-line focus:bg-white focus:ring-1 focus:ring-brand-300'
  return (
    <div className="overflow-hidden rounded-3xl border border-line p-6">
      <h3 className="mb-4 text-lg font-semibold">{title}</h3>
      <div className="overflow-x-auto pb-2">
        <table className="w-full min-w-[1450px] text-left text-[11px]">
          <thead className="bg-surface-muted font-medium text-ink-muted">
            <tr>
              <th className="sticky left-0 z-10 w-40 bg-surface-muted p-3">品管監測項目</th>
              <th className="w-20 p-3 text-center">被稽核人員</th><th className="w-20 p-3 text-center">負責人</th>
              <th className="w-24 p-3 text-center">監測頻率</th><th className="w-12 p-3 text-center">閾值</th>
              {MONTHS.map((m) => <th key={m} className="w-12 p-3 text-center">{m}月</th>)}
              <th className="w-16 bg-blue-100/50 p-3 text-center">年平均</th><th className="w-64 p-3">檢討改善分析</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.visible.map((row) => (
              <tr key={row.id} className="group hover:bg-surface-muted">
                <td className="sticky left-0 z-10 bg-surface p-3 font-medium group-hover:bg-surface-muted" title={row.displayName}>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => h.hide(row.id)} title="關閉此列顯示" className="shrink-0 text-slate-300 hover:text-red-500"><EyeOff className="size-4" /></button>
                    <span className="truncate">{row.displayName}</span>
                  </div>
                  {row.isDual && <span className="block pl-6 text-[9px] font-normal text-blue-500">遵從率/正確率</span>}
                </td>
                <td className="p-2 text-center text-ink-muted">{row.targetStaff}</td>
                <td className="p-2 text-center text-ink-muted">{row.responsible}</td>
                <td className="p-1 text-center">
                  <input value={row.frequency} onChange={(e) => h.frequency(row.id, e.target.value)} className={cellInp} />
                  <button onClick={() => setEditId(row.id)} className="mt-1 whitespace-nowrap rounded-full bg-surface-muted px-2 py-0.5 text-[9px] text-ink-muted hover:bg-blue-100 hover:text-blue-700">📅 表定月</button>
                </td>
                <td className="p-1 text-center"><input type="number" value={row.threshold} onChange={(e) => h.threshold(row.id, e.target.value)} className={cellInp} /></td>
                {MONTHS.map((m) => {
                  const c = row.mAvgs[m]
                  const color = c.val !== '' ? (row.isDual ? 'text-[10px] font-bold text-blue-600' : Number(c.val) < row.threshold ? 'font-bold text-red-600' : 'font-bold text-brand-700') : 'text-ink-muted'
                  return (
                    <td key={m} className={`group/cell relative border-x border-line p-1 text-center ${row.schedule.includes(m) ? 'bg-slate-200/80' : ''}`}>
                      <input type={row.isDual ? 'text' : 'number'} value={c.val} onChange={(e) => h.manual(row.id, m, e.target.value)}
                        className={`w-full rounded bg-transparent py-1 text-center outline-none focus:bg-white ${color}`} />
                      {c.count > 0 && !c.manual && (
                        <span title={`共帶入 ${c.count} 筆紀錄計算`} className="pointer-events-none absolute right-0 top-0 rounded-bl bg-emerald-100 px-1 text-[8px] leading-none text-emerald-700 opacity-50 group-hover/cell:opacity-100">{c.count}筆</span>
                      )}
                    </td>
                  )
                })}
                <td className={`bg-blue-50/50 p-2 text-center font-bold ${row.isDual ? 'text-[10px]' : ''}`}>{row.avg}</td>
                <td className="p-2">
                  <div className="group/an relative">
                    <textarea rows={3} value={row.analysisText || row.autoAnalysisText} onChange={(e) => h.analysis(row.id, e.target.value)}
                      className={`w-full resize-none rounded border p-1 text-xs ${row.analysisText ? 'border-line bg-surface-muted/50' : 'border-blue-200 bg-blue-50/30 text-blue-700'}`} />
                    {row.analysisText ? (
                      <button onClick={() => h.clearAnalysis(row.id)} title="重新自動產出分析" className="absolute right-0.5 top-0.5 rounded bg-blue-100 px-1 text-[9px] text-blue-600 opacity-0 group-hover/an:opacity-100">🔄</button>
                    ) : row.autoAnalysisText && (
                      <span className="pointer-events-none absolute right-0.5 top-0.5 rounded bg-blue-100 px-1 text-[8px] text-blue-500 opacity-60">自動</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.hidden.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <span className="flex items-center gap-1 text-xs font-medium text-ink-muted"><EyeOff className="size-4" />已隱藏監測項 (點擊恢復)：</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.hidden.map((r) => (
              <button key={r.id} onClick={() => h.restore(r.id)} className="flex items-center gap-1 rounded-full border border-line bg-surface-muted px-3 py-1 text-[10px] hover:bg-blue-100">
                {r.displayName} <span className="font-bold text-blue-500">↺</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {editRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditId(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="text-lg font-semibold">📅 設定表定監測月份</h3>
              <p className="mt-1 text-xs text-ink-muted">{editRow.itemName}</p>
              <p className="mt-1 text-[11px] text-blue-600">點選月份切換是否為表定監測月（灰底）。此設定依「年度」分開儲存，僅影響目前選擇的年度。</p>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {MONTHS.map((m) => (
                <button key={m} onClick={() => h.schedule(editRow.id, m, editRow.schedule)}
                  className={`rounded-lg border py-2 text-sm font-medium ${editRow.schedule.includes(m) ? 'border-slate-700 bg-slate-700 text-white' : 'border-line text-ink-muted'}`}>{m}月</button>
              ))}
            </div>
            <div className="flex justify-end"><button onClick={() => setEditId(null)} className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-medium text-white">完成</button></div>
          </div>
        </div>
      )}
    </div>
  )
}

/** 自動產出檢討改善分析（文字與舊網站逐字相同） */
function autoAnalysis(tpl: Template, mAvgs: Cell[], sum: number, sum2: number, count: number, th: number): string {
  if (count === 0) return ''
  const name = tpl.name
  if (tpl.isDual) {
    const ac = Math.round(sum / count), aa = Math.round(sum2 / count)
    const below: { month: number; comp: number; acc: number }[] = []
    for (const m of MONTHS) {
      if (mAvgs[m].val !== '') {
        const p = String(mAvgs[m].val).split('/')
        if (p.length === 2 && (Number(p[0]) < th || Number(p[1]) < th)) below.push({ month: m, comp: Number(p[0]), acc: Number(p[1]) })
      }
    }
    if (ac >= th && aa >= th && !below.length) return `${name}年度平均遵從率${ac}%、正確率${aa}%，均達閾值${th}%以上。建議持續維持現有監測機制。`
    let t = `${name}年度平均遵從率${ac}%、正確率${aa}%(閾值${th}%)。`
    if (below.length) t += `未達標月份：${below.map((b) => `${b.month}月(${b.comp}/${b.acc})`).join('、')}。`
    if (ac < th) t += '遵從率不足，建議加強洗手時機宣導。'
    if (aa < th) t += '正確率偏低，需加強洗手步驟訓練。'
    return t
  }
  const avg = Math.round(sum / count)
  const below: { month: number; val: number }[] = []
  const vals: { month: number; val: number }[] = []
  for (const m of MONTHS) {
    if (mAvgs[m].val !== '') { const v = Number(mAvgs[m].val); vals.push({ month: m, val: v }); if (v < th) below.push({ month: m, val: v }) }
  }
  let trend = ''
  if (vals.length >= 2) {
    const h1 = vals.slice(0, Math.floor(vals.length / 2)), h2 = vals.slice(Math.floor(vals.length / 2))
    const a1 = h1.reduce((a, c) => a + c.val, 0) / h1.length, a2 = h2.reduce((a, c) => a + c.val, 0) / h2.length
    trend = a2 - a1 >= 5 ? '呈上升趨勢' : a1 - a2 >= 5 ? '呈下降趨勢，需注意' : '表現穩定'
  }
  const single = vals.length === 1
  const bl = below.map((b) => `${b.month}月(${b.val}%)`).join('、')
  if (avg >= th && !below.length) {
    if (single) return `${name}本年度${vals[0].month}月測驗成績${avg}%，達標(閾值${th}%)。建議持續維持現有考核標準。`
    return `${name}年度平均${avg}%，全年達標(閾值${th}%)。${trend ? `整體${trend}。` : ''}建議持續維持現有考核標準與監測頻率。`
  }
  if (avg >= th) return `${name}年度平均${avg}%達標，但${bl}低於閾值${th}%。${trend ? `整體${trend}。` : ''}建議針對未達標月份檢討原因，加強人員複訓。`
  let t = single ? `⚠ ${name}本年度${vals[0].month}月測驗成績${avg}%，未達閾值${th}%。`
    : `⚠ ${name}年度平均${avg}%，未達閾值${th}%。${below.length ? `未達標月份：${bl}。` : ''}${trend ? `整體${trend}。` : ''}`
  t += '建議：1.安排全員複訓 2.增加稽核頻率 3.檢討操作流程並落實改善。'
  return t
}
