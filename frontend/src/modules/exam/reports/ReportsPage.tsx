import { useEffect, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { cn } from '@/lib/utils'
import StaffSummaryTab from './StaffSummaryTab'
import QuestionAccuracyTab from './QuestionAccuracyTab'
import ExamResultsTab from './ExamResultsTab'
import AgeDistributionTab from './AgeDistributionTab'
import AttemptDistributionTab from './AttemptDistributionTab'
import { useAuth } from '@/auth/useAuth'
import { fetchInstitutions, type Institution } from './api'

type Tab = 'staff' | 'questions' | 'results' | 'demographics' | 'attempts'

const TABS: { key: Tab; label: string }[] = [
  { key: 'results', label: '考測結果分析' },
  { key: 'attempts', label: '應考次數分析' },
  { key: 'staff', label: '學員分析' },
  { key: 'questions', label: '考題分析' },
  { key: 'demographics', label: '國籍與年齡分布' },
]

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('results')
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const { me } = useAuth()
  useEffect(() => {
    const grants = me?.roles.filter((g) => g.role !== 'institution_checker') ?? []
    const allowed = grants.some((g) => g.institutionId == null) ? null : grants.map((g) => g.institutionId!)
    fetchInstitutions(allowed)
      .then(setInstitutions)
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false))
  }, [])

  const currentTabLabel = TABS.find((t) => t.key === tab)?.label ?? ''

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="hidden text-xl font-semibold print:block">教育訓練測考 分析報表</h2>
          <p className="mt-1 text-sm text-ink-muted print:hidden">
            每個分頁都可用「機構」「國籍」兩個篩選切換分析範圍：兩者都不篩＝全院總況；
            留空其中一個＝跨機構或跨國籍比較；篩選其一＝單一機構或單一國籍的深入分析。
            只有「已確認通過」計入正式及格數字，待核對、存疑保留分開列出。測試機構不計入全院數字。
          </p>
          {/* 列印時看不到分頁按鈕，用這行文字標示印的是哪個分頁 */}
          <p className="mt-1 hidden text-sm text-ink-muted print:block">
            {currentTabLabel}・列印時間：{new Date().toLocaleString('zh-TW')}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => window.print()} className="shrink-0 print:hidden">
          <Printer className="size-4" aria-hidden />
          列印報表
        </Button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-line print:hidden">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'shrink-0 px-4 py-2 text-sm',
              tab === t.key ? 'border-b-2 border-brand-600 font-medium text-brand-600' : 'text-ink-muted hover:text-ink',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-status-fail">{error}</p>}
      {loading ? (
        <div className="flex items-center gap-2 text-ink-muted">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          載入中…
        </div>
      ) : (
        <Card className="p-5">
          {tab === 'staff' && <StaffSummaryTab institutions={institutions} />}
          {tab === 'questions' && <QuestionAccuracyTab />}
          {tab === 'results' && <ExamResultsTab institutions={institutions} />}
          {tab === 'attempts' && <AttemptDistributionTab institutions={institutions} />}
          {tab === 'demographics' && <AgeDistributionTab institutions={institutions} />}
        </Card>
      )}
    </div>
  )
}
