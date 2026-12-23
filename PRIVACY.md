# 隱私權政策（機票好價通知）

最後更新：2026-12-23　[English](#privacy-policy)

「機票好價通知」是一個 Chrome 擴充套件，唯一的用途是查詢你設定的航線票價，並在票價便宜時通知你。

## 處理哪些資料

| 資料 | 用途 | 存在哪裡 | 傳給誰 |
|------|------|------|------|
| 你的 SerpApi API key | 查詢票價、測試 key | 你電腦上的 Chrome，加密儲存 | SerpApi |
| 航線（出發地、目的地、日期） | 查詢票價 | 你電腦上的 Chrome，加密儲存 | SerpApi |
| 票價紀錄、通知設定 | 判斷票價是否便宜 | 你電腦上的 Chrome，加密儲存 | 不傳送 |

- 在設定頁勾選同意之前，不會傳送任何資料。
- 資料以 HTTPS 傳給 [SerpApi](https://serpapi.com/)。SerpApi 會依照[它自己的隱私權政策](https://serpapi.com/legal)處理收到的查詢，也會知道你的 IP 位址，就像你連上任何網站一樣。
- 點「在 Google Flights 查看」或通知時，Chrome 會開啟 Google Flights，網址裡包含該航線和日期。
- 開發者沒有伺服器，收不到你的任何資料。

## 不會做的事

- 不讀取你瀏覽的網頁或瀏覽紀錄。
- 沒有廣告、分析或追蹤。
- 不販售資料，也不會把資料用在查票價以外的用途，或用來評估信用、放貸。

## 保存與刪除

資料會留在你的電腦上，直到你在設定頁修改，或移除擴充套件；航線到了出發日，會連同價格紀錄自動移除。**移除擴充套件會刪除它儲存的所有資料。** 想停止傳送資料，移除航線或移除擴充套件即可。要讓 key 失效，請到 SerpApi 的帳號頁面更換。

加密可以避免資料以明文存在硬碟上，但能使用你這個 Chrome 的人仍然可能看到，所以請不要在共用電腦上使用。

## Limited Use

本擴充套件使用資料的方式遵守 [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies)，包括其中的 Limited Use 規定。

## 變更與聯絡

政策有變更時會更新這個頁面；如果改變了資料的用途，會先在擴充套件裡重新徵求同意。
有問題請到 [GitHub Issues](https://github.com/Cindragon/flight-watcher-extension/issues) 提出。Issues 是公開的，請不要貼上 API key。

---

# Privacy Policy

Last updated: 2026-12-23

This Chrome extension (機票好價通知, "flight deal alerts") has a single purpose: to look up fares for the trips you save and notify you when a fare is unusually cheap.

| Data | Purpose | Stored | Shared with |
|------|------|------|------|
| Your SerpApi API key | Fare searches, testing the key | In Chrome on your computer, encrypted | SerpApi |
| Trips (airports, dates) | Fare searches | In Chrome on your computer, encrypted | SerpApi |
| Price history, notification settings | Deciding whether a fare is cheap | In Chrome on your computer, encrypted | Nobody |

- Nothing is sent until you agree on the settings page.
- Data is sent over HTTPS to [SerpApi](https://serpapi.com/), which handles it under [its own privacy policy](https://serpapi.com/legal) and, like any website, sees your IP address.
- Opening a trip in Google Flights sends its route and dates to Google as part of the link.
- The developer runs no server and receives none of your data.
- The extension does not read the pages you visit or your browsing history. It has no ads, analytics or tracking. Data is never sold, used for anything but fare lookups, or used to determine creditworthiness or for lending.
- Data stays on your computer until you change it or remove the extension; a trip and its price history are removed on its departure date. Removing the extension deletes everything it saved. To revoke a key, replace it in your SerpApi account.
- Encryption keeps the data from being readable on disk, but anyone who can use your Chrome profile may still see it.

The use of information by this extension adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

Changes are published on this page; a new use of data will require your consent in the extension first. Questions: [GitHub Issues](https://github.com/Cindragon/flight-watcher-extension/issues) (public, so never post your API key).
