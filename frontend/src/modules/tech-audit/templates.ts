// 技術考題庫與規則：自舊技術考系統（sd762/- index.html）原樣搬入，內容不得任意修改，
// 以免新舊系統的評分與報表不一致。
/* eslint-disable */

export interface TplItem { id: string; name: string; maxScore: number; score: number; note?: string; mode?: string }
export interface Template {
  id: string; name: string; mainCategory?: string; subCategory?: string
  targetStaff?: string; responsible?: string; frequency?: string
  schedule: number[]; threshold?: number; isDual?: boolean; items: TplItem[]
}

export const MAIN_CATEGORIES = ['照護品質類技術考', '儀器操作類技術考'];
export const SUB_CATEGORIES = ['護理類', '照服類', '護理照服類'];

export const getUnitCategory = (unit: string) => {
    if (['清福一館', '清福二館', '清福三館'].includes(unit)) return '法人館';
    if (['清福養老院', '清春養老院', '清山養老院', '清氣養老院', '清日養老院', '清泉養老院', '清心養老院', '清照養老院', '清水養老院', '清平養老院', '清風養老院', '清清養老院', '清安養老院', '清景養老院', '清涼養老院'].includes(unit)) return '養護機構';
    if (unit === '清福護理之家') return '清福護理之家';
    if (unit === '生福課') return '生福課';
    return '其他機構';
};

// 依 targetStaff（被稽核人員）判斷該考核項目適用「護理」「照服」或「護理照服」，供項目名稱標註使用
export const getStaffTag = (targetStaff?: string) => {
    const s = String(targetStaff || '');
    const hasNurse = s.includes('護理') || /(^|[^A-Za-z])N[(]/.test(s);
    const hasAide = s.includes('照服') || /AN[(]/.test(s);
    if (s === '全體人員') return '護理照服';
    if (hasNurse && hasAide) return '護理照服';
    if (hasNurse) return '護理';
    if (hasAide) return '照服';
    return '';
};
// 組出「項目名稱(護理)」這類顯示用名稱；若 targetStaff 無法判斷則原樣傳回
export const withStaffTag = (name: string, targetStaff?: string) => {
    const tag = getStaffTag(targetStaff);
    return tag ? `${name}(${tag})` : name;
};

// --- 動態題庫：雙指標手部衛生定義 ---
export const DUAL_TECHNIQUES: Record<string, { id: string; name: string }[]> = {
    '抽痰': [{ id: 'dt1', name: '時機一：接觸住民前' }, { id: 'dt2', name: '時機二：執行清潔/無菌操作技術前' }, { id: 'dt3', name: '時機三：接觸住民體液/血液後' }, { id: 'dt5', name: '時機五：接觸住民週遭環境後' }],
    '傷口護理': [{ id: 'dt1', name: '時機一：接觸住民前' }, { id: 'dt2', name: '時機二：執行清潔/無菌操作技術前' }, { id: 'dt3', name: '時機三：接觸住民體液/血液後' }, { id: 'dt4', name: '時機四：接觸住民後' }],
    '鼻胃管灌食': [{ id: 'dt2-1', name: '時機二：執行清潔/無菌操作技術前' }, { id: 'dt1-1', name: '時機一：接觸住民前' }, { id: 'dt2-2', name: '時機二：執行清潔/無菌操作技術前' }, { id: 'dt1-2', name: '時機一：接觸住民前' }, { id: 'dt4', name: '時機四：接觸住民後' }],
    '備餐餵食': [{ id: 'dt1-1', name: '時機一：接觸住民前' }, { id: 'dt2', name: '時機二：執行清潔/無菌操作技術前' }, { id: 'dt1-2', name: '時機一：接觸住民前' }, { id: 'dt4', name: '時機四：接觸住民後' }],
    '翻身拍背換尿布': [{ id: 'dt1', name: '時機一：接觸住民前' }, { id: 'dt3', name: '時機三：接觸住民體液/血液後' }, { id: 'dt4', name: '時機四：接觸住民後' }],
    '其他': []
};

export const TIMING_OPTIONS = [
    { id: 'dt1', name: '時機一：接觸住民前' },
    { id: 'dt2', name: '時機二：執行清潔/無菌操作技術前' },
    { id: 'dt3', name: '時機三：接觸住民體液/血液後' },
    { id: 'dt4', name: '時機四：接觸住民後' },
    { id: 'dt5', name: '時機五：接觸住民週遭環境後' }
];

// ==========================================
// 🌟 預載題庫
// ==========================================

export const DEFAULT_TEMPLATES: Template[] = [
    // --- 雙指標特殊項目 ---
    {
        id: 'tpl-hand-hygiene-dual', name: '洗手遵從性及正確性', mainCategory: '照護品質類技術考', subCategory: '護理照服類', targetStaff: '全體人員', responsible: '感控專責', frequency: '4次/年', schedule: [1, 4, 7, 11], threshold: 90, isDual: true, items: []
    },
    // --- 照護品質類 ---
    {
        id: 'tpl-wash-hands-std', name: '洗手評核標準', mainCategory: '照護品質類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '感控專責', frequency: '3次/年', schedule: [2, 5, 10], threshold: 100,
        items: [
            { id: 'wh1', name: '洗手類型與用劑標準： ▫ 濕洗手使用 洗手乳（貼紙效期須為一個月內） ▫ 乾洗手使用 75% 酒精（貼紙效期須為一個月內）', maxScore: 5, score: 5, note: '' },
            { id: 'wh2', name: '擦手紙已補充，外袋已移除', maxScore: 5, score: 5, note: '' },
            { id: 'wh3', name: '執行濕洗手者，需張貼洗手五時機圖示', maxScore: 3, score: 3, note: '' },
            { id: 'wh4', name: '請移除手指與手腕飾品（如戒指、手鍊、手錶）以確保清潔', maxScore: 3, score: 3, note: '' },
            { id: 'wh5', name: '時機一.接觸住民前', maxScore: 5, score: 5, note: '' },
            { id: 'wh6', name: '時機二.執行清潔/無菌技術前', maxScore: 5, score: 5, note: '' },
            { id: 'wh7', name: '時機三.接觸住民體液、血液之後', maxScore: 5, score: 5, note: '' },
            { id: 'wh8', name: '時機四.接觸住民後', maxScore: 5, score: 5, note: '' },
            { id: 'wh9', name: '時機五.接觸住民環境後', maxScore: 5, score: 5, note: '' },
            { id: 'wh10', name: '濕洗手時保持雙手位置低於手肘 (若使用酒精乾洗手，則不再此限)', maxScore: 5, score: 5, note: '' },
            { id: 'wh11', name: '( 內 )掌心對掌心互相搓擦，至少5-10下', maxScore: 5, score: 5, note: '' },
            { id: 'wh12', name: '( 外 )掌背對掌心互相搓擦，至少5-10下', maxScore: 5, score: 5, note: '' },
            { id: 'wh13', name: '( 夾 )指縫間互相搓擦，至少5-10下 (固定同一節扣分)', maxScore: 5, score: 5, note: '' },
            { id: 'wh14', name: '( 弓 )指背對掌心互相搓揉，至少5-10下(拳頭直對掌心扣分)', maxScore: 5, score: 5, note: '' },
            { id: 'wh15', name: '( 大 )虎口姆指做輪狀旋轉搓擦，至少5-10下', maxScore: 5, score: 5, note: '' },
            { id: 'wh16', name: '( 立 )指尖集中於掌心互相搓擦，至少5-10下', maxScore: 5, score: 5, note: '' },
            { id: 'wh17', name: '( 腕 )旋轉搓擦雙手手腕，至少5-10下', maxScore: 5, score: 5, note: '' },
            { id: 'wh18', name: '洗手時長標準，濕洗手約40-60秒，乾洗手約20-30秒', maxScore: 5, score: 5, note: '' },
            { id: 'wh19', name: '沖洗、擦手與關水流程使用流動清水徹底沖洗雙手；2.使用拋棄式紙巾擦乾雙手；3.非感應式水龍頭，請以擦拭過紙巾關閉水龍頭後再丟棄)', maxScore: 5, score: 5, note: '' },
            { id: 'wh20', name: '情境1：將輪椅推離房間?(時機5)', maxScore: 3, score: 3, note: '' },
            { id: 'wh21', name: '情境2：鼻胃管灌食前?(時機2)', maxScore: 3, score: 3, note: '' },
            { id: 'wh22', name: '情境3：協助住民換尿布後(時機3或4)', maxScore: 3, score: 3, note: '' }
        ]
    },
    {
        id: 'tpl-isolation-gown', name: '穿脫隔離衣評核表', mainCategory: '照護品質類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '感控專責', frequency: '2次/年', schedule: [5, 10], threshold: 95,
        items: [
            { id: 'ig1', name: '洗手。', maxScore: 5, score: 5 }, { id: 'ig2', name: '戴上口罩做密合度測試。', maxScore: 10, score: 10 },
            { id: 'ig3', name: '戴上第一層手套', maxScore: 5, score: 5 }, { id: 'ig4', name: '穿連身防護衣(並繫好頸後帶子及腰帶) 。', maxScore: 10, score: 10 },
            { id: 'ig5', name: '戴護目鏡(或面罩)。', maxScore: 5, score: 5 }, { id: 'ig6', name: '戴上第二層手套(要包覆住隔離衣袖口)。', maxScore: 10, score: 10 },
            { id: 'ig7', name: '脫第一層手套（手套內面朝外）。', maxScore: 5, score: 5 }, { id: 'ig8', name: '脫護目鏡(或面罩)。', maxScore: 5, score: 5 },
            { id: 'ig9', name: '脫隔離衣，脫卸過程勿碰觸到污染面（將隔離衣往內摺起來，污染面摺入裡面）。', maxScore: 10, score: 10 }, { id: 'ig10', name: '脫第二層手套（手套內面朝外）。', maxScore: 5, score: 5 },
            { id: 'ig11', name: '脫口罩（不要觸摸口罩外面污染處）。', maxScore: 10, score: 10 }, { id: 'ig12', name: '垃圾分類(感染性垃圾袋)。', maxScore: 10, score: 10 },
            { id: 'ig13', name: '洗手。', maxScore: 10, score: 10 }
        ]
    },
    {
        id: 'tpl-n-cpr', name: 'CPR編組評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)+AN(照服)', responsible: '品管組長', frequency: '2次/年', schedule: [2, 8], threshold: 90,
        items: [
            { id: 'c1', name: '發現異常與呼救', maxScore: 5, score: 5 }, { id: 'c2', name: '協助平躺', maxScore: 5, score: 5 },
            { id: 'c3', name: '通報支援', maxScore: 3, score: 3 }, { id: 'c4', name: '安撫現場', maxScore: 3, score: 3 },
            { id: 'c5', name: '生命徵象測量', maxScore: 5, score: 5 }, { id: 'c6', name: '啟動CPR', maxScore: 5, score: 5 },
            { id: 'c7', name: '暢通呼吸道', maxScore: 5, score: 5 }, { id: 'c8', name: '交班', maxScore: 10, score: 10 },
            { id: 'c9', name: '推氧氣筒/抽痰機', maxScore: 5, score: 5 }, { id: 'c10', name: 'Ambu組裝與給氧', maxScore: 5, score: 5 },
            { id: 'c11', name: 'Ambu給氧操作', maxScore: 5, score: 5 }, { id: 'c12', name: '推急救車', maxScore: 5, score: 5 },
            { id: 'c13', name: '急救板與擺位', maxScore: 5, score: 5 }, { id: 'c14', name: '排除壓胸障礙物', maxScore: 2, score: 2 },
            { id: 'c15', name: 'CPR壓胸操作', maxScore: 5, score: 5 }, { id: 'c16', name: 'CPR持續', maxScore: 5, score: 5 },
            { id: 'c17', name: 'CPR協助', maxScore: 2, score: 2 }, { id: 'c18', name: '整理現場', maxScore: 3, score: 3 },
            { id: 'c19', name: '就醫協助', maxScore: 3, score: 3 }, { id: 'c20', name: '緊急通報與就醫', maxScore: 5, score: 5 },
            { id: 'c21', name: '洗手', maxScore: 2, score: 2 }, { id: 'c22', name: '完成紀錄及追蹤(口述)', maxScore: 3, score: 3 },
            { id: 'c23', name: '持續CPR(口述)', maxScore: 6, score: 6 }, { id: 'c24', name: '復甦姿勢(實作)', maxScore: 2, score: 2 }
        ]
    },
    {
        id: 'tpl-n-gcs', name: '昏迷指數(GCS)評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [2, 8], threshold: 95,
        items: [
            { id: 'g1', name: '1.洗手。', maxScore: 5, score: 5, note: '' },
            { id: 'g2', name: '2.睜眼反應(以E表示，滿分4分)', maxScore: 5, score: 5, note: '' },
            { id: 'g3', name: '4分：自然睜眼', maxScore: 5, score: 5, note: '' },
            { id: 'g4', name: '3分：呼喚會睜眼', maxScore: 5, score: 5, note: '' },
            { id: 'g5', name: '2分：有刺激或痛楚會睜眼', maxScore: 5, score: 5, note: '' },
            { id: 'g6', name: '1分：對於刺激無反應', maxScore: 5, score: 5, note: '' },
            { id: 'g7', name: '3.語言反應(以V表示，滿分5分)', maxScore: 5, score: 5, note: '' },
            { id: 'g8', name: '5分：說話有條理', maxScore: 5, score: 5, note: '' },
            { id: 'g9', name: '4分：可應答，但有答非所問的情形', maxScore: 5, score: 5, note: '' },
            { id: 'g10', name: '3分：可說出單字', maxScore: 5, score: 5, note: '' },
            { id: 'g11', name: '2分：可發出呻吟', maxScore: 5, score: 5, note: '' },
            { id: 'g12', name: '1分：無任何反應', maxScore: 5, score: 5, note: '' },
            { id: 'g13', name: '4.運動反應(以M表示，滿分6分)', maxScore: 5, score: 5, note: '' },
            { id: 'g14', name: '6分：可依指令動作', maxScore: 5, score: 5, note: '' },
            { id: 'g15', name: '5分：施以刺激時，可定位出疼痛位置', maxScore: 5, score: 5, note: '' },
            { id: 'g16', name: '4分：對疼痛刺激有反應，肢體會回縮', maxScore: 5, score: 5, note: '' },
            { id: 'g17', name: '3分：對疼痛刺激有反應，肢體會彎曲', maxScore: 5, score: 5, note: '' },
            { id: 'g18', name: '2分：對疼痛刺激有反應，肢體會伸直', maxScore: 5, score: 5, note: '' },
            { id: 'g19', name: '1分：無任何反應', maxScore: 5, score: 5, note: '' },
            { id: 'g20', name: '10.洗手並記錄', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-n-suction', name: '抽痰技術評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 's1', name: '洗手(時機一)向長輩說明將協助抽痰減緩緊張、拉上圍簾。', maxScore: 10, score: 10, note: '' },
            { id: 's2', name: '洗手(時機一)後，協助長輩正確擺位。', maxScore: 10, score: 10, note: '' },
            { id: 's3', name: '打開抽痰機，調整壓力120-150mmHg。', maxScore: 5, score: 5, note: '' },
            { id: 's4', name: '洗手(時機二)，打開無菌抽痰管，戴無菌手套.抽出抽痰管，連接抽痰連接管。', maxScore: 10, score: 10, note: '' },
            { id: 's5', name: '無壓力情況由鼻腔先放入(後口腔)..抽吸時一手按住控制口，一手旋轉抽痰管一面往回抽，且需注意長輩抽痰時的狀態。(間歇性)', maxScore: 15, score: 15, note: '' },
            { id: 's6', name: '每次抽吸時間不超過10~15 秒。', maxScore: 10, score: 10, note: '' },
            { id: 's7', name: '需再次抽吸時，二次之間需間隔1~3分鐘。', maxScore: 10, score: 10, note: '' },
            { id: 's8', name: '抽完痰後，用手套將髒的抽痰管包起。', maxScore: 10, score: 10, note: '' },
            { id: 's9', name: '應抽吸清水以沖淨抽痰管路，丟至感染性垃圾桶，包裝袋丟一般垃圾桶後洗手(時機三)。', maxScore: 10, score: 10, note: '' },
            { id: 's10', name: '拉開圍簾、洗手(時機五)，並記錄。', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-n-med', name: '給藥及藥單書寫評核標準', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [6, 11], threshold: 100,
        items: [
            { id: 'm1', name: '執行開鎖藥櫃（有口述或執行動作即給分）', maxScore: 5, score: 5, note: '' },
            { id: 'm2', name: '正確執行濕洗手', maxScore: 5, score: 5, note: '' },
            { id: 'm3', name: '從藥盒取出藥袋時(一讀)，確認藥袋跟藥盒上的床號跟姓名是否相符', maxScore: 5, score: 5, note: '' },
            { id: 'm4', name: '備藥時核對藥袋上醫囑跟給藥紀錄單是否一致且正確', maxScore: 5, score: 5, note: '' },
            { id: 'm5', name: '從藥袋取出藥物時(二讀)', maxScore: 5, score: 5, note: '' },
            { id: 'm6', name: '備藥時要清楚說出五對（缺一項則此項不給分）（1）姓名（2）藥物（3）劑量（4）時間 （5）途徑', maxScore: 10, score: 10, note: '' },
            { id: 'm7', name: '備藥過程檢查藥物是否變質、潮濕（有口述或執行動作即給分）', maxScore: 5, score: 5, note: '' },
            { id: 'm8', name: '完成藥包確認是否有清楚註明床號、姓名與餐別', maxScore: 5, score: 5, note: '' },
            { id: 'm9', name: '將藥袋放回藥盒時(三讀)，確認藥袋、藥包是否姓名床號一致', maxScore: 5, score: 5, note: '' },
            { id: 'm10', name: '把藥櫃鎖起來（有口述或執行動作即給分）', maxScore: 5, score: 5, note: '' },
            { id: 'm11', name: '正確執行濕洗手', maxScore: 5, score: 5, note: '' },
            { id: 'm12', name: '由藥盒取出藥包、核對藥包與給藥紀錄單確認是否與醫囑相符且正確(五對)，確認藥包上是否有清楚註明床號、姓名與餐別。', maxScore: 5, score: 5, note: '' },
            { id: 'm13', name: '核對完藥包後，於給藥紀錄單上打半勾。', maxScore: 5, score: 5, note: '' },
            { id: 'm14', name: '給藥前再次核對藥包與住民是否一致。', maxScore: 10, score: 10, note: '' },
            { id: 'm15', name: '給完藥後在給藥紀錄單上打全勾、並簽章。', maxScore: 5, score: 5, note: '' },
            { id: 'm16', name: '正確執行濕洗手並紀錄。', maxScore: 5, score: 5, note: '' },
            { id: 'm17', name: '17.情境：若未給藥，在給藥紀錄單上註記停藥原因。', maxScore: 5, score: 5, note: '' },
            { id: 'm18', name: '18.情境：針對藥物有疑問時立即核對藥袋輔佐。', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-n-wound', name: '傷口評估換藥護理評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [6, 12], threshold: 95,
        items: [
            { id: 'w1', name: '洗手 (洗手時機一) 。', maxScore: 8, score: 8, note: '' },
            { id: 'w2', name: '向個案解釋目的及程序。', maxScore: 8, score: 8, note: '' },
            { id: 'w3', name: '拉圍簾、洗手 (洗手時機二) 、戴手套。', maxScore: 8, score: 8, note: '' },
            { id: 'w4', name: '減少或解除壓力源', maxScore: 8, score: 8, note: '' },
            { id: 'w5', name: '減少或減除避免磨擦傷口', maxScore: 8, score: 8, note: '' },
            { id: 'w6', name: '準備個案姿勢，露出傷口部位。', maxScore: 8, score: 8, note: '' },
            { id: 'w7', name: '以塑膠袋上墊衛生紙置於傷口部位下。', maxScore: 8, score: 8, note: '' },
            { id: 'w8', name: '取下傷口上敷料。', maxScore: 5, score: 5, note: '' },
            { id: 'w9', name: '更換手套，洗手 (洗手時機三、二)', maxScore: 6, score: 6, note: '' },
            { id: 'w10', name: '以棉棒沾無菌生理食鹽水，由傷口中心往外環狀消毒，不可來回擦拭，再以棉棒沾優碘擦傷口，最後以生理食鹽水擦拭。', maxScore: 10, score: 10, note: '' },
            { id: 'w11', name: '覆蓋紗布以紙膠固定敷料。', maxScore: 7, score: 7, note: '' },
            { id: 'w12', name: '回復個案姿勢，整理用物。', maxScore: 7, score: 7, note: '' },
            { id: 'w13', name: '洗手後 (洗手時機三、四) 記錄傷口大小及潛行深度、分泌物、異味。', maxScore: 9, score: 9, note: '' }
        ]
    },
    {
        id: 'tpl-n-trach', name: '氣切造口護理技術評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [6, 12], threshold: 95,
        items: [
            { id: 't1', name: '洗手 (洗手時機一) 。', maxScore: 5, score: 5, note: '' },
            { id: 't2', name: '向長輩說明將協助氣切造口護理，拉圍簾、洗手 (洗手時機二) 。', maxScore: 10, score: 10, note: '' },
            { id: 't3', name: '戴上手套後，打開氣切套管相連環，以一手手指固定外管兩側，而後用一手取出內管置於CD碗內，並移除Y沙，最後脫去手套。', maxScore: 10, score: 10, note: '' },
            { id: 't4', name: '洗手後戴上手套 (洗手時機三、二) 。', maxScore: 10, score: 10, note: '' },
            { id: 't5', name: '以Aq B-I棉棒消毒氣切口，分上下兩部份環形消毒，由內到外消毒氣切板，再用N/S棉棒清洗。', maxScore: 15, score: 15, note: '' },
            { id: 't6', name: '將消毒過之內管套入，與外管組合，並扣牢扣環。 。', maxScore: 15, score: 15, note: '' },
            { id: 't7', name: '取出無菌Y紗，置於氣切造口周圍。', maxScore: 10, score: 10, note: '' },
            { id: 't8', name: '更換繫帶，將新固定帶左右兩側各別綁後，於頸部側面打平結，再取下舊繫帶並清洗。', maxScore: 5, score: 5, note: '' },
            { id: 't9', name: '清洗及消毒取出的內管：置於CD碗內，用3%H2O2浸泡約5-10分鐘。以清水洗淨。再以無菌蒸餾水浸泡沖洗。以無菌單隻手套收妥備用。', maxScore: 15, score: 15, note: '' },
            { id: 't10', name: '洗手 (洗手時機三、四)，如有異常需紀錄。', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-n-stoma', name: '造口護理技術評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [6, 12], threshold: 95,
        items: [
            { id: 'so1', name: '洗手 (洗手時機一) 。', maxScore: 5, score: 5, note: '' },
            { id: 'so2', name: '向個案解釋目的及程序。', maxScore: 10, score: 10, note: '' },
            { id: 'so3', name: '拉圍簾、洗手 (洗手時機二) 、戴手套。', maxScore: 10, score: 10, note: '' },
            { id: 'so4', name: '準備個案姿勢，露出傷口部位，並避免磨擦傷口。', maxScore: 10, score: 10, note: '' },
            { id: 'so5', name: ' 取下造口上紗布及Y紗後，更換手套，洗手 (洗手時機三、二)', maxScore: 15, score: 15, note: '' },
            { id: 'so6', name: '以棉棒沾無菌生理食鹽水，由傷口中心往外環狀消毒，不可來回擦拭，再以棉棒沾優碘擦傷口，最後以生理食鹽水擦拭。', maxScore: 15, score: 15, note: '' },
            { id: 'so7', name: '取出無菌Y紗，置於造口周圍。', maxScore: 10, score: 10, note: '' },
            { id: 'so8', name: '覆蓋紗布以紙膠固定敷料及管路。', maxScore: 5, score: 5, note: '' },
            { id: 'so9', name: '回復個案姿勢，整理用物。', maxScore: 15, score: 15, note: '' },
            { id: 'so10', name: '洗手 (洗手時機三、四)，如有異常需 記錄。', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-n-foley', name: '導尿管置入評核表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '1次/年', schedule: [7], threshold: 90,
        items: [
            { id: 'f1', name: '洗手(時機一)。', maxScore: 3, score: 3, note: '' },
            { id: 'f2', name: '向個案解釋目的及程序。', maxScore: 6, score: 6, note: '' },
            { id: 'f3', name: '拉圍簾後洗手(時機一)。', maxScore: 6, score: 6, note: '' },
            { id: 'f4', name: '協助病患脫去褲子或尿布，(採屈膝仰臥式。影片未拍攝)', maxScore: 4, score: 4, note: '' },
            { id: 'f5', name: '蓄尿袋綁於床欄，將膠帶先撕好固定於一旁。', maxScore: 4, score: 4, note: '' },
            { id: 'f6', name: '洗手(時機二)，以無菌方式打開導尿包於床尾，倒入優碘及生理食鹽水，以無菌方式放入空針及導尿管。', maxScore: 10, score: 10, note: '' },
            { id: 'f7', name: '消毒蒸餾水瓶口及開瓶蓋，一手戴無菌手套。(7與8順序顛倒)', maxScore: 6, score: 6, note: '' },
            { id: 'f8', name: '用空針抽取10㏄蒸餾水，再戴另一隻無菌手套，放置洞巾。', maxScore: 6, score: 6, note: '' },
            { id: 'f9', name: '打開Jelly潤滑導尿管。', maxScore: 6, score: 6, note: '' },
            { id: 'f10', name: '先用優碘棉棒消毒，再以生理食鹽水擦拭。(1)男個案：一手將陰莖提起拉直，另一手取棉棒作環狀消毒。(2)女個案：一手分開陰唇，另一手取棉棒先消毒尿道口兩側再消毒尿道口。', maxScore: 10, score: 10, note: '' },
            { id: 'f11', name: '教導個案張口哈氣將導尿管插入。(1)男個案：插入整個尿道長度。(2)女個案：插入約5公分。', maxScore: 10, score: 10, note: '' },
            { id: 'f12', name: '拿取蒸餾水固定水球，打入5-10㏄蒸餾水，之後移除洞巾。', maxScore: 6, score: 6, note: '' },
            { id: 'f13', name: '打開蓄尿袋接口並與尿管連接。', maxScore: 3, score: 3, note: '' },
            { id: 'f14', name: '固定尿管於個案身上。(1) 男個案：貼至下腹部或大腿前側。(2) 女個案：貼至大腿內側。', maxScore: 6, score: 6, note: '' },
            { id: 'f15', name: '垃圾分類(感染性垃圾袋及一般垃圾袋)。', maxScore: 4, score: 4, note: '' },
            { id: 'f16', name: '脫手套洗手(時機三)。', maxScore: 5, score: 5, note: '' },
            { id: 'f17', name: '觀察若無尿液引流，懷疑是否尿管阻塞，以扭轉尿管方式檢查後，洗手(時機四)，記錄。', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-n-ng-insert', name: '鼻胃管置入評核總表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '1次/年', schedule: [7], threshold: 95,
        items: [
            { id: 'ni1', name: '洗手 (洗手時機一) 。', maxScore: 8, score: 8, note: '' },
            { id: 'ni2', name: '向個案解釋。', maxScore: 10, score: 10, note: '' },
            { id: 'ni3', name: '拉圍簾。', maxScore: 5, score: 5, note: '' },
            { id: 'ni4', name: '搖高床頭30-60度。', maxScore: 10, score: 10, note: '' },
            { id: 'ni5', name: '洗手並戴手套 (洗手時機二) 。', maxScore: 8, score: 8, note: '' },
            { id: 'ni6', name: '測量鼻胃管插入長度（鼻尖至耳垂加上眉尖至劍突之距離）。', maxScore: 10, score: 10, note: '' },
            { id: 'ni7', name: '以Jelly潤滑鼻胃管。', maxScore: 8, score: 8, note: '' },
            { id: 'ni8', name: '將鼻胃管插入並請個案作吞嚥動作，置入約55~60cm。', maxScore: 10, score: 10, note: '' },
            { id: 'ni9', name: '將聽診器置於左上腹並打入少許空氣以確定鼻胃管在胃內。', maxScore: 10, score: 10, note: '' },
            { id: 'ni10', name: '將鼻胃管固定於鼻尖內。', maxScore: 10, score: 10, note: '' },
            { id: 'ni11', name: '脫手套並洗手 (洗手時機三、四) 。', maxScore: 8, score: 8, note: '' },
            { id: 'ni12', name: '記錄。', maxScore: 3, score: 3, note: '' }
        ]
    },
    {
        id: 'tpl-n-insulin', name: '胰島素注射評核總表', mainCategory: '照護品質類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '1次/年', schedule: [7], threshold: 95,
        items: [
            { id: 'i1', name: '取出胰島素核對醫囑執行五對，並確認針劑上是否有清楚註明床號、姓名。', maxScore: 10, score: 10, note: '' },
            { id: 'i2', name: '洗手。', maxScore: 5, score: 5, note: '' },
            { id: 'i3', name: '查個案血糖值，確認施打部位，及確認有無禁治療部位。', maxScore: 10, score: 10, note: '' },
            { id: 'i4', name: '核對個案及其施打、進餐時間。', maxScore: 5, score: 5, note: '' },
            { id: 'i5', name: '備妥藥物攜至個案單位，向個案解釋目的及程序。', maxScore: 5, score: 5, note: '' },
            { id: 'i6', name: '施打前再次將藥物及給藥紀錄單核對。', maxScore: 10, score: 10, note: '' },
            { id: 'i7', name: '準備個案注射部位，用酒精棉片環狀消毒注射部位。', maxScore: 10, score: 10, note: '' },
            { id: 'i8', name: '注射藥物(1)一般患者：用拇指及中指捏起局部組織，針頭呈45-60度插入。(2)肥胖患者：用拇指及中指繃緊皮膚，針頭呈90度插入', maxScore: 15, score: 15, note: '' },
            { id: 'i9', name: '拔出針頭，以酒精棉片輕按住部位2-3秒。', maxScore: 10, score: 10, note: '' },
            { id: 'i10', name: '整理單位，處理用物。', maxScore: 5, score: 5, note: '' },
            { id: 'i11', name: '給完藥後在給藥紀錄單上打全勾、並簽章。', maxScore: 10, score: 10, note: '' },
            { id: 'i12', name: '洗手並完成紀錄。', maxScore: 5, score: 5, note: '' }
        ]
    },
    // --- 照服類 ---
    {
        id: 'tpl-an-ng-std-v2', name: '鼻胃管灌食評核標準', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [1, 7], threshold: 90,
        items: [
            { id: 'an-ng1', name: '目的:維護住民安全接受鼻胃管灌食', maxScore: 5, score: 5 }, { id: 'an-ng2', name: '用物準備:灌食空針1個、管灌食物、杯子盛溫開水1杯、衛生紙或毛巾1條', maxScore: 5, score: 5 },
            { id: 'an-ng3', name: '向住民說明目的後至灌食準備區', maxScore: 5, score: 5 }, { id: 'an-ng4', name: '洗手(時機二)，準備灌食用物、調製配方奶', maxScore: 5, score: 5 },
            { id: 'an-ng5', name: '至住民單位，核對住民(姓名、奶量、水量)', maxScore: 5, score: 5 }, { id: 'an-ng6', name: '洗手(時機一)', maxScore: 5, score: 5 },
            { id: 'an-ng7', name: '調整姿勢及正確擺位，住民採半坐臥45-60°或坐姿90°', maxScore: 5, score: 5 }, { id: 'an-ng8', name: '灌食前洗手(時機二)', maxScore: 5, score: 5 },
            { id: 'an-ng9', name: '確定鼻胃管的刻度位置是否正確以及有無在口中纏繞', maxScore: 5, score: 5 }, { id: 'an-ng10', name: '反抽出咖啡色或黑色反抽物時，應立即報告護理人員', maxScore: 5, score: 5 },
            { id: 'an-ng11', name: '反抽超過100CC需將反抽物推回，減少灌食量', maxScore: 5, score: 5 }, { id: 'an-ng12', name: '灌食前先灌入10cc溫開水潤濕管壁', maxScore: 5, score: 5 },
            { id: 'an-ng13', name: '適當流速灌食(灌食高度30-40公分)', maxScore: 5, score: 5 }, { id: 'an-ng14', name: '灌食過程中，如有異常(嘔吐、咳嗽、發紺)，應立即停止灌食並通知護理人員', maxScore: 5, score: 5 },
            { id: 'an-ng15', name: '灌食時須注意勿使空氣進入', maxScore: 5, score: 5 }, { id: 'an-ng16', name: '灌食後少量溫開水沖淨管壁', maxScore: 5, score: 5 },
            { id: 'an-ng17', name: '拴緊蓋子', maxScore: 5, score: 5 }, { id: 'an-ng18', name: '灌食後住民繼續採半坐臥姿勢', maxScore: 5, score: 5 },
            { id: 'an-ng19', name: '洗手(時機一)整理住民單位並協助復位', maxScore: 5, score: 5 }, { id: 'an-ng20', name: '洗手(時機四)離開並記錄', maxScore: 5, score: 5 }
        ]
    },
    {
        id: 'tpl-an-feed', name: '備餐餵食評核標準', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [1, 7], threshold: 90,
        items: [
            { id: 'f1', name: '圍兜、衛生紙、餐具、餐食、椅子', maxScore: 5, score: 5, note: '' },
            { id: 'f2', name: '(洗手時機一) 向住民說明準備用餐。', maxScore: 5, score: 5, note: '' },
            { id: 'f3', name: '(洗手時機二) 準備用物及備餐至用餐區', maxScore: 5, score: 5, note: '' },
            { id: 'f4', name: '(洗手時機一) 協助住民採坐姿端正後協助肩膀揉捏、雙頰肌肉及顴骨下唾液腺繞圈按摩10下， 喚醒長輩', maxScore: 10, score: 10, note: '' },
            { id: 'f5', name: '檢查口腔清潔無異物。(需要者戴上假牙)', maxScore: 5, score: 5, note: '' },
            { id: 'f6', name: '核對餐食與住民需求相符，確認食物溫度，避免過燙。', maxScore: 10, score: 10, note: '' },
            { id: 'f7', name: '餵食者坐於椅上，與長輩平視。', maxScore: 5, score: 5, note: '' },
            { id: 'f8', name: '湯匙盛裝小口食物量，先碰觸嘴唇後再以正面45度斜角進入口腔', maxScore: 5, score: 5, note: '' },
            { id: 'f9', name: '評估吞嚥情形， 待一口吞完才餵食下一口。', maxScore: 5, score: 5, note: '' },
            { id: 'f10', name: '如遇到住民拒絕進食，不可予以強迫，避免噎食。', maxScore: 5, score: 5, note: '' },
            { id: 'f11', name: '餵食結束協助住民口腔清潔', maxScore: 10, score: 10, note: '' },
            { id: 'f12', name: '餵食後住民繼續採(1)半坐臥或坐姿，至少(2)30-60分鐘以上。', maxScore: 5, score: 5, note: '' },
            { id: 'f13', name: '整理住民用餐區， (洗手時機四) 紀錄後離開', maxScore: 5, score: 5, note: '' },
            { id: 'f14', name: '注意事項一：如發現住民進食嗆咳嚴重，應與護理師(或機構長)反應。', maxScore: 10, score: 10, note: '' },
            { id: 'f15', name: '注意事項二：如特殊狀況需於床上用餐，須採半坐臥姿45ﾟ~60ﾟ。', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-an-perineal', name: '會陰沖洗評核標準', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 'p1', name: '(洗手時機一) 向住民說明', maxScore: 10, score: 10, note: '' },
            { id: 'p2', name: '拉上隔簾（單人房關門），以保護住民隱私。', maxScore: 5, score: 5, note: '' },
            { id: 'p3', name: '沖洗者以手腕內側試水溫。(口訴41-43度)', maxScore: 10, score: 10, note: '' },
            { id: 'p4', name: '(洗手時機二) 並調整住民可接受之水溫。', maxScore: 10, score: 10, note: '' },
            { id: 'p5', name: '沖洗器開口朝向床尾', maxScore: 10, score: 10, note: '' },
            { id: 'p6', name: '女住民採屈膝仰臥；男住民採平躺仰臥。', maxScore: 10, score: 10, note: '' },
            { id: 'p7', name: '男性：仔細清洗皺折處污垢；女性：大小陰唇應分開清洗，陰道口分泌物應仔細清洗', maxScore: 10, score: 10, note: '' },
            { id: 'p8', name: '再用沖洗壺之溫水，由上往下邊沖邊洗去分泌物。(洗手時機三)', maxScore: 10, score: 10, note: '' },
            { id: 'p9', name: '用毛巾或衛生紙由上往下擦拭(輕拍)。', maxScore: 5, score: 5, note: '' },
            { id: 'p10', name: ' 洗手時機三', maxScore: 5, score: 5, note: '' },
            { id: 'p11', name: '整理長輩衣物，拉開圍簾 (洗手時機五)', maxScore: 5, score: 5, note: '' },
            { id: 'p12', name: '過程中觀察會陰部有無破皮、出血、紅腫等異常情形。', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-an-wheelchair', name: '上下床輪椅使用評核', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 'w1', name: '檢查輪椅是否安全可使用 實際執行確認： 左右煞車、後煞車功能、雙側踏板、輪胎完整性、輪椅座墊', maxScore: 5, score: 5, note: '' },
            { id: 'w2', name: '輪椅故障，無進行更換無故障輪椅則不給分', maxScore: 5, score: 5, note: '' },
            { id: 'w3', name: '將 輪椅推至床尾 ，使 椅背與床平行 或 45度角', maxScore: 5, score: 5, note: '' },
            { id: 'w4', name: '固定輪子，將腳踏板收起', maxScore: 5, score: 5, note: '' },
            { id: 'w5', name: '接觸住民前須確實執行洗手 (洗手時機一)', maxScore: 5, score: 5, note: '' },
            { id: 'w6', name: '下床前觀察住民意識及臉色或詢問是否有不適症狀【如有異常通知護理人員】', maxScore: 10, score: 10, note: '' },
            { id: 'w7', name: '有尿管者先將尿管反摺，移至下床側【 無尿管之長輩考核時需口頭說明 】', maxScore: 5, score: 5, note: '' },
            { id: 'w8', name: '以正確姿勢及擺位坐入輪椅【 長輩碰撞直接不給分 】', maxScore: 5, score: 5, note: '' },
            { id: 'w9', name: '有尿管者掛好尿袋【 無尿管之長輩考核時需口頭說明 】', maxScore: 5, score: 5, note: '' },
            { id: 'w10', name: '將腳踏板放好雙腳擺放正確位置', maxScore: 5, score: 5, note: '' },
            { id: 'w11', name: '推至活動地點，確實執行洗手 (洗手時機四)', maxScore: 5, score: 5, note: '' },
            { id: 'w12', name: '將輪椅推至床尾固定，使椅背與床平行或45度角。', maxScore: 5, score: 5, note: '' },
            { id: 'w13', name: '固定輪子，將腳踏板收起', maxScore: 5, score: 5, note: '' },
            { id: 'w14', name: '接觸住民前須確實執行洗手 (洗手時機一)', maxScore: 5, score: 5, note: '' },
            { id: 'w15', name: '有尿管者先將尿管反摺,移至上床側【無尿管之長輩考核時需口頭說明】', maxScore: 5, score: 5, note: '' },
            { id: 'w16', name: '以正確姿勢協助住民上床及協助住民床上擺位【長輩碰撞直接不給分】', maxScore: 5, score: 5, note: '' },
            { id: 'w17', name: '有尿管者掛好尿袋【無尿管之長輩考核時需口頭說明】', maxScore: 5, score: 5, note: '' },
            { id: 'w18', name: '上床後觀察住民意識及臉色或詢問是否有不適症狀【如有異常通知護理人員】', maxScore: 5, score: 5, note: '' },
            { id: 'w19', name: '確實執行洗手(洗手時機四)', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-an-turn', name: '翻身拍背擺位評核標準', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 't1', name: '枕頭、翻身枕、毛巾或小浴巾(衛生紙)視住民需要而定。', maxScore: 5, score: 5, note: '' },
            { id: 't2', name: '向住民說明，準備用物並拉上圍簾', maxScore: 5, score: 5, note: '' },
            { id: 't3', name: '照服員站立正確方向。', maxScore: 5, score: 5, note: '' },
            { id: 't4', name: '(洗手時機一) 後將住民被單掀開，枕頭移至床緣，住民雙手放在胸前兩腳交叉。', maxScore: 5, score: 5, note: '' },
            { id: 't5', name: '照服員將一隻手放在住民肩部，另一隻手放在臀部給予翻側身(轉向照服員)。', maxScore: 5, score: 5, note: '' },
            { id: 't6', name: '準備小毛巾或衛生紙墊於住民臉部下方', maxScore: 5, score: 5, note: '' },
            { id: 't7', name: '先了解痰液聚集部位(先詢問護理人員)', maxScore: 5, score: 5, note: '' },
            { id: 't8', name: '將枕頭放至住民胸前，開始給予住民扣擊拍背。', maxScore: 5, score: 5, note: '' },
            { id: 't9', name: '扣擊部位需先墊上衣物毛巾或小浴巾。', maxScore: 5, score: 5, note: '' },
            { id: 't10', name: '手做成杯狀，用腕部力量適中，並有節律扣擊。', maxScore: 5, score: 5, note: '' },
            { id: 't11', name: '先拍痰液聚集部位，扣擊時間1分鐘，將痰拍鬆', maxScore: 10, score: 10, note: '' },
            { id: 't12', name: '正確叩擊位置方式(由下往上)扣擊時間3-5分鐘', maxScore: 10, score: 10, note: '' },
            { id: 't13', name: '速率每分鐘120下', maxScore: 5, score: 5, note: '' },
            { id: 't14', name: '拍背過程隨時注意觀察住民臉色', maxScore: 5, score: 5, note: '' },
            { id: 't15', name: '了解勿扣擊住民脊椎及軟組織，如乳房或腎臟位置（5分）。(須於飯後,灌食後一小時以上，才能拍背(5分))', maxScore: 10, score: 10, note: '' },
            { id: 't16', name: '協助住民正確擺位', maxScore: 5, score: 5, note: '' },
            { id: 't17', name: '整理住民單位，拉開圍簾後， (洗手時機四) 並記錄及簽名', maxScore: 5, score: 5, note: '' }
        ]
    },
    {
        id: 'tpl-an-restraint', name: '保護性約束評核表', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [4, 10], threshold: 90,
        items: [
            { id: 'r1', name: '(1)預防住民跌倒(2)預防住民自我傷害及管路自拔，給予保護性約束', maxScore: 6, score: 6, note: '' },
            { id: 'r2', name: '(1)保護性約束前須向長輩、家屬討論目的及解釋原因(2)簽署約束同意書，確認約束項目、部位及時機，以降低被約束者的焦慮。', maxScore: 6, score: 6, note: '' },
            { id: 'r3', name: '選擇適當的約束種類，如：手腕約束帶、網球手拍、輪椅約束帶、背心約束帶、床上固定帶、餐板', maxScore: 5, score: 5, note: '' },
            { id: 'r4', name: '評估被約束者約束前是否有進食、喝水或上廁所之生理需求。', maxScore: 3, score: 3, note: '' },
            { id: 'r5', name: '(1)約束前先與長輩互動', maxScore: 10, score: 10, note: '' },
            { id: 'r6', name: '(2)評估約束帶及其配件是否完整', maxScore: 10, score: 10, note: '' },
            { id: 'r7', name: '(3)約束過程和長輩互動，緩解長輩不安感', maxScore: 10, score: 10, note: '' },
            { id: 'r8', name: '(4)約束的鬆緊度以可伸入2橫指 / 註1:束帶需調整至適合住民的寬鬆 / 註2:上固定帶的鬆緊度以可伸入1個手臂可伸入為主', maxScore: 10, score: 10, note: '' },
            { id: 'r9', name: '約束的鬆緊度，以可伸入2橫指為宜，須每30分鐘注意及觀察皮膚有無腫脹、破皮', maxScore: 10, score: 10, note: '' },
            { id: 'r10', name: '每二小時需輪流鬆開4肢約束帶，幫助住民活動肢體各5分鐘', maxScore: 10, score: 10, note: '' },
            { id: 'r11', name: '保持被約束部位及約束帶的清潔。', maxScore: 5, score: 5, note: '' },
            { id: 'r12', name: '依住民情形，重新調整約束種類及評估約束必要性。', maxScore: 5, score: 5, note: '' },
            { id: 'r13', name: '必要時需陪伴安慰', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-an-oral', name: '口腔清潔評核標準', mainCategory: '照護品質類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [5, 11], threshold: 90,
        items: [
            { id: 'o1', name: '(洗手時機二) 準備用物（牙刷/牙膏或漱口水/毛巾/圍兜/臉盆）、環境燈光充足', maxScore: 5, score: 5, note: '' },
            { id: 'o2', name: '(洗手時機一) 向住民解釋並安撫情緒', maxScore: 5, score: 5, note: '' },
            { id: 'o3', name: '帶住民至洗臉台協助住民取半坐臥或坐姿（頭偏向一側45-60度）(絕對臥床住民採半坐臥姿)', maxScore: 10, score: 10, note: '' },
            { id: 'o4', name: '毛巾、圍兜或臉盆墊於胸前及下顎,避免弄濕衣服', maxScore: 5, score: 5, note: '' },
            { id: 'o5', name: '若意識不清者或牙關緊閉者,以壓舌板或牙刷包紗布,由口腔側面輕輕置入,協助張開口腔以便清潔(口述)', maxScore: 5, score: 5, note: '' },
            { id: 'o6', name: '刷牙方向口訣: 右(左)邊開始 右(左)邊結束(需同側)', maxScore: 5, score: 5, note: '' },
            { id: 'o7', name: '牙齒及牙齦(無牙或缺牙者)依序清潔: 依圖示1-8步驟,頰側 → 咬合面 → 舌側 → 舌面 最後刷舌面，漱口完成', maxScore: 15, score: 15, note: '' },
            { id: 'o8', name: '刷牙注意事項: (1)牙刷呈45度，(2)上排向上(3)下排向下', maxScore: 10, score: 10, note: '' },
            { id: 'o9', name: '牙齒 每2顆2顆刷', maxScore: 5, score: 5, note: '' },
            { id: 'o10', name: '清洗時需涵蓋一點牙齦(清除牙菌斑)', maxScore: 5, score: 5, note: '' },
            { id: 'o11', name: '對象:可自行口腔清潔者 (口述) 1.協助確認用物完整(1) 2.指導清潔方式(2) 3.待住民刷牙後確認牙口狀況(2)', maxScore: 5, score: 5, note: '' },
            { id: 'o12', name: '假牙清潔:*(1) 口訣->沖泡洗(3分) (口述) (2)沖:使用清水沖洗假牙，去除較大食物殘渣(避免熱水) (3分) (3)泡:假牙放入水杯,倒水蓋住假牙,或丟入假牙清潔 (3分) (4)洗:配戴前再以清水清洗 (3分) 註:(5)如果沒有立即配戴需求,可於清潔後泡於清水中，保持濕潤,以免變形 (3分) (口述)', maxScore: 15, score: 15, note: '' },
            { id: 'o13', name: '協助住民清潔與擦拭，確認口腔無異味、無食物殘渣、及舌苔清除', maxScore: 5, score: 5, note: '' },
            { id: 'o14', name: '(洗手時機三) 清理並歸還用物、保持環境整潔、完成紀錄', maxScore: 5, score: 5, note: '' }
        ]
    },

    // --- 儀器操作類 ---
    {
        id: 'tpl-eq-wheelchair-op', name: '輪椅使用操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '照服類', targetStaff: 'AN(照服)', responsible: '照服組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 'eq-wc1', name: '能正確說出腳踏板高度須讓使用者 乘坐時雙腳放在腳踏板上，大腿前緣也剛好接觸到座椅椅面。', maxScore: 20, score: 20, note: '' },
            { id: 'eq-wc2', name: '能知道輪椅防傾桿位置', maxScore: 15, score: 15, note: '' },
            { id: 'eq-wc3', name: '能清楚說出手推輪圈', maxScore: 15, score: 15, note: '' },
            { id: 'eq-wc4', name: '能正確操作輪椅剎車. 拆解 高背輪椅腳踏板.', maxScore: 20, score: 20, note: '' },
            { id: 'eq-wc5', name: '能知道輪椅清潔每周清洗一次', maxScore: 10, score: 10, note: '' },
            { id: 'eq-wc6', name: '能清楚說出私人輪椅若有異常時聯繫儀器廠商>報價>通知家屬的流程', maxScore: 10, score: 10, note: '' },
            { id: 'eq-wc7', name: '能清楚說出公用輪椅若有異常時報修流程', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-eq-o2-cylinder', name: '氧氣鋼瓶操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '品管組長', frequency: '2次/年', schedule: [2, 8], threshold: 95,
        items: [
            { id: 'eq-o2c1', name: '能清楚認識每一個開關功能及意義', maxScore: 10, score: 10, note: '' },
            { id: 'eq-o2c2', name: '能正確操作氧氣鋼瓶使用開關，並調節流量', maxScore: 10, score: 10, note: '' },
            { id: 'eq-o2c3', name: '能將蒸餾水倒入潮濕瓶，蒸餾水需低於一半瓶身', maxScore: 15, score: 15, note: '' },
            { id: 'eq-o2c4', name: '能清楚說出氧氣鋼瓶使用完畢後潮濕瓶清潔方法(清水洗淨晾乾)', maxScore: 15, score: 15, note: '' },
            { id: 'eq-o2c5', name: '能清楚說出氧氣鋼瓶中壓力表代表意義', maxScore: 15, score: 15, note: '' },
            { id: 'eq-o2c6', name: '能清楚說出氧氣鋼瓶中壓力表低於50Kg時須更新', maxScore: 15, score: 15, note: '' },
            { id: 'eq-o2c7', name: '能清楚說出氧氣鋼瓶擺放地點', maxScore: 10, score: 10, note: '' },
            { id: 'eq-o2c8', name: '能清楚說出氧氣鋼瓶故障情況申請維修處理流程', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-eq-elec-bed', name: '護理電動床操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '照服組長', frequency: '1次/年', schedule: [7], threshold: 90,
        items: [
            { id: 'eq-bed1', name: '能清楚認識及說出每一個開關按鈕功能', maxScore: 20, score: 20, note: '' },
            { id: 'eq-bed2', name: '能正確操作每一個開關按鈕功能', maxScore: 20, score: 20, note: '' },
            { id: 'eq-bed3', name: '能清楚說出護理電動床消毒操作方法及步驟', maxScore: 20, score: 20, note: '' },
            { id: 'eq-bed4', name: '能清楚說出護理電動床異常情況排除', maxScore: 20, score: 20, note: '' },
            { id: 'eq-bed5', name: '能清楚說出護理電動床故障情況申請維修處理流程', maxScore: 20, score: 20, note: '' }
        ]
    },
    {
        id: 'tpl-eq-steam-inhaler', name: '蒸氣吸入機操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '品管組長', frequency: '2次/年', schedule: [5, 11], threshold: 90,
        items: [
            { id: 'eq-si1', name: '能清楚認識及說出每一個開關按鈕功能', maxScore: 10, score: 10, note: '' },
            { id: 'eq-si2', name: '能清楚說出蒸氣吸入機擺放地點', maxScore: 10, score: 10, note: '' },
            { id: 'eq-si3', name: '能正確組裝拆解蒸氣吸入機及清洗', maxScore: 15, score: 15, note: '' },
            { id: 'eq-si4', name: '能正確操作蒸氣吸入機', maxScore: 15, score: 15, note: '' },
            { id: 'eq-si5', name: '能正確於蒸氣吸入機添加藥物及步驟', maxScore: 15, score: 15, note: '' },
            { id: 'eq-si6', name: '能回答蒸氣吸入機使用目的', maxScore: 15, score: 15, note: '' },
            { id: 'eq-si7', name: '能清楚說出蒸氣吸入機及液體收集槽異常情況排除', maxScore: 10, score: 10, note: '' },
            { id: 'eq-si8', name: '能清楚說出蒸氣吸入機故障情況申請維修處理流程', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-eq-o2-maker', name: '氧氣製造機操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '品管組長', frequency: '2次/年', schedule: [5, 11], threshold: 90,
        items: [
            { id: 'eq-om1', name: '能指出機構內氧氣製造機擺放地點', maxScore: 10, score: 10, note: '' },
            { id: 'eq-om2', name: '能開啟開機按鈕 。', maxScore: 10, score: 10, note: '' },
            { id: 'eq-om3', name: '能正確操作製氧機濃度調整', maxScore: 15, score: 15, note: '' },
            { id: 'eq-om4', name: '能正確說出潮濕瓶的目的及潮溼瓶內添加蒸餾水及蒸餾水不可超過1/2潮濕瓶身', maxScore: 20, score: 20, note: '' },
            { id: 'eq-om5', name: '能說出氧氣製造機使用完畢清潔方法=外殼使用清水擦拭、潮濕瓶洗淨晾乾', maxScore: 20, score: 20, note: '' },
            { id: 'eq-om6', name: '能清楚說出氧氣製造機及潮濕瓶故障時請儀器廠商初步確認問題後請POS報修', maxScore: 15, score: 15, note: '' },
            { id: 'eq-om7', name: '能說出平日保養辦法  每週開機30分鐘，並清洗過濾棉', maxScore: 10, score: 10, note: '' }
        ]
    },
    {
        id: 'tpl-eq-vital-signs', name: '生命量測儀操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理照服類', targetStaff: 'N(護理)+AN(照服)', responsible: '品管組長', frequency: '2次/年', schedule: [3, 9], threshold: 100,
        items: [
            { id: 'eq-vs1', name: '能清楚認識及說出每一個開關按鈕功能', maxScore: 15, score: 15, note: '' },
            { id: 'eq-vs2', name: '能清楚生命量測儀擺放地點', maxScore: 15, score: 15, note: '' },
            { id: 'eq-vs3', name: '能正確操作生命量測儀(含額溫槍、血氧機、血壓計)量測步驟', maxScore: 25, score: 25, note: '' },
            { id: 'eq-vs4', name: '能清楚說出(含額溫槍、血氧機、血壓計)消毒操作方法及步驟', maxScore: 15, score: 15, note: '' },
            { id: 'eq-vs5', name: '能清楚說出(含額溫槍、血氧機、血壓計)維護及保養方法及步驟', maxScore: 15, score: 15, note: '' },
            { id: 'eq-vs6', name: '能判斷異常警示，並正確處理，如：機器沒電', maxScore: 15, score: 15, note: '' }
        ]
    },
    {
        id: 'tpl-eq-resuscitator', name: '甦醒球操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [2, 8], threshold: 90,
        items: [
            { id: 'eq-rs1', name: '能清楚說出甦醒球放置地點', maxScore: 20, score: 20, note: '' },
            { id: 'eq-rs2', name: '能正確組裝拆裝甦醒球', maxScore: 20, score: 20, note: '' },
            { id: 'eq-rs3', name: '能正確銜接疏甦醒球與氧氣鋼瓶及氧氣面罩', maxScore: 20, score: 20, note: '' },
            { id: 'eq-rs4', name: '能正確拆解甦醒球並清洗', maxScore: 20, score: 20, note: '' },
            { id: 'eq-rs5', name: '清楚甦醒球使用與計價原則', maxScore: 20, score: 20, note: '' }
        ]
    },
    {
        id: 'tpl-eq-suction', name: '抽痰機操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [3, 9], threshold: 90,
        items: [
            { id: 'eq-sc1', name: '能說出抽痰機及收集瓶擺放地點', maxScore: 10, score: 10, note: '' },
            { id: 'eq-sc2', name: '能正確組裝抽痰機', maxScore: 10, score: 10, note: '' },
            { id: 'eq-sc3', name: '能正確說出開關.壓力調節.短管過濾器.接收集瓶.外科接管各自銜接位置', maxScore: 25, score: 25, note: '' },
            { id: 'eq-sc4', name: '能正確說出收集瓶消毒每班以漂白水消毒', maxScore: 15, score: 15, note: '' },
            { id: 'eq-sc5', name: '能說出抽痰機平日以清水擦拭外觀維持清潔', maxScore: 15, score: 15, note: '' },
            { id: 'eq-sc6', name: '能在抽痰前確認壓力是否足夠.異常情況排除', maxScore: 10, score: 10, note: '' },
            { id: 'eq-sc7', name: '能清楚說出抽痰機及收集瓶故障情況申請維修處理流程', maxScore: 15, score: 15, note: '' }
        ]
    },
    {
        id: 'tpl-eq-laryngoscope', name: '喉頭鏡操作技術評核表', mainCategory: '儀器操作類技術考', subCategory: '護理類', targetStaff: 'N(護理)', responsible: '品管組長', frequency: '2次/年', schedule: [2, 8], threshold: 90,
        items: [
            { id: 'eq-ls1', name: '能知道喉頭鏡放置位置', maxScore: 15, score: 15, note: '' },
            { id: 'eq-ls2', name: '能正確組裝喉頭鏡', maxScore: 15, score: 15, note: '' },
            { id: 'eq-ls3', name: '能正確拆下喉頭鏡把', maxScore: 20, score: 20, note: '' },
            { id: 'eq-ls4', name: '能正確更換電池', maxScore: 15, score: 15, note: '' },
            { id: 'eq-ls5', name: '能清楚說出喉頭鏡長短使用對象', maxScore: 20, score: 20, note: '' },
            { id: 'eq-ls6', name: '能清楚說出喉頭鏡使用完畢清潔方法', maxScore: 15, score: 15, note: '' }
        ]
    }
];
