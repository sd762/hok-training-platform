# 清福長照集團 教育訓練整合平台

把員工的訓練、考試、考核整合成同一個網站。**以現行技術考稽核系統為基礎全面升級**：
後端沿用技術考的 Supabase 專案 `khkvqkbssngclojtxkuv`（既有資料表原地沿用），前端換新、放 GitHub Pages。
公司 Supabase／HOK Web Hub 納編後期再議（見 `docs/決策紀錄.md` 2026-12-07）。

## 模組

| 模組 | 取代的現行做法 | 資料 |
|---|---|---|
| 技術考稽核 | 清福技術考稽核系統（GitHub Pages＋Supabase） | **既有資料表原地沿用** |
| 教育訓練測考（一個月／三個月／一年） | 工作人員教育訓練測考系統 v2 | 重新建立 |
| 夜間消防抽考 | 消防自衛編組隨機測驗（pt.hok.tw 單一 HTML） | 重新建立 |
| 在職內訓 | 雲端「內訓課程」：年度公版、每月教材、Google 表單測驗與滿意度 | 重新建立 |
| 新進員工職前訓練 | 新進人員訓練表（20 小時職前＋22 小時單位訓練） | 重新建立 |
| 新進員工 100 項教學考核 | 新進照服／護理／組長／機構長評核表 | 重新建立 |

不納入：口腔日常照護（住民資料，另由住民相關系統處理）。

## 資料夾

| 位置 | 內容 |
|---|---|
| `supabase/migrations/` | 資料庫修改檔，依編號執行。新模組放 schema `hok_training`；對技術考既有表只做加法 |
| `tests/` | 只給測試環境用的 SQL（測試帳號、假資料），**正式環境不執行** |
| `data/` | 可公開的參考資料（機構代碼對照等） |
| `private-imports/` | 真實個資、舊系統匯出資料。已列入 .gitignore，**不得上傳 Hub、GitHub** |
| `docs/` | 決策紀錄、部署說明 |
| `frontend/` | （下一步建立）Vite＋React＋TypeScript，部署 GitHub Pages |

## 環境

| 環境 | 資料庫 | 前端 |
|---|---|---|
| 正式 | 技術考 Supabase 專案 `khkvqkbssngclojtxkuv` | GitHub Pages |
| 測試 | 待定（見工單 02） | 本機 `npm run dev` |

## 部署

1. Supabase「API 設定 → Exposed schemas」加入 `hok_training`。
2. 依序執行 `supabase/migrations/001`～最新編號（皆可重複執行）。
3. 前端由 GitHub Actions 建置後發布到 GitHub Pages。
4. 環境變數：`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`VITE_ACCOUNT_DOMAIN`。
