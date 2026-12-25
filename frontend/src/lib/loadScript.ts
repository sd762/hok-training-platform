/** 需要時才從 CDN 載入大型函式庫（例：Excel 讀寫），避免拖慢首頁 */
const pending: Record<string, Promise<void>> = {}

export function loadScript(globalName: string, src: string): Promise<void> {
  const w = window as unknown as Record<string, unknown>
  if (w[globalName]) return Promise.resolve()
  pending[src] ??= new Promise<void>((ok, fail) => {
    const s = document.createElement('script')
    s.src = src
    s.onload = () => ok()
    s.onerror = () => { delete pending[src]; fail(new Error('無法載入元件，請確認網路後再試一次')) }
    document.head.appendChild(s)
  })
  return pending[src]
}

export const XLSX_SRC = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getXLSX(): Promise<any> {
  await loadScript('XLSX', XLSX_SRC)
  return (window as unknown as { XLSX: unknown }).XLSX
}

/** 下載檔案 */
export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
