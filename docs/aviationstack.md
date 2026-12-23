# 航班動態、航廈與行李來源

## 航班查詢

[APILayer AviationStack 1.0.1 規格](https://docs.apilayer.com/aviationstack/docs/aviationstack-v-1-0-1#/API%20Endpoints/getFutureFlights) 列出 11 個 GET 端點。下表整理本專案對應的資料及使用範圍。

| 端點 | 資料與用途 |
| --- | --- |
| `flightsFuture` | 指定機場、出發或抵達、明天至未來 365 天的日期。可用 `flight_number`、`airline_iata` 或 `airline_icao` 縮小查詢，回傳班表、航廈、機門、機型及共掛資訊。 |
| `flights` | 即時航班，另加 `flight_date` 可查歷史資料。支援 `dep_iata`、`arr_iata`、`flight_iata`。有資料時呈現預估與實際時間、延誤、航班狀態、機號、位置和行李轉盤。 |
| `timetable` | 當日機場出到站看板，支援 `flight_iata` 或 `flight_num`。本專案當日查詢用 `flights`，避免重複呼叫。 |
| `routes` | 定期航線與航廈，不代表特定日期。實測部分航廈與班表或近期航班不同，例如 VN571 的桃園航廈和 VJ843 的胡志明市航廈，因此未使用。 |
| `airports`、`airlines`、`airplanes`、`aircraft_types` | 機場、航空公司、飛機登記與機型目錄，無特定日期票規。 |
| `cities`、`countries`、`taxes` | 城市、國家與稅別目錄，無特定票價或行李額度。 |

前端僅為實際票價中已選或展開的航班向 `POST /api/v1/flights/operations` 傳送航班資料。清單上其他航班只查航廈，見[航廈查詢](#航廈查詢)。每一班使用各自的當地出發日。以下為單一班次的請求。

```json
{"origin":"OKA","destination":"TPE","date":"2027-01-11","departureTime":"11:55","flightNumber":"CI121","marketedAs":["JL5133"]}
```

後端由 `AVIATIONSTACK_KEY` 取得憑證，只在送往供應商的 HTTPS 請求中加入。明天以後使用 `flightsFuture`，當日與過去使用 `flights`，日期分界採台北時區。未來班表的 `flight_number` 需要完整班號，單傳數字會觸發 `invalid_flight_number`。實測 2026-12-25 桃園的 CI110，單傳完整班號或搭配航空公司都得到零筆，單用 `airline_iata=CI` 則回傳 77 筆且包含 CI110。因此未來班表使用出發機場、日期、`type=departure` 及 `airline_iata`，共用同日同機場的航空公司班表，後端按目的地與班號取出相符資料，不掃描整座機場。未來班表取預設最多 100 筆，繁忙機場可能沒有涵蓋所有航班。

指定日期沒有完整航廈或遇限流時，會用 `flights` 的 `dep_iata`、`arr_iata` 和 `flight_iata` 查同航線同班號。其他日期只保留日期與兩端航廈，不套用其他日期的登機門、行李轉盤、機型或動態。

相同查詢共用進行中的請求，未來班表快取 6 小時，即時資料快取 5 分鐘。上游限流時依 `Retry-After` 等待，缺少時預設 60 秒，每班最多自動重試兩次。403、429、503 或無資料都不阻擋選班和票價比較。模擬搜尋不呼叫 AviationStack。

## 航廈查詢

[SerpApi 的航班結果](https://serpapi.com/google-flights-results)沒有航廈欄位，航廈全部來自 AviationStack。前端取得真實票價後，收集每個方案第一班與最後一班的班次，向 `POST /api/v1/flights/terminals` 查詢。前端流程在 [useTerminals](../frontend/src/components/useTerminals.ts)，上游查詢在 [refreshTerminals](../backend/src/providers/aviationstack.ts)。

```json
{"refresh":true,"flights":[{"origin":"TPE","destination":"SGN","date":"2027-01-15","flightNumber":"CI781"}]}
```

```json
{"terminals":[{"from":"1","to":"2","date":"2026-12-23","sameFlight":true,"fresh":true}]}
```

1. 先以 `refresh: false` 讀取資料庫，已有的航廈立即顯示。其餘班次按航線以 `refresh: true` 查詢，同時 4 條，等待時顯示「…」。
2. 每條航線查一次 `flights`，只帶 `dep_iata` 和 `arr_iata`。一次請求就能取得該航線各家航空公司的近期航班。
3. 仍缺航廈時，查該機場近期的出發或抵達航班，每次 100 筆，用來判斷同機場的規律。
4. 還是缺少航廈的未來航班，再以 `flightsFuture` 查該航空公司當日的班表。方案不支援或遇限流時略過這一步。
5. 任何一次 AviationStack 查詢取得的航廈都會寫入 `flight_terminals`，包含展開詳情時的查詢。

[儲存層](../backend/src/terminals.ts)以起飛機場、抵達機場和班號為主鍵。同一家航空公司在同一座機場可能依航線使用不同航廈，例如華航在桃園飛胡志明市用第一航廈，飛大阪用第二航廈，所以先看該班次自己的紀錄。

### 補上空白的航廈

API 查得到大多數班次，但航廈欄位常留白。2026-12-23 查詢 RF512 桃園飛清州，100 筆中有 77 筆沒有抵達航廈。該班次沒有航廈時，依序採用以下資料，並以 `sameFlight: false` 標示。

1. 同航空公司在同航線的航廈，全部一致才採用。
2. 整座機場的規律。國際線與國內線、出發與抵達分開計算，至少要有 5 班。
   - 編號有 95% 相同時採用該編號。
   - 紀錄只區分國際與國內時顯示 `I` 或 `D`，例如高雄、沖繩和釜山。
   - 多數紀錄沒有航廈時回傳 `M`，畫面只顯示機場代碼，例如曼谷和澳門。
3. 同航空公司在該機場的航廈，先看飛往同一國家的班次，再看其他班次，八成以上相同才採用。只計算實際執飛的班號，共掛班號不計入。

整座機場只區分國際與國內，或沒有航廈編號時，不採用個別紀錄的不同值。例如 GK97 沖繩飛高雄，8 筆中有 5 筆誤標為國內線航廈。`/flights/operations` 的回應也會套用這項更正。

- 14 天內查過的班次不再查詢，90 天後視為過期。後來的班表缺少航廈時，保留已知的值。
- `terminal_checks` 記錄查過的航線（1 天）與機場（7 天），查無航廈的航線不會每次重查。連線失敗不列入紀錄。
- `T1`、`Terminal 1` 和 `1` 視為相同。
- 來源日期與出發日不同，或 `sameFlight` 為 `false` 時，滑鼠提示會提醒以當日公告為準。
- 額度用完、金鑰無效或限流時回傳 `error`，前端停止後續查詢。單一航線連線失敗不影響其他航線。

使用時留意以下限制。

- 每條未查過的航線使用 1 次 AviationStack 額度，仍缺航廈時每座機場再用 1 次。
- 航廈多半取自近期的同班航班，換季或機場調度後可能改變。
- 來源本身可能互相矛盾。例如台中國際線同時出現 `1`、`2` 和 `I`，此時顯示該班次最近一筆有編號的紀錄。

2026-12-23 以 5.5 萬筆班表驗證補值，把整條航線的資料隱藏後推算。有推出編號的 11,887 個端點中，98.4% 與 API 的值相同。重查台灣到日韓的整區來回，清單上去程 40 班和回程 13 班全部有航廈。

## 共掛班號雙向查詢

- `departureTime` 選填，格式為出發機場當地時間 `HH:mm`。`marketedAs` 選填，最多 8 個班號。前端從現有訂票報價的 `marketed_as` 取得候選號碼。班號數量與行程中的航班數量相符才按順序配對，分開開票則按去程和回程各自配對。
- 後端查主班號，再用班表列出的共掛班號和報價提供的候選班號反查一次。忽略空格、大小寫與數字前導零，核對起訖機場、日期及雙方有提供的起飛時間。只採認班表在 `codeshared.flight.iataNumber` 或 `flight.codeshared.flight_iata` 等欄位明列的關係，不依同時起飛推定共掛。
- 例如 2027 年 1 月 11 日沖繩飛桃園，CI 121 的共掛欄位空白，但報價列出 JL 5133。反查 JL 5133 的班表可見 CI 121，兩邊的表定起飛時間都是 11:55。此時查 CI 121 會收到 `"codeshares":["JL5133"]`，查 JL 5133 則收到 `"codeshares":["CI121"]`。欄位會排除查詢班號及重複值。
- 班表有明列關係且有出發時間時，會把同一批班表中的班號配對雙向寫入 `backend/data/singaway.sqlite` 的 `flight_codeshares`。按日期、機場和表定時間分開，效期與班表相同。這些配對不會改動原票價、行李或星號。
- 已知配對可重用。沒有候選號碼時不會逐家查詢其他航司，因此空陣列表示尚無法確認任何共掛班號。反查失敗仍保留原班資料。遇到 `usage_limit_reached` 時，暫停新的上游查詢 15 分鐘，仍可使用快取。

## 資料可信度

- AviationStack 的 [arrival.baggage](https://aviationstack.com/api-glossary) 是抵達機場行李轉盤。票價、件數與託運限重取自 [SerpApi 訂票方案](https://serpapi.com/google-flights-booking-options)。缺少公斤數時可依[行李對照表](baggage-catalog.md)補上適用的參考額度。
- 託運額度依當次票規顯示，詳見[票價及服務資料](SPEC.md#價格及服務資料)。
