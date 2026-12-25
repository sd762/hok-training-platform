// 名冊 Excel 匯入：先在畫面上預覽，按「開始匯入」才寫入；每列回報結果，錯誤列附中文說明
import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { downloadBlob, getXLSX } from '@/lib/loadScript'
import { importStaff, normalizeDate, type ImportResult, type ImportRow, type Inst, type JobTitle, type Designation } from './staffApi'

const HEADERS = ['工號', '姓名', '母語姓名', '語言', '機構', '職務類別', '任務身分', '到職日', '生日', '在職狀態'] as const
const KEY: Record<string, keyof ImportRow> = {
  工號: 'employee_no', 員工編號: 'employee_no', 姓名: 'display_name', 中文姓名: 'display_name', 母語姓名: 'name_native',
  語言: 'lang', 機構: 'institution', 單位: 'institution', 職務類別: 'job_title', 職稱: 'job_title', 職務: 'job_title',
  任務身分: 'designations', 到職日: 'hire_date', 到職日期: 'hire_date', 生日: 'birth_date', 出生日期: 'birth_date',
  在職狀態: 'is_active', 狀態: 'is_active',
}

export async function downloadTemplate(refs: { institutions: Inst[]; jobTitles: JobTitle[]; designations: Designation[] }) {
  const X = await getXLSX()
  const wb = X.utils.book_new()
  const ws = X.utils.aoa_to_sheet([
    [...HEADERS],
    ['A0001', '王小明', '', '中文', refs.institutions[0]?.code ?? '3C', refs.jobTitles[0]?.name ?? '照服員', '', '2025-03-01', '1990-05-20', '在職'],
    ['A0002', '阮氏花', 'Nguyễn Thị Hoa', '越南', refs.institutions[0]?.code ?? '3C', refs.jobTitles[0]?.name ?? '照服員', '感管專責', '114/7/1', '', '在職'],
  ])
  ws['!cols'] = HEADERS.map((h) => ({ wch: h === '任務身分' ? 22 : 14 }))
  X.utils.book_append_sheet(wb, ws, '名冊')
  const guide = X.utils.aoa_to_sheet([
    ['名冊匯入說明'],
    ['1. 以「工號」為準：名冊沒有這個工號就新增，已經有就更新。第 2、3 列是範例，請刪除後再填。'],
    ['2. 必填：工號、姓名、機構。工號只能有英文和數字。'],
    [`3. 機構：填代碼或名稱皆可，例如 ${refs.institutions.slice(0, 6).map((i) => `${i.code}（${i.short_name}）`).join('、')}…`],
    [`4. 職務類別可填：${refs.jobTitles.map((j) => j.name).join('、')}`],
    [`5. 任務身分可填：${refs.designations.map((d) => d.name).join('、')}；多個用「、」分隔。這一欄有填（或整欄留空）會整組取代原本的設定。`],
    ['6. 語言：中文、越南、印尼（空白＝中文）。外籍同仁可另填母語姓名。'],
    ['7. 日期：西元 2025-03-01、2025/3/1 或民國 114/3/1、1140301 皆可。'],
    ['8. 在職狀態填「離職」會一併停用該員的登入帳號；空白或「在職」＝在職。'],
  ])
  guide['!cols'] = [{ wch: 100 }]
  X.utils.book_append_sheet(wb, guide, '說明')
  const out = X.write(wb, { type: 'array', bookType: 'xlsx' })
  downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), '人員名冊_匯入範本.xlsx')
}

async function parseFile(file: File): Promise<{ rows: ImportRow[]; problem?: string }> {
  const X = await getXLSX()
  const wb = X.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames.find((n: string) => n !== '說明') ?? wb.SheetNames[0]]
  const aoa: unknown[][] = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
  const hIdx = aoa.findIndex((r) => r.some((c) => String(c).trim() === '工號' || String(c).trim() === '員工編號'))
  if (hIdx < 0) return { rows: [], problem: '找不到「工號」欄位，請使用匯入範本的格式。' }
  const head = aoa[hIdx].map((c) => KEY[String(c).trim()])
  const rows: ImportRow[] = []
  for (let i = hIdx + 1; i < aoa.length; i++) {
    const r = aoa[i]
    if (r.every((c) => String(c ?? '').trim() === '')) continue
    const o: Record<string, unknown> = { row: i + 1 }
    head.forEach((k, ci) => {
      if (!k) return
      const v = r[ci]
      o[k] = k === 'hire_date' || k === 'birth_date' ? normalizeDate(v) : String(v ?? '').trim()
    })
    if (String(o.display_name ?? '').startsWith('範例')) continue
    rows.push(o as unknown as ImportRow)
  }
  if (!head.includes('designations')) rows.forEach((r) => delete r.designations) // 沒這欄＝不動任務身分
  return { rows }
}

export default function ImportDialog({ refs, onClose, onDone }: {
  refs: { institutions: Inst[]; jobTitles: JobTitle[]; designations: Designation[] }
  onClose: () => void; onDone: () => void
}) {
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [fileName, setFileName] = useState('')
  const [results, setResults] = useState<ImportResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const pick = async (f: File) => {
    setErr(''); setResults(null); setFileName(f.name)
    try {
      const { rows, problem } = await parseFile(f)
      if (problem) return setErr(problem)
      if (!rows.length) return setErr('檔案裡沒有資料列。')
      setRows(rows)
    } catch (e) { setErr('讀取檔案失敗：' + String((e as Error).message ?? e)) }
  }
  const run = async () => {
    if (!rows) return
    setBusy(true); setErr('')
    try { setResults(await importStaff(rows)); onDone() } catch (e) { setErr('匯入失敗：' + String((e as Error).message ?? e)) }
    setBusy(false)
  }
  const okN = results?.filter((r) => r.ok).length ?? 0
  const bad = results?.filter((r) => !r.ok) ?? []

  const exportErrors = async () => {
    const X = await getXLSX()
    const ws = X.utils.aoa_to_sheet([['Excel 列號', '工號', '問題'], ...bad.map((b) => [b.row, b.employee_no, b.message])])
    ws['!cols'] = [{ wch: 10 }, { wch: 12 }, { wch: 90 }]
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '未匯入')
    downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]), '名冊匯入_錯誤列.xlsx')
  }

  return (
    <Modal title="匯入人員名冊" onClose={onClose}>
      {!results ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">以工號為準：名冊沒有的會新增，已有的會更新。只會匯入您有權限管理的機構。</p>
          <Button variant="outline" size="sm" onClick={() => downloadTemplate(refs).catch((e) => setErr(String(e.message)))}>
            <Download className="size-4" />下載匯入範本
          </Button>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-brand-200 bg-brand-50/50 py-6 text-sm font-medium text-brand-700">
            <Upload className="size-5" />{fileName || '選擇 Excel 檔案'}
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f) }} />
          </label>
          {rows && (
            <div>
              <p className="mb-2 text-sm">讀到 <b>{rows.length}</b> 列，前 5 列預覽：</p>
              <div className="overflow-x-auto rounded-lg border border-line text-xs">
                <table className="w-full">
                  <thead className="bg-surface-muted text-ink-muted"><tr><th className="p-2 text-left">列</th><th className="p-2 text-left">工號</th><th className="p-2 text-left">姓名</th><th className="p-2 text-left">機構</th><th className="p-2 text-left">職務</th><th className="p-2 text-left">任務身分</th></tr></thead>
                  <tbody>{rows.slice(0, 5).map((r) => (
                    <tr key={r.row} className="border-t border-line"><td className="p-2">{r.row}</td><td className="p-2">{r.employee_no}</td><td className="p-2">{r.display_name}</td><td className="p-2">{r.institution}</td><td className="p-2">{r.job_title}</td><td className="p-2">{r.designations}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )}
          {err && <p className="text-sm text-brand-700">{err}</p>}
          <Button className="w-full" disabled={!rows} loading={busy} onClick={run}>開始匯入</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm">完成：成功 <b className="text-green-700">{okN}</b> 列
            （新增 {results.filter((r) => r.action === '新增').length}、更新 {results.filter((r) => r.action === '更新').length}），
            未匯入 <b className={bad.length ? 'text-brand-700' : ''}>{bad.length}</b> 列。</p>
          {bad.length > 0 && (
            <>
              <div className="max-h-72 overflow-y-auto rounded-lg border border-line text-xs">
                <table className="w-full">
                  <thead className="sticky top-0 bg-surface-muted text-ink-muted"><tr><th className="p-2 text-left">Excel 列</th><th className="p-2 text-left">工號</th><th className="p-2 text-left">問題</th></tr></thead>
                  <tbody>{bad.map((b) => (
                    <tr key={b.row} className="border-t border-line align-top"><td className="p-2">{b.row}</td><td className="p-2">{b.employee_no}</td><td className="p-2 text-brand-700">{b.message}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="text-xs text-ink-muted">修正這些列後再匯入一次即可，已成功的列重複匯入只會更新、不會重複。</p>
              <Button variant="outline" size="sm" onClick={exportErrors}><Download className="size-4" />下載錯誤清單</Button>
            </>
          )}
          <Button className="w-full" onClick={onClose}>完成</Button>
        </div>
      )}
    </Modal>
  )
}
