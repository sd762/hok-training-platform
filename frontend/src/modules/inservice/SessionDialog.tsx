// 開課／修改場次
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { oneLine, type Row } from './api'
import { saveSession, type Session, type SessionInput } from './sessionsApi'

const pad = (n: number) => String(n).padStart(2, '0')
/** 現行簽到單的上課時間都是 12:30 開始，結束時間用時數推算 */
function initial(row: Row, year: number): SessionInput {
  const now = new Date(), end = 12 * 60 + 30 + Math.round(Number(row.hours) * 60)
  const lecturer = oneLine(row.lecturer)
  return {
    title: oneLine(row.title), lecturer: row.names ? `${lecturer} ${row.names}` : lecturer, hours: Number(row.hours), location: '',
    held_on: now.getFullYear() - 1911 === year ? `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` : '',
    start_time: '12:30', end_time: end < 24 * 60 ? `${pad(Math.floor(end / 60))}:${pad(end % 60)}` : '23:59',
  }
}

export default function SessionDialog({ row, year, session, onClose, onDone }: {
  row: Row; year: number; session?: Session; onClose: () => void; onDone: (id: number) => void
}) {
  const [v, setV] = useState<SessionInput>(() => session
    ? { title: session.title, held_on: session.held_on, start_time: session.start_time, end_time: session.end_time, location: session.location, lecturer: session.lecturer, hours: Number(session.hours) }
    : initial(row, year))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof SessionInput) => (e: React.ChangeEvent<HTMLInputElement>) => setV((o) => ({ ...o, [k]: e.target.value }))
  const locked = !!session?.signed

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { onDone(await saveSession(row.id!, { ...v, hours: Number(v.hours) }, session?.id)) } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <Modal title={session ? '修改開課資料' : `開課：${oneLine(row.title)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <label className="block">課程名稱<Input className="mt-1" required value={v.title} onChange={set('title')} /></label>
        <label className="block">上課日期<Input className="mt-1" type="date" required disabled={locked} min={`${year + 1911}-01-01`} max={`${year + 1911}-12-31`} value={v.held_on} onChange={set('held_on')} />
          {locked && <span className="mt-1 block text-ink-muted">已經有人簽到，日期不能再改。</span>}</label>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">開始<Input className="mt-1" type="time" required value={v.start_time} onChange={set('start_time')} /></label>
          <label className="block">結束<Input className="mt-1" type="time" required value={v.end_time} onChange={set('end_time')} /></label>
          <label className="block">時數<Input className="mt-1" type="number" required min="0.5" max="24" step="0.5" value={v.hours} onChange={set('hours')} /></label>
        </div>
        <label className="block">上課地點<Input className="mt-1" value={v.location} onChange={set('location')} /></label>
        <label className="block">講師<Input className="mt-1" required value={v.lecturer} onChange={set('lecturer')} /></label>
        <p className="text-ink-muted">同仁可以在上課前 30 分鐘到下課後 1 小時之間簽到。</p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button loading={busy}>{session ? '儲存' : '開課'}</Button></div>
      </form>
    </Modal>
  )
}
