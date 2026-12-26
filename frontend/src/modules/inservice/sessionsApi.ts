// 開課紀錄、簽到、檔案：資料存取。一律透過資料庫函式（013），函式內檢查權限。
import { supabase } from '@/lib/supabase'

const BUCKET = 'course-files'
export type FileKind = 'material' | 'photo' | 'signin'

export interface Session {
  id: number; row_id: number; institution_id: number; title: string
  held_on: string; start_time: string; end_time: string; location: string; lecturer: string; hours: number
  closed: boolean
  /** 簽到時間：還沒到／開放中／已過 */
  checkin: 'before' | 'open' | 'after'
  my_signed_at: string | null
  can_edit: boolean; can_close: boolean
  /** 只有管理角色拿得到，同仁為 null */
  signed: number | null; photos: number | null; scans: number | null
  materials: number
}
export type SessionInput = Pick<Session, 'title' | 'held_on' | 'start_time' | 'end_time' | 'location' | 'lecturer' | 'hours'>
export interface CourseFile { id: number; kind: FileKind; path: string; file_name: string }
export interface Person { employee_no: string; name: string }
export interface Detail { files: CourseFile[]; signed: (Person & { at: string })[]; unsigned: Person[] }

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    if (error.code === 'PGRST202') throw new Error('資料庫還沒有開課紀錄的功能，請系統管理者先執行 013_course_sessions.sql')
    if (error.code === '23514' && error.message.includes('violates check constraint')) throw new Error('開課資料不正確，請檢查日期、時間和時數')
    throw new Error(error.message)
  }
  return data as T
}

export const loadSessions = (planId: number) => rpc<Session[]>('course_session_list', { p_plan: planId })
export const loadDetail = (id: number) => rpc<Detail>('course_session_detail', { p_id: id })
export const saveSession = (rowId: number, s: SessionInput, id?: number) => rpc<number>('course_session_save', { p_row: rowId, p: { ...s, id } })
export const deleteSession = (id: number) => rpc<null>('course_session_delete', { p_id: id })
export const closeSession = (id: number) => rpc<null>('course_session_close', { p_id: id })
export const reopenSession = (id: number, note: string) => rpc<null>('course_session_reopen', { p_id: id, p_note: note })
export const checkIn = (id: number) => rpc<string>('course_check_in', { p_id: id })
export const cancelCheckIn = (id: number) => rpc<null>('course_check_in_cancel', { p_id: id })

const TYPES: Record<string, string> = {
  pdf: 'application/pdf', ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
}
export const ACCEPT: Record<FileKind, string> = { material: '.pdf,.ppt,.pptx', photo: 'image/*', signin: '.pdf,image/*' }
const MAX = 50 * 1024 * 1024

/** 手機照片很大，先縮到長邊 1600 像素再上傳 */
async function shrink(file: File): Promise<Blob> {
  let img: ImageBitmap
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch {
    throw new Error(`「${file.name}」無法讀取，請改用 JPG 或 PNG`)
  }
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  img.close()
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error(`「${file.name}」轉檔失敗，請再試一次`))), 'image/jpeg', 0.85))
}

export async function uploadFile(sessionId: number, kind: FileKind, file: File) {
  let ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  let body: Blob = file
  const isImage = file.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic'].includes(ext)
  if (isImage && kind !== 'material') { body = await shrink(file); ext = 'jpg' }
  const allowed = kind === 'material' ? ['pdf', 'ppt', 'pptx'] : kind === 'photo' ? ['jpg'] : ['jpg', 'pdf']
  if (!allowed.includes(ext)) throw new Error(`「${file.name}」格式不支援${kind === 'material' ? '，教材請用 PDF 或 PPT' : ''}`)
  if (body.size > MAX) throw new Error(`「${file.name}」超過 50MB，請先壓縮再上傳`)
  const path = `${sessionId}/${kind}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: TYPES[ext] })
  if (error) throw new Error(`「${file.name}」上傳失敗：${error.message}`)
  try { await rpc<number>('course_file_add', { p_path: path, p_name: file.name }) } catch (e) {
    await supabase.storage.from(BUCKET).remove([path])
    throw e
  }
}
export async function removeFile(f: CourseFile) {
  const path = await rpc<string>('course_file_delete', { p_id: f.id })
  await supabase.storage.from(BUCKET).remove([path]) // 刪不掉只會留下沒人看得到連結的檔案，不影響紀錄
}
/** 限時網址（1 小時）；download 有值時點了直接下載成原檔名 */
export async function fileUrl(f: CourseFile, download = false): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 3600)
  if (error) throw new Error(`「${f.file_name}」無法開啟，請重新整理再試`)
  // 檔名自己接：元件的 download 選項會把中文檔名編碼兩次，下載後變成亂碼
  return download ? `${data.signedUrl}&download=${encodeURIComponent(f.file_name)}` : data.signedUrl
}

export const rocDate = (d: string) => { const [y, m, day] = d.split('-'); return `${Number(y) - 1911}年${m}月${day}日` }
export const timeRange = (s: Session) => `${s.start_time}~${s.end_time}`
