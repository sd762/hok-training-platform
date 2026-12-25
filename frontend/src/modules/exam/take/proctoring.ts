// 鏡頭監考的底層工具（人臉偵測、擷取畫面）。
// 只做「畫面中有沒有人臉」，不做身分比對。偵測元件需要時才從 CDN 載入。

const VERSION = '0.10.35'
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite'

export interface FaceDetector {
  detectForVideo(video: HTMLVideoElement, timestamp: number): { detections: unknown[] }
  close(): void
}

export async function createFaceDetector(): Promise<FaceDetector> {
  const { FaceDetector, FilesetResolver } = await import(/* @vite-ignore */ `${BASE}/vision_bundle.mjs`)
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}/wasm`)
  return FaceDetector.createFromOptions(fileset, { baseOptions: { modelAssetPath: MODEL_URL }, runningMode: 'VIDEO' })
}

/** 擷取目前影格為壓縮過的 JPEG */
export function captureFrame(video: HTMLVideoElement, maxWidth = 320, quality = 0.6): Blob {
  const scale = Math.min(1, maxWidth / video.videoWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
  const raw = atob(canvas.toDataURL('image/jpeg', quality).split(',')[1])
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: 'image/jpeg' })
}

/** 作答開始後第 60/120/240/480/960 秒各拍一張存證 */
export const SCHEDULED_SNAPSHOT_SECONDS = [60, 120, 240, 480, 960]
export const FACE_MISSING_WARNING_MS = 3000
export const DETECTION_INTERVAL_MS = 1000
