import { supabase } from '@/lib/supabase'
import { friendly } from '../errors'

const BUCKET = 'exam-proctoring'

export interface ReviewAttempt {
  id: number
  score: number | null
  status: 'pending_review' | 'flagged'
  submitted_at: string
  review_note: string | null
  staff: { display_name: string; employee_no: string; institutions: { short_name: string } | null } | null
  exam_defs: { title: string } | null
  exam_events: { id: number; event_type: string; occurred_at: string; storage_path: string | null }[]
}

export async function fetchReviewQueue(): Promise<ReviewAttempt[]> {
  const { data, error } = await supabase
    .from('exam_attempts')
    .select(`id, score, status, submitted_at, review_note,
       staff:staff_id ( display_name, employee_no, institutions ( short_name ) ),
       exam_defs ( title ),
       exam_events ( id, event_type, occurred_at, storage_path )`)
    .in('status', ['pending_review', 'flagged'])
    .order('submitted_at')
    .order('id', { referencedTable: 'exam_events' })
  if (error) throw friendly(error)
  return data as unknown as ReviewAttempt[]
}

export async function fetchSnapshotUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300)
  if (error) throw friendly(error)
  return data.signedUrl
}

export async function review(attemptId: number, action: 'confirm' | 'flag' | 'void', note?: string) {
  const { error } = await supabase.rpc('exam_review', { p_attempt: attemptId, p_action: action, p_note: note ?? null })
  if (error) throw friendly(error)
}

/** 刪除已確認通過者的監考快照（事件紀錄保留）。沒刪成的，下次開啟審查頁會再試。 */
export async function cleanSnapshots(): Promise<void> {
  const { data } = await supabase
    .from('exam_events')
    .select('storage_path, exam_attempts!inner(status)')
    .eq('exam_attempts.status', 'confirmed_passed')
    .not('storage_path', 'is', null)
    .limit(200)
  const paths = (data ?? []).map((r) => r.storage_path as string)
  if (!paths.length) return
  const { data: removed } = await supabase.storage.from(BUCKET).remove(paths)
  const done = (removed ?? []).map((f) => f.name)
  if (done.length) await supabase.rpc('exam_clear_snapshots', { p_paths: done })
}
