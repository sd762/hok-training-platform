// 管理帳號（信箱登入）與管理角色：只有系統管理者使用
import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Loader2, Plus, Power, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/useAuth'
import type { AppRole } from '@/lib/roles'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Modal } from '@/components/ui/Modal'
import { genPassword, loadAccounts, loadRefs, rpc, type Account, type Inst } from './staffApi'

interface RoleRow { id: number; account_id: string; role: AppRole; institution_id: number | null }

const ROLE_INFO: { role: AppRole; label: string; inst: 'none' | 'optional' | 'required'; hint: string }[] = [
  { role: 'sys_admin', label: '系統管理者', inst: 'none', hint: '全院，可管理帳號與角色' },
  { role: 'program_manager', label: '生福課主管', inst: 'none', hint: '全院，可維護名冊、題庫與設定' },
  { role: 'executive', label: '管理層', inst: 'optional', hint: '唯讀；指定機構＝督導只看該機構，不指定＝全院（副院、院長）' },
  { role: 'institution_manager', label: '機構管理者', inst: 'required', hint: '自己機構的名冊、帳號與核定' },
  { role: 'institution_checker', label: '機構查核者', inst: 'required', hint: '自己機構的查核（照服組長）' },
]
const roleLabel = (r: AppRole) => ROLE_INFO.find((x) => x.role === r)?.label ?? r

export default function ManagerAccounts() {
  const { me } = useAuth()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [roles, setRoles] = useState<RoleRow[]>([])
  const [insts, setInsts] = useState<Inst[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [granting, setGranting] = useState<Account | null>(null)
  const [msg, setMsg] = useState<{ title: string; text: string } | null>(null)
  const [confirm, setConfirm] = useState<{ text: string; onOk: () => void } | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const [a, r] = await Promise.all([loadAccounts(), supabase.from('account_roles').select('id,account_id,role,institution_id')])
      setAccounts(a.filter((x) => x.kind === 'manager').sort((x, y) => x.login.localeCompare(y.login)))
      setRoles((r.data ?? []) as RoleRow[])
    } catch (e) { setMsg({ title: '讀取失敗', text: String((e as Error).message) }) }
    setLoading(false)
  }, [])
  useEffect(() => { loadRefs().then((r) => setInsts(r.institutions)); reload() }, [reload])

  const instName = (id: number | null) => (id == null ? '全院' : insts.find((i) => i.id === id)?.short_name ?? String(id))
  const act = (text: string, fn: () => Promise<unknown>) => setConfirm({
    text, onOk: async () => { setConfirm(null); try { await fn(); await reload() } catch (e) { setMsg({ title: '❌ 操作失敗', text: String((e as Error).message) }) } },
  })
  const resetPw = (a: Account) => act(`確定要重設「${a.display_name}（${a.login}）」的密碼？`, async () => {
    const pw = genPassword(10)
    await rpc('admin_reset_password', { p_account: a.id, p_password: pw })
    setMsg({ title: '🔑 密碼已重設', text: `帳號：${a.login}\n新密碼：${pw}\n\n密碼只顯示這一次，本人登入後需改密碼。` })
  })

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-ink-muted">信箱登入的管理帳號。管理角色只能給管理帳號；同一帳號可有多個角色。</p>
        <Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" />新增管理帳號</Button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-surface-muted text-left text-ink-muted">
            <tr><th className="p-2 font-medium">登入信箱</th><th className="p-2 font-medium">顯示名稱</th><th className="p-2 font-medium">管理角色</th>
              <th className="p-2 font-medium">最後登入</th><th className="p-2 font-medium">操作</th></tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={5} className="py-8 text-center text-ink-muted"><Loader2 className="mr-2 inline size-4 animate-spin" />載入中…</td></tr>
              : accounts.map((a) => (
                <tr key={a.id} className={`border-t border-line align-top ${a.is_active ? '' : 'opacity-50'}`}>
                  <td className="p-2">{a.login}{!a.is_active && <span className="ml-1 text-xs">（已停用）</span>}</td>
                  <td className="p-2">{a.display_name}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      {roles.filter((r) => r.account_id === a.id).map((r) => (
                        <span key={r.id} className="inline-flex items-center gap-1 rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700">
                          {roleLabel(r.role)}{r.institution_id != null && `（${instName(r.institution_id)}）`}
                          <button title="移除角色" onClick={() => act(`移除「${a.display_name}」的「${roleLabel(r.role)}」角色？`, () => rpc('admin_revoke_role', { p_role_id: r.id }))}><X className="size-3" /></button>
                        </span>
                      ))}
                      <button onClick={() => setGranting(a)} className="text-xs text-brand-600 hover:underline">＋角色</button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap p-2 text-xs text-ink-muted">{a.last_sign_in_at ? new Date(a.last_sign_in_at).toLocaleString() : '未登入過'}</td>
                  <td className="whitespace-nowrap p-2">
                    <button title="重設密碼" onClick={() => resetPw(a)} className="mr-2 text-ink-muted hover:text-brand-600"><KeyRound className="size-4" /></button>
                    {a.id !== me?.accountId && <button title={a.is_active ? '停用' : '啟用'} onClick={() => act(a.is_active ? `停用「${a.display_name}」？停用後無法登入（新舊技術考網站都是）。` : `重新啟用「${a.display_name}」？`,
                      () => rpc('admin_set_account_active', { p_account: a.id, p_active: !a.is_active }))}
                      className={a.is_active ? 'text-ink-muted hover:text-red-600' : 'text-green-600'}><Power className="size-4" /></button>}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-muted">提醒：技術考的機構信箱與生福課帳號也在這裡；停用或重設密碼會同時影響舊技術考網站的登入。</p>

      {creating && <CreateDialog onClose={() => setCreating(false)} onDone={(text) => { setCreating(false); reload(); setMsg({ title: '✅ 已建立管理帳號', text }) }} />}
      {granting && <GrantDialog account={granting} insts={insts} onClose={() => setGranting(null)}
        onDone={() => { setGranting(null); reload() }} onError={(t) => setMsg({ title: '❌ 指派失敗', text: t })} />}
      {msg && <Modal title={msg.title} onClose={() => setMsg(null)}><p className="whitespace-pre-wrap text-sm">{msg.text}</p><Button className="mt-4 w-full" onClick={() => setMsg(null)}>關閉</Button></Modal>}
      {confirm && <Modal title="確認" onClose={() => setConfirm(null)}><p className="text-sm">{confirm.text}</p>
        <div className="mt-5 flex gap-2"><Button variant="outline" className="flex-1" onClick={() => setConfirm(null)}>取消</Button><Button className="flex-1" onClick={confirm.onOk}>確定</Button></div></Modal>}
    </div>
  )
}

function CreateDialog({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setErr(''); setBusy(true)
    const pw = genPassword(10)
    try {
      await rpc('admin_create_manager_account', { p_email: email.trim(), p_name: name.trim(), p_password: pw, p_staff: null })
      onDone(`帳號：${email.trim().toLowerCase()}\n初始密碼：${pw}\n\n密碼只顯示這一次。接著請在列表按「＋角色」指派管理角色。`)
    } catch (e) { setErr(String((e as Error).message)) }
    setBusy(false)
  }
  return (
    <Modal title="新增管理帳號" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="mb-1 block text-xs text-ink-muted">登入信箱</span><Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="例：nd8@hok6.com.tw" /></label>
        <label className="block"><span className="mb-1 block text-xs text-ink-muted">顯示名稱</span><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：督導 王小明" /></label>
        {err && <p className="text-brand-700">{err}</p>}
        <div className="flex gap-2 pt-2"><Button variant="outline" className="flex-1" onClick={onClose}>取消</Button><Button className="flex-1" loading={busy} onClick={save}>建立</Button></div>
      </div>
    </Modal>
  )
}

function GrantDialog({ account, insts, onClose, onDone, onError }: {
  account: Account; insts: Inst[]; onClose: () => void; onDone: () => void; onError: (t: string) => void
}) {
  const [role, setRole] = useState<AppRole>('institution_checker')
  const [inst, setInst] = useState('')
  const info = ROLE_INFO.find((r) => r.role === role)!
  const save = async () => {
    try { await rpc('admin_grant_role', { p_account: account.id, p_role: role, p_institution: info.inst === 'none' || !inst ? null : Number(inst) }); onDone() }
    catch (e) { onError(String((e as Error).message)) }
  }
  return (
    <Modal title={`指派角色：${account.display_name}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="mb-1 block text-xs text-ink-muted">角色</span>
          <Select value={role} onChange={(e) => setRole(e.target.value as AppRole)}>{ROLE_INFO.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}</Select></label>
        <p className="text-xs text-ink-muted">{info.hint}</p>
        {info.inst !== 'none' && (
          <label className="block"><span className="mb-1 block text-xs text-ink-muted">機構{info.inst === 'required' ? '（必填）' : '（督導才指定）'}</span>
            <Select value={inst} onChange={(e) => setInst(e.target.value)}>
              <option value="">{info.inst === 'required' ? '請選擇' : '全院'}</option>
              {insts.map((i) => <option key={i.id} value={i.id}>{i.code}　{i.short_name}</option>)}
            </Select></label>
        )}
        <p className="text-xs text-ink-muted">督導負責多個機構時，同一個角色指派多次、每次選一個機構。</p>
        <div className="flex gap-2 pt-2"><Button variant="outline" className="flex-1" onClick={onClose}>取消</Button>
          <Button className="flex-1" disabled={info.inst === 'required' && !inst} onClick={save}>指派</Button></div>
      </div>
    </Modal>
  )
}
