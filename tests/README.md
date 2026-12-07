# 測試環境專用

這裡是測試用的 SQL。測試與正式同在技術考 Supabase 專案，測試資料一律歸在「測試機構 TEST」，報表自動排除。

- 工號帳號的內部信箱網域：`staff.hok-training.local`（測試與正式相同）。測試帳號以工號 `TEST-` 開頭、歸在測試機構 TEST。
- `test_accounts.sql`：建立各角色測試帳號（先把第一行的密碼改掉再執行）。
- `flow_test.sql`：流程與權限測試（只在空白的本機測試庫執行）。
- 測試只動 `hok_training` schema，技術考既有的 `public.audit_*` 等表不在任何測試 SQL 的範圍內。
