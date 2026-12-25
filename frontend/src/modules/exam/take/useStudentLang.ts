import { useAuth } from '@/auth/useAuth'
import { translate, type TranslationKey } from '../i18n'

/** 應考畫面語言：依名冊登記的語言 */
export function useStudentLang() {
  const { me } = useAuth()
  const lang = me?.staff?.langCode ?? 'zh-TW'
  const t = (key: TranslationKey, vars?: Record<string, string | number>) => translate(lang, key, vars)
  return { lang, t }
}
