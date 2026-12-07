import { Construction } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { MODULES } from './registry'

export default function ModulePlaceholder() {
  const { key } = useParams()
  const mod = MODULES.find((m) => m.key === key)
  if (!mod) return <p>找不到這個模組。</p>
  const Icon = mod.icon
  return (
    <div className="rounded-xl border border-line bg-surface p-8">
      <div className="flex items-center gap-3">
        <Icon className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">{mod.name}</h1>
      </div>
      <div className="mt-6 flex items-start gap-3 rounded-lg bg-surface-muted p-4 text-sm text-ink-muted">
        <Construction className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p>這個模組正在建置中（工單 {mod.ticket}）。</p>
      </div>
      <Link to="/" className="mt-6 inline-block text-sm text-brand-600 hover:underline">← 回首頁</Link>
    </div>
  )
}
