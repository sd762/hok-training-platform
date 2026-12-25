/** 管理角色（決策紀錄 2026-12-07），與資料庫 hok_training.app_role 對應 */
export type AppRole = 'sys_admin' | 'executive' | 'program_manager' | 'institution_manager' | 'institution_checker'
export type AccountKind = 'personal' | 'manager'

export interface RoleGrant {
  role: AppRole
  institutionId: number | null
  institutionCode: string | null
  institutionName: string | null
  /** 機構管理者在該機構類別的職稱（老福＝機構主任、法人＝業務負責人…） */
  managerTitle: string | null
}

export interface StaffInfo {
  id: string
  employeeNo: string
  displayName: string
  institutionId: number | null
  jobTitle: string | null
  langCode: 'zh-TW' | 'vi' | 'id'
}

export interface Me {
  accountId: string
  kind: AccountKind
  displayName: string
  staff: StaffInfo | null
  roles: RoleGrant[]
  /** 管理者開帳號或重設密碼後，本人第一次登入須先改密碼 */
  mustChangePassword: boolean
}

const FIXED_LABELS: Record<Exclude<AppRole, 'institution_manager'>, string> = {
  sys_admin: '系統管理者',
  executive: '管理層',
  program_manager: '生福課主管',
  institution_checker: '機構查核者',
}

export function roleLabel(g: RoleGrant): string {
  const name = g.role === 'institution_manager' ? g.managerTitle || '機構管理者' : FIXED_LABELS[g.role]
  return g.institutionName ? `${name}（${g.institutionName}）` : name
}

export function hasRole(me: Me, ...roles: AppRole[]): boolean {
  return me.roles.some((g) => roles.includes(g.role))
}

/** 有任何管理角色 */
export function isManager(me: Me): boolean {
  return me.kind === 'manager' && me.roles.length > 0
}

/** 可維護人員名冊 */
export function canManageStaff(me: Me): boolean {
  return hasRole(me, 'sys_admin', 'program_manager', 'institution_manager')
}

/** 可維護機構、公版等全院設定 */
export function canManageSettings(me: Me): boolean {
  return hasRole(me, 'sys_admin', 'program_manager')
}
