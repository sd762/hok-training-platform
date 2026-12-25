import { getXLSX } from '@/lib/loadScript'
import { AUDIO_QUESTION_LANGS, LANG_LABELS, type LangCode, type QuestionInput } from './api'

// 機構實際題庫皆為單選、固定 4 個選項，Excel 匯入格式依此簡化
const MAX_OPTIONS = 4

export interface ParsedQuestionRow {
  rowNumber: number
  q_type: 'single' | 'multiple'
  score: number
  text: string
  options: string[]
  answer: number[]
  explanation?: string
  /** 批次匯入時用原始檔名配對使用者同時選取的音檔。 */
  audioFileName?: string
  /** 選項圖片的檔名，與 options 等長；沒有圖片的選項是 null，整題都沒有就不填 */
  optionImageNames?: (string | null)[]
}

export interface ParseResult {
  rows: ParsedQuestionRow[]
  errors: { rowNumber: number; message: string }[]
}

/**
 * 解析「正確答案位置」欄位，同時支援數字（1、1,3）與字母（A、A,C、AC）兩種標示方式
 * ——機構實際提供的正式題庫檔案用的是字母標示（A/B/C/D），數字則是本系統原本設計的範本格式。
 * 回傳 0-based 的選項位置陣列。
 */
function parseAnswerPositions(raw: string): number[] {
  if (!raw) return []

  const isAllLetters = /^[A-Za-z]+$/.test(raw)
  // 純字母且沒有分隔符（如 "AC"）視為每個字母各自代表一個答案位置
  const tokens = isAllLetters && raw.length > 1 ? raw.split('') : raw.split(/[,，、\s]+/).filter(Boolean)

  return tokens
    .map((token) => {
      const t = token.trim()
      if (/^[A-Za-z]$/.test(t)) return t.toUpperCase().charCodeAt(0) - 'A'.charCodeAt(0)
      const n = Number(t)
      return Number.isFinite(n) ? n - 1 : NaN
    })
    .filter((n) => Number.isInteger(n) && n >= 0)
}

/** 三語言共用題目欄位；越南文／印尼文另外提供選填的音檔名稱欄。 */
export async function downloadQuestionTemplate(langCode: LangCode) {
  const XLSX = await getXLSX()
  const supportsAudio = AUDIO_QUESTION_LANGS.includes(langCode)
  const headers = [
    '題目',
    ...Array.from({ length: MAX_OPTIONS }, (_, i) => `選項${i + 1}`),
    '正確答案位置（可填數字如 1，或字母如 A）',
    ...(supportsAudio ? ['音檔名稱（選填，需與同時上傳的檔名一致）'] : []),
    ...Array.from({ length: MAX_OPTIONS }, (_, i) => `選項${i + 1}圖片`),
  ]
  const example = [
    '洗手應該遵守幾個時機？',
    '5個時機',
    '3個時機',
    '7個時機',
    '9個時機',
    'A',
    ...(supportsAudio ? ['washing-hands.mp3'] : []),
  ]
  const sheet = XLSX.utils.aoa_to_sheet([headers, example])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '題庫')
  XLSX.writeFile(workbook, `${LANG_LABELS[langCode]}題庫範本.xlsx`)
}

export async function parseQuestionFile(file: File, langCode: LangCode): Promise<ParseResult> {
  const XLSX = await getXLSX()
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, unknown>[]

  const rows: ParsedQuestionRow[] = []
  const errors: { rowNumber: number; message: string }[] = []

  raw.forEach((line, index) => {
    const rowNumber = index + 2
    const text = String(line['題目'] ?? '').trim()
    if (!text) {
      errors.push({ rowNumber, message: '缺少題目內容' })
      return
    }

    const options: string[] = []
    const imageNames: (string | null)[] = []
    for (let i = 1; i <= MAX_OPTIONS; i++) {
      const value = String(line[`選項${i}`] ?? '').trim()
      const image = String(line[`選項${i}圖片`] ?? '').trim()
      if (image && !value) {
        errors.push({ rowNumber, message: `選項${i} 有圖片但沒有文字，請填上文字（例：圖 ${i}）` })
        return
      }
      if (value) {
        options.push(value)
        imageNames.push(image || null)
      }
    }
    if (options.length < 2) {
      errors.push({ rowNumber, message: '選項至少需要 2 個' })
      return
    }

    const answerRaw = String(
      line['正確答案位置（可填數字如 1，或字母如 A）'] ??
        line['正確答案位置（可填數字如 1 或 1,3，或字母如 A 或 A,C）'] ??
        line['正確答案位置（如 1 或 1,3）'] ??
        line['正確答案位置'] ??
        '',
    ).trim()
    const answer = parseAnswerPositions(answerRaw)
    if (answer.length === 0 || answer.some((n) => n >= options.length)) {
      errors.push({ rowNumber, message: `正確答案位置「${answerRaw}」無效` })
      return
    }

    const audioFileName = String(
      line['音檔名稱（選填，需與同時上傳的檔名一致）'] ??
        line['音檔名稱（選填）'] ??
        line['音檔名稱'] ??
        line['音訊檔名'] ??
        '',
    ).trim()
    if (audioFileName && !AUDIO_QUESTION_LANGS.includes(langCode)) {
      errors.push({ rowNumber, message: '繁體中文題庫不使用語音題，請清除音檔名稱' })
      return
    }
    if ([audioFileName, ...imageNames].some((name) => name && /[\\/]/.test(name))) {
      errors.push({ rowNumber, message: '音檔、圖片名稱只能填檔名，不可包含資料夾路徑' })
      return
    }

    rows.push({
      rowNumber,
      q_type: 'single', // 機構實際題庫皆為單選
      score: 4, // 每題固定 4 分（25題*4分=滿分100）
      text,
      options,
      answer,
      audioFileName: audioFileName || undefined,
      optionImageNames: imageNames.some(Boolean) ? imageNames : undefined,
    })
  })

  return { rows, errors }
}

export function toQuestionInputs(
  rows: ParsedQuestionRow[],
  examDefId: number,
  langCode: LangCode,
  mediaPaths: ReadonlyMap<string, string> = new Map(),
): QuestionInput[] {
  return rows.map((r) => ({
    exam_def_id: examDefId,
    lang_code: langCode,
    q_type: r.q_type,
    score: r.score,
    text: r.text,
    options: r.options,
    answer: r.answer,
    explanation: r.explanation,
    audio_path: r.audioFileName ? (mediaPaths.get(normalizeFileName(r.audioFileName)) ?? null) : null,
    option_images: r.optionImageNames
      ? r.optionImageNames.map((name) => (name ? (mediaPaths.get(normalizeFileName(name)) ?? null) : null))
      : null,
  }))
}

/** 這一列需要的所有音檔與圖片檔名 */
export function mediaNames(row: ParsedQuestionRow): string[] {
  return [row.audioFileName, ...(row.optionImageNames ?? [])].filter((name): name is string => Boolean(name))
}

/** 判斷是不是同一題：題目、選項、正解都相同。聽力題題目常常一樣，要連選項一起比。 */
export function questionKey(q: { text: string; options: string[]; answer: number[] }): string {
  return JSON.stringify([q.text, q.options, q.answer])
}

/** Excel 與瀏覽器 File.name 的比對統一忽略大小寫，並正規化 Unicode。 */
export function normalizeFileName(fileName: string): string {
  return fileName.trim().normalize('NFC').toLocaleLowerCase('en-US')
}
