# Chrome 線上應用程式商店上架資料

照順序複製到 [開發人員資訊主頁](https://chrome.google.com/webstore/devconsole)。欄位名稱以實際畫面為準。

## 上傳

執行 `npm run package`，上傳 `store/flight-watcher-extension-<版本>.zip`。之後每次更新都要先調高 `package.json` 和 `static/manifest.json` 的版本。

## 商店資訊

- **名稱、摘要**：自動取自 `manifest.json`
- **類別**：旅遊（沒有的話選「工具」）
- **語言**：中文（繁體）
- **圖示**：`static/icons/128.png`
- **螢幕截圖**：`store/screenshots/` 的 3 張（1280×800）
- **首頁網址**：https://github.com/Cindragon/flight-watcher-extension
- **支援網址**：https://github.com/Cindragon/flight-watcher-extension/issues

**詳細說明**

```text
每天自動查詢你設定的航線，票價特別便宜時跳出桌面通知。

使用前需要：你自己的 SerpApi API key（到 serpapi.com 註冊，有免費方案，額度以官網為準）。

功能
・每天自動查價最多 5 條航線，可以來回或單程
・把還沒決定的行程放進最愛，想看時再查一次
・保留近 90 天每天查到的票價，隨時回顧
・也可以隨時手動查價
・票價比近期大部分日子便宜時通知你，也可以改成每天通知
・點工具列圖示就能看到目前票價和近期最低價
・一鍵到 Google Flights 查看同一趟行程

請留意
・Chrome 開著時才會查價，錯過時間會在當天下次開啟時補查
・票價以新台幣顯示，實際價格以航空公司或訂票網站為準
・剛開始的 14 天還在累積資料，會先參考 Google Flights 的低價標示

隱私
・API key 和航線只會在你同意後傳給 SerpApi 查詢票價
・資料加密存在你的電腦，開發者收不到
・沒有廣告，沒有追蹤，不讀取你瀏覽的網頁

本擴充套件是個人作品，與 Google 和 SerpApi 沒有合作或隸屬關係。原始碼公開在 GitHub。
```

## 隱私權

**單一用途**

```text
每天查詢使用者設定的航線票價，並在票價特別便宜時通知使用者。
```

**權限說明**

| 欄位 | 內容 |
|------|------|
| storage | 在使用者的電腦上加密儲存 API key、航線、通知設定和每天的票價紀錄。 |
| alarms | 定時檢查當天是否還沒查價，讓擴充套件每天自動查詢一次。 |
| notifications | 票價特別便宜時（或使用者選擇每天通知時）顯示桌面通知。 |
| 主機權限 `https://serpapi.com/*` | 用使用者自己的 API key 向 SerpApi 查詢票價和剩餘額度。不會連線到其他網站。 |

**遠端程式碼**：否。所有程式都包在擴充套件裡，SerpApi 只回傳 JSON 資料。

**資料使用**

- 勾選「驗證資訊」（API key）。其他類別沒有收集；航線和日期不屬於使用者的所在位置。
- 三項聲明都符合，可以勾選：不販售資料、不用於無關用途、不用於信用評估或放貸。

**隱私權政策網址**

```text
https://github.com/Cindragon/flight-watcher-extension/blob/main/PRIVACY.md
```

## 給審查人員的測試說明

```text
The extension needs a SerpApi API key (free plan at https://serpapi.com/).
1. The settings page opens after installation. Paste a key, tick the consent box, and click 測試 key: it shows the searches left.
2. Enter a destination such as KIX and a departure date in the future, then click 儲存設定.
3. Click the toolbar icon: the fare appears within about 30 seconds.
傳送測試通知 on the settings page shows a sample notification without a key.
```

## 發布

- **瀏覽權限**：建議先選「不公開」（只有拿到連結的人能安裝），試用沒問題再改成「公開」。
- **地區**：台灣，或所有地區。
