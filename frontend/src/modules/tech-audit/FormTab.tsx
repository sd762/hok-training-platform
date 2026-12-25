// 現場考評：自舊技術考系統搬入，操作流程與計分規則相同。
import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Loader2, Trash2, X, Zap } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { hasRole } from '@/lib/roles'
import { DUAL_TECHNIQUES, TIMING_OPTIONS, getUnitCategory, withStaffTag, type Template } from './templates'
import {
  PERSONNEL_CATS, createRecord, findExistingTargets, loadPersonnel, loadTechUnits, loadTemplates, readSettings,
  type NewRecord, type Personnel, type TechUnit,
} from './data'

interface Item {
  id: string; uniqueId?: string; name: string
  maxScore?: number; score?: number | ''; mode?: string; note: string
  comp?: 'dry' | 'wet' | 'none' | null; acc?: 'yes' | 'no' | null
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const emptyForm = () => ({
  date: today(), auditor: '', unitId: '', target: '', jobTitle: '',
  score: '' as number | '', score2: '' as number | '', notes: '', auditName: '一般綜合稽核', isDual: false, technique: '',
})
const catToJob: Record<string, string> = { 護理類: '護理師', 照服類: '照服員', 行政類: '行政人員' }
const lbl = 'mb-1 block text-xs font-medium text-ink-muted'
const inp = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200'

export default function FormTab({ onSaved }: { onSaved?: () => void }) {
  const { me } = useAuth()
  const [templates, setTemplates] = useState<Template[]>([])
  const [units, setUnits] = useState<TechUnit[]>([])
  const [loading, setLoading] = useState(true)
  const [tplId, setTplId] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [checklist, setChecklist] = useState<Item[]>([])
  const [onlyScheduled, setOnlyScheduled] = useState(false)
  const [personnel, setPersonnel] = useState<Personnel>({})
  const [showDrop, setShowDrop] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ title?: string; text: string } | null>(null)
  const [showBatch, setShowBatch] = useState(false)
  const [newTiming, setNewTiming] = useState('')
  const targetBox = useRef<HTMLDivElement>(null)

  // 可寫入的機構：系統管理者、生福課主管＝全部；機構管理者、查核者＝自己的機構；管理層唯讀
  const writable = useMemo(() => {
    if (!me) return { all: false, ids: new Set<number>() }
    if (hasRole(me, 'sys_admin', 'program_manager')) return { all: true, ids: new Set<number>() }
    return {
      all: false,
      ids: new Set(me.roles.filter((g) => g.role === 'institution_manager' || g.role === 'institution_checker')
        .map((g) => g.institutionId).filter((x): x is number => x != null)),
    }
  }, [me])
  const unitOptions = useMemo(() => units.filter((u) => writable.all || writable.ids.has(u.id)), [units, writable])
  const unit = units.find((u) => String(u.id) === form.unitId)

  useEffect(() => {
    Promise.all([loadTemplates(), loadTechUnits()]).then(([t, u]) => {
      setTemplates(t); setUnits(u); setLoading(false)
    })
  }, [])

  // 只有一個可選機構時自動帶入（等同舊網站機構帳號鎖定自己機構）
  useEffect(() => {
    if (unitOptions.length === 1 && !form.unitId) setForm((p) => ({ ...p, unitId: String(unitOptions[0].id) }))
  }, [unitOptions, form.unitId])

  useEffect(() => {
    setPersonnel({})
    if (unit) loadPersonnel(unit.techUnitName).then(setPersonnel)
  }, [unit?.techUnitName]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: MouseEvent) => { if (targetBox.current && !targetBox.current.contains(e.target as Node)) setShowDrop(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  // 計分（與舊網站相同）：雙指標＝遵從率／正確率；一般＝得分÷配分
  useEffect(() => {
    if (!checklist.length) return
    if (form.isDual) {
      const total = checklist.length
      const washed = checklist.filter((i) => i.comp === 'dry' || i.comp === 'wet').length
      const correct = checklist.filter((i) => (i.comp === 'dry' || i.comp === 'wet') && i.acc === 'yes').length
      setForm((p) => ({ ...p, score: total > 0 ? Math.round((washed / total) * 100) : 0, score2: washed > 0 ? Math.round((correct / washed) * 100) : 0 }))
    } else {
      const valid = checklist.filter((i) => i.score !== '')
      const max = valid.reduce((a, c) => a + (c.maxScore ?? 0), 0)
      const cur = valid.reduce((a, c) => a + Number(c.score || 0), 0)
      setForm((p) => ({ ...p, score: max > 0 ? Math.round((cur / max) * 100) : 0 }))
    }
  }, [checklist, form.isDual])

  const scheduledIds = useMemo(() => {
    const ids = new Set<string>()
    const [yy, mm] = form.date.split('-')
    const m = parseInt(mm, 10)
    if (!m) return ids
    // 有效表定月份：分析報表各年度設定 → 後台統一設定（與舊網站相同）
    const custom = readSettings().customSchedules || {}
    templates.forEach((t) => { if ((custom[`${yy}_${t.id}`] ?? t.schedule ?? []).includes(m)) ids.add(t.id) })
    return ids
  }, [templates, form.date])
  const sch = templates.filter((t) => scheduledIds.has(t.id))
  const rest = onlyScheduled ? [] : templates.filter((t) => !scheduledIds.has(t.id))

  const resetTpl = (extra: Partial<ReturnType<typeof emptyForm>> = {}) => {
    setTplId(''); setChecklist([])
    setForm((p) => ({ ...p, auditName: '一般綜合稽核', score: '', score2: '', isDual: false, technique: '', ...extra }))
  }

  const pickTemplate = (id: string) => {
    setTplId(id)
    const t = templates.find((x) => x.id === id)
    if (!t) return resetTpl()
    if (t.isDual) {
      setChecklist([])
      setForm((p) => ({ ...p, auditName: t.name, isDual: true, score: '', score2: '', technique: '' }))
    } else {
      setChecklist(t.items.map((i) => ({ ...i, score: i.maxScore, note: '', mode: 'full' })))
      setForm((p) => ({ ...p, auditName: t.name, isDual: false, score: '', score2: '' }))
    }
  }

  const setItem = (idx: number, patch: Partial<Item>) =>
    setChecklist((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))

  const finalName = form.isDual ? `${form.auditName} (${form.technique})` : form.auditName

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!unit) return setMsg({ text: '請選擇單位！' })
    if (!form.target.trim()) return setMsg({ text: '請輸入受測對象姓名！' })
    if (form.score === '') return setMsg({ text: '尚有計分未完成！' })
    if (form.isDual && !form.technique) return setMsg({ text: '請選擇對應的護理技術項目！' })
    if (form.isDual && !checklist.length) return setMsg({ text: '至少需新增一個洗手時機！' })
    setSaving(true)
    const month = form.date.substring(0, 7)
    const dup = await findExistingTargets(unit.id, month, finalName, [form.target.trim()])
    if (dup.size) {
      setSaving(false)
      return setMsg({
        title: '⛔ 重複紀錄',
        text: `${month.replace('-', ' 年 ')} 月已存在「${form.target}」的「${finalName}」考評紀錄。\n如需重新評核，請先至紀錄庫將舊紀錄刪除後再儲存。`,
      })
    }
    const rec: NewRecord = {
      date: form.date, templateId: tplId || null, auditName: finalName,
      unitCategory: getUnitCategory(unit.techUnitName), unit: unit.techUnitName,
      target: form.target.trim(), jobTitle: form.jobTitle, auditor: form.auditor,
      score: form.score, score2: form.score2 === '' ? null : form.score2, notes: form.notes,
      isDual: form.isDual, technique: form.technique, checklist,
    }
    const r = await createRecord(rec)
    setSaving(false)
    if (!r.ok) return setMsg({ title: '❌ 儲存失敗', text: `${r.message}\n資料尚未儲存，請確認網路後再按一次儲存。` })
    setMsg({ text: '💾 紀錄已儲存！' })
    onSaved?.()
    setForm((p) => ({ ...p, target: '', jobTitle: '', score: '', score2: '', notes: '' }))
    if (form.isDual) setChecklist((c) => c.map((i) => ({ ...i, comp: null, acc: null, note: '' })))
    else setChecklist((c) => c.map((i) => ({ ...i, score: i.maxScore, note: '', mode: 'full' })))
  }

  if (loading) return <p className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入題庫…</p>
  if (!unitOptions.length) {
    return <p className="rounded-lg bg-surface-muted p-4 text-sm text-ink-muted">您的帳號沒有可填寫稽核的機構（管理層帳號只能查看紀錄與報表）。</p>
  }

  const jt = form.jobTitle
  const catsToShow = jt.includes('護理') ? ['護理類'] : jt.includes('照服') ? ['照服類'] : jt.includes('行政') ? ['行政類'] : PERSONNEL_CATS
  const dropGroups = catsToShow
    .map((cat) => ({ cat, people: (personnel[cat] || []).filter((n) => !form.target || n.includes(form.target)) }))
    .filter((g) => g.people.length)

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-xl bg-brand-50/60 p-4">
        <div className="flex items-center gap-1.5 border-b border-brand-100 pb-1 text-xs font-medium text-brand-700">
          <CalendarDays className="size-3.5" /> 選擇考核日期 → 自動帶出當月表定項目
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="date" value={form.date} onChange={(e) => resetTpl({ date: e.target.value })}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium" />
          <span className="text-xs text-ink-muted">
            {scheduledIds.size > 0
              ? onlyScheduled ? `僅顯示本月表定 ${scheduledIds.size} 項（其餘已收起）` : `本月表定 ${scheduledIds.size} 項，已排在清單最前面`
              : '本月沒有表定項目，以下為全部項目'}
          </span>
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted">
            <input type="checkbox" checked={onlyScheduled} onChange={(e) => { setOnlyScheduled(e.target.checked); resetTpl() }} />
            只顯示當月表定項目
          </label>
        </div>
        <select value={tplId} onChange={(e) => pickTemplate(e.target.value)} className={inp + ' font-medium'}>
          <option value="">-- 請選擇稽核項目 --</option>
          {sch.length > 0 && rest.length > 0 ? (
            <>
              <optgroup label={`📅 本月表定（${sch.length} 項）`}>
                {sch.map((t) => <option key={t.id} value={t.id}>{withStaffTag(t.name, t.targetStaff)}</option>)}
              </optgroup>
              <optgroup label={`其他項目（${rest.length} 項）`}>
                {rest.map((t) => <option key={t.id} value={t.id}>{withStaffTag(t.name, t.targetStaff)}</option>)}
              </optgroup>
            </>
          ) : [...sch, ...rest].map((t) => <option key={t.id} value={t.id}>{withStaffTag(t.name, t.targetStaff)}</option>)}
        </select>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-7">
          <div><label className={lbl}>日期</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inp} /></div>
          <div><label className={lbl}>稽核員</label>
            <input placeholder="姓名" value={form.auditor} onChange={(e) => setForm({ ...form, auditor: e.target.value })} className={inp} /></div>
          <div className="md:col-span-2"><label className={lbl}>單位</label>
            <select value={form.unitId} disabled={unitOptions.length === 1}
              onChange={(e) => setForm({ ...form, unitId: e.target.value, target: '' })} className={inp + ' disabled:bg-surface-muted'}>
              <option value="">請選擇</option>
              {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.techUnitName}</option>)}
            </select></div>
          <div><label className={lbl}>職務</label>
            <input list="ta-job-titles" placeholder="職務" value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className={inp} />
            <datalist id="ta-job-titles"><option value="護理師" /><option value="照服員" /><option value="行政人員" /><option value="其他" /></datalist></div>
          <div className="md:col-span-2"><label className={lbl}>受測對象</label>
            <div className="flex gap-1">
              <div ref={targetBox} className="relative w-full">
                <input required placeholder={unit ? '點擊選擇或輸入姓名' : '請先選擇單位'} value={form.target}
                  onChange={(e) => { setForm({ ...form, target: e.target.value }); setShowDrop(true) }}
                  onFocus={() => unit && setShowDrop(true)}
                  className={inp + ' border-2 border-brand-600 font-medium text-brand-700'} />
                {showDrop && unit && (
                  <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface shadow-xl">
                    {dropGroups.length === 0 ? <div className="p-4 text-center text-sm text-ink-muted">查無符合的人員</div> : dropGroups.map(({ cat, people }) => (
                      <div key={cat}>
                        <div className="sticky top-0 border-b border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-muted">{cat}（{people.length} 人）</div>
                        {people.map((name) => (
                          <div key={name} onMouseDown={(e) => { e.preventDefault(); setForm((p) => ({ ...p, target: name, jobTitle: catToJob[cat] })); setShowDrop(false) }}
                            className="cursor-pointer border-b border-line/50 px-4 py-2 text-sm hover:bg-brand-50 hover:text-brand-700">{name}</div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" disabled={!unit || (!tplId && !form.auditName)} onClick={() => {
                if (!tplId) return setMsg({ text: '請先選擇稽核項目！' })
                if (form.isDual && !form.technique) return setMsg({ text: '請先選擇護理技術項目（洗手時機依技術而定）！' })
                setShowBatch(true)
              }} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-amber-500 px-2 text-xs text-white hover:bg-amber-600 disabled:bg-slate-300">
                <Zap className="size-3.5" />批次建檔
              </button>
            </div>
          </div>
          {form.isDual ? (
            <>
              <div><label className={lbl}>遵從率 (%)</label><input readOnly value={form.score} className={inp + ' bg-blue-50 text-center font-bold text-blue-700'} /></div>
              <div><label className={lbl}>正確性 (%)</label><input readOnly value={form.score2} className={inp + ' bg-teal-50 text-center font-bold text-teal-700'} /></div>
            </>
          ) : (
            <div className="md:col-span-2"><label className={lbl}>總得分 (%)</label><input readOnly value={form.score} className={inp + ' bg-surface-muted text-center font-bold text-brand-700'} /></div>
          )}
        </div>
        {unit && Object.values(personnel).flat().length === 0 && (
          <p className="text-xs text-ink-muted">此機構在技術考名單中尚無人員，可直接輸入姓名；名單維護之後統一由「人員與帳號」管理。</p>
        )}

        {form.isDual && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
            <div className="mb-2 text-xs font-medium text-blue-800">🩺 請選擇稽核技術項目：</div>
            <div className="mb-3 flex flex-wrap gap-2">
              {Object.keys(DUAL_TECHNIQUES).map((tech) => (
                <button key={tech} type="button" onClick={() => {
                  setForm((p) => ({ ...p, technique: tech }))
                  setChecklist(DUAL_TECHNIQUES[tech].map((i, idx) => ({ ...i, comp: null, acc: null, note: '', uniqueId: `${Date.now()}_${idx}` })))
                }} className={`rounded-lg border px-4 py-2 text-sm font-medium ${form.technique === tech ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-300 bg-white text-blue-700 hover:bg-blue-50'}`}>{tech}</button>
              ))}
            </div>
            {form.technique === '其他' && (
              <div className="flex gap-2 rounded-lg border border-blue-200 bg-white p-2">
                <select value={newTiming} onChange={(e) => setNewTiming(e.target.value)} className={inp}>
                  <option value="">-- 選擇要新增的洗手時機 --</option>
                  {TIMING_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <button type="button" onClick={() => {
                  const o = TIMING_OPTIONS.find((x) => x.id === newTiming); if (!o) return
                  setChecklist((prev) => [...prev, { ...o, uniqueId: `${Date.now()}_${prev.length}`, comp: null, acc: null, note: '' }]); setNewTiming('')
                }} className="shrink-0 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white">新增時機</button>
              </div>
            )}
          </div>
        )}

        {checklist.length > 0 && (
          <div className="max-h-[500px] space-y-3 overflow-y-auto rounded-xl border border-line bg-surface-muted/60 p-4">
            <h3 className="mb-2 flex items-center justify-between text-xs font-medium text-ink-muted">
              <span className="flex items-center gap-3">評項明細表
                {form.auditName.includes('鼻胃管') && !form.isDual && <span className="rounded bg-blue-100 px-2 py-0.5 text-blue-700">灌食後住民繼續採半坐臥姿勢</span>}
              </span>
              <span>{form.isDual ? `${form.auditName} - ${form.technique}` : form.auditName}</span>
            </h3>
            {checklist.map((it, idx) => (
              <div key={it.uniqueId || it.id} className="relative flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                {form.isDual && form.technique === '其他' && (
                  <button type="button" title="移除此時機" onClick={() => setChecklist((p) => p.filter((_, i) => i !== idx))}
                    className="absolute right-4 top-4 text-red-300 hover:text-red-500"><Trash2 className="size-4" /></button>
                )}
                {form.isDual ? (
                  <>
                    <span className="border-b border-line pb-2 pr-8 text-sm font-medium">{idx + 1}. {it.name}</span>
                    <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface-muted p-3 sm:flex-row">
                      <div className="flex flex-1 flex-col gap-2">
                        <span className="text-xs text-ink-muted">遵從性（行動）</span>
                        <div className="flex gap-2">
                          {([['dry', '乾洗手', 'bg-blue-600'], ['wet', '濕洗手', 'bg-blue-600'], ['none', '沒洗手', 'bg-red-500']] as const).map(([v, t, c]) => (
                            <button key={v} type="button" onClick={() => setItem(idx, v === 'none' ? { comp: v, acc: null } : { comp: v })}
                              className={`flex-1 rounded-lg border py-2 text-xs font-medium ${it.comp === v ? `${c} border-transparent text-white` : 'bg-white hover:bg-slate-100'}`}>{t}</button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-1 flex-col gap-2">
                        <span className="text-xs text-ink-muted">正確性（步驟）</span>
                        <div className="flex gap-2">
                          {([['yes', '確實', 'bg-teal-600'], ['no', '未確實', 'bg-amber-500']] as const).map(([v, t, c]) => (
                            <button key={v} type="button" disabled={!it.comp || it.comp === 'none'} onClick={() => setItem(idx, { acc: v })}
                              className={`flex-1 rounded-lg border py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-30 ${it.acc === v ? `${c} border-transparent text-white` : 'bg-white hover:bg-slate-100'}`}>{t}</button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                      <span className="flex-1 text-sm font-medium leading-tight">{idx + 1}. {it.name} <span className="ml-1 text-xs font-normal text-ink-muted">(配分: {it.maxScore}分)</span></span>
                      <div className="flex shrink-0 items-center gap-1 rounded-xl bg-surface-muted p-1">
                        {([['full', '符合', it.maxScore ?? 0, 'bg-green-600'], ['partial', '部分', Math.floor((it.maxScore ?? 0) / 2), 'bg-amber-500'], ['zero', '不符', 0, 'bg-red-600']] as const).map(([m, t, s, c]) => (
                          <button key={m} type="button" onClick={() => setItem(idx, { mode: m, score: s })}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${it.mode === m ? `${c} text-white` : 'text-ink-muted hover:bg-white'}`}>{t}</button>
                        ))}
                      </div>
                    </div>
                    {it.mode === 'partial' && (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-100 bg-amber-50 p-2 text-xs text-amber-700">
                        自訂給分：
                        <input type="number" min={0} max={it.maxScore} value={it.score ?? ''} onChange={(e) => {
                          const v = e.target.value
                          if (v === '') return setItem(idx, { score: '' })
                          const n = Number(v); const mx = it.maxScore ?? 0
                          setItem(idx, { score: n > mx ? mx : n < 0 ? 0 : n })
                        }} className="w-16 border-b-2 border-amber-400 bg-transparent text-center font-bold outline-none" />
                        / {it.maxScore} 分
                      </div>
                    )}
                  </>
                )}
                <input placeholder="情況紀錄..." value={it.note} onChange={(e) => setItem(idx, { note: e.target.value })}
                  className="w-full rounded-lg bg-surface-muted p-2 text-xs outline-none" />
              </div>
            ))}
          </div>
        )}

        <textarea rows={2} placeholder="總結改善與綜合建議..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inp + ' rounded-xl'} />
        <button type="submit" disabled={saving}
          className="w-full rounded-2xl bg-brand-600 py-4 text-lg font-bold tracking-widest text-white shadow-lg hover:bg-brand-700 disabled:opacity-60">
          {saving ? '儲存中…' : '儲存本次考評紀錄'}
        </button>
      </form>

      {showBatch && unit && (
        <BatchModal unit={unit} template={templates.find((t) => t.id === tplId)} form={form} personnel={personnel}
          onClose={() => setShowBatch(false)} onDone={(text) => { setShowBatch(false); setMsg({ text }); onSaved?.() }} />
      )}

      {msg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setMsg(null)}>
          <div className="w-full max-w-md rounded-xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            {msg.title && <h3 className="mb-2 font-semibold">{msg.title}</h3>}
            <p className="whitespace-pre-wrap text-sm">{msg.text}</p>
            <button onClick={() => setMsg(null)} className="mt-5 w-full rounded-lg bg-brand-600 py-2 text-white">確定</button>
          </div>
        </div>
      )}
    </div>
  )
}

function BatchModal({ unit, template, form, personnel, onClose, onDone }: {
  unit: TechUnit; template?: Template; form: ReturnType<typeof emptyForm>; personnel: Personnel
  onClose: () => void; onDone: (msg: string) => void
}) {
  const [date, setDate] = useState(form.date)
  const [auditor, setAuditor] = useState(form.auditor)
  const [min1, setMin1] = useState('90'); const [max1, setMax1] = useState('100')
  const [min2, setMin2] = useState('90'); const [max2, setMax2] = useState('100')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const technique = form.technique
  const allNames = Object.values(personnel).flat()
  const allSel = allNames.length > 0 && allNames.every((n) => picked.has(n))

  const run = async () => {
    setErr('')
    if (!picked.size) return setErr('請至少勾選一位受測人員！')
    const a = Number(min1), b = Number(max1)
    if (isNaN(a) || isNaN(b) || a > b || a < 0 || b > 100) return setErr('分數範圍不正確，請輸入 0~100 之間、最小值不大於最大值！')
    let c = 0, d = 100
    if (form.isDual) {
      c = Number(min2); d = Number(max2)
      if (isNaN(c) || isNaN(d) || c > d || c < 0 || d > 100) return setErr('正確率分數範圍不正確，請輸入 0~100 之間、最小值不大於最大值！')
    }
    setBusy(true)
    const finalName = form.isDual ? `${form.auditName} (${technique})` : form.auditName
    const month = date.substring(0, 7)
    const rand = (mn: number, mx: number) => Math.floor(Math.random() * (mx - mn + 1)) + mn
    const jobOf = (name: string) => { for (const cat of PERSONNEL_CATS) if ((personnel[cat] || []).includes(name)) return catToJob[cat]; return '' }

    // 依目標分數產生逐項明細（與舊網站相同演算法），查核時有完整依據
    const gen = () => {
      if (form.isDual) {
        const timings = DUAL_TECHNIQUES[technique] || []
        const total = timings.length
        if (!total) return { checklist: [], score: rand(a, b), score2: rand(c, d) as number | '' }
        const washed = Math.round((total * rand(a, b)) / 100)
        const correct = Math.round((washed * rand(c, d)) / 100)
        const cl = timings.map((t, i) => {
          let comp: string | null = null, acc: string | null = null
          if (i < washed) { comp = Math.random() < 0.5 ? 'dry' : 'wet'; acc = i < correct ? 'yes' : 'no' }
          return { id: Math.random().toString(36).slice(2, 11), name: t.name, comp, acc, note: '' }
        })
        const w = cl.filter((x) => x.comp).length
        const ok = cl.filter((x) => x.comp && x.acc === 'yes').length
        return { checklist: cl, score: total ? Math.round((w / total) * 100) : 0, score2: w ? Math.round((ok / w) * 100) : 0 }
      }
      const items = template?.items ?? []
      if (!items.length) return { checklist: [], score: rand(a, b), score2: '' as const }
      const totalMax = items.reduce((s, it) => s + (Number(it.maxScore) || 0), 0)
      const pct = rand(a, b)
      const sc = items.map((it) => Number(it.maxScore) || 0)
      let deduct = Math.max(0, Math.round((totalMax * (100 - pct)) / 100))
      for (let g = 0; deduct > 0 && g < 100000; g++) {
        const i = Math.floor(Math.random() * items.length)
        if (sc[i] > 0) { sc[i]--; deduct-- }
      }
      const cl = items.map((it, i) => ({ ...it, score: sc[i], note: '', mode: sc[i] === it.maxScore ? 'full' : sc[i] === 0 ? 'zero' : 'partial' }))
      const got = sc.reduce((s, x) => s + x, 0)
      return { checklist: cl, score: totalMax ? Math.round((got / totalMax) * 100) : pct, score2: '' as const }
    }

    const names = [...picked]
    const existing = await findExistingTargets(unit.id, month, finalName, names)
    const skipped = names.filter((n) => existing.has(n))
    const todo = names.filter((n) => !existing.has(n))
    if (!todo.length) { setBusy(false); return setErr(`選取的人員本月均已有「${finalName}」紀錄，未產生任何新資料。`) }
    let okN = 0; const failed: string[] = []
    for (const name of todo) {
      const g = gen()
      const r = await createRecord({
        date, templateId: template?.id ?? null, auditName: finalName, unitCategory: getUnitCategory(unit.techUnitName),
        unit: unit.techUnitName, target: name, jobTitle: jobOf(name), auditor, score: g.score,
        score2: g.score2 === '' ? null : g.score2, notes: '', isDual: form.isDual, technique: form.isDual ? technique : '', checklist: g.checklist,
      })
      if (r.ok) okN++; else failed.push(`${name}：${r.message}`)
    }
    setBusy(false)
    let m = `💾 已產生 ${okN} 筆紀錄！`
    if (failed.length) m += `\n❌ ${failed.length} 筆失敗（${failed[0]}），未儲存，請重新產生。`
    if (skipped.length) m += `\n（${skipped.length} 位本月已有紀錄已跳過：${skipped.join('、')}）`
    onDone(m)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl bg-surface p-6">
        <div className="mb-3 flex items-center justify-between border-b border-line pb-2">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-amber-600"><Zap className="size-5" />批次快速建檔</h3>
          <button onClick={onClose} className="text-ink-muted"><X className="size-5" /></button>
        </div>
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
          考核項目：<b>{form.auditName}{form.isDual && technique ? ` (${technique})` : ''}</b>　機構：<b>{unit.techUnitName}</b><br />
          勾選多位人員、設定分數範圍，系統會為每人隨機生成範圍內分數並各建一筆紀錄（本月已有紀錄者自動跳過）。
        </div>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <div><label className={lbl}>日期</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inp} /></div>
          <div><label className={lbl}>稽核員</label><input placeholder="姓名" value={auditor} onChange={(e) => setAuditor(e.target.value)} className={inp} /></div>
          <div><label className={lbl}>{form.isDual ? '遵從率範圍(%)' : '總分範圍(%)'}</label>
            <div className="flex items-center gap-1"><input type="number" value={min1} onChange={(e) => setMin1(e.target.value)} className={inp + ' text-center'} />~<input type="number" value={max1} onChange={(e) => setMax1(e.target.value)} className={inp + ' text-center'} /></div></div>
          {form.isDual && <div><label className={lbl}>正確率範圍(%)</label>
            <div className="flex items-center gap-1"><input type="number" value={min2} onChange={(e) => setMin2(e.target.value)} className={inp + ' text-center'} />~<input type="number" value={max2} onChange={(e) => setMax2(e.target.value)} className={inp + ' text-center'} /></div></div>}
        </div>
        <div className="mb-1 flex items-center justify-between">
          <span className={lbl}>選擇受測人員（已選 {picked.size} 位）</span>
          <button type="button" onClick={() => setPicked(allSel ? new Set() : new Set(allNames))} className="text-xs font-medium text-brand-600 hover:underline">{allSel ? '取消全選' : '全選'}</button>
        </div>
        <div className="min-h-[120px] flex-1 overflow-y-auto rounded-xl border border-line p-2">
          {!allNames.length ? <div className="py-8 text-center text-sm text-ink-muted">此機構在技術考名單中尚無人員。</div> : PERSONNEL_CATS.map((cat) => {
            const people = personnel[cat] || []
            if (!people.length) return null
            return (
              <div key={cat} className="mb-2">
                <div className="rounded bg-surface-muted px-2 py-1 text-xs text-ink-muted">{cat}</div>
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {people.map((name) => (
                    <label key={name} className={`flex cursor-pointer items-center gap-1.5 rounded p-1.5 text-sm ${picked.has(name) ? 'bg-amber-100 font-medium text-amber-800' : 'hover:bg-surface-muted'}`}>
                      <input type="checkbox" checked={picked.has(name)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(name)) n.delete(name); else n.add(name); return n })} />
                      <span className="truncate">{name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        {err && <p className="mt-2 whitespace-pre-wrap text-sm text-brand-700">{err}</p>}
        <div className="mt-1 flex gap-3 border-t border-line pt-3">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-line py-3 font-medium text-ink-muted">取消</button>
          <button type="button" disabled={busy} onClick={run} className="flex-[2] rounded-xl bg-amber-500 py-3 font-bold text-white hover:bg-amber-600 disabled:opacity-60">
            {busy ? '產生中…' : `⚡ 一鍵生成 ${picked.size} 筆紀錄`}
          </button>
        </div>
      </div>
    </div>
  )
}
