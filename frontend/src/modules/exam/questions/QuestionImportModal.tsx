import { useMemo, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import {
  bulkCreateQuestions,
  deleteQuestionAudioFiles,
  deleteQuestionImageFiles,
  fetchQuestions,
  LANG_LABELS,
  uploadQuestionAudio,
  uploadQuestionImage,
  type ExamDef,
  type LangCode,
} from './api'
import {
  downloadQuestionTemplate,
  mediaNames,
  normalizeFileName,
  parseQuestionFile,
  questionKey,
  toQuestionInputs,
  type ParseResult,
} from './excel'

const AUDIO_FILE_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'webm', 'flac'])
const IMAGE_FILE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])

const extensionOf = (name: string) => name.split('.').pop()?.toLocaleLowerCase('en-US') ?? ''
const isImageName = (name: string) => IMAGE_FILE_EXTENSIONS.has(extensionOf(name))

async function deleteMedia(uploaded: ReadonlyMap<string, string>, names: string[]) {
  const pathsOf = (image: boolean) => names.filter((n) => isImageName(n) === image).map((n) => uploaded.get(n)!)
  await deleteQuestionAudioFiles(pathsOf(false))
  await deleteQuestionImageFiles(pathsOf(true))
}

export function QuestionImportModal({
  currentExam,
  langCode,
  onDone,
  onClose,
}: {
  currentExam: ExamDef
  langCode: LangCode
  onDone: () => Promise<void>
  onClose: () => void
}) {
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  /** 題庫裡已經有的題目，匯入時略過 */
  const [skipped, setSkipped] = useState(0)
  const [results, setResults] = useState<{ index: number; error?: string }[] | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mediaFiles, setMediaFiles] = useState<File[]>([])

  const mediaState = useMemo(() => {
    const filesByName = new Map<string, File>()
    const duplicateNames = new Set<string>()
    const unsupportedNames: string[] = []
    for (const file of mediaFiles) {
      const key = normalizeFileName(file.name)
      if (filesByName.has(key)) duplicateNames.add(file.name)
      else filesByName.set(key, file)

      if (!isImageName(file.name) && !AUDIO_FILE_EXTENSIONS.has(extensionOf(file.name))) unsupportedNames.push(file.name)
    }

    const requiredFileNames = new Map<string, string>()
    for (const row of parsed?.rows ?? []) {
      for (const name of mediaNames(row)) requiredFileNames.set(normalizeFileName(name), name)
    }
    const requiredNames = new Set(requiredFileNames.keys())
    const missingNames = [...requiredFileNames.entries()]
      .filter(([name]) => !filesByName.has(name))
      .map(([, originalName]) => originalName)
    const unusedNames = [...filesByName.entries()]
      .filter(([name]) => !requiredNames.has(name))
      .map(([, file]) => file.name)

    return { filesByName, duplicateNames: [...duplicateNames], unsupportedNames, requiredNames, missingNames, unusedNames }
  }, [mediaFiles, parsed])

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError(null)
    setResults(null)
    try {
      const result = await parseQuestionFile(file, langCode)
      const existing = new Set((await fetchQuestions(currentExam.id, langCode)).map(questionKey))
      const rows = result.rows.filter((row) => !existing.has(questionKey(row)))
      setSkipped(result.rows.length - rows.length)
      setParsed({ ...result, rows })
    } catch (err) {
      setError(err instanceof Error ? err.message : '檔案解析失敗')
    } finally {
      event.target.value = ''
    }
  }

  function handleMediaFiles(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    setResults(null)
    setMediaFiles(Array.from(event.target.files ?? []))
  }

  async function handleImport() {
    if (!parsed || parsed.rows.length === 0) return
    setImporting(true)
    setError(null)
    const uploadedPaths = new Map<string, string>()
    let questionsCreated = false
    try {
      if (
        mediaState.missingNames.length > 0 ||
        mediaState.duplicateNames.length > 0 ||
        mediaState.unsupportedNames.length > 0
      ) {
        throw new Error('音檔或圖片尚未通過檢查，請依畫面提示修正')
      }

      for (const name of mediaState.requiredNames) {
        const file = mediaState.filesByName.get(name)
        if (!file) throw new Error(`找不到檔案：${name}`)
        const upload = isImageName(name) ? uploadQuestionImage : uploadQuestionAudio
        uploadedPaths.set(name, await upload(currentExam.id, file))
      }

      const inputs = toQuestionInputs(parsed.rows, currentExam.id, langCode, uploadedPaths)
      const res = await bulkCreateQuestions(inputs)
      questionsCreated = true

      const usedNames = new Set(
        res.filter((r) => !r.error).flatMap((r) => mediaNames(parsed.rows[r.index]).map(normalizeFileName)),
      )
      try {
        await deleteMedia(uploadedPaths, [...uploadedPaths.keys()].filter((name) => !usedNames.has(name)))
      } catch {
        // 題目已建立成功時不可因清理孤立檔案失敗而刪除仍在使用中的檔案。
      }

      setResults(res)
      await onDone()
    } catch (err) {
      if (!questionsCreated) {
        try {
          await deleteMedia(uploadedPaths, [...uploadedPaths.keys()])
        } catch {
          // 保留原始錯誤；Storage 清理失敗可由後台依隨機路徑另行處理。
        }
      }
      setError(err instanceof Error ? err.message : '匯入失敗')
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal title={`匯入題庫 － ${currentExam.title}（${LANG_LABELS[langCode]}）`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-ink-muted">此檔案將建立為新題目，與其他語言的題庫互不相關。</p>
          <Button type="button" size="sm" variant="outline" onClick={() => downloadQuestionTemplate(langCode).catch((e) => setError((e as Error).message))}>
            下載範本
          </Button>
        </div>

        <input
          type="file"
          accept=".xlsx,.xls"
          onChange={handleFile}
          className="block w-full text-sm text-ink-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-white hover:file:bg-brand-700"
        />

        <Card className="space-y-3 bg-surface-muted p-4">
          <div>
            <p className="text-sm font-medium">音檔與選項圖片（選填，可一次多選）</p>
            <p className="mt-1 text-xs text-ink-muted">
              檔名必須與 Excel 裡填的完全一致；同一個檔案可供多題共用。沒用到的檔案不會上傳。
            </p>
          </div>
          <input
            type="file"
            multiple
            accept="audio/*,image/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.webm,.flac"
            onChange={handleMediaFiles}
            className="block w-full text-sm text-ink-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-white hover:file:bg-brand-700"
          />
          {mediaFiles.length > 0 && <p className="text-xs text-ink-muted">已選取 {mediaFiles.length} 個檔案</p>}
        </Card>

        {error && <p className="text-sm text-status-fail">{error}</p>}

        {parsed && !results && (
          <Card className="max-h-56 overflow-y-auto p-4 text-sm">
            <p className="font-medium">
              可匯入 {parsed.rows.length} 題{parsed.errors.length > 0 && `，${parsed.errors.length} 列有問題`}
            </p>
            {skipped > 0 && <p className="mt-1 text-ink-muted">題庫裡已經有 {skipped} 題相同的題目，不會重複匯入。</p>}
            {mediaState.requiredNames.size > 0 && (
              <p className="mt-1 text-ink-muted">
                其中 {parsed.rows.filter((row) => row.audioFileName).length} 題有音檔、
                {parsed.rows.filter((row) => row.optionImageNames).length} 題有選項圖片，共需要 {mediaState.requiredNames.size} 個檔案。
              </p>
            )}
            {parsed.errors.length > 0 && (
              <ul className="mt-2 space-y-1 text-status-fail">
                {parsed.errors.map((e) => (
                  <li key={e.rowNumber}>第 {e.rowNumber} 列：{e.message}</li>
                ))}
              </ul>
            )}
            {mediaState.missingNames.length > 0 && (
              <p className="mt-2 text-status-fail">
                尚未選取：{mediaState.missingNames.join('、')}
              </p>
            )}
            {mediaState.duplicateNames.length > 0 && (
              <p className="mt-2 text-status-fail">
                選取的檔案有重複檔名：{mediaState.duplicateNames.join('、')}
              </p>
            )}
            {mediaState.unsupportedNames.length > 0 && (
              <p className="mt-2 text-status-fail">
                不支援的檔案格式：{mediaState.unsupportedNames.join('、')}
              </p>
            )}
            {mediaState.unusedNames.length > 0 && (
              <p className="mt-2 text-status-pending">
                另有 {mediaState.unusedNames.length} 個檔案這份 Excel 用不到，不會上傳。
              </p>
            )}
          </Card>
        )}

        {results && (
          <Card className="max-h-56 overflow-y-auto p-4 text-sm">
            <p>
              成功 {results.filter((r) => !r.error).length} 題，失敗 {results.filter((r) => r.error).length} 題
            </p>
            <ul className="mt-2 space-y-1 text-status-fail">
              {results
                .filter((r) => r.error)
                .map((r) => (
                  <li key={r.index}>第 {parsed!.rows[r.index].rowNumber} 列：{r.error}</li>
                ))}
            </ul>
          </Card>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {results ? '關閉' : '取消'}
          </Button>
          {!results && (
            <Button
              type="button"
              onClick={handleImport}
              loading={importing}
              disabled={
                !parsed ||
                parsed.rows.length === 0 ||
                mediaState.missingNames.length > 0 ||
                mediaState.duplicateNames.length > 0 ||
                mediaState.unsupportedNames.length > 0
              }
            >
              匯入 {parsed?.rows.length ?? 0} 題
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
