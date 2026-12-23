# 航班動態、航廈與行李來源

## 航班查詢

[APILayer AviationStack 1.0.1 規格](https://docs.apilayer.com/aviationstack/docs/aviationstack-v-1-0-1#/API%20Endpoints/getFutureFlights) 列出 11 個 GET 端點。下表整理本專案對應的資料及使用範圍。

| 端點 | 資料與用途 |
| --- | --- |
| `flightsFuture` | 指定機場、出發或抵達、明天至未來 365 天的日期。可用 `flight_number`、`airline_iata` 或 `airline_icao` 縮小查詢，回傳班表、航廈、機門、機型及共掛資訊。 |
| `flights` | 即時航班，另加 `flight_date` 可查歷史資料。支援 `dep_iata`、`arr_iata`、`flight_iata`。有資料時呈現預估與實際時間、延誤、航班狀態、機號、位置和行李轉盤。 |
| `timetable` | 當日機場出到站看板，支援 `flight_iata` 或 `flight_num`。本專案當日查詢用 `flights`，避免重複呼叫。 |
| `routes` | 定期航線與航廈，不代表特定日期。實測目前金鑰收到 403，未啟用。 |
| `airports`、`airlines`、`airplanes`、`aircraft_types` | 機場、航空公司、飛機登記與機型目錄，無特定日期票規。 |
| `cities`、`countries`、`taxes` | 城市、國家與稅別目錄，無特定票價或行李額度。 |

前端僅為實際票價中已選或展開的航班向 `POST /api/v1/flights/operations` 傳送航班資料。每一班使用各自的當地出發日。以下為單一班次的請求。

```json
{"origin":"TPE","destination":"KIX","date":"2027-01-06","flightNumber":"GK54"}
```

後端由 `AVIATIONSTACK_KEY` 取得憑證，只在送往供應商的 HTTPS 請求中加入。明天以後使用 `flightsFuture`，當日與過去使用 `flights`，日期分界採台北時區。未來班表的 `flight_number` 需要完整班號，單傳數字會觸發 `invalid_flight_number`。實測 2026-12-25 桃園的 CI110，單傳完整班號或搭配航空公司都得到零筆，單用 `airline_iata=CI` 則回傳 77 筆且包含 CI110。因此未來班表使用出發機場、日期、`type=departure` 及 `airline_iata`，共用同日同機場的航空公司班表，後端按目的地與班號取出相符資料，不掃描整座機場。未來班表取預設最多 100 筆，繁忙機場可能沒有涵蓋所有航班。共掛航班可能以 `codeshared.flight.iataNumber` 被篩選。前端先比對同日期、起訖和主班號，再比對共掛班號，若有多筆則核對起飛時間。忽略空格與班號數字前導零。

指定日期沒有完整航廈或遇限流時，會用 `flights` 的 `dep_iata`、`arr_iata` 和 `flight_iata` 查同航線同班號。其他日期只保留日期與兩端航廈，不套用其他日期的登機門、行李轉盤、機型或動態。

相同查詢共用進行中的請求，未來班表快取 6 小時，即時資料快取 5 分鐘。上游限流時依 `Retry-After` 等待，缺少時預設 60 秒，每班最多自動重試兩次。403、429、503 或無資料都不阻擋選班和票價比較。模擬搜尋不呼叫 AviationStack。

## 資料可信度

- 已知航廈優先於參考資料。航班卡顯示航廈代碼，滑鼠移到推估的航廈時會提醒以當日公告為準。資料取自[捷星](https://www.jetstar.com/jp/en/help/airports-and-terminals)、[成田機場](https://www.narita-airport.jp/en/flight/airline-search/)及[桃園機場](https://web.taoyuan-airport.com/airlines)。有異動請以當日公告為準。
- AviationStack 的 [arrival.baggage](https://aviationstack.com/api-glossary) 是抵達機場行李轉盤。票價、件數與託運限重取自 [SerpApi 訂票方案](https://serpapi.com/google-flights-booking-options)。條件不完整時，仍顯示已知的免費件數或費用，不以件數推估重量。
- 託運額度依當次票規顯示，詳見[票價及服務資料](SPEC.md#價格及服務資料)。
