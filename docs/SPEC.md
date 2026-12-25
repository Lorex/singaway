# SingAway 技術規格

[航班結果頁設計與驗收](results-ux.md)

## 本機開發

首次安裝、設定金鑰與啟動請見[安裝指南](installation.md)。

前端使用 React 19、TypeScript、Vite 6、Lucide SVG。開啟 [開發站](http://localhost:5173) 即可使用 Vite 熱更新。後端使用 Express 4、Zod 與 TypeScript，由 tsx 監看。可用 `npm run dev:frontend` 或 `npm run dev:backend` 單獨啟動。

後端優先使用程序環境變數，再依序從根目錄的 `.env` 和 `backend/.env` 補入缺少的值。

| 變數 | 預設 | 行為 |
| --- | --- | --- |
| `SERPAPI_KEY` | 空字串 | 留空或省略時預設使用 mock。任何非空文字都會啟用 SerpApi，包含佔位文字。金鑰只由後端讀取。 |
| `AVIATIONSTACK_KEY` | 空字串 | 在後端啟用 AviationStack 航班補充資料。變更金鑰後重新啟動後端，金鑰不會傳至前端。 |
| `PORT` | 3001 | 變更後同步調整 [Vite 代理](../frontend/vite.config.ts) 的目標。預設將 `/api` 轉至 `http://127.0.0.1:3001`。 |
| `CACHE_TTL_SECONDS` | 900 | 搜尋、各地最低價和訂票方案的快取秒數。存在 `singaway.sqlite` 的 `search_cache`，重新啟動後仍可沿用。[讀寫失敗](../backend/src/cache/storedCache.ts)時直接查詢供應商。 |

## HTTP API

所有端點皆以 `/api/v1` 為前綴。POST 與 PUT 使用 JSON。參數由[路由](../backend/src/routes/flights.ts)驗證，驗證失敗回傳 HTTP 400 和 `error`，部分端點另附 `issues`。完整資料型別見[後端](../backend/src/providers/types.ts)和[前端](../frontend/src/types/flight.ts)。

| 方法 | 路徑 | 用途 |
| --- | --- | --- |
| GET | `/health` | 檢查服務狀態 |
| GET | `/providers/status` | 取得預設來源、可用來源及快取統計 |
| GET | `/providers/quota` | 取得已設定金鑰的供應商剩餘額度，格式為 `quotas[]` 的 `id`、`label`、`remaining`、`total` 與 `renews`。供應商沒有回應時省略數字 |
| GET | `/airports?q=福岡` | 從本機資料查詢最多 20 筆建議，比對方式見[機場資料](#機場資料) |
| GET | `/airports/map` | 回傳所有機場的 `code`、`lat`、`lon`、`countryZh`、`size`，供世界地圖使用 |
| POST | `/flights/search` | 查詢指定航段的航班與價格 |
| PUT | `/flights/star` | 設定或取消目前瀏覽器的星號航班 |
| POST | `/flights/operations` | 按班號、機場和日期查航班。可傳當地出發時間 `departureTime` 與銷售班號 `marketedAs` 反查，回傳 `codeshares`。詳見 [AviationStack 串接](aviationstack.md) |
| POST | `/flights/terminals` | 查清單上各班次的航廈。傳入 `flights`（1 至 300 筆的 `origin`、`destination`、`date`、`flightNumber`）與 `refresh`，依序回傳 `terminals`。詳見[航廈查詢](aviationstack.md#航廈查詢) |
| GET | `/baggage/special?carrier=CI&origin=TPE&destination=SGN&cabin=economy` | 取得航空公司在該航線與艙等的特殊行李規則。未收錄時回傳 404 |
| POST | `/flights/booking-options` | 使用訂票權杖或指定班次查詢平台、方案、票規與訂票連結 |

前端在載入或開啟搜尋設定時檢查 `/providers/status`。連線失敗時自動重試兩次，仍無法連線時提供手動重試。設定狀態只表示後端是否有金鑰。

額度由 [quota.ts](../backend/src/quota.ts) 讀取。SerpApi 使用不計費的[帳戶 API](https://serpapi.com/account-api)，只回傳次數與更新日期。AviationStack 的每次回應都帶有 `x-quota-limit` 和 `x-quota-remaining`，後端記住最後一次的值，剛啟動時多查 1 次取得。頁首的[進度條](../frontend/src/components/QuotaMeter.tsx)每分鐘及滑鼠移入時更新。

### 機場資料

[airports.json](../backend/data/airports.json) 收錄 4,134 座有定期航班的機場，每列依序為 IATA、ICAO、國家代碼、中英文城市、中英文機場名、規模（3 為大型）、緯度、經度、中文短名和選填的其他名稱。其中 4,002 座有 ICAO 代碼。

| 內容 | 來源 |
| --- | --- |
| 營運中的機場、代碼、座標、英文名稱 | [OurAirports](https://ourairports.com/data/)，公共領域 |
| 中文機場名 | [台灣民航資訊網](https://aircargoinfo.com/airport.php)，未收錄者用 [Wikidata](https://www.wikidata.org/) |
| 中文城市名 | 人工整理的台灣慣用名稱，其次為台灣民航資訊網與 Wikidata |
| 中文國名 | [外交部各國中英文名稱對照表](https://www.mofa.gov.tw/News_Content.aspx?n=491&s=85015)，未列出的地區使用 Node.js 內建的 zh-TW 名稱 |
| 世界地圖輪廓 | [Natural Earth](https://www.naturalearthdata.com/) 1:10m，公共領域，經簡化 |

- 台灣民航資訊網的資料約停在 2024 年初，仍列出已關閉的機場，部分 ICAO 代碼有誤。因此只採用中文名稱，不用它判斷機場是否營運。SJU、GJA、TCB 三筆對應到其他機場，已排除。
- 羽田機場的標準名稱為「東京國際機場」，另加註「羽田」以便辨認。約 1,100 座小型機場沒有中文機場名，顯示英文。
- [搜尋](../backend/src/data/airports.ts)忽略大小寫、重音、全形與標點，並把「臺」視為「台」。依序比對完整代碼、完整城市名、名稱開頭、國家與部分文字。符合程度相同時，常用機場在前。
- 同一城市的機場在搜尋結果中相鄰，前端據此分組。輸入完整代碼時，只保留代碼、城市或名稱完整相符的結果與同城市機場。
- 欄位、搜尋結果與行程顯示中文短名，例如「上海浦東機場」。短名取自標準名稱，較長或未含城市名者由人工縮短，且不得重複。首頁推薦目的地仍顯示城市名。
- 前端的 [airportNames.json](../frontend/src/data/airportNames.json) 是同一份資料的城市名與短名，以 `|` 分隔。短名為「城市名＋機場」時省略。更新時兩個檔案須一起產生，測試會檢查是否一致。
- [regions.ts](../frontend/src/data/regions.ts) 是各地區的常用機場，分為主要與其他兩組，由人工挑選。清單與世界地圖共用這份分組。
- [WorldMap.tsx](../frontend/src/components/WorldMap.tsx) 使用 [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)，需要瀏覽器支援 WebGL。開啟地圖時才載入，不連線到外部圖磚或字型。底圖與機場圖層定義在 [mapStyle.ts](../frontend/src/components/mapStyle.ts)，陸地輪廓為 [worldMap.json](../frontend/src/data/worldMap.json)（TopoJSON）。機場依主要、常用、規模分層，放大後逐層出現。
- 航線畫在地圖上方的 SVG，隨地圖的 `move` 事件更新。[worldMap.ts](../frontend/src/utils/worldMap.ts) 以大圓航線加上少量弧度計算路徑，同一對機場的去回程分在兩側。
- 地圖點選規則在 [routeDraft.ts](../frontend/src/utils/routeDraft.ts)。完成後由 [journey.ts](../frontend/src/utils/journey.ts) 的 `applyRoute()` 套用：沿用原有日期並切換行程類型，多航段新增的航段為前一段加 3 天，只有一段時改為單程。

### 整區搜尋

地區只存在於前端。表單以 `@` 開頭的代碼儲存地區，例如 `@JP`、`@kansai`、`@city-TYO`，送出查詢前才換成機場清單。後端只接受機場代碼。

| 檔案 | 內容 |
| --- | --- |
| [countryAirports.json](../frontend/src/data/countryAirports.json) | 234 個國家與屬地的機場，分為整區搜尋使用的與其他小型機場，由 [build-areas.ts](../backend/scripts/build-areas.ts) 產生 |
| [areas.ts](../frontend/src/data/areas.ts) | 人工整理的地區、多機場城市、別名，以及輸入前顯示的捷徑 |
| [visaFree.ts](../frontend/src/data/visaFree.ts) | 依洲別分組的免簽國、停留天數，以及是否須先申請旅行許可 |
| [places.ts](../frontend/src/utils/places.ts) | 地區的搜尋、名稱與兩端重疊的處理 |
| [flightPlan.ts](../frontend/src/utils/flightPlan.ts) | 分批查詢，以及去回程是否分開查 |
| [areaSearch.ts](../frontend/src/utils/areaSearch.ts) | 合併各批結果與單一機場的補查、查詢進度、各機場最低價 |

- `airports.json` 或 `regions.ts` 變更後，在 `backend/` 執行 `npx tsx scripts/build-areas.ts`。國家收錄常用機場與大型機場，不足 7 座時以中型機場補足。只有一座機場的國家不當成地區，搜尋時直接使用該機場。
- 免簽國依[外交部領事事務局公告](https://www.boca.gov.tw/fp-37-220-9f130-1.html)的免簽證部分整理，目前為 2026-12-17 版，須人工更新並同步修改 `visaSource.updated`。關島、塞班等地歸在大洋洲，賽普勒斯與格陵蘭依公告歸在歐洲。沒有機場的安道爾、教廷、摩納哥、聖馬利諾、列支敦斯登不列入。菲律賓的免簽至 2027-06-30，北馬其頓至 2030-03-31。
- `POST /flights/search` 的 `origin` 和 `destination` 可用逗號分隔多座機場，每端最多 10 座，兩端不得重複。`multi_city` 的 `legs` 與訂票查詢仍只接受單一機場。
- 台灣出發或抵達的整區搜尋會略去只飛國內線的台東、金門、南竿和北竿，另一端也在台灣時除外。

#### 分批查詢

- 搜尋表單、編輯視窗與世界地圖共用 `routeProblem()`。只要有一組不同城市的機場就可查。城市以 [areas.ts](../frontend/src/data/areas.ts) 的 `@city-*` 為準，未分組的機場以自己的代碼識別。切換多航段依原順序取第一組可飛機場。搜尋紀錄保留地區 ID，實際查詢快取依完整批次請求區分日期、方向、艙等、人數、幣別與來源。
- 兩端沒有共同城市時，`splitSearch()` 沿用原本拆法，切分機場較多的一端。熱門機場（[regions.ts](../frontend/src/data/regions.ts) 的 `main`）每批 5 座，其他每批 10 座。航線不超過 40 條且機場不超過 10 座時，一次查完。
- [overlap.ts](../frontend/src/utils/overlap.ts) 先將只有一端有的城市與另一端配對。共同城市排成環，補空位到 W × H + 1 個位置。每次從連續 W 個位置出發，目的地為從起點往後第 W、2W 到 HW 個位置。相對距離恰好涵蓋 1 到 WH 各一次，繞一圈可覆蓋所有有方向的異城配對。比較不同環寬後取批次較少者。每端至多 10 座，其中熱門機場至多 5 座。共同城市內的機場不互查。
- 僅當兩端有共同機場且該批原始 `offers.length >= 300`，才針對未出現的航線按相同目的地清單分組。若出發範圍未縮小就對半拆，直到未滿 300 筆、已涵蓋該批航線或只剩一座出發機場。每方向自動查詢最多 60 次，優先安排首批，首批已超量時先查航線數較多的批次。進度按不同起訖配對計算，滿載缺漏和超出預算者保留在未查完清單。點機場可另行補查，仍排除同城市。
- [航段篩選](../frontend/src/components/FilterBar.tsx)預設展開。各端以機場代碼陣列表示，空陣列代表不限，同端取聯集，兩端取交集。機場最低價以對端選取範圍和其餘篩選條件計算。收合保留篩選值，重設只清除該航段的篩選，排序與選班不變。
- 廉航篩選依回應的 `lowCost`：`all` 全程廉航、`some` 部分、`none` 沒有。工具列的選擇存在 `SearchFormValues.carriers`，並覆寫各段設定。各段可在航空公司選單另選，選定單一航空公司時該段不限廉航。篩選只在前端進行，不會重新查詢。
- 新增一座機場時沿用 `closerSearch` 的補查規則。兩端有共同機場時，將對端已選代碼排序後交給 `splitOverlap` 分批，排除同城組合並沿用既有請求鍵。取消選取、收合與重設不會要求新的機場補查。
- 同時最多 6 個航班查詢，結果陸續合併。按各段班號、機場與起降時間去重。失敗的批次可單獨重試。
- [overlap.test.ts](../frontend/src/utils/overlap.test.ts) 以完整配對清單驗證分批、上限、自動補查、重試順序和進度。執行 `npm run test:frontend` 會列出各方向的首批及模擬每批 300 筆只出現一條航線時的查詢數。
- 兩端不重疊時，在清單上方點選較大一端的一座機場，另外完整查詢該機場，把整區查詢漏掉的航班補進清單。該區只有 3 座以下機場時略過。
- 查詢進度只在查詢中、失敗或仍有航線未查完時顯示。航班卡片每次繪製 40 張，`IntersectionObserver` 在距離底部一個畫面高時自動增加。
- 清單上所有航班都會[查詢航廈](aviationstack.md#航廈查詢)。第一次查一整區約需 100 次 AviationStack 額度，14 天內重查同一區不再重複查詢。

#### 不同機場進出

國外一端有多座機場或兩端有共同機場的整區來回，預設將去程與回程各自以單程查詢整區，因此可任意搭配進出機場。`hasOpenJaw()` 判斷是否適用，表單的 `sameAirport` 為 `true` 時停用。

選好兩段後，[findWholeTrip()](../frontend/src/utils/wholeTrip.ts) 自動查整趟報價，不提供分開購買的選項。

- `asOneTicket()` 將所選機場與日期換成整趟條件。原路來回用 `round_trip`，其他走法用 `multi_city`。依序查第一段、以 `flightIdentity()` 找到所選班次、帶 `departureToken` 查第二段，取得 `bookingToken` 後查訂票方案。每組選擇通常用 5 次 SerpApi 額度，包含兩段各自的訂票方案。`selected_flights_json` 不支援 `multi_city`，所以不走指定班次。
- [BookingQuotes](../frontend/src/components/BookingQuotes.tsx) 的 `together` 是整趟的各段請求。查詢中狀態為 `pending`，成功後兩段已選航班的詳情、時間線與平台清單共用整趟報價，未選的航班仍用自己的單程報價。
- 任一步找不到相同班次、沒有權杖、查詢失敗、沒有平台報價，或最低價是分開開票（`soldTogether()`）時，狀態為 `null`，平台清單改為去程與回程頁籤。兩段的單程訂票方案在查整趟時同步查詢，退回頁籤時不必再等。整趟清單不列分開開票的方案。混合艙等不查整趟。
- 全程參考總價採用整趟報價，查詢完成前或退回分段時為兩段單程票價相加。
- [compareAirports()](../frontend/src/utils/airportComparison.ts) 找出同點來回與不同機場進出的單程最低價合計。`routeComparison()` 以所選航班的全程參考總價，對比另一種走法的最低合計，標出省或貴的金額。兩者同價或另一種走法沒有符合條件的報價就不顯示。
- 平台回傳 `separateTickets` 或拆票明細 `tickets` 時，報價列和方案表標示「分開開票」。`tickets` 依飛行順序每段一張，各有價格與訂票連結。
- [bookingDisplay()](../frontend/src/utils/bookingDisplay.ts) 只排顯示順序：`isAirline` 為真的官網在前，兩組各自依價格由低到高，無價格者排最後。「最低」標在全部平台的最低價。官網名稱與標誌取自所選航班。清單不顯示行李。「方案與費用」的欄位順序與清單一致。
- 沒有訂票連結也沒有訂票電話的報價不列出。這種報價只能開啟 Google Flights，那裡顯示的平台與金額不同。全部都沒有連結時視為沒有平台報價。
- [wholeTrip.test.ts](../frontend/src/utils/wholeTrip.test.ts) 驗證權杖的傳遞、找不到班次時不改報其他航班，以及兩段的行李方向。

[機場組合比較](../frontend/src/utils/airportComparison.ts)只讀取已查到的兩組單程結果，不送出新請求。兩組共用所選去程機場對的最低價，分別加上原路回程、所選不同機場回程的最低價。若已選原路來回，改找僅變動國外一端的最低價。兩端同在國外且皆可變動時，固定回程抵達機場。選定的兩端都變動時，列出所選機場組合並沿用原路來回基準。沿用每段已查詢的艙等、當地日期、人數和幣別，套用與清單相同的時段、轉機、航空公司及票價區間。任一組缺價就不計算價差。

停用時以來回票查詢整區。選定去程後，回程與訂票查詢都改用該航班的實際起訖機場。

#### 實測依據

2026-12-23 以 [Google Flights API](https://serpapi.com/google-flights-api) 實測，文件沒有說明以下限制：

- 每端 10 座機場正常，11 座以上回傳空白結果。每次最多回傳 300 筆航班。
- 兩端只要有一座重複機場，整批即回傳空白。以 44 條航線比對，5 × 10 一次查滿 300 筆時漏 20 條，拆成兩次 5 × 5（其中一次滿 300 筆）漏 12 條。兩種查法中，已出現的航線都沒有最低價偏高的情形。
- 省略 `show_hidden` 時會漏掉多數航班。桃園到名古屋從 9 班增為 37 班。
- 台灣到日本 20 座機場的來回票，每批 10 座時有 5 座的最低價偏高，熱門機場改為每批 5 座後全部正確。加上 `deep_search` 後，廣島、青森和松山等轉機為主的機場仍可能偏高，因此點選機場時補查。
- 以多航段查詢整區時，第二段只回傳與第一段相同的機場，無法用來比較不同機場進出。
- 以下樣本中，短程分開查價與合併查價價格相近，長程合併查價較低。以下為桃園出發、2027-01-15 去 01-20 回的最低價（TWD）：

| 進／出 | 兩張單程 | 合併查價 |
| --- | --- | --- |
| 大阪關西／東京成田 | 9,543 | 9,543 |
| 首爾仁川／釜山 | 7,687 | 7,986 |
| 巴黎戴高樂／羅馬 | 28,778 | 24,053 |
| 洛杉磯／舊金山 | 34,861 | 25,735 |

[Google Travel Explore](https://serpapi.com/google-travel-explore-api) 每國只需一次查詢，但不採用：近期沒有人查過的日期只回傳少數地點的報價，約 10 秒後重查才補上一部分，另有三分之一以上的地點始終沒有報價。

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

- `one_way` 省略回程日期。來回的回程日期不得早於去程。機場使用三碼 IATA 代碼，多座機場見[整區搜尋](#整區搜尋)。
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
3. 更改人數或艙等後等待 150 毫秒合併連續操作。畫面依完整請求區分結果，同一個請求共用進行中的查詢。原查詢用報價 ID 識別選擇，重新報價後比對每個班次的航班號、起訖機場與當地起降日期時間，找不到相符班次就留待重選。重新查詢時重設價格上限。套用航線與日期的變更時清除前端保留的結果，條件相同也會再次查詢，後端快取期限內的回應仍可沿用。
4. 換幣保留同航線的機場選項與非金額篩選。票價區間只適用原請求。換幣先找完全相符的班次，再依每一段的班號、當地起飛日期及起訖機場配對。整區查詢與補查完成後仍無符合班次才提示重選。
5. 訂票方案傳入對應搜尋條件和 `bookingToken`。同艙行程使用末段的權杖，混艙則各用自己的單程權杖。[報價元件](../frontend/src/components/BookingQuotes.tsx)讓航班詳情與右側比價共用請求。後端快取鍵包含來源、航線與日期、行程類型、人數、艙等、幣別和相關權杖或指定班次。
6. 展開其他航班時，依它在搜尋結果中的欄位判斷方向。有自己的權杖就直接使用，只有已選航段才共用末段權杖。未取得權杖時，[查詢規劃](../frontend/src/utils/bookingPlan.ts)改傳 `selectedFlights`，後端將其轉為 [SerpApi 的 selected_flights_json](https://serpapi.com/google-flights-api)。每段提供 `flight_number`、`departure_id`、`arrival_id` 與當地出發日 `date`，轉機的機場及日期必須連續或順延。指定班次與權杖互斥。
7. 來回有相符的另一程時送出 `outbound` 與 `return`。另一程未選或多城市尚無權杖時，詳情可以單獨查該段的 `outbound`。單程預覽不參與全程比價。展開新的班次可能增加 SerpApi 用量。

### 價格及服務資料

- 將 `price` 視為查詢人數的總報價。[FarePrice](../frontend/src/components/FarePrice.tsx) 預設顯示總價。多人時，航班卡總價與比價區金額在懸停或鍵盤聚焦時顯示算式。點按航班總價可以固定提示，不會選取航班。算式不佔用詳情區的版面。金額顯示到整數，四捨五入時使用 ≈。單人查詢只顯示一個金額。排序與價格篩選使用總報價。票價上限的選項由 [priceSteps.ts](../frontend/src/utils/priceSteps.ts) 依目前報價的分布取整數，滑桿則可設定上下限。拉到底的一端不設限。設定票價後，沒有報價的航班不顯示。
- 混艙合計使用兩筆同幣別單程原始報價相加，再計算每人均價。任一報價缺失或幣別不同時合計顯示「未提供」。平台自行提供的分開開票方案，依 `tickets` 逐張呈現。選位、加購行李等費用另列。
- 使用回傳的機場、機型、椅距、`extensions`、行李政策與方案票規。方案比較略過整列缺值的欄位，個別缺值顯示「未提供」。展開後依來源標示實際執飛航空公司與供應商推薦。碳排放欄位保留在資料層。機上服務與票規也會略過碳排放描述。詳見[機上服務對照](flight-services.md)與[訂票方案文件](https://serpapi.com/google-flights-booking-options)。
- 航班列表、詳情和旅程時間線共用 `AirportCode` 與 `resolveTerminal`。航班卡的起降資訊依時間、機場名稱、代碼和航廈排列。代碼和航廈同字級、同基線。轉機列顯示機場簡稱和代碼。同機場的抵達、出發航廈皆有資料且不同時，以完整航廈名稱標示轉乘方向。查詢中顯示「…」，缺值只顯示機場代碼，並在 title 和 aria-label 標示「航廈未提供」。行李和票規缺值仍顯示「未提供」。依序採用同日同班的航班動態、資料庫中同日同班的航廈、其他日期的同班航廈，最後才是[由同機場其他班次補上的航廈](aviationstack.md#航廈查詢)。資料全部來自 AviationStack，沒有人工維護的對照表。空白和 `N/A` 等占位文字會略過。清單上的班次透過 `/flights/terminals` 按航線批次查詢，收合時也會顯示航廈。登機門與動態仍在選擇或展開後才查。
- 艙等由 `cabinSummary` 依各班次 `flights[].travel_class` 產生。航班詳情每段一列，列出艙等、機型與該段服務，相同的服務仍逐段顯示。轉機行程只有整筆報價提供的資訊才在下方標示「全程」。行李提示與直飛的機上服務提示顯示整段摘要，同艙合併，不同艙或部分缺漏時按班號列出。缺值顯示「未提供」，不以搜尋條件補值。訂位代碼與票價基礎碼的限制詳見[艙等與票規](fare-rules.md)。
- 航班詳情只取同幣別且有報價的最低價方案，同價時取第一筆。先依整組票價選擇方案，再依航段讀取分開開票的 `tickets`。行李列只顯示隨身和託運條件，含行李加購費。票價與方案名稱保留在比價區。
- 各平台讀取自己的 `baggage_prices` 和 `extensions`。分開開票時各自讀取去回票，額度不同或有一程缺資料時分列。手提和託運分別比較，僅同類單位可直接比較的數值差異標為橘色，未知與票種間的範圍不視為確定差異。沒有可用報價時，詳情才依序讀取方向、全程共用規定和班次資訊。收合的航班卡片不顯示行李。側欄的行李表格只讀已取得的報價，不另發查詢。

### 座位圖

航班詳情以 `seatMapUrl()` 開啟 [SeatMaps.com](https://seatmaps.com/zh-TW/) 的航線搜尋，結果列出該航空公司當天的班次，點班次的機型即可開啟對應布局。網址參數 `s` 是 JSON 先轉 UTF-16LE 再做 Base64，欄位為 `airline`、`date`、`from`、`to`、`count`。用一般 Base64 編碼會查不到結果。格式取自該站首頁程式，並非公開文件，對方改版時可能失效。

點擊時以 `window.open()` 開啟小視窗，手機則開新分頁。系統不預先查詢是否收錄，模擬資料不顯示連結。

其[使用條款](https://seatmaps.com/terms-of-service/)禁止以程式擷取內容或用 iframe 嵌入網頁。依班號直達座位圖或在站內顯示，需使用[官方 API](https://dev.seatmaps.com/)：`POST /api/v1/flight/features/plane`，以班號、日期、起訖機場和艙等查詢，`seatmapLink` 可嵌入 iframe。金鑰須向 SeatMaps.com 業務申請。

### 廉航分類

SerpApi 與 AviationStack 都沒有廉航欄位，因此用 [airline-types.json](../backend/data/airline-types.json) 記錄 618 個航空公司代碼是否為廉航，每筆附來源，有爭議的另附 `note`。`npm run seed:baggage` 與行李資料一起匯入 SQLite 的 `airline_types`，新環境安裝後就有。新增 `data/airlines` 的代碼時也要補上分類，否則匯入會失敗。

判定依據為[維基百科的廉航列表](https://en.wikipedia.org/wiki/List_of_low-cost_airlines)，再以各航空公司條目的開頭核對。條目說明是包機、度假或區域航空者不算。條目自稱廉航但列表未列者補入，天馬航空等例外見 `note`。

[後端](../backend/src/airlineTypes.ts)在回傳搜尋結果時依班號前兩碼判斷，並比對 `operatedBy` 的實際執飛航空公司。菲航快運等以母公司班號販售的子公司不算廉航。

### 行李對照表

| 檔案 | 內容 |
| --- | --- |
| [data/airlines](../backend/data/airlines) | 每個航空公司代碼一個 JSON，含託運 `checked`、手提 `carry`、特殊規則 `special`、來源、原文短句和未確認事項 `gaps`。見[收錄清單](baggage-catalog.md) |
| [regions.json](../backend/data/regions.json) | 規則可用的區域，例如 `@EUROPE`、`@SOUTHEAST_ASIA` |
| [baggage-schema.mjs](../backend/scripts/baggage-schema.mjs) | 欄位格式與規則比對，由匯入與檢查程式共用 |
| [check-baggage.mjs](../backend/scripts/check-baggage.mjs) | 檢查格式，以及同一航線、艙等與票種是否出現兩種額度 |
| [seed-baggage.mjs](../backend/scripts/seed-baggage.mjs) | 匯入 SQLite |
| [build-baggage-catalog.mjs](../backend/scripts/build-baggage-catalog.mjs) | 產生收錄清單 |

- 修改航空公司資料後，在 `backend/` 依序執行 `node scripts/check-baggage.mjs data/airlines/CI.json`、`npm run seed:baggage` 和 `node scripts/build-baggage-catalog.mjs`。檢查會比對所有國家組合，只需傳入改過的檔案。
- 匯入由 `postinstall`、`predev`、`prestart` 自動執行，依 `baggage_seed` 的版本雜湊判斷是否需要更新。全部在一個交易內完成，只改寫行李表，不影響同一檔案內的星號與快取。
- 航線範圍以 `from`、`to` 表示，可用機場、國家、區域或 `*`。預設雙向，`oneWay` 限單向，`except` 排除例外地點，`scope` 區分國際線與國內線。愈具體的規則會取代較籠統的，優先順序為機場、國家、區域、`*`，以兩端合計。
- `pieces` 為件數，`kgEach` 為每件限重，`totalKg` 為合計限重。`familySets` 表示該艙等公開販售的票種已經列全。官網以訂位代碼區分額度時標記 `rbd`，不與平台的票種名稱比對。`follows` 表示沿用另一個代碼的規則，例如威茲航空英國 W9 沿用 W6。
- 資料表有 `baggage_airlines`、`baggage_rules`、`baggage_carry`、`baggage_special`，以及保存航線範圍的 `baggage_scopes` 和 `baggage_places`。`baggage_reference` 分開保存兩組比較網站數據。`baggage_airports` 依 [OurAirports](https://ourairports.com/data/) 整理機場代碼及國別，排除停用、缺值或國別有歧義的機場。
- [後端查表](../backend/src/baggagePolicy.ts)在回傳 SerpApi 搜尋結果時，依航班號前綴、機場與實際艙等附上選填的 `baggageGuide`。艙等欄位缺漏時使用該段的搜尋艙等。各票種的手提規則不同時，只列出共同限制，完整內容放在 `carryRules`。轉機時需航段相連且所有班次查表結果一致。模擬、由其他航司執飛或共掛、查表失敗時不附上規則。沒有額外對外查詢。
- [前端比對](../frontend/src/utils/baggageGuide.ts)優先保留報價中的重量、付費或排除條款。缺少額度時，比對 `optionTitle` 與票種名稱，可去除英文艙等前綴。`*` 用於該航線和艙等不分票種的規則。部分規則限航空公司直售。
- SerpApi 不提供 RBD，票種也常缺漏，因此票種不明時以艙等判斷：

| 該航線與艙等的票種 | 顯示 |
| --- | --- |
| 有票種不含託運 | 「不含」，並以 `faresWithBags` 列出含託運的票種 |
| 各票種額度相同 | 該額度，例如 `2 × 23 kg` |
| 額度不同，票種已列全 | 範圍，例如 `1–2 × 23 kg` 或 `20–30 kg` |
| 額度不同，票種未列全 | 未提供 |

- 介面不另外標示查表結果。行李提示依票種逐行列出額度。有銷售班號時依各段完整班號核對。訂票方案的 `marketedAs` 與所選班次不同時，保留搜尋航班的艙等限制，不套用平台票種名稱，也不補全已列出的託運條款。已確認免費件數時，可用一致的單件限重補公斤數。不把單件規格當成免費件數，也不把總重當成每件重量。
- [特殊行李規定](../frontend/src/components/SpecialBaggage.tsx)先依航空公司分組，展開時才按各段航線和艙等呼叫 `/baggage/special`。條文、費用、適用票種、生效日及來源相同才合併。

### 旅程總覽與本機資料

- [旅程總覽](../frontend/src/components/ItineraryTimeline.tsx)是直向時間軸。飛行區段用 `--teal`，段內轉機與段間停留用 `--outline` 和淡底區塊。航程加總含段內轉機，排除段間停留。展開時保留廠牌，常見的 7x7 與 A 系列客機型號若缺廠牌，會在時間軸補上 Boeing 或 Airbus。收合後省略一般停留與機型，跨日偏移以該段第一班的出發日為基準。
- [銜接檢查](../frontend/src/utils/timelineValidation.ts)對重疊時間提示衝突。段間同機場少於 60 分鐘標示時間極度不足，少於 120 分鐘提醒偏緊。跨機場少於 240 分鐘或段內轉機少於 60 分鐘亦提醒。段間採當地日期時間相減，跨時區地面移動需另行確認。
- 桌機各航段與右側比價各自捲動。窄螢幕可橫向切換。瀏覽器 localStorage 使用 `singaway.searches.v1` 保存最近 8 組搜尋條件，`singaway.destinations.v1` 保存收藏的目的地代碼。

### 選單、面板與視窗

- 首頁、設定與結果頁共用 [FilterMenu](../frontend/src/components/FilterMenu.tsx)。觸發按鈕連結 listbox，選項以 aria-selected 和勾號標記。鍵盤焦點與已選值分開，支援方向鍵、Home、End、開頭文字搜尋與輸入法組字。停用項目顯示鎖頭並跳過。自訂區間的兩個滑桿在清單後方，保留原生鍵盤操作。
- [usePopup](../frontend/src/components/usePopup.ts) 透過 Popover API 將面板顯示在頂層，依可用空間調整位置與捲動範圍。點外面或移出焦點會收起面板，Esc 逐層關閉並將焦點交還觸發按鈕。提示由 useTip 管理，對話框由 useModal 管理。編輯日期共用首頁 Dates，依相鄰航段限制可選日期。
- [index.css](../frontend/src/index.css) 集中定義顏色與尺寸。一般按鈕和選項最小高度 36 px，膠囊 34 px，觸控或寬度不超過 640 px 時為 44 px。控制項圓角 9 px，面板圓角 16 px，面板與按鈕間距 8 px。
- 回歸檢查以模擬航班、航廈與額度進行。在 2440、1280、390 px 檢查面板邊界、點擊與觸控開關、Tab 順序、Esc 焦點復原、停用票價來源、混合艙等、五個篩選與兩組滑桿。確認選單變更仍會依原規則重新查價。

### 編輯與出發時段

航段標題可編輯機場與日期，來回的機場會同步反向更新。反轉按鈕只交換起訖，去回日期、艙等與時段保留。結果頁改成多航段時先由原行程產生兩段，可新增至四段。單程與來回由第一段起訖還原。

`slots` 依行程順序存放 `all`、`prefer_redeye`、`redeye`、`morning`、`afternoon`、`evening`、`exclude_evening`、`exclude_morning`，或自訂區間 `HH:mm-HH:mm`。自訂區間含首尾，不能跨午夜，涵蓋全天時存為 `all`，見 [ranges.ts](../frontend/src/utils/ranges.ts)。各時段以出發機場當地時間 00、06、12、18 時為含起點的分界。前端按該段第一班的起飛時間篩選。「只要紅眼」使用 `redeye` 限定凌晨班次。「紅眼優先」與來回快速選項「盡量紅眼」使用 `prefer_redeye`，保留其他時段，先按是否凌晨起飛分組，再套用使用者選擇的排序方式。任一班次凌晨起飛即顯示月亮圖示。「避開早班」和「避開晚班」分別對應 `exclude_morning` 與 `exclude_evening`。「不要鳥時段」對去程套用 `exclude_evening`（排除 18:00 至午夜前），回程套用 `exclude_morning`（排除 06:00 至中午前）。兩程均保留凌晨時段，並沿用原排序。快速選項見 [journey.ts](../frontend/src/utils/journey.ts)。搜尋草稿存於 `singaway.form.v1`，過期時以預設出發日為基準順延並保留間隔。草稿只包含搜尋條件。

## 外部 API 依據

欄位名稱、參數和限制一律以下列官方文件為準。回應中出現文件未列的欄位時，不寫入解析程式。文件更新或行為不符時，先核對文件，再改程式與本節。以下內容於 2026-12-23 核對。

| 文件 | 本專案用途 |
| --- | --- |
| [SerpApi Google Flights API](https://serpapi.com/google-flights-api) | 搜尋參數、權杖與指定班次 |
| [Flights Results](https://serpapi.com/google-flights-results) | `best_flights`、`other_flights` 的航班欄位 |
| [Booking Options](https://serpapi.com/google-flights-booking-options) | 訂票平台、方案、行李與訂票連結 |
| [Price Insights](https://serpapi.com/google-flights-price-insights) | 最低價、價格水準與常見區間 |
| [Airports](https://serpapi.com/google-flights-airports) | 起訖城市、國家與圖片。目前未使用，機場名稱取自本機資料 |
| [AviationStack API](https://docs.apilayer.com/aviationstack/docs/api-documentation) | 班表、航廈與航班動態。參數細節見其 [OpenAPI 1.0.1 規格](https://api.swaggerhub.com/apis/apilayer-863/AviationstackAPI/1.0.1/swagger.json) |

### SerpApi 請求

端點為 `https://serpapi.com/search`（程式使用等效的 `search.json`），`engine` 固定為 `google_flights`。解析與請求集中在 [serpapi.ts](../backend/src/providers/serpapi.ts)。

| 參數 | 官方規則 | 本專案 |
| --- | --- | --- |
| `type` | 1 來回（預設）、2 單程、3 多航段 | 依行程類型傳送 |
| `departure_id`、`arrival_id` | 三碼機場代碼或 `kgmid`，可用逗號分隔多個 | 單程與來回可傳 1 至 10 個機場代碼，多航段不傳 |
| `outbound_date`、`return_date` | `YYYY-MM-DD`。來回兩者必填，單程只能有去程，多航段兩者都不能用 | 照規則傳送 |
| `multi_city_json` | `type` 為 3 時使用，每段含 `departure_id`、`arrival_id`、`date`，`times` 選填 | 不傳 `times`，時段由前端篩選 |
| `travel_class` | 1 經濟、2 豪經、3 商務、4 頭等 | 整趟只能指定一種，所以混艙拆成兩張單程 |
| `adults` | 預設 1 | 1 至 9 |
| `currency`、`hl`、`gl` | 幣別、語言、國家。幣別預設 USD | `hl=zh-tw`、`gl=tw` |
| `departure_token` | 取得來回的回程或多航段的下一段，不能與 `booking_token` 併用 | 選完前一段後傳送 |
| `booking_token` | 取得訂票方案。日期與進階篩選參數不再影響結果 | 使用末段的權杖 |
| `selected_flights_json` | 逐段指定班號、機場與日期。單程只能有 `outbound`，來回須有 `return`。不能與兩種權杖或 `type=3` 併用 | 沒有權杖時使用 |
| `deep_search` | 結果與瀏覽器上的 Google Flights 一致，但回應較慢。預設 `false` | 未使用，結果可能與網頁不同 |
| `show_hidden` | 包含「查看更多航班」的結果。預設 `false` | 固定為 `true` |
| `deep_search` | 結果與瀏覽器相同，但回應較慢。預設 `false` | 任一端有多座機場時為 `true` |
| `no_cache` | 參數完全相同的查詢由 SerpApi 快取 1 小時，且不計用量 | 保留預設的快取 |

### SerpApi 回應

| 區塊 | 使用的欄位 | 限制 |
| --- | --- | --- |
| 班次 `flights[]` | `departure_airport`、`arrival_airport` 的 `id`、`name`、`time`，以及 `duration`、`airplane`、`airline`、`airline_logo`、`travel_class`、`flight_number`、`legroom`、`extensions`、`plane_and_crew_by` | **沒有航廈、登機門和訂位代碼（RBD）** |
| 方案 | `price`、`total_duration`、`layovers[]`、`extensions`、`airline_logo`、`departure_token`、`booking_token` | `best_flights` 不一定出現，沒有分組時全部放在 `other_flights` |
| `carbon_emissions` | `this_flight`、`typical_for_this_route`、`difference_percent` | 前兩者單位為公克 |
| `price_insights` | `lowest_price`、`price_level`、`typical_price_range` | `price_history` 未使用 |
| `booking_options[]` | `separate_tickets` 為真時，來回讀 `departing` 與 `returning`，多航段讀 `flight_1`、`flight_2` 等（文件未列，2026-12-24 實測），否則讀 `together`。各含 `book_with`、`airline`、`airline_logos`、`marketed_as`、`price`、`local_prices`、`option_title`、`extensions`、`baggage_prices`、`booking_request`、`booking_phone`、`estimated_phone_service_fee` | 有 `post_data` 時必須以 POST 原樣送出，沒有時才用 GET |
| `baggage_prices` | `together`、`departing`、`returning` | 為文字清單，不保證列出公斤數 |

`plane_and_crew_by` 是實際提供飛機與機組的航空公司，解析後存為 `operatedBy`。它與銷售航空公司不同時，不套用[行李對照表](#行李對照表)。

### AviationStack 請求

基底網址為 `https://api.aviationstack.com/v1/`，以 `access_key` 驗證。本專案使用 `flights` 和 `flightsFuture`。

| 項目 | 官方規則 |
| --- | --- |
| 方案 | 即時 `flights` 與機場、航空公司等目錄開放給所有方案。帶 `flight_date` 的歷史查詢、`flightsFuture`、`timetable`、`routes` 需要 Basic 以上 |
| `flightsFuture` | `iataCode`、`type`、`date` 必填，日期為明天起 365 天內。可用 `airline_iata`、`flight_number` 篩選。沒有目的地參數 |
| `flights` | 可用 `dep_iata`、`arr_iata`、`airline_iata`、`flight_iata` 篩選。`flight_date` 限最近 12 個月 |
| 筆數 | `limit` 預設 100。Professional 以下最多 100，以上最多 1000，超過會回傳 403。用 `offset` 換頁 |
| 頻率 | `timetable` 與 `flightsFuture` 在付費方案為 5 分鐘 200 次，免費方案為 60 秒 1 次。429 可能附 `Retry-After` |
| 錯誤 | `usage_limit_reached` 為月用量用完，`rate_limit_reached` 為頻率過高，`function_access_restricted` 為方案不支援 |
| 航廈 | `departure.terminal`、`arrival.terminal` 由上游提供，最多 4 個字元，可能空白 |
| 共掛 | `flightsFuture` 的篩選優先比對 `codeshared` 內的班號 |

查詢順序、快取與比對方式見[航班動態、航廈與行李來源](aviationstack.md)。

## 驗證

在根目錄執行建置與離線測試。

```sh
npm run build
npm run test:backend
npm run test:frontend
npm --prefix frontend run test:results
```

[結果頁瀏覽器測試](../frontend/tests/results.test.mjs)由 `test:results` 建置前端後執行。需有本機 Chrome，或設定 `CHROME_PATH` 指向相容的 Chromium 執行檔。`playwright-core` 攔截頁面請求，從建置目錄與固定測試資料回應，阻擋其他來源。無須開發伺服器、API 金鑰或真實快取。驗收範圍與限制見[航班結果頁設計與驗收](results-ux.md)。

| 測試 | 涵蓋範圍 |
| --- | --- |
| [serpapi.test.ts](../backend/src/providers/serpapi.test.ts) | 官方欄位的解析，包含碳排放與實際執飛航空公司 |
| [aviationstack.test.ts](../backend/src/providers/aviationstack.test.ts) | 班表查詢、日期與航線比對、共掛反查 |
| [terminals.test.ts](../backend/src/terminals.test.ts) | 航廈儲存、同航線與同機場補值、過期與查詢次數 |
| [quota.test.ts](../backend/src/quota.test.ts) | 剩餘額度的解析，且不外傳帳戶資料 |
| [airports.test.ts](../backend/src/data/airports.test.ts) | 中英文、IATA 與 ICAO 搜尋、排序、同城市分組及資料一致性 |
| [airports.test.ts](../frontend/src/utils/airports.test.ts) | 機場短名、城市分組、文字標示、地區清單與航線路徑 |
| [routeDraft.test.ts](../frontend/src/utils/routeDraft.test.ts) | 地圖點選規則、單段修改與票種判斷 |
| [baggagePolicy.test.ts](../backend/src/baggagePolicy.test.ts) | 行李資料匯入、航線比對與特殊規則 |
| [flightStars.test.ts](../backend/src/flightStars.test.ts) | 星號儲存與排序 |
| [前端測試](../frontend/src/utils) | 行李判讀、票規、機上服務、航廈順序、日曆區間、時間檢查、查詢規劃、換幣班次配對與機場組合比價 |

離線測試不呼叫供應商，也不消耗額度。航廈另可用真實金鑰搜尋一條航線，確認清單兩端都有航廈。

使用模擬資料驗收時，先選兩人來回，確認同艙使用全程報價。將回程改為商務艙，確認兩張單程的總價、均價、合計與平台切換，再切回同艙。選含轉機的航班，切換時間線和卡片，確認班次、日期和警示一致。

其他參考資料包含[供應商評估](api-providers.md)與[圖片來源](../frontend/IMAGES.md)。評估文件列出的候選服務不代表已完成串接。
