// 比較「母本算出來的計畫表」和「機構目前的計畫表」
import { hoursText, oneLine, type InstPlan, type Row } from './api'

export interface Change { kind: 'add' | 'remove' | 'edit' | 'purpose' | 'keep'; title: string; details: { label: string; from: string; to: string }[] }

export function diffPlan(next: Row[], purpose: string, current: InstPlan | undefined, opened: Set<number>): Change[] {
  const cur = new Map((current?.rows ?? []).map((r) => [r.item_id, r]))
  const out: Change[] = []
  for (const n of next) {
    const c = cur.get(n.item_id)
    cur.delete(n.item_id)
    const label = `${n.month}月　${oneLine(n.title)}`
    if (!c) { out.push({ kind: 'add', title: label, details: [] }); continue }
    const details = [
      { label: '課題', from: oneLine(c.title), to: oneLine(n.title) },
      { label: '月份', from: `${c.month}月`, to: `${n.month}月` },
      { label: '時數', from: hoursText(c.hours), to: hoursText(n.hours) },
      { label: '講師', from: oneLine(c.lecturer), to: oneLine(n.lecturer) },
      { label: '同月順序', from: String(c.sort_order), to: String(n.sort_order) },
    ].filter((d) => d.from !== d.to)
    if (details.length || c.title !== n.title || c.lecturer !== n.lecturer) {
      // 已開課的課，套用時保持原樣
      if (opened.has(c.id!)) out.push({ kind: 'keep', title: `${c.month}月　${oneLine(c.title)}`, details: [] })
      else out.push({ kind: 'edit', title: label, details })
    }
  }
  for (const c of cur.values()) out.push({ kind: opened.has(c.id!) ? 'keep' : 'remove', title: `${c.month}月　${oneLine(c.title)}`, details: [] })
  if (current && current.purpose !== purpose) out.push({ kind: 'purpose', title: '目的、辦法說明有修改', details: [] })
  return out
}
