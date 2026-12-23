# SingAway 技術規格

## 本機開發

首次安裝、設定金鑰與啟動請見[安裝指南](installation.md)。

前端使用 React 19、TypeScript、Vite 6、Lucide SVG。開啟 [開發站](http://localhost:5173) 即可使用 Vite 熱更新。後端使用 Express 4、Zod 與 TypeScript，由 tsx 監看。可用 `npm run dev:frontend` 或 `npm run dev:backend` 單獨啟動。

後端優先使用程序環境變數，再依序從根目錄的 `.env` 和 `backend/.env` 補入缺少的值。

| 變數 | 預設 | 行為 |
| --- | --- | --- |
| `SERPAPI_KEY` | 空字串 | 留空或省略時預設使用 mock。任何非空文字都會啟用 SerpApi，包含佔位文字。金鑰只由後端讀取。 |
| `AVIATIONSTACK_KEY` | 空字串 | 在後端啟用 AviationStack 航班補充資料。變更金鑰後重新啟動後端，金鑰不會傳至前端。 |
| `PORT` | 3001 | 變更後同步調整 [Vite 代理](../frontend/vite.config.ts) 的目標。預設將 `/api` 轉至 `http://127.0.0.1:3001`。 |
| `CACHE_TTL_SECONDS` | 600 | 搜尋和訂票方案各有獨立的記憶體快取，程序重啟時清空。 |

## HTTP API

所有端點皆以 `/api/v1` 為前綴。POST 與 PUT 使用 JSON。參數由[路由](../backend/src/routes/flights.ts)驗證，驗證失敗回傳 HTTP 400 和 `error`，部分端點另附 `issues`。完整資料型別見[後端](../backend/src/providers/types.ts)和[前端](../frontend/src/types/flight.ts)。

| 方法 | 路徑 | 用途 |
| --- | --- | --- |
| GET | `/health` | 檢查服務狀態 |
| GET | `/providers/status` | 取得預設來源、可用來源及快取統計 |
| GET | `/airports?q=福岡` | 從本機機場資料查詢最多 10 筆建議 |
| POST | `/flights/search` | 查詢指定航段的航班與價格 |
| PUT | `/flights/star` | 設定或取消目前瀏覽器的星號航班 |
| POST | `/flights/operations` | 依指定班號、機場和日期補充航班資料，詳見 [AviationStack 串接](aviationstack.md) |
| POST | `/flights/booking-options` | 使用訂票權杖或指定班次查詢平台、方案、票規與訂票連結 |

前端在載入或開啟搜尋設定時檢查 `/providers/status`。連線失敗時自動重試兩次，仍無法連線時提供手動重試。設定狀態只表示後端是否有金鑰，未驗證供應商額度。

### 搜尋範例

```json
{
  "tripType": "round_trip",
  "origin": "TPE",
  "destination": "FUK",
  "outboundDate": "2027-04-10",
  "returnDate": "2027-04-13",
  "adults": 2,
  "cabinClass": "economy",
  "currency": "TWD",
  "provider": "mock",
  "legIndex": 0
}
```

- `one_way` 省略回程日期。來回的回程日期不得早於去程。機場使用三碼 IATA 代碼。
- `multi_city` 改用 `legs` 陣列，每項包含 `origin`、`destination`、`date`。限 2 至 4 段，日期依序且可同日，同一段的起訖機場必須不同。
- `adults` 為 1 至 9 的整數。前端提供 TWD、USD、JPY、HKD、SGD、EUR。資料來源可選 `mock` 或 `serpapi`。
- `cabinClass` 依經濟、豪華經濟、商務、頭等艙分為 `economy`、`premium_economy`、`business`、`first`，對應 [Google Flights API](https://serpapi.com/google-flights-api) 的 `travel_class` 1 至 4。
- 回應包含 `meta`、`offers` 和可為空的 `priceInsights`。每筆 `FlightOffer` 內的 `segments` 是實際班次，`layovers` 是班次間轉機。搜尋條件中的一個航段可以有多個班次。

## 星號航班

`POST /flights/search` 在每個航班方案回傳 `starKey` 和 `starred`。前端以回傳的 `starKey` 呼叫 `PUT /flights/star`。以下範例收藏一組轉機航班。

```json
{ "provider": "mock", "starKey": "CX407/CX504", "starred": true }
```

- `starred` 設為 `false` 即取消，重複設定的結果相同。成功回傳 HTTP 204，格式錯誤回傳 400，資料庫寫入失敗回傳 503。讀取失敗時搜尋仍回傳航班，並設定 `meta.starError`。
- [SQLite 儲存層](../backend/src/flightStars.ts)使用 `backend/data/singaway.sqlite`。資料表 `starred_flights` 的複合主鍵為 `profile`、`provider` 和 `flight_numbers`。後端在首次寫入時產生隨機識別碼，以 `singaway_stars` Cookie 保留一年。這是未登入瀏覽器的偏好設定，沒有跨裝置同步。
- 空格、大小寫和班號數字的前導零會正規化。轉機班號依序用斜線連接，不含日期、票價與艙等。若有缺漏或無效班號，`starKey` 為 `null`，該方案不提供星號。
- 搜尋共用快取只存供應商結果。每次回傳前依瀏覽器偏好複製並排序，避免混用不同使用者的星號。前端先篩選，再依星號、紅眼偏好和指定排序排列。寫入成功後立即更新同一畫面的相符班號，無須重新向供應商查價。

## 選班及重新報價

[查詢規劃](../frontend/src/utils/flightPlan.ts)與[選班狀態](../frontend/src/components/useFlightBoard.ts)依開票方式處理。

1. 同艙來回或多航段從 `legIndex: 0` 開始。後續請求保留原行程，遞增索引並帶入前段的 `departureToken`。改選前段時清除後續選擇。各欄顯示供應商對整趟行程的參考價，以最後選定的報價為準，不能加總各欄。
2. 來回混艙將去程保存在 `cabinClass`，回程另存於前端的 `returnCabinClass`。兩個方向各送一筆 `one_way`，回程反轉起訖並使用回程日期。兩邊獨立選班、比價及訂票，互不傳遞權杖。改全程艙等或兩段改回相同艙等後，恢復來回查詢。多航段使用同一艙等。
3. 更改人數或艙等後等待 150 毫秒合併連續操作。畫面依完整請求區分結果，同一個請求共用進行中的查詢。原查詢用報價 ID 識別選擇，重新報價後比對每個班次的航班號、起訖機場與當地起降日期時間，找不到相符班次就留待重選。重新查詢時重設價格上限。
4. 訂票方案傳入對應搜尋條件和 `bookingToken`。同艙行程使用末段的權杖，混艙則各用自己的單程權杖。[報價元件](../frontend/src/components/BookingQuotes.tsx)讓航班詳情與右側比價共用請求。後端快取鍵包含來源、航線與日期、行程類型、人數、艙等、幣別和相關權杖或指定班次。
5. 展開其他航班時，依它在搜尋結果中的欄位判斷方向。有自己的權杖就直接使用，只有已選航段才共用末段權杖。未取得權杖時，[查詢規劃](../frontend/src/utils/bookingPlan.ts)改傳 `selectedFlights`，後端將其轉為 [SerpApi 的 selected_flights_json](https://serpapi.com/google-flights-api)。每段提供 `flight_number`、`departure_id`、`arrival_id` 與當地出發日 `date`，轉機的機場及日期必須連續或順延。指定班次與權杖互斥。
6. 來回有相符的另一程時送出 `outbound` 與 `return`。另一程未選或多城市尚無權杖時，詳情可以單獨查該段的 `outbound`。單程預覽不參與全程比價。展開新的班次可能增加 SerpApi 用量。

### 價格及服務資料

- 將 `price` 視為查詢人數的總報價。[FarePrice](../frontend/src/components/FarePrice.tsx) 預設顯示總價。多人時在詳情中顯示總價除以人數的算式，右側金額在懸停或鍵盤聚焦時顯示算式。金額顯示到整數，四捨五入時使用 ≈。單人查詢只顯示一個金額。排序與價格篩選使用總報價。
- 混艙合計使用兩筆同幣別單程原始報價相加，再計算每人均價。任一報價缺失或幣別不同時合計為 N/A。平台自行提供的分開開票方案，依 `tickets.departing` 與 `tickets.returning` 逐張呈現。選位、加購行李等費用另列。
- 使用回傳的機場、航廈、機型、椅距、`extensions`、行李政策與方案票規。缺少航廈或比較表欄位時顯示 N/A。碳排放欄位保留於資料層。詳見[機上服務對照](flight-services.md)與[訂票方案文件](https://serpapi.com/google-flights-booking-options)。
- 詳情與機上服務提示共用 `cabinSummary`。依各班次 `flights[].travel_class` 顯示搭乘艙等，同艙合併，不同艙或部分缺漏時按班號列出。缺值顯示 N/A，不以搜尋條件補值。訂位代碼與票價基礎碼的限制詳見[艙等與票規](fare-rules.md)。
- 航班詳情只取同幣別且有報價的最低價方案，同價時取第一筆。先依整組票價選擇方案，再依方向讀取分開開票的 `departing` 或 `returning`。行李列只顯示隨身和託運條件，含行李加購費。票價與方案名稱保留在比價區。
- 有訂票報價時，各方案僅使用自己的 `baggage_prices` 和 `extensions`。未列託運時顯示「託運資料未提供」，明確排除才顯示「不含託運行李」。不以共用規定或其他方案補值。沒有可用報價時，詳情才依序讀取方向、全程共用規定和班次資訊。件數、每件限重、總重及費用均依票規保留。

### 旅程總覽與本機資料

- [旅程總覽](../frontend/src/components/ItineraryTimeline.tsx)初始顯示編號和選擇狀態，選班後預設顯示時間線。實線表示飛行，橘色虛線表示段內轉機，紫色虛線表示段間停留或地面銜接。航程加總含段內轉機，排除段間停留。收合後每段一張卡，每班一列，跨日偏移以該段第一班的出發日為基準。
- [銜接檢查](../frontend/src/utils/timelineValidation.ts)對重疊時間提示衝突。段間同機場少於 60 分鐘標示時間極度不足，少於 120 分鐘提醒偏緊。跨機場少於 240 分鐘或段內轉機少於 60 分鐘亦提醒。段間採當地日期時間相減，跨時區地面移動需另行確認。
- 桌機各航段與右側比價各自捲動。窄螢幕可橫向切換。瀏覽器 localStorage 使用 `singaway.searches.v1` 保存最近 8 組搜尋條件，`singaway.destinations.v1` 保存收藏的目的地代碼。

### 編輯與出發時段

航段標題可編輯機場與日期，來回的機場會同步反向更新。反轉按鈕只交換起訖，去回日期、艙等與時段保留。結果頁改成多航段時先由原行程產生兩段，可新增至四段。單程與來回由第一段起訖還原。

`slots` 依行程順序存放 `all`、`prefer_redeye`、`redeye`、`morning`、`afternoon`、`evening`、`exclude_evening`、`exclude_morning`。各時段以出發機場當地時間 00、06、12、18 時為含起點的分界。前端按該段第一班的起飛時間篩選。「只要紅眼」使用 `redeye` 限定凌晨班次。「盡量紅眼」使用 `prefer_redeye`，保留其他時段，先按是否凌晨起飛分組，再套用使用者選擇的排序方式。任一班次凌晨起飛即顯示月亮圖示。「不要鳥時段」對去程套用 `exclude_evening`（排除 18:00 至午夜前），回程套用 `exclude_morning`（排除 06:00 至中午前）。兩程均保留凌晨時段，並沿用原排序。快速選項見 [journey.ts](../frontend/src/utils/journey.ts)。搜尋草稿存於 `singaway.form.v1`，過期時以預設出發日為基準順延並保留間隔。草稿只包含搜尋條件。

## 驗證

在根目錄執行建置與離線測試。

```sh
npm run build
npm run test:backend
npm run test:frontend
```

使用模擬資料驗收時，先選兩人來回，確認同艙使用全程報價。將回程改為商務艙，確認兩張單程的總價、均價、合計與平台切換，再切回同艙。選含轉機的航班，切換時間線和卡片，確認班次、日期和警示一致。

其他參考資料包含[供應商評估](api-providers.md)與[圖片來源](../frontend/IMAGES.md)。評估文件列出的候選服務不代表已完成串接。
