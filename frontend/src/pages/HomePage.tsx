import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/useAuth'
import { roleLabel } from '@/lib/roles'
import { visibleModules } from '@/modules/registry'

export default function HomePage() {
  const { me } = useAuth()
  if (!me) return null
  const mods = visibleModules(me)
  const personal = me.kind === 'personal'

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold">您好，{me.displayName}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {personal
            ? `個人帳號（工號 ${me.staff?.employeeNo}）`
            : me.roles.length
              ? me.roles.map(roleLabel).join('、')
              : '管理帳號（尚未設定角色）'}
        </p>
      </section>

      {(['work', 'admin'] as const).map((group) => {
        const list = mods.filter((m) => m.group === group)
        if (!list.length) return null
        return (
          <section key={group}>
            <h2 className="mb-3 text-sm font-medium text-ink-muted">{group === 'work' ? '作業' : '管理'}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((m) => {
                const Icon = m.icon
                return (
                  <Link key={m.key} to={`/m/${m.key}`}
                    className="flex gap-4 rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-md">
                    <Icon className="size-8 shrink-0 text-brand-600" aria-hidden />
                    <div>
                      <div className="font-medium">{m.name}</div>
                      <div className="mt-1 text-sm text-ink-muted">{personal ? m.personalHint : m.managerHint}</div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
