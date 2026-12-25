// 人員與帳號：全平台唯一名冊、個人帳號（工號）管理；系統管理者另有「管理帳號」分頁
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, KeyRound, Loader2, Pencil, Plus, Power, Upload, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { hasRole } from '@/lib/roles'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Modal } from '@/components/ui/Modal'
import { downloadBlob, getXLSX } from '@/lib/loadScript'
import ImportDialog from './ImportDialog'
import ManagerAccounts from './ManagerAccounts'
import {
  LANG_LABEL, genPassword, importStaff, loadAccounts, loadRefs, loadStaff, rpc,
  type Account, type Designation, type Inst, type JobTitle, type Staff,
} from './staffApi'

type Refs = { institutions: Inst[]; jobTitles: JobTitle[]; designations: Designation[] }

export default function StaffPage() {
  const { me } = useAuth()
  const isAdmin = !!me && hasRole(me, 'sys_admin')
  const [tab, setTab] = useState<'staff' | 'managers'>('staff')
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Users className="size-7 text-brand-600" aria-hidden />
        <h1 className="text-xl font-semibold">人員與帳號</h1>
        <Link to="/" className="ml-auto text-sm text-brand-600 hover:underline">← 回首頁</Link>
      </div>
      {isAdmin && (
        <div className="flex gap-1 rounded-xl border border-line bg-surface p-1.5">
          {([['staff', '人員名冊與個人帳號'], ['managers', '管理帳號與角色']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`flex-1 rounded-lg py-2.5 font-medium ${tab === k ? 'bg-brand-600 text-white' : 'text-ink-muted hover:bg-surface-muted'}`}>{l}</button>
          ))}
        </div>
      )}
      <div className="rounded-xl border border-line bg-surface p-6">
        {tab === 'staff' ? <Roster /> : <ManagerAccounts />}
      </div>
    </div>
  )
}

function Roster() {
  const { me } = useAuth()
  const global = !!me && hasRole(me, 'sys_admin', 'program_manager')
  const [refs, setRefs] = useState<Refs>({ institutions: [], jobTitles: [], designations: [] })
  const [staff, setStaff] = useState<Staff[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [inst, setInst] = useState('')
  const [q, setQ] = useState('')
  const [showLeft, setShowLeft] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<Staff | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState<{ title: string; body: React.ReactNode } | null>(null)
  const [confirm, setConfirm] = useState<{ text: string; onOk: () => void } | null>(null)

  const reload = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const [s, a] = await Promise.all([loadStaff(), loadAccounts()])
      setStaff(s); setAccounts(a)
    } catch (e) { setErr(String((e as Error).message)) }
    setLoading(false)
  }, [])
  useEffect(() => { loadRefs().then(setRefs); reload() }, [reload])

  // 可管理的機構：全院角色＝全部；機構管理者＝自己的機構
  const myInsts = useMemo(() => {
    if (global) return refs.institutions
    const ids = new Set(me?.roles.filter((g) => g.role === 'institution_manager').map((g) => g.institutionId))
    return refs.institutions.filter((i) => ids.has(i.id))
  }, [global, refs.institutions, me])
  useEffect(() => { if (myInsts.length === 1) setInst(String(myInsts[0].id)) }, [myInsts])

  const accByStaff = useMemo(() => new Map(accounts.filter((a) => a.kind === 'personal').map((a) => [a.staff_id, a])), [accounts])
  const instName = (id: number | null) => refs.institutions.find((i) => i.id === id)?.short_name ?? '—'
  const jobName = (c: string | null) => refs.jobTitles.find((j) => j.code === c)?.name ?? '—'
  const desigName = (c: string) => refs.designations.find((d) => d.code === c)?.name ?? c

  const list = useMemo(() => staff.filter((s) =>
    (showLeft || s.is_active) && (!inst || String(s.institution_id) === inst)
    && (!q || s.employee_no.includes(q.toUpperCase()) || s.display_name.includes(q) || (s.name_native ?? '').toLowerCase().includes(q.toLowerCase())),
  ), [staff, showLeft, inst, q])

  const fail = (e: unknown) => setNotice({ title: '❌ 操作失敗', body: String((e as Error).message ?? e) })
  const showPassword = (rows: { no: string; name: string; inst: string; pw: string }[], title: string) => setNotice({
    title,
    body: (
      <div className="space-y-3">
        <p className="text-sm">請把帳號密碼交給本人。<b>密碼只會顯示這一次</b>，本人第一次登入時會被要求改成自己的密碼。</p>
        <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted text-ink-muted"><tr><th className="p-2 text-left">帳號（工號）</th><th className="p-2 text-left">姓名</th><th className="p-2 text-left">初始密碼</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.no} className="border-t border-line"><td className="p-2 font-mono">{r.no}</td><td className="p-2">{r.name}</td><td className="p-2 font-mono text-base font-semibold">{r.pw}</td></tr>)}</tbody>
          </table>
        </div>
        <Button variant="outline" size="sm" onClick={async () => {
          const X = await getXLSX()
          const ws = X.utils.aoa_to_sheet([['帳號（工號）', '姓名', '機構', '初始密碼'], ...rows.map((r) => [r.no, r.name, r.inst, r.pw])])
          ws['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 12 }]
          const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '帳號')
          downloadBlob(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })]), `帳號密碼_${new Date().toISOString().slice(0, 10)}.xlsx`)
        }}><Download className="size-4" />下載成 Excel（發給本人後請刪除檔案）</Button>
      </div>
    ),
  })

  const openAccounts = async (targets: Staff[]) => {
    const rows: { no: string; name: string; inst: string; pw: string }[] = []
    const errors: string[] = []
    for (const s of targets) {
      const pw = genPassword()
      try { await rpc('admin_create_personal_account', { p_staff: s.id, p_password: pw }); rows.push({ no: s.employee_no, name: s.display_name, inst: instName(s.institution_id), pw }) }
      catch (e) { errors.push(`${s.employee_no} ${s.display_name}：${(e as Error).message}`) }
    }
    await reload(); setSelected(new Set())
    if (rows.length) showPassword(rows, `✅ 已開通 ${rows.length} 個帳號${errors.length ? `（${errors.length} 個失敗：${errors[0]}）` : ''}`)
    else if (errors.length) setNotice({ title: '❌ 開通失敗', body: errors.join('\n') })
  }
  const resetPw = (s: Staff, a: Account) => setConfirm({
    text: `確定要重設「${s.display_name}（${s.employee_no}）」的密碼？原密碼會失效。`,
    onOk: async () => {
      setConfirm(null); const pw = genPassword()
      try { await rpc('admin_reset_password', { p_account: a.id, p_password: pw }); await reload(); showPassword([{ no: s.employee_no, name: s.display_name, inst: instName(s.institution_id), pw }], '🔑 密碼已重設') }
      catch (e) { fail(e) }
    },
  })
  const toggleActive = (s: Staff, a: Account) => setConfirm({
    text: a.is_active ? `確定要停用「${s.display_name}」的帳號？停用後無法登入，資料保留。` : `確定要重新啟用「${s.display_name}」的帳號？`,
    onOk: async () => { setConfirm(null); try { await rpc('admin_set_account_active', { p_account: a.id, p_active: !a.is_active }); await reload() } catch (e) { fail(e) } },
  })

  const selectable = list.filter((s) => s.is_active && !accByStaff.has(s.id))
  const selTargets = staff.filter((s) => selected.has(s.id))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={inst} onChange={(e) => setInst(e.target.value)} disabled={myInsts.length === 1} className="w-auto">
          {myInsts.length !== 1 && <option value="">全部機構</option>}
          {myInsts.map((i) => <option key={i.id} value={i.id}>{i.code}　{i.short_name}</option>)}
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋工號、姓名" className="w-48" />
        <label className="flex items-center gap-1.5 text-sm text-ink-muted"><input type="checkbox" checked={showLeft} onChange={(e) => setShowLeft(e.target.checked)} />顯示離職</label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}><Plus className="size-4" />新增人員</Button>
          <Button size="sm" variant="outline" onClick={() => setImporting(true)}><Upload className="size-4" />匯入名冊</Button>
          <Button size="sm" disabled={!selTargets.length} onClick={() => setConfirm({ text: `確定為勾選的 ${selTargets.length} 人開通帳號？`, onOk: () => { setConfirm(null); openAccounts(selTargets) } })}>
            <UserPlus className="size-4" />開通帳號{selTargets.length ? `（${selTargets.length}）` : ''}
          </Button>
        </div>
      </div>
      <p className="mb-2 text-sm text-ink-muted">
        {loading ? '載入中…' : `共 ${list.length} 人，已開通帳號 ${list.filter((s) => accByStaff.has(s.id)).length} 人`}
        {!loading && !staff.length && '　名冊還沒有資料，請先「匯入名冊」。'}
      </p>
      {err && <p className="mb-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-700">讀取失敗：{err}</p>}
      <div className="max-h-[640px] overflow-auto rounded-lg border border-line">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 z-10 bg-surface-muted text-left text-ink-muted">
            <tr>
              <th className="w-10 p-2 text-center"><input type="checkbox" title="勾選所有未開通帳號的人"
                checked={selectable.length > 0 && selectable.every((s) => selected.has(s.id))}
                onChange={(e) => setSelected(e.target.checked ? new Set(selectable.map((s) => s.id)) : new Set())} /></th>
              <th className="p-2 font-medium">工號</th><th className="p-2 font-medium">姓名</th><th className="p-2 font-medium">機構</th>
              <th className="p-2 font-medium">職務類別</th><th className="p-2 font-medium">任務身分</th><th className="p-2 font-medium">帳號</th><th className="p-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="py-10 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</td></tr>
            ) : list.map((s) => {
              const a = accByStaff.get(s.id)
              return (
                <tr key={s.id} className={`border-t border-line ${s.is_active ? '' : 'opacity-50'}`}>
                  <td className="p-2 text-center">{s.is_active && !a && <input type="checkbox" checked={selected.has(s.id)}
                    onChange={() => setSelected((p) => { const n = new Set(p); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n })} />}</td>
                  <td className="p-2 font-mono">{s.employee_no}</td>
                  <td className="p-2">{s.display_name}{s.name_native && <div className="text-xs text-ink-muted">{s.name_native}（{LANG_LABEL[s.lang_code]}）</div>}{!s.is_active && <span className="ml-1 text-xs">（離職）</span>}</td>
                  <td className="p-2">{instName(s.institution_id)}</td>
                  <td className="p-2">{jobName(s.job_title)}</td>
                  <td className="p-2">{s.designations.map((d) => <span key={d} className="mr-1 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{desigName(d)}</span>)}</td>
                  <td className="p-2 text-xs">
                    {!a ? <span className="text-ink-muted">未開通</span>
                      : !a.is_active ? <span className="rounded bg-slate-200 px-1.5 py-0.5">已停用</span>
                        : a.must_change_password ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">待本人改密碼</span>
                          : <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-800">使用中</span>}
                  </td>
                  <td className="whitespace-nowrap p-2">
                    <button title="修改" onClick={() => setEditing(s)} className="mr-2 text-ink-muted hover:text-brand-600"><Pencil className="size-4" /></button>
                    {!a && s.is_active && <button onClick={() => openAccounts([s])} className="mr-2 text-xs text-brand-600 hover:underline">開通帳號</button>}
                    {a && <button title="重設密碼" onClick={() => resetPw(s, a)} className="mr-2 text-ink-muted hover:text-brand-600"><KeyRound className="size-4" /></button>}
                    {a && <button title={a.is_active ? '停用帳號' : '啟用帳號'} onClick={() => toggleActive(s, a)} className={a.is_active ? 'text-ink-muted hover:text-red-600' : 'text-green-600'}><Power className="size-4" /></button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {editing && <StaffEditDialog staff={editing === 'new' ? null : editing} refs={refs} insts={myInsts}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {importing && <ImportDialog refs={refs} onClose={() => setImporting(false)} onDone={reload} />}
      {notice && <Modal title={notice.title} onClose={() => setNotice(null)}><div className="whitespace-pre-wrap text-sm">{notice.body}</div>
        <Button className="mt-4 w-full" onClick={() => setNotice(null)}>關閉</Button></Modal>}
      {confirm && <Modal title="確認" onClose={() => setConfirm(null)}><p className="text-sm">{confirm.text}</p>
        <div className="mt-5 flex gap-2"><Button variant="outline" className="flex-1" onClick={() => setConfirm(null)}>取消</Button><Button className="flex-1" onClick={confirm.onOk}>確定</Button></div></Modal>}
    </div>
  )
}

function StaffEditDialog({ staff, refs, insts, onClose, onSaved }: {
  staff: Staff | null; refs: Refs; insts: Inst[]; onClose: () => void; onSaved: () => void
}) {
  const [f, setF] = useState({
    employee_no: staff?.employee_no ?? '', display_name: staff?.display_name ?? '', name_native: staff?.name_native ?? '',
    lang: staff?.lang_code ?? 'zh-TW', institution: staff ? String(staff.institution_id ?? '') : insts.length === 1 ? String(insts[0].id) : '',
    job_title: staff?.job_title ?? '', hire_date: staff?.hire_date ?? '', birth_date: staff?.birth_date ?? '',
    is_active: staff?.is_active ?? true, designations: new Set(staff?.designations ?? []),
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setErr(''); setBusy(true)
    try {
      const code = refs.institutions.find((i) => String(i.id) === f.institution)?.code ?? ''
      const [r] = await importStaff([{
        row: 1, employee_no: f.employee_no, display_name: f.display_name, name_native: f.name_native, lang: f.lang,
        institution: code, job_title: f.job_title, hire_date: f.hire_date, birth_date: f.birth_date,
        is_active: f.is_active ? '在職' : '離職', designations: [...f.designations].join('、'),
      }])
      if (!r.ok) setErr(r.message ?? '儲存失敗')
      else if (!staff && r.action === '更新') setErr(`工號 ${r.employee_no} 已在名冊上，已更新為這次填的資料。`)
      else onSaved()
    } catch (e) { setErr(String((e as Error).message)) }
    setBusy(false)
  }
  const lbl = 'mb-1 block text-xs text-ink-muted'
  return (
    <Modal title={staff ? `修改人員：${staff.display_name}` : '新增人員'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label><span className={lbl}>工號 *</span><Input value={f.employee_no} disabled={!!staff} onChange={(e) => setF({ ...f, employee_no: e.target.value })} /></label>
        <label><span className={lbl}>姓名 *</span><Input value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></label>
        <label><span className={lbl}>語言</span><Select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value as Staff['lang_code'] })}>
          <option value="zh-TW">中文</option><option value="vi">越南</option><option value="id">印尼</option></Select></label>
        <label><span className={lbl}>母語姓名</span><Input value={f.name_native} onChange={(e) => setF({ ...f, name_native: e.target.value })} /></label>
        <label><span className={lbl}>機構 *</span><Select value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })}>
          <option value="">請選擇</option>{insts.map((i) => <option key={i.id} value={i.id}>{i.code}　{i.short_name}</option>)}</Select></label>
        <label><span className={lbl}>職務類別</span><Select value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })}>
          <option value="">未設定</option>{refs.jobTitles.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select></label>
        <label><span className={lbl}>到職日</span><Input type="date" value={f.hire_date} onChange={(e) => setF({ ...f, hire_date: e.target.value })} /></label>
        <label><span className={lbl}>生日</span><Input type="date" value={f.birth_date} onChange={(e) => setF({ ...f, birth_date: e.target.value })} /></label>
        <div className="col-span-2"><span className={lbl}>任務身分</span>
          <div className="flex flex-wrap gap-3">{refs.designations.map((d) => (
            <label key={d.code} className="flex items-center gap-1.5"><input type="checkbox" checked={f.designations.has(d.code)}
              onChange={() => setF((p) => { const n = new Set(p.designations); if (n.has(d.code)) n.delete(d.code); else n.add(d.code); return { ...p, designations: n } })} />{d.name}</label>
          ))}</div></div>
        <label className="col-span-2 flex items-center gap-1.5"><input type="checkbox" checked={!f.is_active} onChange={(e) => setF({ ...f, is_active: !e.target.checked })} />已離職（會一併停用登入帳號）</label>
      </div>
      {err && <p className="mt-3 text-sm text-brand-700">{err}</p>}
      <div className="mt-5 flex gap-2"><Button variant="outline" className="flex-1" onClick={onClose}>取消</Button><Button className="flex-1" loading={busy} onClick={save}>儲存</Button></div>
    </Modal>
  )
}
