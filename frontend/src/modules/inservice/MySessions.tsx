// 我的課程（個人帳號）：簽到、下載教材。介面依同仁語言顯示；越南文、印尼文為初版翻譯，上線前請母語同仁確認。
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, FileText, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import type { StaffInfo } from '@/lib/roles'
import type { Plan } from './api'
import { cancelCheckIn, checkIn, fileUrl, loadDetail, loadSessions, timeRange, type CourseFile, type Session } from './sessionsApi'

type Lang = StaffInfo['langCode']
const T = {
  loading: { 'zh-TW': '載入中…', vi: 'Đang tải…', id: 'Memuat…' },
  none: { 'zh-TW': '目前沒有開課紀錄。', vi: 'Hiện chưa có buổi học nào.', id: 'Belum ada kelas.' },
  sign: { 'zh-TW': '簽到', vi: 'Điểm danh', id: 'Absen' },
  signed: { 'zh-TW': '已簽到', vi: 'Đã điểm danh', id: 'Sudah absen' },
  cancel: { 'zh-TW': '按錯了，取消簽到', vi: 'Bấm nhầm, hủy điểm danh', id: 'Salah tekan, batalkan absen' },
  before: { 'zh-TW': '上課前 30 分鐘開放簽到', vi: 'Mở điểm danh trước giờ học 30 phút', id: 'Absen dibuka 30 menit sebelum kelas' },
  missed: { 'zh-TW': '沒有線上簽到紀錄', vi: 'Không có điểm danh trực tuyến', id: 'Tidak ada absen online' },
  material: { 'zh-TW': '教材', vi: 'Tài liệu', id: 'Materi' },
  lecturer: { 'zh-TW': '講師', vi: 'Giảng viên', id: 'Pengajar' },
} satisfies Record<string, Record<Lang, string>>

export default function MySessions({ plan, lang }: { plan: Plan; lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang]
  const [list, setList] = useState<Session[] | null>(null)
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try { setList(await loadSessions(plan.id)) } catch (e) { setError((e as Error).message) }
  }, [plan.id])
  // 開著等上課的人，到時間按鈕要自己出現
  useEffect(() => {
    reload()
    const timer = setInterval(reload, 60_000)
    window.addEventListener('focus', reload)
    return () => { clearInterval(timer); window.removeEventListener('focus', reload) }
  }, [reload])
  const act = async (id: number, fn: (id: number) => Promise<unknown>) => {
    setBusy(id); setError('')
    try { await fn(id) } catch (e) { setError((e as Error).message) }
    await reload(); setBusy(0)
  }

  const alert = error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
  if (!list) return alert || <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />{t('loading')}</p>
  const rank = { open: 0, before: 1, after: 2 }
  const sorted = [...list].sort((a, b) => rank[a.checkin] - rank[b.checkin] || (a.checkin === 'after' ? b.held_on.localeCompare(a.held_on) : a.held_on.localeCompare(b.held_on)))
  return (
    <div className="space-y-4">
      {alert}
      {!sorted.length && <p className="py-10 text-center text-ink-muted">{t('none')}</p>}
      <ul className="space-y-3">
        {sorted.map((s) => (
          <li key={s.id} className="rounded-lg border border-line p-4">
            <p className="font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-ink-muted">{s.held_on.replaceAll('-', '/')}　{timeRange(s)}{s.location && `　${s.location}`}</p>
            <p className="text-sm text-ink-muted">{t('lecturer')}：{s.lecturer}</p>
            <div className="mt-3">
              {s.my_signed_at ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="inline-flex items-center gap-2 font-medium text-status-pass"><CheckCircle2 className="size-5" aria-hidden />{t('signed')}　{new Date(s.my_signed_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' })}</span>
                  {s.checkin === 'open' && <button className="text-sm text-ink-muted underline" disabled={!!busy} onClick={() => act(s.id, cancelCheckIn)}>{t('cancel')}</button>}
                </div>
              ) : s.checkin === 'open' ? <Button className="w-full py-4 text-lg sm:w-60" loading={busy === s.id} disabled={!!busy} onClick={() => act(s.id, checkIn)}>{t('sign')}</Button>
                : <p className="text-sm text-ink-muted">{t(s.checkin === 'before' ? 'before' : 'missed')}</p>}
            </div>
            {s.materials > 0 && <Materials id={s.id} label={`${t('material')} ${s.materials}`} />}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Materials({ id, label }: { id: number; label: string }) {
  const [files, setFiles] = useState<CourseFile[] | null>(null)
  const [error, setError] = useState('')
  const guard = async (fn: () => Promise<void>) => { setError(''); try { await fn() } catch (e) { setError((e as Error).message) } }
  return (
    <details className="mt-3 text-sm" onToggle={(e) => { if (e.currentTarget.open && !files) guard(async () => setFiles((await loadDetail(id)).files.filter((f) => f.kind === 'material'))) }}>
      <summary className="cursor-pointer text-brand-600">{label}</summary>
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      <ul className="mt-2 space-y-2">{files?.map((f) => (
        <li key={f.id}><button className="inline-flex items-center gap-2 text-left text-brand-600 hover:underline" onClick={() => guard(async () => { location.href = await fileUrl(f, true) })}><FileText className="size-4 shrink-0" aria-hidden />{f.file_name}</button></li>
      ))}</ul>
    </details>
  )
}
