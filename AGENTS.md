# 機票好價通知（Chrome 擴充套件）

使用者填自己的 SerpApi key 和航線，擴充套件每天查價，特別便宜時跳出桌面通知。TypeScript，用 esbuild 打包。功能、限制與檔案用途見 `README.md`；上架文字與步驟見 `store/listing.md`。

## 指令（Node.js 22）

- 安裝與建置：`npm install`、`npm run build`（產生 `dist/`，在 `chrome://extensions` 載入）
- 測試與型別檢查：`npm test`、`npm run typecheck`
- 瀏覽器實測：`npm run test:e2e`（使用假的 API；需先執行 `npx playwright install chromium`）
- 上架用：`npm run package`（zip）、`npm run store`（截圖）

## 限制與慣例

- SerpApi 只接受把 key 放在網址參數，所以錯誤訊息和紀錄都不可以包含網址。
- 使用者勾選同意之前，不可傳送任何資料；資料只傳給 SerpApi。
- key、航線與價格紀錄以 AES-GCM 加密存在本機。
- 改到資料處理或權限時，`PRIVACY.md` 和 `store/listing.md` 要一起更新。
- 開分支、開 PR，CI 通過後再合併。Commit 訊息用英文，README 用繁體中文。
- 排程版是另一個 repo：`flight-watcher`。

## 交接規則（所有 AI 工具共用）

- 開工前先讀 `HANDOFF.md`（目前進度），並對照 git 狀態與程式碼；不一致時以實際狀況為準，並修正文件。沒有這個檔案就建立一份。
- 收工或 commit 前更新 `HANDOFF.md`：只留現況，沒驗證過的事項標明「未驗證」。
- 指令、架構或慣例有變時，更新本檔。本檔是共用規範的唯一來源；`CLAUDE.md` 只匯入本檔，並放 Claude 專用的內容。
- 不可寫入密鑰、密碼、Token 或個資。
- 這個 repo 是公開的：`HANDOFF.md` 已列入 `.gitignore`，只留在本機，不要 commit。
