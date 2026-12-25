// 使用手冊：沿用舊技術考系統手冊內容，依新平台調整（名單、帳號、權限改由平台統一管理）
const sec = 'mb-4 inline-flex items-center gap-2 rounded-lg border-l-4 px-4 py-2 text-xl font-semibold'

export default function ManualTab() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 leading-relaxed">
      <div className="border-b border-line pb-6 text-center">
        <h2 className="text-3xl font-bold text-brand-700">系統操作手冊 <span className="rounded-full bg-blue-100 px-3 py-1 align-middle text-sm text-blue-700">教育訓練整合平台版</span></h2>
        <p className="mt-2 text-sm text-ink-muted">技術考稽核已搬進教育訓練整合平台，資料與舊技術考網站共用同一個雲端資料庫，兩邊新增的紀錄互相看得到。操作方式與舊網站相同，以下說明新舊差異與各分頁用法。</p>
      </div>

      <section>
        <h3 className={sec + ' border-blue-600 bg-blue-50'}>一、現場考評</h3>
        <div className="space-y-4 text-slate-700">
          <p><strong>1. 先選日期，自動帶出當月表定項目：</strong>在最上方先選「考核日期」，稽核項目清單會把該月表定的項目排在最前面，並顯示「本月表定 N 項」。項目名稱後會標註適用對象：(護理)、(照服) 或 (護理照服)。補考或加考時直接往下選即可；只想看當月項目，勾選「只顯示當月表定項目」。表定月份來自「分析報表」的表定月設定與後台統一設定。</p>
          <p><strong>2. 受測對象名單：</strong>點「受測對象」欄會列出該機構的人員，依職務分類；選了人會自動帶入職務。名單改由平台的<b>「人員與帳號」</b>統一維護（各系統共用同一份名冊），這裡不再有「管理名單」按鈕；名冊上線前，暫用技術考原本的名單，也可以直接輸入姓名。</p>
          <p><strong>3. 快速打分與雙指標：</strong>每項可選「符合（滿分）、部分（自訂分數）、不符（零分）」。洗手考評選技術後列出洗手時機，分別點選洗手行動與步驟，系統自動算出遵從率與正確率。</p>
          <p><strong>4. ⚡ 批次快速建檔：</strong>選好機構與考核項目後按「批次建檔」，勾選多位人員、設定分數範圍（洗手另設遵從率／正確率範圍），系統為每人產生範圍內分數並各建一筆紀錄。分數會分配到各評分細項（洗手產生各時機明細），職務依名單自動帶入；本月已有紀錄者自動跳過。</p>
          <p><strong>5. 防止重複：</strong>同機構、同月份、同稽核項目、同受測者已有紀錄時不能再存。要重新評核，請先到紀錄庫刪除舊紀錄。</p>
        </div>
      </section>

      <section>
        <h3 className={sec + ' border-emerald-600 bg-emerald-50'}>二、紀錄庫</h3>
        <div className="space-y-4 text-slate-700">
          <p><strong>1. 階層分類：</strong>紀錄依「機構 &gt; 月份 &gt; 稽核項目 &gt; 技術子項」歸檔，點列可展開收合。</p>
          <p><strong>2. 排序：</strong>可改為依姓名或職務排序（筆畫），快速找出同月份重複考核的紀錄。</p>
          <p><strong>3. 勾選、刪除與匯出：</strong>可勾選整個機構、月份、項目、子項或單筆，批次刪除或匯出成 Excel。沒有勾選時匯出目前篩選的全部紀錄。換機構前請先按「✕ 取消全部勾選」；勾選跨多個機構時，匯出前會跳出確認。所有刪除都會留下刪除軌跡。</p>
          <p><strong>4. 匯出版面：</strong>A4 直向、附 Logo，一般技術考比照紙本評核表（查核項目在列、受測人員在欄、每 10 人一頁，超過 10 人往右延伸、一個區塊一頁），底部有「受測者簽名確認」列；洗手稽核明細每 3 人一頁，另附統計報表與自動分析說明。</p>
          <p><strong>5. 匯入歷史：</strong>按「匯入歷史」選擇歸屬機構後上傳 Excel。不確定格式請先按「下載各考核匯入範本」，每個考核一張工作表、附範例與說明。洗手依技術分表，填各時機的洗手行動與步驟，匯入後自動計算遵從率與正確率。重複紀錄會自動略過。</p>
        </div>
      </section>

      <section>
        <h3 className={sec + ' border-purple-600 bg-purple-50'}>三、分析報表</h3>
        <div className="space-y-4 text-slate-700">
          <p><strong>1. 自動統計：</strong>依年度與機構統計各月平均，分「照護品質」「儀器操作」兩張年度管理總表；格子右上角顯示帶入幾筆紀錄。機構帳號只看得到自己機構。</p>
          <p><strong>2. 手動補分：</strong>點月份格子可輸入紙本成績或覆寫系統成績，依機構分開儲存。閾值、監測頻率、檢討改善分析也可直接修改；分析文字預設由系統自動產生。</p>
          <p><strong>3. 各年度表定月：</strong>「監測頻率」下方的 📅 表定月 可設定該年度的表定監測月份（灰底）。列首的眼睛圖示可隱藏不需顯示的項目。</p>
          <p><strong>4. 匯出分析總表：</strong>匯出目前條件下的兩張總表（A4 橫向、附 Logo），可直接用於評鑑資料。</p>
          <p className="text-sm text-ink-muted">※ 手動補分、表定月、分析文字等設定目前存在這台電腦的瀏覽器，與舊技術考網站共用；換電腦需重新填寫。</p>
        </div>
      </section>

      <section>
        <h3 className={sec + ' border-teal-600 bg-teal-50'}>四、帳號與權限</h3>
        <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/50 p-5 text-sm text-teal-900">
          <p><strong>1. 即時雲端儲存：</strong>每筆紀錄按下儲存即寫入雲端；儲存失敗會顯示原因，資料未存入時請確認網路後再按一次。</p>
          <p><strong>2. 機構權限：</strong>機構查核者、機構管理者只能看見與填寫自己機構的紀錄；管理層可查閱所有機構但不能修改；系統管理者與生福課主管可跨機構操作。</p>
          <p><strong>3. 系統後台（系統管理者、生福課主管）：</strong>匯入新表單題庫、評核項目統一設定（頻率／表定月／閾值／被稽核人員／負責人，對所有機構一致生效）、資料備份、清除重複紀錄、刪除紀錄查察。帳號與人員名冊請到平台首頁的「人員與帳號」。</p>
        </div>
      </section>
    </div>
  )
}
