import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { toLoginEmail } from '@/lib/account'
import type { AppRole, Me } from '@/lib/roles'

interface AuthState {
  session: Session | null
  me: Me | null
  loading: boolean
  signIn: (account: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** 重新讀取登入者資料（例：改完密碼後） */
  refresh: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

const SIGN_IN_ERROR = '帳號或密碼錯誤，請重新輸入'
const NOT_ENABLED = '這個帳號還沒有開通新平台，請聯絡系統管理者'

interface AccountRow {
  id: string
  kind: 'personal' | 'manager'
  display_name: string
  is_active: boolean
  must_change_password: boolean
  staff: {
    id: string
    employee_no: string
    display_name: string
    institution_id: number | null
    job_title: string | null
    lang_code: 'zh-TW' | 'vi' | 'id'
  } | null
}

interface RoleRow {
  role: AppRole
  institution_id: number | null
  institutions: { code: string; short_name: string; institution_categories: { manager_title: string } | null } | null
}

async function loadMe(userId: string): Promise<Me | null> {
  const { data: acc, error } = await supabase
    .from('accounts')
    .select('id, kind, display_name, is_active, must_change_password, staff:staff_id(id, employee_no, display_name, institution_id, job_title, lang_code)')
    .eq('id', userId)
    .maybeSingle<AccountRow>()
  if (error || !acc || !acc.is_active) return null

  const { data: roles } = await supabase
    .from('account_roles')
    .select('role, institution_id, institutions(code, short_name, institution_categories(manager_title))')
    .eq('account_id', userId)
    .returns<RoleRow[]>()

  return {
    accountId: acc.id,
    kind: acc.kind,
    displayName: acc.staff?.display_name ?? acc.display_name,
    mustChangePassword: !!acc.must_change_password,
    staff: acc.staff
      ? {
          id: acc.staff.id,
          employeeNo: acc.staff.employee_no,
          displayName: acc.staff.display_name,
          institutionId: acc.staff.institution_id,
          jobTitle: acc.staff.job_title,
          langCode: acc.staff.lang_code,
        }
      : null,
    roles: (roles ?? []).map((r) => ({
      role: r.role,
      institutionId: r.institution_id,
      institutionCode: r.institutions?.code ?? null,
      institutionName: r.institutions?.short_name ?? null,
      managerTitle: r.institutions?.institution_categories?.manager_title ?? null,
    })),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      setMe(data.session ? await loadMe(data.session.user.id) : null)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!active) return
      setSession(next)
      // onAuthStateChange 內不可 await supabase 呼叫（會卡住），延到下一輪再載入
      setTimeout(async () => {
        if (active) setMe(next ? await loadMe(next.user.id) : null)
      }, 0)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (account: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(account), password })
    if (error || !data.user) throw new Error(SIGN_IN_ERROR)
    const loaded = await loadMe(data.user.id)
    if (!loaded) {
      await supabase.auth.signOut()
      throw new Error(NOT_ENABLED)
    }
    setMe(loaded)
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setMe(null)
  }, [])

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getUser()
    setMe(data.user ? await loadMe(data.user.id) : null)
  }, [])

  const value = useMemo(() => ({ session, me, loading, signIn, signOut, refresh }), [session, me, loading, signIn, signOut, refresh])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
