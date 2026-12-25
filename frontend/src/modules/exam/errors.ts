/** 資料庫錯誤轉成看得懂的中文；函式自己丟出的中文訊息照原文顯示 */
export function friendly(e: { code?: string; message: string }): Error {
  if (/[\u4e00-\u9fff]/.test(e.message)) return new Error(e.message)
  if (e.code === '42501' || /row-level security|permission denied/i.test(e.message)) return new Error('您沒有這項操作的權限')
  if (e.code === '23514') return new Error('題目內容不完整：選項至少 2 個，正確答案要在選項範圍內')
  if (/fetch|network/i.test(e.message)) return new Error('網路連線中斷，請稍後再試')
  return new Error(e.message)
}
