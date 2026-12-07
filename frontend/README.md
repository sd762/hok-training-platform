# 前端（教育訓練整合平台）

Vite＋React＋TypeScript＋Tailwind。後端是技術考 Supabase 專案的 `hok_training` schema。

## 在自己的電腦上開起來

需要 Node.js 22 以上。在這個資料夾開啟命令列：

```bash
npm install      # 第一次才需要
npm run dev
```

開瀏覽器到 http://localhost:5173 。

- 同仁：輸入工號（例：`TEST-001`）＋密碼
- 管理者：輸入信箱（例：`test-manager@staff.hok-training.local`、`sd@hok6.com.tw`）＋密碼

`.env` 已經填好（公開金鑰，不進 git）。沒有的話照 `.env.example` 建一份。

## 發布到 GitHub Pages

repo 根目錄是上一層「教育訓練整合平台」。推上 main 後由 `.github/workflows/deploy.yml` 自動建置發布。
第一次需要在 GitHub repo 設定：

1. Settings → Pages → Source：GitHub Actions
2. Settings → Secrets and variables → Actions → Variables：`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`VITE_ACCOUNT_DOMAIN`

## 結構

| 位置 | 內容 |
|---|---|
| `src/auth/` | 登入狀態；讀取 `hok_training.accounts`、`account_roles` |
| `src/lib/account.ts` | 工號 → 內部信箱；含 @ 則視為管理帳號信箱 |
| `src/lib/roles.ts` | 管理角色與權限判斷 |
| `src/lib/supabase.ts` | `supabase`（hok_training）、`supabasePublic`（技術考既有表） |
| `src/modules/registry.ts` | 模組清單與誰看得到 |
