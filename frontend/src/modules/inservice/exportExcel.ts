// 內訓課程計畫表匯出：版面照現行「清福長照集團機構內部教育訓練公版(確定版)」各類別的工作表。
import { downloadBlob, loadScript } from '@/lib/loadScript'
import { hoursText, oneLine, totalHours, type InstPlan, type Item, type Refs } from './api'

const EXCELJS_SRC = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'
const FONT = 'DFKai-SB' // 標楷體
const thin = { style: 'thin', color: { argb: 'FF000000' } }
const BORDER = { top: thin, left: thin, bottom: thin, right: thin }
const fill = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })

interface Style { name: number; year: number; purpose: number; purposeHeight: number; head: number; body: number; lecturerWidth: number; total: string }
/** 三類機構現行表格的字級不同 */
const STYLES: Record<string, Style> = {
  nursing_home: { name: 20, year: 20, purpose: 14, purposeHeight: 207, head: 13, body: 16, lecturerWidth: 24, total: '合計課程數' },
  elder_care: { name: 20, year: 18, purpose: 16, purposeHeight: 250.5, head: 16, body: 16, lecturerWidth: 24, total: '合計課程數:' },
  corporate: { name: 18, year: 18, purpose: 14, purposeHeight: 207, head: 13, body: 13, lecturerWidth: 20, total: '合計課程數' },
}

/** 估計文字在欄內折成幾行（全形字約為字級/11 的兩倍寬） */
function lines(text: string, width: number, size: number) {
  return text.split('\n').reduce((n, part) => {
    const w = [...part].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 2 : 1), 0) * (size / 11)
    return n + Math.max(1, Math.ceil(w / (width - 1)))
  }, 0)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function put(ws: any, ref: string, value: unknown, size: number, o: { bold?: boolean; left?: boolean; border?: boolean; fill?: string } = {}) {
  const c = ws.getCell(ref)
  c.value = value
  c.font = { name: FONT, size, bold: !!o.bold, color: { argb: 'FF000000' } }
  c.alignment = { horizontal: o.left ? 'left' : 'center', vertical: 'middle', wrapText: true }
  if (o.border) c.border = BORDER
  if (o.fill) c.fill = fill(o.fill)
}

export function buildInstSheet(wb: any, p: InstPlan, year: number, withNames: boolean) {
  const s = STYLES[p.category] ?? STYLES.elder_care
  const ws = wb.addWorksheet(p.short_name, {
    pageSetup: {
      paperSize: 9, orientation: 'portrait', horizontalCentered: true, fitToPage: true, fitToWidth: 1, fitToHeight: 1,
      margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0, footer: 0 },
    },
  })
  const widths = [56, 13, 12.6, s.lecturerWidth]
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w })
  const total = widths.reduce((a, b) => a + b, 0)

  put(ws, 'A1', p.full_name, s.name); ws.mergeCells('A1:D1'); ws.getRow(1).height = lines(p.full_name, total, s.name) * s.name * 1.5
  put(ws, 'A2', `${year} 年度院內課程計畫表`, s.year, { bold: true }); ws.mergeCells('A2:D2'); ws.getRow(2).height = s.year * 1.5
  put(ws, 'A3', p.purpose, s.purpose, { left: true }); ws.mergeCells('A3:D3')
  ws.getRow(3).height = Math.max(s.purposeHeight, Math.min(409, lines(p.purpose, total, s.purpose) * s.purpose * 1.4))
  ;['課 題', '上課日期', '時 間', '講 師'].forEach((t, i) => {
    const col = 'ABCD'[i]
    put(ws, `${col}4`, t, s.head, { border: true, fill: 'FFCFE2F3' }); ws.mergeCells(`${col}4:${col}5`)
  })
  let r = 6
  for (const row of p.rows) {
    const lecturer = withNames && row.names ? `${row.lecturer}\n${row.names}` : row.lecturer
    put(ws, `A${r}`, row.title, s.body, { border: true })
    put(ws, `B${r}`, `${row.month}月  日`, s.body, { border: true })
    put(ws, `C${r}`, hoursText(row.hours), s.body, { border: true })
    put(ws, `D${r}`, lecturer, s.body, { border: true })
    ws.getRow(r).height = Math.max(lines(row.title, widths[0], s.body), lines(lecturer, widths[3], s.body)) * s.body * 1.35 + 4
    r++
  }
  put(ws, `A${r}`, `${s.total}${totalHours(p.rows)}小時`, s.body, { border: true }); ws.mergeCells(`A${r}:D${r}`)
  ws.getRow(r).height = s.body * 1.6
}

export function buildMasterSheet(wb: any, items: Item[], refs: Refs, year: number, describe: (i: Item) => string) {
  const ws = wb.addWorksheet('總表', { pageSetup: { paperSize: 9, orientation: 'landscape', horizontalCentered: true, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
  const n = refs.cats.length
  const col = (i: number) => String.fromCharCode(69 + i) // E 起為各類別
  const last = col(n - 1)
  ;[55.5, 14, 12.6, 30, ...refs.cats.map(() => 8.1)].forEach((w, i) => { ws.getColumn(i + 1).width = w })
  put(ws, 'A1', '清福長照集團', 13, { bold: true }); ws.mergeCells(`A1:${last}1`)
  put(ws, 'A2', `${year}年年度院內課程計畫表`, 13, { bold: true }); ws.mergeCells(`A2:${last}2`)
  ;['課 題', '預計上課月份', '時 間', '講 師'].forEach((t, i) => {
    const c = 'ABCD'[i]
    put(ws, `${c}3`, t, 13, { border: true, fill: 'FFCFE2F3' }); ws.mergeCells(`${c}3:${c}4`)
  })
  put(ws, 'E3', '機構課程類別', 13, { border: true, fill: 'FFFFF2CC' })
  if (n > 1) ws.mergeCells(`E3:${last}3`)
  refs.cats.forEach((c, i) => put(ws, `${col(i)}4`, c.name, 13, { border: true, fill: 'FFD9EAD3' }))
  let r = 5
  for (const it of items) {
    const who = describe(it)
    put(ws, `A${r}`, oneLine(it.title), 13, { border: true })
    put(ws, `B${r}`, `${it.month}月`, 13, { border: true })
    put(ws, `C${r}`, hoursText(it.hours), 13, { border: true })
    put(ws, `D${r}`, who, 13, { border: true })
    refs.cats.forEach((c, i) => put(ws, `${col(i)}${r}`, it.categories.includes(c.code) ? 'V' : null, 13, { border: true }))
    ws.getRow(r).height = Math.max(lines(oneLine(it.title), 55.5, 13), lines(who, 30, 13)) * 17.5 + 4
    r++
  }
  put(ws, `A${r}`, '合計課程數', 13, { border: true }); ws.mergeCells(`A${r}:D${r}`)
  refs.cats.forEach((c, i) => put(ws, `${col(i)}${r}`, items.filter((it) => it.categories.includes(c.code)).length, 13, { bold: true, border: true }))
}

async function save(fill: (wb: any) => void, filename: string) {
  await loadScript('ExcelJS', EXCELJS_SRC)
  const wb = new (window as any).ExcelJS.Workbook()
  fill(wb)
  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename)
}

export function exportInstPlans(plans: InstPlan[], year: number, withNames: boolean) {
  const who = plans.length === 1 ? plans[0].short_name : '各機構'
  return save((wb) => plans.forEach((p) => buildInstSheet(wb, p, year, withNames)), `${year}年度院內課程計畫表_${who}.xlsx`)
}
export function exportMaster(items: Item[], refs: Refs, year: number, describe: (i: Item) => string) {
  return save((wb) => buildMasterSheet(wb, items, refs, year, describe), `${year}年度內訓公版總表.xlsx`)
}
