// 列印簽到單、照片佐證頁：版面照現行 Word「★院內在職教育簽到單」「★院內在職教育-照片佐證」。
import logo from '@/assets/logo-form.jpg'
import { rocDate, timeRange, type Detail, type Session } from './sessionsApi'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const COLS = 5

const CSS = `@page{size:A4;margin:17mm 19mm}*{box-sizing:border-box}
body{margin:0;font-family:DFKai-SB,BiauKai,'標楷體',serif;font-weight:bold;color:#000;-webkit-print-color-adjust:exact}
.head{position:relative;text-align:center;font-size:18pt;min-height:19mm;padding:3mm 0 0 24mm}
.head img{position:absolute;left:0;top:0;width:22mm}
h1{font-size:20pt;text-align:center;margin:4mm 0 8mm;word-spacing:.35em}
p{font-size:18pt;margin:0 0 2.5mm;line-height:1.35}
table{width:100%;border-collapse:collapse;table-layout:fixed}td{border:1px solid #000}
.sign td{height:11mm;font-size:16pt;text-align:center;padding:0 1mm;overflow-wrap:anywhere}tr{break-inside:avoid}
.note{font-size:9pt;font-weight:normal;margin-top:2mm}
.page{break-after:page}.page:last-child{break-after:auto}
.photo td{height:108mm;text-align:center;vertical-align:middle;padding:2mm}.photo img{max-width:100%;max-height:103mm;display:block;margin:auto}
.course{text-align:center;margin:3mm 0 4mm}`

const head = (name: string) => `<div class="head"><img src="${new URL(logo, location.href).href}" alt="">${esc(name)}</div>`

export function signInHtml(fullName: string, year: number, s: Session, d: Detail) {
  // 至少 9 列（同現行表格）；已簽到的印姓名，其餘空格可手簽
  const rows = Math.max(9, Math.ceil(d.signed.length / COLS) + 1)
  const cells = Array.from({ length: rows }, (_, r) =>
    `<tr>${Array.from({ length: COLS }, (_, c) => `<td>${esc(d.signed[r * COLS + c]?.name ?? '')}</td>`).join('')}</tr>`).join('')
  return `${head(fullName)}<h1>${year}年 度 院 內 在 職 教 育</h1>
<p>課程名稱：${esc(s.title)}</p><p>上課日期：${rocDate(s.held_on)}</p><p>上課時間：${timeRange(s)}</p>
<p>上課地點：${esc(s.location)}</p><p>講師：${esc(s.lecturer)}</p><p>參與人員簽名：</p>
<table class="sign">${cells}</table>${d.signed.length ? `<div class="note">印出的 ${d.signed.length} 位姓名為本人登入系統簽到，簽到時間留存於系統。</div>` : ''}`
}

export function photoHtml(fullName: string, s: Session, urls: string[]) {
  const pages: string[] = []
  for (let i = 0; i < urls.length; i += 2) {
    pages.push(`<div class="page">${head(fullName)}<p class="course">課程：${esc(s.title)}　成果照片</p>
<table class="photo">${[urls[i], urls[i + 1]].map((u) => `<tr><td>${u ? `<img src="${esc(u)}" alt="">` : ''}</td></tr>`).join('')}</table></div>`)
  }
  return pages.join('')
}

/** 在看不見的框架裡列印，不受網站版面影響 */
export async function printHtml(title: string, body: string) {
  document.getElementById('print-frame')?.remove()
  const f = document.createElement('iframe')
  f.id = 'print-frame'
  f.setAttribute('aria-hidden', 'true')
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(f)
  const doc = f.contentDocument!
  doc.open()
  doc.write(`<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`)
  doc.close()
  const loaded = await Promise.all([...doc.images].map((i) => i.decode().then(() => true, () => false)))
  if (loaded.includes(false)) throw new Error('有照片沒有載入成功，請再按一次列印')
  f.contentWindow!.focus()
  f.contentWindow!.print()
}
