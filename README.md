# 機票好價通知（Chrome 擴充套件）

填入自己的 API key 和想去的地方，每天自動查一次票價，特別便宜時跳出桌面通知。
是 [flight-watcher](https://github.com/Cindragon/flight-watcher) 的瀏覽器版：不需要 GitHub，也不用寫設定檔。

## 安裝

```bash
npm install
npm run build
```

1. Chrome 開啟 `chrome://extensions`，打開右上角的「開發人員模式」。
2. 按「載入未封裝項目」，選這個專案的 `dist` 資料夾。
3. 設定頁會自動打開：填 [SerpApi](https://serpapi.com/) 的 key、航線和日期，按「儲存設定」。

更新程式後，重新執行 `npm run build`，再到 `chrome://extensions` 按重新整理，並重新打開設定頁。沒有重新整理的話，可能會連不上 SerpApi。`dist` 資料夾移動或刪除後，擴充套件就不能用了。

## 什麼時候通知

| 情況 | 判斷方式 |
|------|------|
| 前 14 天 | Google Flights 把票價標成「低價」 |
| 之後 | 票價在近 90 天最便宜的 10% 以內 |

通知過的航線，要再更便宜，或過了 7 天才會再通知。也可以改成每天查完都通知目前票價。

## 限制

- **Chrome 要開著才會查價**。錯過設定的時間，當天之後打開 Chrome 會補查；整天沒開，那天就沒有資料。
- 每條航線每天查 1 次，最多 5 條，去程當天起停止查價。票價一律以台幣計算。
- 查價失敗會自動重試，每次最多送出 3 次查詢；還是失敗就隔 2 小時再試，一天最多 3 輪。
- SerpApi 免費方案每月 250 次查詢（以官網為準）。設定頁的「測試 key」會顯示剩餘次數，測試本身不扣次數。

## 資料與權限

- API key、航線和價格紀錄只存在這台電腦的 Chrome（`chrome.storage.local`），**沒有加密**，也不會同步到其他裝置。移除擴充套件就會一起刪除。
- key、航線和日期只會用 HTTPS 傳給 SerpApi，沒有其他伺服器，也沒有追蹤。SerpApi 只接受把 key 放在網址參數裡，所以錯誤訊息和紀錄都不會包含網址。
- 權限：儲存資料、定時執行、顯示通知，以及連線到 `serpapi.com`。不會讀取你瀏覽的網頁。

## 開發

```bash
npm test            # 單元測試
npm run typecheck
npm run test:e2e    # 在 Chromium 裡實際操作，用假的 API（需先 npx playwright install chromium）
```

每個 PR 和 `main` 的更新都會由 GitHub Actions 自動跑以上檢查，實測的畫面截圖可以在該次執行頁面下載。

| 檔案 | 用途 |
|------|------|
| `src/background.ts` | 定時器、通知、訊息處理 |
| `src/checker.ts` | 決定哪些航線該查、存結果、要不要通知 |
| `src/deals.ts` | 判斷是不是好價 |
| `src/serpapi.ts` | 呼叫 SerpApi、解析回應、錯誤分類 |
| `src/settings.ts` | 驗證航線和設定 |
| `src/popup.ts`、`src/options.ts` | 彈出視窗、設定頁 |

瀏覽器版和 flight-watcher 用同一個 key 查同樣的航線時，額度會用掉兩份。
