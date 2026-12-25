// @ts-nocheck
// 技術考 Excel 匯出：自舊技術考系統（sd762/- index.html）逐行搬入，版面與舊網站完全相同。
// 使用與舊網站相同版本的函式庫（xlsx-js-style 1.2.0、exceljs 4.4.0、jszip 3.10.1），於匯出時才載入。
import { getStaffTag } from './templates'

const LIBS = [
  ['XLSX', 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js'],
  ['ExcelJS', 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'],
  ['JSZip', 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'],
]
let libsReady = null
function loadLibs() {
  libsReady ??= Promise.all(LIBS.map(([g, src]) => window[g] ? Promise.resolve() : new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => fail(new Error('無法載入 ' + src)); document.head.appendChild(s)
  }))).catch((e) => { libsReady = null; throw e })
  return libsReady
}

let logoCache = null
async function getLogoBase64() {
  if (logoCache != null) return logoCache
  try {
    const blob = await (await fetch('./tech-audit-logo.png')).blob()
    logoCache = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:image\/png;base64,/, '')); r.readAsDataURL(blob) })
  } catch { logoCache = '' }
  return logoCache
}

async function addLogoToWorkbook(uint8Array, filename, pageOpts) {
  const ExcelJS = window.ExcelJS, JSZip = window.JSZip
  const logoImgSrc = 'data:image/png;base64,' + (await getLogoBase64())
  const document_ = { querySelector: () => ({ src: logoImgSrc }) }
                try {
                    const logoImg = document_.querySelector();
                    const logoBase64 = (logoImg?.src || '').replace('data:image/png;base64,', '');
                    const wb2 = new ExcelJS.Workbook();
                    await wb2.xlsx.load(uint8Array instanceof ArrayBuffer ? uint8Array : (uint8Array.buffer || uint8Array));
                    // SheetJS 產生的檔案沒有 <sheetFormatPr>，ExcelJS 載入後再寫出會漏掉必填的 defaultRowHeight，
                    // 導致 Excel 判定檔案毀損而打不開；載入後逐一補上預設列高即可避免。
                    wb2.worksheets.forEach(w => { if (!w.properties.defaultRowHeight || isNaN(w.properties.defaultRowHeight)) w.properties.defaultRowHeight = 15; });
                    if (logoBase64) {
                        const imageId = wb2.addImage({ base64: logoBase64, extension: 'png' });
                        for (const ws of wb2.worksheets) {
                            // 預設只在左上角放一個；超過一頁寬的工作表（區塊往右延伸）則每個區塊起點各放一個
                            const sheetCfg = (pageOpts && pageOpts.perSheet && pageOpts.perSheet[ws.name]) || {};
                            (sheetCfg.logoCols || [0]).forEach(c => {
                                ws.addImage(imageId, { tl: { col: c + 0.08, row: 0.08 }, ext: { width: 110, height: 48 }, editAs: 'oneCell' });
                            });
                        }
                    }
                    // 鎖定列印版面：A4 + 指定方向 + 寬度縮成一頁，避免每次列印都要手動調整頁面設定
                    if (pageOpts) {
                        const defs = pageOpts.defaults || {};
                        for (const ws of wb2.worksheets) {
                            const cfg = { ...defs, ...((pageOpts.perSheet && pageOpts.perSheet[ws.name]) || {}) };
                            const setup = {
                                paperSize: 9, // A4
                                orientation: cfg.orientation || 'portrait',
                                horizontalCentered: true,
                                margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
                            };
                            // 有指定縮放比就用固定比例（最保險）；否則交給 Excel 自動縮成一頁寬
                            if (cfg.scale && cfg.scale < 100) {
                                setup.scale = cfg.scale;
                            } else {
                                setup.fitToPage = true;
                                setup.fitToWidth = 1;
                                setup.fitToHeight = cfg.fitOnePage ? 1 : 0;
                            }
                            ws.pageSetup = setup;
                            // 指定強制分頁位置（例如洗手稽核明細每 3 人一組獨立一頁）
                            if (cfg.breaks && cfg.breaks.length) {
                                cfg.breaks.forEach(rowNum => {
                                    const row = ws.getRow(rowNum);
                                    if (row) row.addPageBreak();
                                });
                            }
                        }
                    }
                    let outBuffer = await wb2.xlsx.writeBuffer();
                    // 多個列印範圍：每個範圍各自成為一頁（用於「區塊往右延伸」的工作表）。
                    // 需寫成「單一」_xlnm.Print_Area 定義，範圍以逗號分隔。
                    try {
                        const areaSheets = pageOpts && pageOpts.perSheet ? wb2.worksheets.map((w, idx) => ({ w, idx, cfg: pageOpts.perSheet[w.name] })).filter(x => x.cfg && x.cfg.printAreas && x.cfg.printAreas.length) : [];
                        if (areaSheets.length > 0 && typeof JSZip !== 'undefined') {
                            const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                            const zip = await JSZip.loadAsync(outBuffer);
                            let wbXml = await zip.file('xl/workbook.xml').async('string');
                            const names = areaSheets.map(({ w, idx, cfg }) => {
                                const q = "'" + String(w.name).replace(/'/g, "''") + "'";
                                const ranges = cfg.printAreas.map(a => {
                                    const [from, to] = a.split(':');
                                    const abs = (ref) => ref.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2');
                                    return q + '!' + abs(from) + ':' + abs(to);
                                }).join(',');
                                return '<definedName name="_xlnm.Print_Area" localSheetId="' + idx + '">' + esc(ranges) + '</definedName>';
                            }).join('');
                            if (wbXml.includes('<definedNames>')) wbXml = wbXml.replace('</definedNames>', names + '</definedNames>');
                            else wbXml = wbXml.replace('</sheets>', '</sheets><definedNames>' + names + '</definedNames>');
                            zip.file('xl/workbook.xml', wbXml);
                            outBuffer = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
                        }
                    } catch (paErr) {
                        console.error('寫入多重列印範圍失敗，改以預設分頁：', paErr);
                    }
                    const blob = new Blob([outBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = filename; a.click();
                    URL.revokeObjectURL(url);
                } catch (err) {
                    console.error('Logo insert failed, downloading without logo:', err);
                    alert('提醒：報表已匯出，但 A4 版面設定與 Logo 套用失敗，列印前可能需要手動調整頁面。\n原因：' + (err && err.message ? err.message : err));
                    const blob = new Blob([uint8Array], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = filename; a.click();
                    URL.revokeObjectURL(url);
                }
}

/** 紀錄庫「匯出報表」：targets 需含 checklist */
export async function exportRecordsExcel({ targets, filterMonth, templates, tagByAuditName }) {
  await loadLibs()

                const borderStyle = { style: "thin", color: { rgb: "000000" } };
                const applyGlobalStyle = (ws) => {
                    const range = window.XLSX.utils.decode_range(ws['!ref']);
                    for (let r = range.s.r; r <= range.e.r; r++) {
                        for (let c = range.s.c; c <= range.e.c; c++) {
                            const ref = window.XLSX.utils.encode_cell({ r, c });
                            if (!ws[ref]) ws[ref] = { v: "" };
                            ws[ref].s = { 
                                alignment: { horizontal: "center", vertical: "center", wrapText: true }, 
                                border: { 
                                    top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle 
                                } 
                            };
                        }
                    }
                };
                const addReviewerRow = (ws) => {
                    const range = window.XLSX.utils.decode_range(ws['!ref']);
                    const newRow = range.e.r + 2;
                    const cell = window.XLSX.utils.encode_cell({ r: newRow, c: 0 });
                    ws[cell] = { v: '覆核者:機構主任(業務負責人):', s: { alignment: { horizontal: "left", vertical: "center" }, font: { bold: true } } };
                    range.e.r = newRow;
                    ws['!ref'] = window.XLSX.utils.encode_range(range);
                };

                // 分離洗手遵從性資料與其他考核資料
                const handHygieneTargets = targets.filter(r => r.auditName.includes('洗手遵從性及正確性'));
                const otherTargets = targets.filter(r => !r.auditName.includes('洗手遵從性及正確性'));

                const wb = window.XLSX.utils.book_new();
                const bandStartRows = []; // 洗手稽核明細每組起始列，用於強制分頁（每 3 人一頁）
                const generalSheetCfg = {}; // 技術考（非洗手）各工作表的列印設定（A4 直向、固定縮放、每個區塊一頁）

                // === 洗手遵從性及正確性：始終產出稽核明細 + 統計報表 ===
                if (handHygieneTargets.length > 0) {
                    let monthStr = filterMonth ? filterMonth.replace('-', '年 ') + '月' : '全部月份';
                    const unitName = handHygieneTargets[0]?.unit || '清福護理之家';
                    const headerText = `新北市私立${unitName}`;

                    // --- Format 1: 稽核明細表 (Detailed Checklist) ---
                    const GROUP_SIZE = 3;
                    const bandWidth = Math.min(GROUP_SIZE, handHygieneTargets.length) * 3;
                    const detailWsData = [];
                    const merges1 = [];
                    const tallRowIdx = [];
                    const titleRowIdx = [];
                    // 固定項次列數：預設 5（測驗項目最多 5 項），若有超過則取最大值，確保各組表格統一又不截斷資料。
                    let globalMax = 0;
                    handHygieneTargets.forEach(r => { if (r.checklist.length > globalMax) globalMax = r.checklist.length; });
                    const FIXED_ROWS = Math.max(5, globalMax);
                    // 每 3 人一組（帶狀區塊）：橫向並排 3 人（佔 9 欄），排滿就空一列往下開始新的一組。每組都重複「標題三列 + 覆核者列」，方便逐頁列印。
                    for (let g = 0; g < handHygieneTargets.length; g += GROUP_SIZE) {
                        const group = handHygieneTargets.slice(g, g + GROUP_SIZE);
                        // 組間不再額外加空列分隔——上一組的「覆核者」列本身已經是滿版
                        // 合併列，足以充當視覺分隔，多一列空白只會讓換頁容易從中間拆開。
                        const bandTop = detailWsData.length;
                        bandStartRows.push(bandTop);
                        // 標題三列（每組重複）
                        detailWsData.push([headerText]);
                        detailWsData.push([`洗手遵從性及正確性稽核表${(() => { const t = templates.find(x => x.name === '洗手遵從性及正確性'); const g = t ? getStaffTag(t.targetStaff) : ''; return g ? `(${g})` : ''; })()}`]);
                        detailWsData.push(['稽核員：（感控專責人員）']);
                        titleRowIdx.push(bandTop);
                        merges1.push({ s: { r: bandTop, c: 0 }, e: { r: bandTop, c: bandWidth - 1 } });
                        merges1.push({ s: { r: bandTop + 1, c: 0 }, e: { r: bandTop + 1, c: bandWidth - 1 } });
                        merges1.push({ s: { r: bandTop + 2, c: 0 }, e: { r: bandTop + 2, c: bandWidth - 1 } });
                        // 受稽人/稽核日/項目/表頭
                        const headRow = detailWsData.length;
                        const r3 = [], r4 = [], r5 = [], r6 = [];
                        group.forEach((r, idx) => {
                            r3.push(idx === 0 ? '受稽人' : '受稽人員：', r.target, '');
                            let twDate = r.date;
                            if (twDate && twDate.includes('-')) {
                                const [y, m, d] = twDate.split('-');
                                twDate = `${parseInt(y) - 1911}.${m}.${d}`;
                            }
                            r4.push(idx === 0 ? '稽核日' : '', twDate, '');
                            let technique = r.auditName.split('(')[1]?.replace(')', '') || '(其他)';
                            r5.push(`項目：${technique}`, '', '');
                            r6.push('洗手機會', '洗手時機', '洗手行動/步驟');
                        });
                        detailWsData.push(r3, r4, r5, r6);
                        tallRowIdx.push(headRow + 3); // r6 表頭列加高
                        // 固定 FIXED_ROWS 個項次列（不足補空列，讓各組高度統一）
                        const bandBodyStart = detailWsData.length;
                        for (let i = 0; i < FIXED_ROWS; i++) {
                            const row = [];
                            group.forEach(r => {
                                if (i < r.checklist.length) {
                                    const item = r.checklist[i];
                                    let actionStr = '沒有洗手';
                                    if (item.comp === 'dry') actionStr = '乾洗手';
                                    else if (item.comp === 'wet') actionStr = '濕洗手';
                                    let stepStr = '';
                                    if (item.acc === 'yes') stepStr = '確實';
                                    else if (item.acc === 'no') stepStr = '未確實';
                                    let displayStr = `洗手行動\n${actionStr}`;
                                    if (stepStr) displayStr += `\n洗手步驟\n${stepStr}`;
                                    let tName = item.name.replace('時機一：', '1').replace('時機二：', '2').replace('時機三：', '3').replace('時機四：', '4').replace('時機五：', '5');
                                    row.push(i + 1, tName, displayStr);
                                } else {
                                    row.push(i + 1, '', ''); // 補空列，仍顯示機會序號讓表格統一
                                }
                            });
                            detailWsData.push(row);
                        }
                        for (let rr = bandBodyStart; rr < detailWsData.length; rr++) tallRowIdx.push(rr);
                        // 覆核者列（每組底部）
                        const reviewerRow = detailWsData.length;
                        detailWsData.push(['覆核者:機構主任(業務負責人):']);
                        merges1.push({ s: { r: reviewerRow, c: 0 }, e: { r: reviewerRow, c: bandWidth - 1 } });
                        // 姓名/日期/項目 合併
                        group.forEach((r, idx) => {
                            const c = idx * 3;
                            merges1.push({ s: { r: headRow, c: c + 1 }, e: { r: headRow, c: c + 2 } });         // 受稽人姓名
                            merges1.push({ s: { r: headRow + 1, c: c + 1 }, e: { r: headRow + 1, c: c + 2 } }); // 稽核日
                            merges1.push({ s: { r: headRow + 2, c: c }, e: { r: headRow + 2, c: c + 2 } });     // 項目
                        });
                    }

                    const detailWs = window.XLSX.utils.aoa_to_sheet(detailWsData);
                    applyGlobalStyle(detailWs);
                    detailWs['!cols'] = Array(bandWidth).fill({ wch: 9 });
                    detailWs['!rows'] = [];
                    tallRowIdx.forEach(rr => { detailWs['!rows'][rr] = { hpt: 100 }; });
                    detailWs['!merges'] = merges1;
                    // 每組標題列（第一列機構名）加粗放大並保留邊框
                    titleRowIdx.forEach(tr => {
                        const cell = window.XLSX.utils.encode_cell({ r: tr, c: 0 });
                        if (detailWs[cell]) detailWs[cell].s = {
                            alignment: { horizontal: "center", vertical: "center" },
                            font: { bold: true, sz: 14 },
                            border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle }
                        };
                    });
                    window.XLSX.utils.book_append_sheet(wb, detailWs, "稽核明細");

                    // --- Format 2: 統計報表 (Statistical Summary) ---
                    const statWsData = [
                        [headerText, '', '', '', '', '', '', '', '', '', '', '', '', ''],
                        [`手部衛生遵從率及正確率內部稽核 ${monthStr}`, '', '', '', '', '', '', '', '', '', '', '', '', ''],
                        ['機構內部\n稽核人員', '', '洗手機會數(T)', '手部衛生/步驟', '', '', '', '時機數（觀察次數）統計', '', '', '', '', '手部衛生\n遵從率', '手部衛生\n正確率'],
                        ['', '', '', '執行乾洗手次數(A)', '乾洗手步驟確實次數(B)', '執行濕洗手次數(C)', '濕洗手步驟確實次數(D)', '時機一', '時機二', '時機三', '時機四', '時機五', '', ''],
                        ['', '', '', '', '', '', '', '接觸住民前', '執行清潔/無菌操作技術前', '暴處人體體液風險後', '接觸住民後', '接觸住民週遭環境後', '', '']
                    ];

                    let totalScore1 = 0, totalScore2 = 0;
                    handHygieneTargets.forEach(r => {
                        let A = 0, B = 0, C = 0, D = 0, t1 = 0, t2 = 0, t3 = 0, t4 = 0, t5 = 0;
                        r.checklist.forEach(item => {
                            if (item.comp === 'dry') { A++; if (item.acc === 'yes') B++; }
                            if (item.comp === 'wet') { C++; if (item.acc === 'yes') D++; }
                            if (item.name.includes('時機一') || item.name.includes('1接觸')) t1++;
                            if (item.name.includes('時機二') || item.name.includes('2執行')) t2++;
                            if (item.name.includes('時機三') || item.name.includes('3暴處')) t3++;
                            if (item.name.includes('時機四') || item.name.includes('4接觸')) t4++;
                            if (item.name.includes('時機五') || item.name.includes('5接觸')) t5++;
                        });
                        totalScore1 += Number(r.score || 0);
                        totalScore2 += Number(r.score2 || 0);
                        statWsData.push([r.target, r.auditName.split(' (')[1]?.replace(')', '') || '(其他)', r.checklist.length, A, B, C, D, t1, t2, t3, t4, t5, r.score, r.score2]);
                    });

                    const avg1 = handHygieneTargets.length ? (totalScore1 / handHygieneTargets.length).toFixed(1) : 0;
                    const avg2 = handHygieneTargets.length ? (totalScore2 / handHygieneTargets.length).toFixed(1) : 0;
                    statWsData.push(['平均', '', '', '', '', '', '', '', '', '', '', '', avg1, avg2]);

                    // --- 動態產出說明分析 ---
                    const generateAnalysisText = () => {
                        const n = handHygieneTargets.length;
                        const compNum = Number(avg1);
                        const accNum = Number(avg2);

                        // 彙總統計
                        let totalA = 0, totalB = 0, totalC = 0, totalD = 0, totalT = 0;
                        let totalT1 = 0, totalT2 = 0, totalT3 = 0, totalT4 = 0, totalT5 = 0;
                        const personStats = [];

                        handHygieneTargets.forEach(r => {
                            let pA = 0, pB = 0, pC = 0, pD = 0, pt1 = 0, pt2 = 0, pt3 = 0, pt4 = 0, pt5 = 0;
                            r.checklist.forEach(item => {
                                if (item.comp === 'dry') { pA++; if (item.acc === 'yes') pB++; }
                                if (item.comp === 'wet') { pC++; if (item.acc === 'yes') pD++; }
                                if (item.name.includes('時機一') || item.name.includes('1接觸')) pt1++;
                                if (item.name.includes('時機二') || item.name.includes('2執行')) pt2++;
                                if (item.name.includes('時機三') || item.name.includes('3暴處')) pt3++;
                                if (item.name.includes('時機四') || item.name.includes('4接觸')) pt4++;
                                if (item.name.includes('時機五') || item.name.includes('5接觸')) pt5++;
                            });
                            totalA += pA; totalB += pB; totalC += pC; totalD += pD;
                            totalT += r.checklist.length;
                            totalT1 += pt1; totalT2 += pt2; totalT3 += pt3; totalT4 += pt4; totalT5 += pt5;
                            const technique = r.auditName.split(' (')[1]?.replace(')', '') || '其他';
                            personStats.push({ name: r.target, technique, comp: Number(r.score || 0), acc: Number(r.score2 || 0), total: r.checklist.length });
                        });

                        // 找出表現最差人員
                        const lowCompPersons = personStats.filter(p => p.comp < 80).sort((a, b) => a.comp - b.comp);
                        const lowAccPersons = personStats.filter(p => p.acc < 80).sort((a, b) => a.acc - b.acc);

                        // 乾/濕洗手比例
                        const totalWash = totalA + totalC;
                        const totalNoWash = totalT - totalWash;
                        const dryRate = totalWash > 0 ? ((totalA / totalWash) * 100).toFixed(1) : 0;
                        const wetRate = totalWash > 0 ? ((totalC / totalWash) * 100).toFixed(1) : 0;
                        const dryAccRate = totalA > 0 ? ((totalB / totalA) * 100).toFixed(1) : 0;
                        const wetAccRate = totalC > 0 ? ((totalD / totalC) * 100).toFixed(1) : 0;

                        // 時機統計 — 找出最弱的時機
                        const timingData = [
                            { name: '時機一(接觸住民前)', count: totalT1 },
                            { name: '時機二(執行清潔/無菌操作技術前)', count: totalT2 },
                            { name: '時機三(接觸住民體液/血液後)', count: totalT3 },
                            { name: '時機四(接觸住民後)', count: totalT4 },
                            { name: '時機五(接觸住民週遭環境後)', count: totalT5 }
                        ].filter(t => t.count > 0).sort((a, b) => a.count - b.count);

                        // 技術項目統計
                        const techGroups = {};
                        personStats.forEach(p => {
                            if (!techGroups[p.technique]) techGroups[p.technique] = { compSum: 0, accSum: 0, count: 0 };
                            techGroups[p.technique].compSum += p.comp;
                            techGroups[p.technique].accSum += p.acc;
                            techGroups[p.technique].count++;
                        });
                        const techAnalysis = Object.entries(techGroups).map(([tech, d]) => ({
                            tech, avgComp: (d.compSum / d.count).toFixed(1), avgAcc: (d.accSum / d.count).toFixed(1), count: d.count
                        })).sort((a, b) => Number(a.avgAcc) - Number(b.avgAcc));

                        // === 組合分析文字 ===
                        let text = '';

                        // 一、數據總覽
                        text += '一、數據總覽\n';
                        text += `本次稽核共 ${n} 人次，洗手機會總數 ${totalT} 次。\n`;
                        text += `平均遵從率 ${avg1}%，平均正確率 ${avg2}%。\n`;
                        if (compNum >= 95 && accNum >= 95) {
                            text += '★ 整體表現優異，遵從率與正確率均達優良水準，請持續維持。\n';
                        } else if (compNum >= 85 && accNum >= 85) {
                            text += '整體表現良好，但仍有改善空間，建議持續監測。\n';
                        } else if (compNum >= 85 && accNum < 85) {
                            text += '⚠ 洗手意識尚可，但操作步驟正確率偏低，需加強「內外夾弓大立腕」手法訓練。\n';
                        } else {
                            text += '⚠ 遵從率與正確率均需加強，建議立即啟動改善措施。\n';
                        }

                        // 二、洗手方式分析
                        text += '\n二、洗手方式分析\n';
                        text += `執行洗手 ${totalWash} 次 (乾洗手 ${totalA} 次，佔 ${dryRate}%；濕洗手 ${totalC} 次，佔 ${wetRate}%)`;
                        if (totalNoWash > 0) text += `，未洗手 ${totalNoWash} 次`;
                        text += '。\n';
                        if (totalA > 0) text += `乾洗手步驟正確率 ${dryAccRate}%。\n`;
                        if (totalC > 0) text += `濕洗手步驟正確率 ${wetAccRate}%。\n`;
                        if (Number(dryAccRate) < 80 && totalA > 0) text += '→ 乾洗手正確率偏低，需加強酒精搓手液使用步驟指導。\n';
                        if (Number(wetAccRate) < 80 && totalC > 0) text += '→ 濕洗手正確率偏低，需複習「內外夾弓大立腕」完整七步驟。\n';

                        // 三、技術項目分析
                        if (techAnalysis.length > 0) {
                            text += '\n三、各技術項目表現\n';
                            techAnalysis.forEach(t => {
                                text += `• ${t.tech}(${t.count}人次)：遵從率 ${t.avgComp}%，正確率 ${t.avgAcc}%`;
                                if (Number(t.avgAcc) < 80) text += ' ⚠需改善';
                                text += '\n';
                            });
                            const worstTech = techAnalysis[0];
                            if (Number(worstTech.avgAcc) < 85) {
                                text += `→ 「${worstTech.tech}」正確率最低，建議針對此項技術加強洗手步驟訓練。\n`;
                            }
                        }

                        // 四、個人表現警示
                        if (lowCompPersons.length > 0 || lowAccPersons.length > 0) {
                            text += '\n四、個人表現警示\n';
                            if (lowCompPersons.length > 0) {
                                text += '遵從率低於80%人員：' + lowCompPersons.map(p => `${p.name}(${p.comp}%)`).join('、') + '\n';
                            }
                            if (lowAccPersons.length > 0) {
                                text += '正確率低於80%人員：' + lowAccPersons.map(p => `${p.name}(${p.acc}%)`).join('、') + '\n';
                            }
                            text += '→ 上述人員建議安排一對一重新訓練並通過現場考核。\n';
                        }

                        // 五、改善建議
                        text += '\n五、改善建議\n';
                        if (compNum < 85) text += '1.加強洗手五時機宣導，於各區張貼提示圖卡。\n';
                        if (accNum < 85) text += (compNum < 85 ? '2' : '1') + '.針對正確率不足人員，安排實作演練與即時回饋。\n';
                        if (totalNoWash > 0) {
                            const idx = (compNum < 85 ? 2 : 0) + (accNum < 85 ? 1 : 0) + 1;
                            text += `${idx}.本次有 ${totalNoWash} 次未執行洗手，需強化洗手時機辨識能力。\n`;
                        }
                        if (compNum >= 85 && accNum >= 85 && totalNoWash === 0) {
                            text += '1.持續維持現有監測頻率，定期抽檢以確保品質穩定。\n';
                            text += '2.可考慮進行交叉稽核，提升稽核客觀性。\n';
                        }

                        return text;
                    };

                    const analysisTextStr = generateAnalysisText();
                    const analysisRowIdx = 6 + handHygieneTargets.length;

                    statWsData.push([
                        '說明',
                        analysisTextStr,
                        '', '', '', '', '', '', '', '', '', '', '', ''
                    ]);

                    const statWs = window.XLSX.utils.aoa_to_sheet(statWsData);
                    applyGlobalStyle(statWs);

                    const analysisCellRef = window.XLSX.utils.encode_cell({ r: analysisRowIdx, c: 1 });
                    if (statWs[analysisCellRef]) {
                        statWs[analysisCellRef].s = {
                            ...statWs[analysisCellRef].s,
                            alignment: { horizontal: "left", vertical: "top", wrapText: true }
                        };
                    }

                    statWs['!cols'] = Array(14).fill({ wch: 15 });
                    statWs['!rows'] = Array(statWsData.length).fill({ hpt: 50 });
                    const lineCount = (analysisTextStr.match(/\n/g) || []).length + 1;
                    statWs['!rows'][analysisRowIdx] = { hpt: Math.max(80, lineCount * 18) };
                    const merges2 = [
                        { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 13 } }, { s: { r: 2, c: 0 }, e: { r: 4, c: 1 } },
                        { s: { r: 2, c: 2 }, e: { r: 4, c: 2 } }, { s: { r: 2, c: 3 }, e: { r: 2, c: 6 } }, { s: { r: 2, c: 7 }, e: { r: 2, c: 11 } },
                        { s: { r: 2, c: 12 }, e: { r: 4, c: 12 } }, { s: { r: 2, c: 13 }, e: { r: 4, c: 13 } },
                        { s: { r: 5 + handHygieneTargets.length, c: 0 }, e: { r: 5 + handHygieneTargets.length, c: 11 } },
                        { s: { r: 6 + handHygieneTargets.length, c: 1 }, e: { r: 6 + handHygieneTargets.length, c: 13 } }
                    ];
                    statWs['!merges'] = merges2;
                    // 強制標題與說明欄位保留邊框
                    statWs['A1'].s = { 
                        alignment: { horizontal: "center", vertical: "center" }, 
                        font: { bold: true, sz: 14 },
                        border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle }
                    };
                    const analysisRef = window.XLSX.utils.encode_cell({ r: analysisRowIdx, c: 1 });
                    if (statWs[analysisRef]) {
                        statWs[analysisRef].s = {
                            alignment: { horizontal: "left", vertical: "top", wrapText: true },
                            border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle }
                        };
                    }
                    const analysisLabelRef = window.XLSX.utils.encode_cell({ r: analysisRowIdx, c: 0 });
                    if (statWs[analysisLabelRef]) {
                        statWs[analysisLabelRef].s = {
                            alignment: { horizontal: "center", vertical: "center" },
                            font: { bold: true },
                            border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle }
                        };
                    }
                    addReviewerRow(statWs);
                    window.XLSX.utils.book_append_sheet(wb, statWs, "統計報表");
                }

                // === 其他一般考核項目：依月份與項目分群 ===
                if (otherTargets.length > 0) {
                    // 版面：比照紙本評核表——查核項目在「列」、受測人員在「欄」，每頁 10 人，鎖 A4 直向。
                    const PEOPLE_PER_PAGE = 10;
                    const toTwDate = (d) => {
                        if (!d || !String(d).includes('-')) return d || '';
                        const [y, m, dd] = String(d).split('-');
                        return `${parseInt(y, 10) - 1911}.${parseInt(m, 10)}.${parseInt(dd, 10)}`;
                    };
                    const cellStyle = (opts) => ({
                        alignment: { horizontal: opts.align || 'center', vertical: 'center', wrapText: true },
                        font: { bold: !!opts.bold, sz: opts.sz || 11 },
                        border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle }
                    });

                    const groups = {};
                    otherTargets.forEach(r => {
                        const month = r.date ? r.date.substring(0, 7) : '未知月份';
                        const key = `${month}||${r.auditName}`;
                        if (!groups[key]) groups[key] = [];
                        groups[key].push(r);
                    });

                    Object.keys(groups).forEach(key => {
                        const sepIdx = key.indexOf('||');
                        const month = key.substring(0, sepIdx);
                        const auditName = key.substring(sepIdx + 2);
                        const all = groups[key].slice().sort((a, b) =>
                            String(a.target || '').localeCompare(String(b.target || ''), 'zh-TW'));
                        const groupUnit = all[0]?.unit || '清福護理之家';
                        const headerText = `新北市私立${groupUnit}`;
                        let twTitle = month;
                        if (/^\d{4}-\d{2}$/.test(month)) {
                            const [yy, mm] = month.split('-');
                            twTitle = `${parseInt(yy, 10) - 1911} 年 ${parseInt(mm, 10)} 月`;
                        }
                        // 以第一筆有明細的紀錄作為查核項目基準（同一考核項目題目相同）
                        const baseChecklist = (all.find(r => r.checklist && r.checklist.length > 0)?.checklist) || [];
                        const totalMax = baseChecklist.reduce((a, it) => a + (Number(it.maxScore) || 0), 0);

                        const chunks = [];
                        for (let i = 0; i < all.length; i += PEOPLE_PER_PAGE) {
                            chunks.push(all.slice(i, i + PEOPLE_PER_PAGE));
                        }

                        // 同一個考核項目只產生「一張」工作表；超過 10 人時，第 11 位起以區塊往右側延伸，
                        // 每個區塊自帶標題與「查核項目／配分」欄，列印時一個區塊一頁（可一次列印、雙面列印）。
                        const TOTAL_W = 100, SCORE_W = 6;
                        const padRow = (arr, n) => { const a2 = arr.slice(); while (a2.length < n) a2.push(''); return a2; };
                        const buildBlock = (people) => {
                            const nCols = 2 + people.length;
                            const data = [];
                            data.push([headerText]);
                            data.push([`${twTitle}　${tagByAuditName(auditName)}`]);
                            data.push(['查核項目', '配分', ...people.map(p => p.target || '')]);
                            data.push(['', '', ...people.map(p => { const d = String(p.date || '').split('-'); return d.length === 3 ? `${parseInt(d[1], 10)}/${parseInt(d[2], 10)}` : (p.date || ''); })]);
                            baseChecklist.forEach((item, idx) => {
                                const row = [item.name || `項目 ${idx + 1}`, item.maxScore != null ? item.maxScore : ''];
                                people.forEach(p => {
                                    const it = (p.checklist || [])[idx];
                                    row.push(it && it.score !== undefined && it.score !== '' ? it.score : '');
                                });
                                data.push(row);
                            });
                            data.push(['總分', totalMax || '', ...people.map(p =>
                                (p.checklist || []).reduce((a, it) => a + (Number(it.score) || 0), 0))]);
                            data.push(['得分率 (%)', '', ...people.map(p => (p.score != null && p.score !== '') ? p.score : '')]);
                            data.push(['受測者簽名確認', '', ...people.map(() => '')]);
                            const auditors = [...new Set(people.map(p => p.auditor).filter(Boolean))].join('、');
                            data.push([`稽核人員：${auditors}　　覆核者：機構主任(業務負責人)：`]);
                            // 欄寬：總寬約等於 A4 直向可印寬度；人少時姓名欄加寬、項目欄變大
                            const pw = Math.min(11, Math.max(6, (TOTAL_W - SCORE_W - 34) / people.length));
                            const itemW = Math.round(TOTAL_W - SCORE_W - people.length * pw);
                            return { people, data, nCols, pw, itemW, colsW: [itemW, SCORE_W, ...people.map(() => pw)] };
                        };
                        const blocks = chunks.map(buildBlock);
                        const firstItemRow = 4;
                        const lastItemRow = firstItemRow + baseChecklist.length - 1;
                        const reviewerRow = blocks[0].data.length - 1;
                        const offs = [];
                        blocks.reduce((acc, b) => { offs.push(acc); return acc + b.nCols; }, 0);

                        // 各區塊同一組列並排成一張表（先把每列補齊到該區塊欄數，後面區塊的欄位位置才不會位移）
                        const merged = [];
                        for (let r = 0; r <= reviewerRow; r++) {
                            merged.push(blocks.reduce((acc, b) => acc.concat(padRow(b.data[r] || [], b.nCols)), []));
                        }
                        const ws = window.XLSX.utils.aoa_to_sheet(merged);
                        ws['!merges'] = blocks.flatMap((b, ci) => {
                            const o = offs[ci];
                            return [
                                { s: { r: 0, c: o }, e: { r: 0, c: o + b.nCols - 1 } },
                                { s: { r: 1, c: o }, e: { r: 1, c: o + b.nCols - 1 } },
                                { s: { r: 2, c: o }, e: { r: 3, c: o } },
                                { s: { r: 2, c: o + 1 }, e: { r: 3, c: o + 1 } },
                                { s: { r: reviewerRow, c: o }, e: { r: reviewerRow, c: o + b.nCols - 1 } }
                            ];
                        });
                        ws['!cols'] = blocks.flatMap(b => b.colsW.map(w => ({ wch: w })));

                        // 列高：固定列合計約 176pt；其餘高度平均分給項目列（上限 80pt），再依項目文字長度保底，避免截字。
                        // 以第一個區塊（人數最多、項目欄最窄）為準。
                        const FIXED_H = 232, PAGE_H = 740;
                        const baseH = Math.min(110, Math.max(26, (PAGE_H - FIXED_H) / Math.max(1, baseChecklist.length)));
                        const charsPerLine = Math.max(8, Math.floor(blocks[0].itemW / 1.9));
                        const rowsH = [];
                        rowsH[0] = { hpt: 26 }; rowsH[1] = { hpt: 22 }; rowsH[2] = { hpt: 40 }; rowsH[3] = { hpt: 20 };
                        baseChecklist.forEach((item, idx) => {
                            const lines = Math.ceil(String(item.name || '').length / charsPerLine) || 1;
                            rowsH[firstItemRow + idx] = { hpt: Math.round(Math.max(baseH, lines * 13.5 + 6)) };
                        });
                        rowsH[lastItemRow + 1] = { hpt: 22 };
                        rowsH[lastItemRow + 2] = { hpt: 22 };
                        rowsH[lastItemRow + 3] = { hpt: 56 }; // 受測者簽名確認：留足簽名空間
                        rowsH[reviewerRow] = { hpt: 26 };
                        ws['!rows'] = rowsH;

                        applyGlobalStyle(ws);
                        const setStyle = (r, c, st) => {
                            const ref = window.XLSX.utils.encode_cell({ r, c });
                            if (!ws[ref]) ws[ref] = { v: '' };
                            ws[ref].s = st;
                        };
                        blocks.forEach((b, ci) => {
                            const o = offs[ci];
                            setStyle(0, o, cellStyle({ bold: true, sz: 14 }));
                            setStyle(1, o, cellStyle({ bold: true, sz: 12 }));
                            setStyle(2, o, cellStyle({ bold: true }));
                            setStyle(2, o + 1, cellStyle({ bold: true }));
                            b.people.forEach((p, i) => setStyle(2, o + 2 + i, cellStyle({ bold: true, sz: 10 })));
                            for (let r = firstItemRow; r <= lastItemRow; r++) setStyle(r, o, cellStyle({ align: 'left', sz: 10 }));
                            setStyle(lastItemRow + 1, o, cellStyle({ bold: true }));
                            setStyle(lastItemRow + 2, o, cellStyle({ bold: true }));
                            setStyle(lastItemRow + 3, o, cellStyle({ bold: true }));
                            setStyle(reviewerRow, o, cellStyle({ align: 'left', bold: true }));
                        });

                        let base = `${month}${auditName}`.replace(/[\\/?*\[\]:]/g, '');
                        let sheetName = base.substring(0, 31);
                        for (let dup = 2; wb.SheetNames.includes(sheetName); dup++) sheetName = base.substring(0, 27) + '(' + dup + ')';
                        window.XLSX.utils.book_append_sheet(wb, ws, sheetName);

                        // 列印設定：固定縮放（Excel 在「縮成 N 頁」模式會忽略分頁設定，所以改為自行計算縮放比例）
                        // 使「最寬的區塊」塞得進 A4 直向可印寬度、整張表塞得進可印高度；每個區塊各自成為一個列印範圍＝一頁。
                        const blockPx = (b) => b.colsW.reduce((a, w) => a + Math.trunc(7 * w + 5), 0);
                        const totalPt = rowsH.reduce((a, r2) => a + (r2 ? r2.hpt : 15), 0);
                        const scaleW = (746 * 0.96) / Math.max(...blocks.map(blockPx)) * 100;
                        const scaleH = (784 * 0.96) / totalPt * 100;
                        generalSheetCfg[sheetName] = {
                            orientation: 'portrait',
                            scale: Math.max(30, Math.floor(Math.min(100, scaleW, scaleH))),
                            printAreas: blocks.map((b, ci) => `${window.XLSX.utils.encode_col(offs[ci])}1:${window.XLSX.utils.encode_col(offs[ci] + b.nCols - 1)}${reviewerRow + 1}`),
                            logoCols: offs
                        };
                    });
                }

                // === 統一輸出檔案 ===
                let fileName = '技術考稽核報表.xlsx';
                if (handHygieneTargets.length > 0 && otherTargets.length === 0) {
                    let monthStr = filterMonth ? filterMonth.replace('-', '年 ') + '月' : '全部月份';
                    fileName = `手部衛生統計_${monthStr}.xlsx`;
                } else if (handHygieneTargets.length > 0 && otherTargets.length > 0) {
                    fileName = '技術考稽核報表(含手部衛生).xlsx';
                }
                // 鎖 A4 直向、寬度縮成一頁；洗手稽核明細每 3 人一組強制分頁
                await addLogoToWorkbook(
                    window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' }),
                    fileName,
                    (() => {
                        const perSheet = {};
                        Object.keys(generalSheetCfg).forEach(n => { perSheet[n] = generalSheetCfg[n]; });
                        perSheet['稽核明細'] = { orientation: 'portrait', breaks: bandStartRows.slice(1) };
                        perSheet['統計報表'] = { orientation: 'landscape' };
                        return { defaults: { orientation: 'portrait' }, perSheet };
                    })()
                );
}

/** 分析報表「匯出分析總表」 */
export async function exportChartExcel({ careReportData, equipReportData, selectedYear, currentUnit }) {
  await loadLibs()
                const borderStyle = { style: "thin", color: { rgb: "000000" } };
                const applyGlobalStyle = (ws) => {
                    for (let c in ws) {
                        if (c[0] === '!') continue;
                        if (ws[c]) ws[c].s = { alignment: { horizontal: "center", vertical: "center", wrapText: true }, border: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle } };
                    }
                };
                const addReviewerRow = (ws, sheetData) => {
                    const range = window.XLSX.utils.decode_range(ws['!ref']);
                    const newRow = range.e.r + 2;
                    const cell = window.XLSX.utils.encode_cell({ r: newRow, c: 0 });
                    ws[cell] = { v: '覆核者:機構主任(業務負責人):', s: { alignment: { horizontal: "left", vertical: "center" }, font: { bold: true } } };
                    range.e.r = newRow;
                    ws['!ref'] = window.XLSX.utils.encode_range(range);
                };
                const formatData = (data) => data.visible.map(row => {
                    const out = { '品管項目': row.displayName || row.itemName, '被稽核人員': row.targetStaff, '負責人': row.responsible, '監測頻率': row.frequency, '閾值(%)': row.threshold };
                    for (let m = 1; m <= 12; m++) out[`${m}月`] = row.mAvgs[m]?.val !== undefined ? row.mAvgs[m].val : '';
                    out['年平均'] = row.avg !== '-' ? row.avg : '';
                    out['檢討改善分析'] = row.analysisText || row.autoAnalysisText || '';
                    return out;
                });

                
                const headerText = `新北市私立${currentUnit}`;

                const wb = window.XLSX.utils.book_new();

                // Sheet 1
                const ws1Data = formatData(careReportData);
                const ws1 = window.XLSX.utils.aoa_to_sheet([[headerText]]);
                window.XLSX.utils.sheet_add_json(ws1, ws1Data, { origin: "A2" });

                // Sheet 2
                const ws2Data = formatData(equipReportData);
                const ws2 = window.XLSX.utils.aoa_to_sheet([[headerText]]);
                window.XLSX.utils.sheet_add_json(ws2, ws2Data, { origin: "A2" });

                // Apply Merges for Header
                [ws1, ws2].forEach(ws => {
                    const range = window.XLSX.utils.decode_range(ws['!ref']);
                    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: range.e.c } }];
                    ws['A1'].s = { alignment: { horizontal: "center", vertical: "center" }, font: { bold: true, sz: 14 } };
                    // 欄寬：品管項目／被稽核人員／負責人／監測頻率／閾值／1~12 月／年平均／檢討改善分析
                    // （原本未設定，全部預設窄欄，導致文字被擠成細長直條、列高暴增、列印頁數過多）
                    ws['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 6 },
                        ...Array.from({ length: 12 }, () => ({ wch: 6.5 })), { wch: 8 }, { wch: 50 }];
                });

                applyGlobalStyle(ws1); applyGlobalStyle(ws2);
                addReviewerRow(ws1); addReviewerRow(ws2);
                window.XLSX.utils.book_append_sheet(wb, ws1, "照護品質監測");
                window.XLSX.utils.book_append_sheet(wb, ws2, "儀器操作監測");
                // 分析總表為 12 個月的寬表，鎖 A4 橫向並縮成一頁寬
                await addLogoToWorkbook(
                    window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' }),
                    `${selectedYear}年度_稽核分析總表.xlsx`,
                    { defaults: { orientation: 'landscape' } }
                );
}
