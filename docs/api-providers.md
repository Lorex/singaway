# 機票查詢與票價比較 API 服務評估（2026）

本文件整理「高歌離席（SingAway）」可用的機票查詢與比價 API，涵蓋開放門檻、資料即時性、計費結構、避雷清單與工程實作注意事項。資料查證基準為 2026 年 12 月。

## 選型前提：比價導購（Metasearch）與直接開票（Booking）

開發機票查詢系統前需先確認商業模式:

| 模式 | 系統職責 | 適合的 API 類型 |
| :--- | :--- | :--- |
| 比價導購（Metasearch） | 聚合多來源票價、比較差異、導向外部航空或 OTA 結帳 | 搜尋資料 API、SERP 解析 API、聯盟 Data API |
| 直接開票（Booking / OTA） | 在站內完成乘客資料收集、付款、開票與退改簽 | 交易型 NDC / GDS 聚合 API（如 Duffel、Amadeus Enterprise） |

「高歌離席」目前的目標為查詢與票價比較，應優先選用 Metasearch 類型的 API。直接開票 API 通常帶有嚴格的搜尋開票比（Look-to-Book）罰則或合約限制，不適合純比價網站。

## 可用的機票查詢與比價 API 比較

| 供應商 | 資料性質 | 開放門檻 | 免費額度 | 入門付費方案 | 適用場景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SerpApi`（Google Flights） | 即時資料，含多航空與 OTA 比價及價格高低指標 | 免審核，免綁信用卡 | 每月 250 次（固定更新） | Starter `$25/月`（1,000 次，約 `$25/千次`） | MVP 主力、個人或小流量專案 |
| `SearchApi`（Google Flights） | 即時資料，解析 Google Flights 結構化 JSON | 免審核，免綁信用卡 | 一次性 100 次試用 | Developer `$40/月`（10,000 次，約 `$4/千次`） | 查詢量成長後的低單價替代方案 |
| `FlightAPI.io` | 多 OTA 即時票價比較，支援 `/onewaytrip`、`/roundtrip`（高階含 `/multitrip`） | 免審核，免綁信用卡 | 20 次免費試用 | 約 `$49/月` 起 | 跨 OTA 價差比對與多來源補充 |
| `Travelpayouts`（Aviasales Data API） | **快取資料**（近 24 至 48 小時真實用戶搜尋紀錄，非即時查票） | 註冊聯盟帳號即用 | 免費 | 聯盟導購分潤模式 | 價格月曆、熱門低價探索、導購變現 |
| `RapidAPI` 第三方 API（如 `Sky Scrapper`、Google Flights Wrappers） | 第三方封裝即時資料，格式貼近 Skyscanner 或 Google Flights | 透過 RapidAPI 訂閱即用 | 依個別供應商提供少量額度 | 依個別方案月租計費 | 原型驗證或輔助測試 |

`Travelpayouts` 另有即時版 `Flight Search API`，但僅開放給月活躍用戶（MAU）達 `50,000` 以上的專案申請，小型或新創專案只能使用快取版 Data API。

`RapidAPI` 上的第三方封裝屬於非官方介面，長期穩定性、欄位變動與服務條款皆具風險，不宜作為唯一的核心資料來源。

## 已關閉、高門檻或條款不符的 API（避雷清單）

| 供應商 | 2026 年現況與限制 | 結論 |
| :--- | :--- | :--- |
| `Amadeus Self-Service API` | 已於 2026 年 7 月 17 日永久停用自助開發者入口與免費金鑰，包含 `/v2/shopping/flight-offers` 與 `/v1/shopping/flight-offers/pricing`。目前全面轉為 `Enterprise API Portal`，須經商業合約審核。 | 無法自助免費申請，排除於 MVP 之外 |
| `Kiwi.com Tequila API` | 已關閉新開發者自助註冊，僅保留既有合作夥伴存取，新專案改為邀請制或個案商業審核。 | 無法即時開通，排除於 MVP 之外 |
| `Skyscanner Travel API` | 需透過 `developers.skyscanner.net` 申請並完成合作審核，未提供免審核自助測試。 | 適合作為中後期商業談判選項 |
| `Duffel API` | Sandbox 免費且開發者體驗佳，但服務條款明文禁止純 Metasearch 或比價導購用途。正式上線須通過 KYC，且受 `1,500:1` Look-to-Book 比例限制（超額加收 `$0.005/次`，每筆訂單 `$3.00`）。 | 禁止用於純比價，僅適合未來內建開票結帳時評估 |

## 「高歌離席」推薦串接策略

### MVP 零成本起步組合

1. `Mock Provider`: 開發與 UI 調整階段預設啟用，確保不消耗任何外部免費額度。
2. `SerpApi`（Google Flights）: 作為即時查詢與比價主力，每月 250 次免費額度足以支撐開發驗證與個人日常使用。
3. `Travelpayouts`（Aviasales Data API）: 負責彈性日期低價探索與價格月曆，同時提供聯盟導購連結基礎。

### 中量擴充組合

1. 將即時查詢主力切換或並行至 `SearchApi`（`$40/月` 取得 10,000 次，單價遠低於 `SerpApi`）。
2. 視比價廣度需求加入 `FlightAPI.io`，補強多 OTA 價差資訊。

## 實作票價比較的關鍵工程陷阱

| 議題 | 問題描述 | 建議做法 |
| :--- | :--- | :--- |
| 配額快速耗盡 | 開發期間熱重載或重複測試容易燒光免費次數 | 開發預設走 `Mock Provider`，後端對相同查詢鍵實作 5 至 15 分鐘快取（TTL） |
| 來回票雙倍請求 | Google Flights 類 API（`SerpApi`、`SearchApi`）查詢來回票時，選完去程常需帶入 `departure_token` 再發一次請求取得回程報價，單次完整查價可能消耗 2 次額度 | 介面採「先列去程，點選後再查回程」或清楚計算並快取 token 查詢結果 |
| 票價基準不一致 | 廉航裸票不含托運行李與選位，直接與傳統航空全包票排序容易誤導使用者 | 在 `FlightOffer` 結構中統一幣別、標註含稅狀態並明確記錄 `baggageIncluded` 欄位 |
| 快取資料誤判 | `Travelpayouts` 免費版僅回傳歷史快取價格，冷門航線可能回傳空陣列或已過期票價 | UI 明確區分「即時查價」與「近期參考價」來源標籤，避免造成價格誤差客訴 |
