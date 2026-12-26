import type { LucideIcon } from 'lucide-react'
import { Building2, ClipboardCheck, Flame, GraduationCap, ListChecks, NotebookPen, UserPlus, Users } from 'lucide-react'
import { canManageSettings, canManageStaff, isManager, type Me } from '@/lib/roles'

export interface ModuleDef {
  key: string
  name: string
  /** 個人帳號看到的說明 */
  personalHint?: string
  /** 管理帳號看到的說明 */
  managerHint?: string
  ticket: string
  icon: LucideIcon
  group: 'work' | 'admin'
  visible: (me: Me) => boolean
}

const everyone = () => true

export const MODULES: ModuleDef[] = [
  {
    key: 'tech-audit', name: '技術考稽核', ticket: '06～08', icon: ClipboardCheck, group: 'work',
    personalHint: '查看自己被評核的紀錄', managerHint: '填寫稽核、歷史紀錄、分析報表、匯出', visible: everyone,
  },
  {
    key: 'exam', name: '教育訓練測考', ticket: '09、10、21', icon: GraduationCap, group: 'work',
    personalHint: '一個月／三個月／一年測驗', managerHint: '應考狀況、及格審查、題庫、分析報表', visible: everyone,
  },
  {
    key: 'onboarding', name: '新進員工職前訓練', ticket: '11、13', icon: UserPlus, group: 'work',
    personalHint: '我的職前訓練進度', managerHint: '指派輔導員、追蹤進度、核定', visible: everyone,
  },
  {
    key: 'assessment100', name: '新進員工 100 項教學考核', ticket: '12', icon: ListChecks, group: 'work',
    personalHint: '我的評核／我負責輔導的新人', managerHint: '初審、核定、列印評核表', visible: everyone,
  },
  {
    key: 'inservice', name: '在職內訓', ticket: '14～16', icon: NotebookPen, group: 'work',
    personalHint: '上課簽到、教材、年度課程計畫', managerHint: '開課紀錄、簽到單、照片佐證、年度課程計畫', visible: everyone,
  },
  {
    key: 'fire', name: '夜間消防抽考', ticket: '17', icon: Flame, group: 'work',
    personalHint: '練習與正式考試', managerHint: '題庫、正式考試、成績總表', visible: everyone,
  },
  {
    key: 'staff', name: '人員與帳號', ticket: '03', icon: Users, group: 'admin',
    managerHint: '名冊、職務類別與任務身分、帳號與角色', visible: canManageStaff,
  },
  {
    key: 'institutions', name: '機構管理', ticket: '04', icon: Building2, group: 'admin',
    managerHint: '機構、別名、機構條件', visible: canManageSettings,
  },
]

export function visibleModules(me: Me) {
  return MODULES.filter((m) => m.visible(me) && (m.group === 'work' || isManager(me)))
}
