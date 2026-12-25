// 應考：全部透過資料庫函式（010）。正解只有送出後的結果才會回傳。
import { supabase } from '@/lib/supabase'
import { friendly } from '../errors'

export type ExamStateCode =
  | 'inactive' | 'all_completed' | 'no_exam' | 'pending_review' | 'flagged' | 'no_hire_date'
  | 'not_due_yet' | 'locked' | 'in_progress' | 'ready'

export interface ExamState {
  state: ExamStateCode
  passed_stage?: '1m' | '3m' | '1y' | null
  exam?: { id: number; title: string; stage_code: string; pass_score: number }
  due_date?: string
  locked_until?: string
  attempts_left?: number
  cycle_no?: number
}

interface RawQuestion {
  question_id: number; type: 'single' | 'multiple'; score: number; text: string; options: string[]
  audio_path: string | null; image_path: string | null; option_images: (string | null)[] | null
}
export interface QuestionView extends RawQuestion {
  audio_url?: string; image_url?: string; option_image_urls?: (string | undefined)[]
}
interface Graded { explanation: string; option_order: number[]; answer_original: number[]; selected_original: number[]; is_correct: boolean }
export type GradedQuestion = QuestionView & Graded

export interface StartResult { attempt_id: number; exam: { title: string }; questions: QuestionView[] }
export interface SubmitResult { score: number; passed: boolean; questions: GradedQuestion[]; retry: ExamState | null }
export type EventType = 'warning' | 'scheduled' | 'tab_switch' | 'no_detector'

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw friendly(error)
  return data as T
}

async function sign(bucket: string, paths: string[]): Promise<Map<string, string>> {
  const list = [...new Set(paths)]
  if (!list.length) return new Map()
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(list, 3600)
  if (error) throw friendly(error)
  return new Map((data ?? []).filter((d) => d.path && d.signedUrl).map((d) => [d.path!, d.signedUrl!]))
}

async function withMedia<T extends RawQuestion>(questions: T[]): Promise<(T & QuestionView)[]> {
  const [audio, image] = await Promise.all([
    sign('exam-audio', questions.flatMap((q) => (q.audio_path ? [q.audio_path] : []))),
    sign('exam-images', questions.flatMap((q) => [q.image_path, ...(q.option_images ?? [])].filter((p): p is string => !!p))),
  ])
  return questions.map((q) => ({
    ...q,
    audio_url: q.audio_path ? audio.get(q.audio_path) : undefined,
    image_url: q.image_path ? image.get(q.image_path) : undefined,
    option_image_urls: q.option_images?.map((p) => (p ? image.get(p) : undefined)),
  }))
}

export const fetchMyStatus = () => rpc<ExamState>('exam_my_status')

export async function startExam(): Promise<StartResult> {
  const r = await rpc<StartResult>('exam_start')
  return { ...r, questions: await withMedia(r.questions) }
}

export async function submitExam(attemptId: number, answers: number[][]): Promise<SubmitResult> {
  const r = await rpc<SubmitResult>('exam_submit', { p_attempt: attemptId, p_answers: answers })
  // 已經送出成功：圖片、音檔載不到也要讓本人看到分數
  return { ...r, questions: await withMedia(r.questions).catch(() => r.questions) }
}

/** 監考事件：先存快照再回報。快照存不進去（網路慢、分頁被隱藏）也照樣回報事件。 */
export async function reportEvent(attemptId: number, type: EventType, photo?: Blob): Promise<{ aborted: boolean }> {
  let path: string | null = null
  if (photo) {
    const name = `${attemptId}/${Date.now()}-${type}.jpg`
    const upload = supabase.storage.from('exam-proctoring').upload(name, photo, { contentType: 'image/jpeg' })
      .then(({ error }) => !error, () => false)
    const timeout = new Promise<boolean>((ok) => setTimeout(() => ok(false), 4000))
    if (await Promise.race([upload, timeout])) path = name
  }
  return rpc('exam_report_event', { p_attempt: attemptId, p_type: type, p_path: path })
}
