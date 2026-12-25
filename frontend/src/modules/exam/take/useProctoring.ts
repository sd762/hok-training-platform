import { useEffect, useRef, useState } from 'react'
import { reportEvent } from './api'
import {
  captureFrame,
  createFaceDetector,
  DETECTION_INTERVAL_MS,
  FACE_MISSING_WARNING_MS,
  SCHEDULED_SNAPSHOT_SECONDS,
  type FaceDetector,
} from './proctoring'

/**
 * 監考主迴圈：持續偵測畫面中有沒有人臉、定期擷取存證快照，
 * 判定邏輯（累積滿3次警告即中止）交給資料庫函式，
 * 這裡只負責偵測、拍照、回報，不自己決定「中止」。
 */
export function useProctoring(
  stream: MediaStream | null,
  attemptId: number | null,
  onAborted: () => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [showFaceWarning, setShowFaceWarning] = useState(false)
  // 小攝影機縮圖上的持續狀態指示（showFaceWarning）容易被忽略，另外開一個
  // 「警告事件」蓋版提示——每次真的觸發警告（回報伺服器成功）才彈一次，
  // 需要學員按確認才會關掉，不會因為人臉時有時無而一直反覆彈出。
  const [faceWarningModalOpen, setFaceWarningModalOpen] = useState(false)

  useEffect(() => {
    if (!stream || !attemptId) return

    let stopped = false
    let detector: FaceDetector | null = null
    let intervalId: number | undefined
    let missingSince: number | null = null
    const startedAt = Date.now()
    const firedCheckpoints = new Set<number>()

    async function setup() {
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {
          /* 某些瀏覽器的自動播放限制，靜音影片通常沒問題，失敗就忽略 */
        })
      }

      // 定期存證不等偵測元件；元件載不到就記一筆事件，讓審查的人知道這次沒有人臉偵測
      createFaceDetector().then(
        (d) => { if (stopped) d.close(); else detector = d },
        (err) => {
          console.error('人臉偵測元件載入失敗：', err)
          if (!stopped) reportEvent(attemptId!, 'no_detector').catch(() => {})
        },
      )

      intervalId = window.setInterval(() => {
        tick().catch((err) => console.error('人臉偵測迴圈發生錯誤：', err))
      }, DETECTION_INTERVAL_MS)
    }

    async function tick() {
      const video = videoRef.current
      if (stopped || !video || video.readyState < 2 || !attemptId) return

      const hasFace = !detector || detector.detectForVideo(video, performance.now()).detections.length > 0

      if (hasFace) {
        missingSince = null
        setShowFaceWarning(false)
      } else {
        if (missingSince === null) missingSince = Date.now()
        if (Date.now() - missingSince >= FACE_MISSING_WARNING_MS) {
          setShowFaceWarning(true)
          missingSince = Date.now() // 重新計時，避免每個 tick 都連續回報警告
          const image = captureFrame(video)
          try {
            const res = await reportEvent(attemptId, 'warning', image)
            if (res.aborted) {
              stopped = true
              onAborted()
            } else {
              setFaceWarningModalOpen(true)
            }
          } catch (err) {
            console.error('回報監考警告失敗：', err)
          }
        }
      }

      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000)
      for (const checkpoint of SCHEDULED_SNAPSHOT_SECONDS) {
        if (elapsedSec >= checkpoint && !firedCheckpoints.has(checkpoint)) {
          firedCheckpoints.add(checkpoint)
          const image = captureFrame(video)
          reportEvent(attemptId, 'scheduled', image).catch((err) =>
            console.error('回報定期快照失敗：', err),
          )
        }
      }
    }

    setup().catch((err) => console.error('監考鏡頭初始化失敗：', err))

    return () => {
      stopped = true
      if (intervalId) window.clearInterval(intervalId)
      detector?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, attemptId])

  return {
    videoRef,
    showFaceWarning,
    faceWarningModalOpen,
    dismissFaceWarningModal: () => setFaceWarningModalOpen(false),
  }
}
