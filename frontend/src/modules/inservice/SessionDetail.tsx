// 單場課程：簽到名單、教材、照片、列印、結案（管理帳號）
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, FileText, Loader2, Printer, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import type { InstPlan, Row } from './api'
import { photoHtml, printHtml, signInHtml } from './printSheets'
import SessionDialog from './SessionDialog'
import {
  ACCEPT, closeSession, deleteSession, fileUrl, loadDetail, removeFile, reopenSession, rocDate, timeRange, uploadFile,
  type CourseFile, type Detail, type FileKind, type Session,
} from './sessionsApi'

const hm = (iso: string) => new Date(iso).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' })
type Ask = { title: string; text: string; ok: string; danger?: boolean; needNote?: boolean; run: (note: string) => Promise<unknown>; leave?: boolean }

export default function SessionDetail({ session: s, inst, row, year, onBack, onChanged }: {
  session: Session; inst: InstPlan; row: Row; year: number; onBack: () => void; onChanged: () => Promise<void>
}) {
  const [d, setD] = useState<Detail | null>(null)
  const [photos, setPhotos] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [ask, setAsk] = useState<Ask | null>(null)
  const edit = s.can_edit && !s.closed

  const reload = useCallback(async () => {
    const next = await loadDetail(s.id)
    setD(next)
    const pics = next.files.filter((f) => f.kind === 'photo')
    const urls = await Promise.all(pics.map((f) => fileUrl(f).catch(() => '')))
    setPhotos(Object.fromEntries(pics.map((f, i) => [f.id, urls[i]])))
  }, [s.id])
  useEffect(() => { reload().catch((e) => setError((e as Error).message)) }, [reload])

  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const upload = (kind: FileKind, files: FileList | null) => {
    const list = [...(files ?? [])]
    if (!list.length) return
    act(`up-${kind}`, async () => {
      try { for (const f of list) await uploadFile(s.id, kind, f) } finally { await reload(); await onChanged() }
    })
  }
  const printSign = () => act('print', async () => {
    const now = await loadDetail(s.id) // 印之前重新讀取，名單才是最新的
    setD(now)
    await printHtml(`簽到單_${s.title}`, signInHtml(inst.full_name, year, s, now))
  })
  const printPhotos = () => act('print', async () => {
    const urls = await Promise.all(d!.files.filter((f) => f.kind === 'photo').map((f) => fileUrl(f)))
    await printHtml(`照片佐證_${s.title}`, photoHtml(inst.full_name, s, urls))
  })
  const askRemove = (f: CourseFile) => setAsk({
    title: '刪除檔案', text: `刪除「${f.file_name}」？刪除後無法復原。`, ok: '刪除', danger: true,
    run: async () => { await removeFile(f); await reload(); await onChanged() },
  })

  const files = (kind: FileKind) => d?.files.filter((f) => f.kind === kind) ?? []
  const uploader = (kind: FileKind, label: string) => edit && (
    <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      {busy === `up-${kind}` ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}{label}
      <input type="file" className="sr-only" multiple accept={ACCEPT[kind]} disabled={!!busy} onChange={(e) => { upload(kind, e.target.files); e.target.value = '' }} />
    </label>
  )
  const fileList = (kind: FileKind, empty: string) => files(kind).length
    ? <ul className="divide-y divide-line text-sm">{files(kind).map((f) => (
        <li key={f.id} className="flex items-center gap-2 py-2">
          <FileText className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <button className="min-w-0 flex-1 truncate text-left text-brand-600 hover:underline" onClick={() => act('open', async () => { location.href = await fileUrl(f, true) })}>{f.file_name}</button>
          {edit && <button aria-label={`刪除 ${f.file_name}`} className="rounded p-1.5 text-ink-muted hover:bg-surface-muted" onClick={() => askRemove(f)}><Trash2 className="size-4" aria-hidden /></button>}
        </li>))}</ul>
    : <p className="text-sm text-ink-muted">{empty}</p>

  return (
    <div className="space-y-6">
      <div>
        <button onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"><ArrowLeft className="size-4" aria-hidden />回課程清單</button>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{s.title}{s.closed && <span className="ml-2 rounded bg-green-100 px-2 py-0.5 text-sm font-normal text-green-800">已結案</span>}</h2>
            <p className="mt-1 text-sm text-ink-muted">{inst.short_name}　{rocDate(s.held_on)}　{timeRange(s)}　{Number(s.hours)} 小時{s.location && `　${s.location}`}　講師：{s.lecturer}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {edit && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>修改</Button>}
            {edit && !!d && !d.signed.length && !d.files.length && <Button size="sm" variant="outline" onClick={() => setAsk({ title: '刪除這場課', text: '這場課還沒有簽到和檔案，刪除後可以重新開課。', ok: '刪除', danger: true, leave: true, run: () => deleteSession(s.id) })}>刪除</Button>}
            {s.can_close && !s.closed && <Button size="sm" onClick={() => setAsk({ title: '結案', text: '結案後不能再簽到、修改或上傳。需要補資料時可以重新開啟。', ok: '結案', run: () => closeSession(s.id) })}>結案</Button>}
            {s.can_close && s.closed && <Button size="sm" variant="outline" onClick={() => setAsk({ title: '重新開啟', text: '請填寫重新開啟的原因。', ok: '重新開啟', needNote: true, run: (n) => reopenSession(s.id, n) })}>重新開啟</Button>}
          </div>
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!d ? !error && <p className="py-6 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</p> : (
        <>
          <section className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-auto font-semibold">簽到　{d.signed.length} 人</h3>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('refresh', reload)}>重新整理</Button>
              <Button size="sm" disabled={!!busy} onClick={printSign}><Printer className="size-4" aria-hidden />列印簽到單</Button>
            </div>
            {d.signed.length > 0 && <ul className="flex flex-wrap gap-2 text-sm">{d.signed.map((p) => <li key={p.employee_no} className="rounded-lg bg-surface-muted px-3 py-1.5">{p.name}<span className="ml-2 text-ink-muted">{hm(p.at)}</span></li>)}</ul>}
            {d.unsigned.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer text-brand-600">還沒簽到 {d.unsigned.length} 人</summary>
                <p className="mt-2 leading-relaxed text-ink-muted">{d.unsigned.map((p) => p.name).join('、')}</p></details>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-2"><h4 className="mr-auto text-sm font-medium">手簽的簽到單掃描檔</h4>{uploader('signin', '上傳掃描檔')}</div>
            {fileList('signin', '沒有上傳。沒有工號帳號的人可以在印出的簽到單上手簽，再拍照或掃描上傳。')}
          </section>
          <section className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">教材</h3>{uploader('material', '上傳教材')}</div>
            {fileList('material', '還沒有教材。可上傳 PDF、PPT，每個檔案 50MB 以內，同仁看得到。')}
          </section>
          <section className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-auto font-semibold">照片佐證　{files('photo').length} 張</h3>
              {uploader('photo', '上傳照片')}
              {files('photo').length > 0 && <Button size="sm" disabled={!!busy} onClick={printPhotos}><Printer className="size-4" aria-hidden />列印照片佐證</Button>}
            </div>
            {files('photo').length > 0 ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{files('photo').map((f) => (
                <li key={f.id} className="relative overflow-hidden rounded-lg border border-line bg-surface-muted">
                  {photos[f.id] ? <img src={photos[f.id]} alt={f.file_name} className="aspect-[4/3] w-full object-cover" /> : <div className="flex aspect-[4/3] items-center justify-center p-2 text-sm text-ink-muted">{f.id in photos ? '照片無法載入' : '載入中…'}</div>}
                  {edit && <button aria-label={`刪除 ${f.file_name}`} className="absolute right-2 top-2 rounded-lg bg-surface p-2 text-ink shadow" onClick={() => askRemove(f)}><Trash2 className="size-4" aria-hidden /></button>}
                </li>))}</ul>
            ) : <p className="text-sm text-ink-muted">還沒有照片。列印時每頁 2 張。</p>}
          </section>
        </>
      )}
      {editing && <SessionDialog row={row} year={year} session={{ ...s, signed: d?.signed.length ?? s.signed }} onClose={() => setEditing(false)} onDone={() => { setEditing(false); onChanged() }} />}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} onDone={async () => { setAsk(null); if (ask.leave) onBack(); await onChanged() }} />}
    </div>
  )
}

function AskDialog({ ask, onClose, onDone }: { ask: Ask; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await ask.run(note.trim()); onDone() } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <Modal title={ask.title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm">{ask.text}</p>
        {ask.needNote && <Input aria-label="原因" required value={note} onChange={(e) => setNote(e.target.value)} />}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>取消</Button><Button variant={ask.danger ? 'danger' : 'primary'} loading={busy}>{ask.ok}</Button></div>
      </form>
    </Modal>
  )
}
