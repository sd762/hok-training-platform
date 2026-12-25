// 紀錄庫與分析報表共用的篩選元件（機構類別 → 機構），與舊網站相同
import { getUnitCategory } from './templates'

export const ALL_UNITS = [
  '清福一館', '清福二館', '清福三館',
  '清福養老院', '清春養老院', '清山養老院', '清氣養老院', '清日養老院', '清泉養老院', '清心養老院', '清照養老院',
  '清水養老院', '清平養老院', '清風養老院', '清清養老院', '清安養老院', '清景養老院', '清涼養老院',
  '清福護理之家', '測試機構',
]

export interface UnitFilterState {
  category: string; unit: string
  setCategory: (v: string) => void; setUnit: (v: string) => void
  locked: boolean
}

const sel = 'rounded-lg border border-line bg-surface px-2 py-2 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60'

export function UnitFilter({ f }: { f: UnitFilterState }) {
  return (
    <>
      <select value={f.category} disabled={f.locked} className={sel}
        onChange={(e) => { f.setCategory(e.target.value); f.setUnit(e.target.value === '清福護理之家' ? '清福護理之家' : '') }}>
        <option value="">所有機構類別</option>
        <option value="法人館">法人館</option>
        <option value="養護機構">養護機構</option>
        <option value="清福護理之家">清福護理之家</option>
      </select>
      {(f.category === '法人館' || f.category === '養護機構') && (
        <select value={f.unit} disabled={f.locked} onChange={(e) => f.setUnit(e.target.value)} className={sel}>
          <option value="">{f.category === '法人館' ? '所有分館' : '所有養護機構'}</option>
          {ALL_UNITS.filter((u) => getUnitCategory(u) === f.category).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      )}
    </>
  )
}

/** 舊網站的機構比對：去掉非中文字後互相包含即視為同機構 */
export function matchUnit(recUnit: string, recCat: string, f: { category: string; unit: string }) {
  if (f.unit) {
    const n = (s: string) => String(s || '').replace(/[^一-龥]/g, '')
    const a = n(recUnit), b = n(f.unit)
    return a.includes(b) || b.includes(a)
  }
  return f.category ? recCat === f.category : true
}

export function ConfirmDialog({ title, text, onOk, onCancel, okText = '確定' }: {
  title?: string; text: string; onOk: () => void; onCancel?: () => void; okText?: string
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onCancel ?? onOk}>
      <div className="w-full max-w-md rounded-xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
        {title && <h3 className="mb-2 font-semibold">{title}</h3>}
        <p className="whitespace-pre-wrap text-sm">{text}</p>
        <div className="mt-5 flex gap-2">
          {onCancel && <button onClick={onCancel} className="flex-1 rounded-lg border border-line py-2">取消</button>}
          <button onClick={onOk} className="flex-1 rounded-lg bg-brand-600 py-2 text-white">{okText}</button>
        </div>
      </div>
    </div>
  )
}
