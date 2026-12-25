// @ts-nocheck
// 技術考「匯入歷史」與「下載匯入範本」：自舊技術考系統逐行搬入，解析規則與舊網站相同。
import { DUAL_TECHNIQUES, getUnitCategory } from './templates'

const XLSX_SRC = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js'
async function loadXLSX() {
  if (window.XLSX) return
  await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = XLSX_SRC; s.onload = ok; s.onerror = () => fail(new Error('無法載入 Excel 元件')); document.head.appendChild(s) })
}

        const normalizeDate = (val) => {
            if (!val) return '';
            const strVal = String(val).trim();
            if (/^\d{8}$/.test(strVal)) {
                return `${strVal.substring(0, 4)}-${strVal.substring(4, 6)}-${strVal.substring(6, 8)}`;
            }
            if (/^\d{7}$/.test(strVal)) {
                return `${Number(strVal.substring(0, 3)) + 1911}-${strVal.substring(3, 5)}-${strVal.substring(5, 7)}`;
            }
            if (!isNaN(val) && Number(val) > 20000 && Number(val) < 100000) {
                const date = new Date(Math.round((Number(val) - 25569) * 86400 * 1000));
                return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
            }
            if (/^\d{4}-\d{2}-\d{2}$/.test(strVal)) return strVal;
            let str = strVal.replace(/[\/\.]/g, '-');
            const parts = str.split('-');
            if (parts.length === 3) {
                let [y, m, d] = parts;
                if (Number(y) < 1000) y = String(Number(y) + 1911);
                return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
            }
            return strVal;
        };

export async function downloadImportTemplates(templates) {
  await loadXLSX()
  const showAlert = (m) => { throw new Error(m) }
                try {
                    const wb = window.XLSX.utils.book_new();
                    const usedNames = {};
                    const guide = [
                        ['匯入範本使用說明'],
                        ['1. 每個考核項目一張工作表，標題列已對齊系統匯入格式，請勿更改標題文字。'],
                        ['2. 第 2 列為範例，照格式往下填即可；填完可保留或刪除範例列。'],
                        ['3.「稽核項目」欄請保持工作表預設值（系統據此判斷考核種類），勿更動。'],
                        ['4. 日期格式：西元 YYYY-MM-DD（如 2026-07-01）或民國 1150701 皆可。'],
                        ['5. 匯入時「機構」由匯入視窗選擇，範本內免填機構欄。'],
                        ['6. 洗手遵從性及正確性：依技術分表（洗手-備餐餵食、洗手-抽痰…）。每個洗手機會有兩欄：'],
                        ['   「洗手行動N」填 乾洗手／濕洗手／沒有洗手；「步驟N」填 確實／未確實（沒有洗手則留空）。'],
                        ['   遵從率、正確率由系統依明細自動計算，免手動填。技術=其他者無固定時機，改填兩個總分。'],
                        ['7. 其他考核：各「項N_項目」欄填該項得分（滿分見範例），未達滿分即視為部分/未達。']
                    ];
                    const gws = window.XLSX.utils.aoa_to_sheet(guide);
                    gws['!cols'] = [{ wch: 64 }];
                    window.XLSX.utils.book_append_sheet(wb, gws, '說明');

                    const appendSheet = (name, headers, example) => {
                        const ws = window.XLSX.utils.aoa_to_sheet([headers, example]);
                        ws['!cols'] = headers.map(h => ({ wch: Math.max(12, Math.min(30, String(h).length * 2)) }));
                        // 工作表名稱：Excel 限 31 字、不可含 \ / ? * [ ] :，且需唯一
                        let sn = String(name).replace(/[\\\/\?\*\[\]:]/g, '').substring(0, 28);
                        if (usedNames[sn]) { usedNames[sn]++; sn = sn.substring(0, 25) + '_' + usedNames[sn]; } else { usedNames[sn] = 1; }
                        window.XLSX.utils.book_append_sheet(wb, ws, sn);
                    };

                    templates.forEach(tpl => {
                        if (tpl.isDual) {
                            // 洗手遵從性及正確性：依「技術」分表，每個洗手機會有「洗手行動N」「步驟N」明細欄，匯入後可完整還原稽核明細。
                            Object.keys(DUAL_TECHNIQUES).forEach(tech => {
                                const timings = DUAL_TECHNIQUES[tech] || [];
                                if (timings.length === 0) {
                                    // 其他：無固定時機，只填兩個總分
                                    appendSheet(`洗手-${tech}`,
                                        ['稽核日期', '稽核項目', '受測對象(姓名)', '職務', '稽核人員', '總評分(遵從率)', '總評分(正確率)', '總結建議'],
                                        ['2026-07-01', `${tpl.name} (${tech})`, '範例-王小明', '護理師', '感控專責', 95, 92, '']);
                                    return;
                                }
                                const headers = ['稽核日期', '稽核項目', '受測對象(姓名)', '職務', '稽核人員'];
                                const example = ['2026-07-01', `${tpl.name} (${tech})`, '範例-王小明', '護理師', '感控專責'];
                                timings.forEach((t, i) => {
                                    headers.push(`洗手行動${i + 1}｜${t.name}`, `步驟${i + 1}｜${t.name}`);
                                    example.push(i === 0 ? '濕洗手' : '乾洗手', '確實');
                                });
                                headers.push('總結建議');
                                example.push('');
                                appendSheet(`洗手-${tech}`, headers, example);
                            });
                        } else {
                            const itemCols = (tpl.items || []).map((it, i) => `項${i + 1}_${it.name}`);
                            const itemVals = (tpl.items || []).map(it => (it.maxScore != null ? it.maxScore : ''));
                            appendSheet(tpl.name,
                                ['稽核日期', '稽核項目', '受測對象(姓名)', '職務', '稽核人員', ...itemCols, '總評分', '總結建議'],
                                ['2026-07-01', tpl.name, '範例-王小明', '照服員', '品管組長', ...itemVals, '', '']);
                        }
                    });
                    const out = window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
                    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a'); a.href = url; a.download = '各考核_匯入範本.xlsx'; a.click();
                    URL.revokeObjectURL(url);
                } catch (err) {
                    showAlert('產生範本失敗：' + (err.message || String(err)));
                }
}

/**
 * 解析匯入檔（files＝檔案陣列）。existing＝目前已有紀錄（重複檢查用）。
 * confirmUnit(u, n)：「自動判斷」時逐機構詢問是否匯入，回傳 true/false。
 */
export async function parseHistoryFiles(files, targetUnit, { templates, canViewAll, userUnit, existing, confirmUnit }) {
  await loadXLSX()
  const e = { target: { files } }
                let allImported = [];
                let successFiles = 0;
                let failFiles = 0;

                for (let file of files) {
                    try {
                        const buffer = await file.arrayBuffer();
                        const wb = window.XLSX.read(new Uint8Array(buffer), { type: 'array' });

                        for (const sheetName of wb.SheetNames) { await (async () => {
                            const aoa = window.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
                            if (!aoa || aoa.length === 0) return;

                            let headerRowIdx = -1;
                            for (let i = 0; i < Math.min(10, aoa.length); i++) {
                                const rowStr = aoa[i].join('');
                                if (rowStr.includes('稽核日期') || rowStr.includes('日期')) {
                                    headerRowIdx = i;
                                    break;
                                }
                            }

                            let data = [];
                            if (headerRowIdx !== -1) {
                                const headers = aoa[headerRowIdx];
                                for (let i = headerRowIdx + 1; i < aoa.length; i++) {
                                    const rowData = {};
                                    headers.forEach((h, colIdx) => {
                                        if (h) rowData[h] = aoa[i][colIdx];
                                    });
                                    data.push(rowData);
                                }
                            } else {
                                data = window.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { raw: true, defval: '' });
                            }

                            const validData = data.filter(row => row['稽核人員'] !== '平均總分' && (row['稽核日期'] || row['日期']) && !String(row['稽核日期'] || row['日期']).includes('覆核者') && !String(row['受測對象(姓名)'] || row['受測對象'] || '').includes('範例'));

                            const imported = validData.map((row, index) => {
                                const rawAuditName = String(row['稽核項目'] || row['項目'] || '');
                                const isDualItem = rawAuditName.includes('洗手遵從性及正確性');

                                let finalAuditName = rawAuditName;
                                if (!isDualItem) {
                                    const cleanRaw = rawAuditName.replace(/[\d\sA-Za-z.-]/g, '');
                                    if (cleanRaw.includes('鼻胃管灌食')) finalAuditName = '鼻胃管灌食評核標準';
                                    else if (cleanRaw.includes('備餐餵食') || cleanRaw.includes('備餐')) finalAuditName = '備餐餵食評核標準';
                                    else if (cleanRaw.includes('保護性約束') || cleanRaw.includes('約束')) finalAuditName = '保護性約束評核表';
                                    else if (cleanRaw.includes('鼻胃管置入')) finalAuditName = '鼻胃管置入評核總表';
                                    else if (cleanRaw.includes('導尿管置入') || cleanRaw.includes('導尿管')) finalAuditName = '導尿管置入評核表';
                                    else if (cleanRaw.includes('胰島素注射') || cleanRaw.includes('胰島素')) finalAuditName = '胰島素注射評核總表';
                                    else if (cleanRaw.includes('抽痰技術') || cleanRaw.includes('抽痰')) finalAuditName = '抽痰技術評核表';
                                    else if (cleanRaw.includes('傷口評估') || cleanRaw.includes('換藥')) finalAuditName = '傷口評估換藥護理評核表';
                                    else if (cleanRaw.includes('氣切造口') || cleanRaw.includes('氣切')) finalAuditName = '氣切造口護理技術評核表';
                                    else if (cleanRaw.includes('造口護理')) finalAuditName = '造口護理技術評核表';
                                    else if (cleanRaw.includes('給藥及藥單') || cleanRaw.includes('給藥')) finalAuditName = '給藥及藥單書寫評核標準';
                                    else if (cleanRaw.includes('昏迷指數') || cleanRaw.includes('GCS')) finalAuditName = '昏迷指數(GCS)評核表';
                                    else if (cleanRaw.includes('翻身拍背') || cleanRaw.includes('翻身')) finalAuditName = '翻身拍背擺位評核標準';
                                    else if (cleanRaw.includes('上下床輪椅') || cleanRaw.includes('上下床') || cleanRaw.includes('輪椅')) finalAuditName = '上下床輪椅使用評核';
                                    else if (cleanRaw.includes('會陰沖洗') || cleanRaw.includes('會陰')) finalAuditName = '會陰沖洗評核標準';
                                    else if (cleanRaw.includes('口腔清潔') || cleanRaw.includes('口腔')) finalAuditName = '口腔清潔評核標準';
                                    else {
                                        const stripTerms = (n) => n.replace(/(評核標準|評核表|評分標準|評核總表|操作技術|護理技術|技術)/g, '');
                                        for (let tpl of templates) {
                                            const coreName = stripTerms(tpl.name);
                                            if (coreName.length >= 2 && cleanRaw.includes(coreName)) {
                                                finalAuditName = tpl.name;
                                                break;
                                            }
                                        }
                                    }
                                }

                                const checklist = [];
                                if (!isDualItem) {
                                    let template = templates.find(t => t.name === finalAuditName);
                                    const itemKeys = Object.keys(row).filter(k => /^項\d+_/.test(k));
                                    itemKeys.sort((a, b) => parseInt(a.match(/^項(\d+)_/)[1], 10) - parseInt(b.match(/^項(\d+)_/)[1], 10));

                                    itemKeys.forEach((key, idx) => {
                                        const name = key.substring(key.indexOf('_') + 1);
                                        const itemScore = row[key];
                                        const numScore = itemScore === '' || itemScore === undefined ? 0 : Number(itemScore);

                                        let maxScore = numScore;
                                        let mode = 'partial';

                                        if (template && template.items && template.items[idx] && template.items[idx].name === name) {
                                            maxScore = template.items[idx].maxScore;
                                            if (numScore === maxScore) mode = 'full';
                                            else if (numScore === 0) mode = 'zero';
                                        }

                                        checklist.push({
                                            id: Math.random().toString(36).substr(2, 9),
                                            name: name,
                                            score: numScore,
                                            maxScore: maxScore > 0 ? maxScore : 100, // prevent 0 maxScore
                                            note: '',
                                            mode: mode
                                        });
                                    });
                                }

                                // 洗手遵從性及正確性：依技術還原每個洗手機會的明細（乾/濕洗手、確實與否），並依明細自動計算遵從率/正確率
                                let finalScore, finalScore2;
                                if (isDualItem) {
                                    const techMatch = rawAuditName.match(/[（(]\s*(.+?)\s*[)）]/);
                                    const technique = techMatch ? techMatch[1].trim() : '其他';
                                    finalAuditName = `洗手遵從性及正確性 (${technique})`;
                                    const timings = DUAL_TECHNIQUES[technique] || [];
                                    const numOf = (prefix, k) => { const m = k.match(new RegExp('^' + prefix + '\\s*(\\d+)')); return m ? parseInt(m[1], 10) : 999; };
                                    const compKeys = Object.keys(row).filter(k => /^洗手行動\s*\d+/.test(k)).sort((a, b) => numOf('洗手行動', a) - numOf('洗手行動', b));
                                    const accKeys = Object.keys(row).filter(k => /^步驟\s*\d+/.test(k)).sort((a, b) => numOf('步驟', a) - numOf('步驟', b));
                                    if (timings.length > 0 && compKeys.length > 0) {
                                        timings.forEach((t, i) => {
                                            const compVal = String(row[compKeys[i]] != null ? row[compKeys[i]] : '').trim();
                                            const accVal = String((accKeys[i] != null && row[accKeys[i]] != null) ? row[accKeys[i]] : '').trim();
                                            let comp = null;
                                            if (compVal.includes('乾')) comp = 'dry';
                                            else if (compVal.includes('濕')) comp = 'wet';
                                            let acc = null;
                                            if (comp) {
                                                if (accVal.includes('未')) acc = 'no';
                                                else if (accVal.includes('確實') || accVal.includes('是') || accVal.includes('有')) acc = 'yes';
                                            }
                                            checklist.push({ id: Math.random().toString(36).substr(2, 9), name: t.name, comp, acc, note: '' });
                                        });
                                    }
                                    if (checklist.length > 0) {
                                        const total = checklist.length;
                                        const washed = checklist.filter(x => x.comp === 'dry' || x.comp === 'wet').length;
                                        const correct = checklist.filter(x => (x.comp === 'dry' || x.comp === 'wet') && x.acc === 'yes').length;
                                        finalScore = total > 0 ? Math.round(washed / total * 100) : 0;
                                        finalScore2 = washed > 0 ? Math.round(correct / washed * 100) : 0;
                                    } else {
                                        finalScore = Number(row['總評分(遵從率)'] || row['總評分'] || 0);
                                        finalScore2 = Number(row['總評分(正確率)'] || 0);
                                    }
                                } else {
                                    finalScore = Number(row['總評分(遵從率)'] || row['總評分'] || 0);
                                    finalScore2 = '';
                                }

                                const parsedUnit = String(row['受稽單位'] || row['單位'] || '').trim();
                                let finalUnit = '';
                                if (targetUnit && targetUnit !== 'AUTO') {
                                    finalUnit = targetUnit;
                                } else {
                                    finalUnit = parsedUnit || '未指派單位';
                                }

                                return {
                                    id: 'import_' + Date.now().toString() + '_' + Math.random().toString(36).substr(2, 5) + '_' + index,
                                    date: normalizeDate(row['稽核日期'] || row['日期']),
                                    auditName: finalAuditName,
                                    unitCategory: getUnitCategory(finalUnit),
                                    unit: String(finalUnit || '').trim(),
                                    jobTitle: String(row['職務'] || ''),
                                    target: String(row['受測對象(姓名)'] || row['受測對象']),
                                    auditor: String(row['稽核人員'] || row['稽核員']),
                                    score: finalScore,
                                    score2: finalScore2,
                                    isDual: isDualItem, notes: String(row['總結建議'] || ''), checklist: checklist
                                };
                            });

                            let filteredImported = [];
                            const unitGroups = {};
                            imported.forEach(r => {
                                if (!unitGroups[r.unit]) unitGroups[r.unit] = [];
                                unitGroups[r.unit].push(r);
                            });

                            for (const [u, records] of Object.entries(unitGroups)) {
                                if (!canViewAll) {
                                    if (u === userUnit || (targetUnit && targetUnit === userUnit)) {
                                        filteredImported.push(...records);
                                    }
                                } else {
                                    if (targetUnit === 'AUTO') {
                                        if (await confirmUnit(u, records.length)) {
                                            filteredImported.push(...records);
                                        }
                                    } else {
                                        filteredImported.push(...records);
                                    }
                                }
                            }

                            allImported = allImported.concat(filteredImported);
                        })() }
                        successFiles++;
                    } catch (err) {
                        failFiles++;
                    }
                }

                // 重複過濾：同機構 + 同月份 + 同稽核項目 + 同受測者 → 跳過
                let skippedDupCount = 0;
                allImported = allImported.filter(imp => {
                    const isDup = existing.some(r =>
                        String(r.unit || '').trim() === String(imp.unit || '').trim() &&
                        r.date?.substring(0, 7) === imp.date?.substring(0, 7) &&
                        r.auditName === imp.auditName &&
                        String(r.target).trim() === String(imp.target).trim()
                    );
                    if (isDup) { skippedDupCount++; return false; }
                    return true;
                });
  return { allImported, skippedDupCount, failFiles, successFiles }
}
