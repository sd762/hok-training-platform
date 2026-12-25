import { useEffect, useState } from 'react'
import { GraduationCap, Loader2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useStudentLang } from './useStudentLang'
import { fetchMyStatus, type ExamState } from './api'

const RULES = ['help_exam_2', 'help_exam_3', 'help_exam_4', 'help_exam_5', 'help_exam_6', 'help_exam_8'] as const

/** 個人帳號首頁：目前該考哪一階段 */
export default function MyExam() {
  const { t } = useStudentLang()
  const navigate = useNavigate()
  const [st, setSt] = useState<ExamState | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { fetchMyStatus().then(setSt, (e) => setError((e as Error).message)) }, [])

  const dt = (iso?: string) => (iso ? new Date(iso).toLocaleString('zh-TW', { hour12: false }) : '')
  const message = (s: ExamState) => {
    switch (s.state) {
      case 'all_completed': return t('exam_all_completed')
      case 'pending_review': return t('exam_pending_review')
      case 'flagged': return t('exam_flagged')
      case 'no_hire_date': return t('exam_no_hire_date')
      case 'not_due_yet': return t('exam_not_due_yet', { date: s.due_date ?? '' })
      case 'locked': return t('exam_locked', { date: dt(s.locked_until) })
      default: return t('exam_none_due')
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="flex items-center gap-3">
        <GraduationCap className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">{t('module_title')}</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← {t('back_home')}</Link>
      </div>
      <Card className="p-6">
        <h2 className="text-lg font-semibold">{t('exam_reminder_title')}</h2>
        {error ? <p role="alert" className="mt-4 text-sm text-status-fail">{error}</p>
          : !st ? <p className="mt-4 text-ink-muted"><Loader2 className="mr-2 inline size-5 animate-spin" aria-hidden />{t('loading')}</p>
          : st.state === 'ready' || st.state === 'in_progress' ? (
            <div className="mt-4 space-y-3">
              <p className="font-medium text-brand-600">{t(st.state === 'ready' ? 'exam_due_message' : 'exam_in_progress', { title: st.exam?.title ?? '' })}</p>
              <p className="text-sm text-ink-muted">{t('exam_attempts_left', { n: st.attempts_left ?? '' })}</p>
              <Button className="w-full" onClick={() => navigate('/m/exam/take')}>{t(st.state === 'ready' ? 'exam_start_button' : 'exam_resume_button')}</Button>
            </div>
          ) : <p className="mt-4 text-ink-muted">{message(st)}</p>}
      </Card>
      <Card className="p-6">
        <h2 className="font-medium">{t('rules_title')}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-muted">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul>
      </Card>
    </div>
  )
}
