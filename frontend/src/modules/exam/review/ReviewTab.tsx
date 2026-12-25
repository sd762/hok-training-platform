import { useCallback, useEffect, useState } from 'react'
import { ImageIcon, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { cleanSnapshots, fetchReviewQueue, fetchSnapshotUrl, review, type ReviewAttempt } from './api'

const EVENT_LABELS: Record<string, string> = {
  warning: '人臉消失警告', scheduled: '定期存證', tab_switch: '離開畫面警告', no_detector: '人臉偵測未啟動，只有定期存證',
}
const time = (iso: string) => new Date(iso).toLocaleString('zh-TW', { hour12: false })

export default function ReviewTab() {
  const [list, setList] = useState<ReviewAttempt[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [photo, setPhoto] = useState('')
  const [asking, setAsking] = useState<{ a: ReviewAttempt; action: 'flag' | 'void' } | null>(null)
  const [note, setNote] = useState('')

  const reload = useCallback(async () => {
    try { setList(await fetchReviewQueue()) } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { reload(); cleanSnapshots().catch(() => {}) }, [reload])

  const act = async (a: ReviewAttempt, action: 'confirm' | 'flag' | 'void', reason?: string) => {
    setBusy(a.id); setError('')
    try {
      await review(a.id, action, reason)
      setAsking(null)
      if (action === 'confirm') cleanSnapshots().catch(() => {})
    } catch (e) { setError((e as Error).message) }
    await reload()
    setBusy(null)
  }
  const ask = (a: ReviewAttempt, action: 'flag' | 'void') => { setNote(''); setAsking({ a, action }) }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">及格的作答要在這裡核對監考紀錄。確認通過後才算完成該階段，監考照片會一併刪除；有疑問就標記存疑，照片會保留。</p>
      {error && <p role="alert" className="rounded-lg bg-status-fail/5 p-3 text-sm text-status-fail">{error}</p>}
      {!list ? !error && <p className="text-ink-muted"><Loader2 className="mr-2 inline size-5 animate-spin" aria-hidden />載入中…</p>
        : !list.length && <Card className="p-6 text-center text-ink-muted">目前沒有待審查的作答</Card>}
      {list?.map((a) => (
        <Card key={a.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium">{a.staff?.display_name}（{a.staff?.employee_no}）· {a.staff?.institutions?.short_name} · {a.exam_defs?.title}</p>
              <p className="mt-1 text-sm text-ink-muted">得分 {a.score} · 送出時間 {time(a.submitted_at)}</p>
              {a.review_note && <p className="mt-1 text-sm text-status-flagged">存疑原因：{a.review_note}</p>}
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${a.status === 'flagged' ? 'bg-status-flagged/10 text-status-flagged' : 'bg-status-pending/10 text-status-pending'}`}>
              {a.status === 'flagged' ? '存疑保留' : '待核對'}
            </span>
          </div>
          <div className="mt-4 text-sm">
            <p className="font-medium text-ink-muted">監考紀錄（{a.exam_events.length}）</p>
            {!a.exam_events.length && <p className="mt-1 text-status-pending">沒有任何監考照片或事件，請留意是否為本人作答。</p>}
            <ul className="mt-1">
              {a.exam_events.map((e) => (
                <li key={e.id} className="flex min-h-9 items-center gap-2 text-ink-muted">
                  {time(e.occurred_at)} · {EVENT_LABELS[e.event_type] ?? e.event_type}
                  {e.storage_path ? (
                    <Button size="sm" variant="ghost" onClick={() => fetchSnapshotUrl(e.storage_path!).then(setPhoto, (x) => setError((x as Error).message))}>
                      <ImageIcon className="size-4" aria-hidden />看照片
                    </Button>
                  ) : e.event_type !== 'no_detector' && '（沒有照片）'}
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4 flex gap-2">
            <Button size="sm" loading={busy === a.id} onClick={() => act(a, 'confirm')}>{a.status === 'flagged' ? '維持通過' : '確認通過'}</Button>
            {a.status === 'flagged'
              ? <Button size="sm" variant="danger" disabled={busy === a.id} onClick={() => ask(a, 'void')}>作廢重考</Button>
              : <Button size="sm" variant="outline" disabled={busy === a.id} onClick={() => ask(a, 'flag')}>標記存疑</Button>}
          </div>
        </Card>
      ))}
      {asking && (
        <Modal title={asking.action === 'flag' ? '標記存疑' : '作廢重考'} onClose={() => setAsking(null)}>
          <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); act(asking.a, asking.action, note) }}>
            <p>{asking.a.staff?.display_name} · {asking.a.exam_defs?.title}{asking.action === 'void' && '。作廢後要重考，不扣考試次數。'}</p>
            <label className="block">原因（必填）<Input className="mt-1" value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></label>
            <Button type="submit" size="sm" disabled={!note.trim()} loading={busy === asking.a.id}>確定</Button>
          </form>
        </Modal>
      )}
      {photo && (
        <button aria-label="關閉照片" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4" onClick={() => setPhoto('')}>
          <img src={photo} alt="監考快照" className="max-h-[80vh] max-w-full rounded-lg" />
        </button>
      )}
    </div>
  )
}
