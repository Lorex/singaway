# 高歌離席（SingAway）

「高歌離席（SingAway）」是一款支援前端介面與後端 API 的機票查詢與票價比較 Web 應用程式。使用者輸入出發地、目的地、日期與人數後，後端聚合多家機票資料供應商，回傳正規化後的統一報價清單並提供外部訂票導購連結。

## 核心功能規劃

### MVP 階段

| 功能 | 說明 |
| :--- | :--- |
| 單程與來回查詢 | 支援出發地、目的地、去回程日期、乘客人數、艙等與幣別條件 |
| 跨供應商票價比較 | 並行呼叫多家 API 供應商，整合為統一的 `FlightOffer` 格式並去重 |
| 篩選與排序 | 依價格、總飛行時間、轉機次數與航空公司排序及篩選 |
| 外部導購連結 | 顯示來源供應商與訂票深層連結，點擊後導向原始平台完成結帳 |
| 快取與額度保護 | 相同查詢條件短期快取，開發環境預設啟用 `Mock Provider` 避免消耗免費額度 |

### 進階功能

| 功能 | 說明 |
| :--- | :--- |
| 彈性日期價格月曆 | 呈現指定月份前後低價趨勢，協助選擇最划算的出發日期 |
| 價格追蹤與通知 | 記錄目標航線歷史報價，低於目標門檻時透過 Email 或 Webhook 通知 |
| 多航段查詢 | 支援開口票與多城市行程組合查詢 |

## 系統架構

```mermaid
flowchart LR
    FE["Frontend Web App"] --> BE["Backend API (Orchestrator / Normalizer / Cache)"]
    BE --> CACHE["Cache Layer (Memory / Redis)"]
    BE --> MOCK["Mock Provider"]
    BE --> SERP["SerpApi (Google Flights)"]
    BE --> SEARCH["SearchApi (Google Flights)"]
    BE --> FAPI["FlightAPI.io"]
    BE --> TP["Travelpayouts (Aviasales Data API)"]
```

採用獨立後端 API 層有四個原因:

1. **API Key 保護**: 供應商金鑰集中於後端環境變數，避免暴露於前端。
2. **解決 CORS 限制**: 由後端統一向外部機票 API 發送請求。
3. **多來源正規化比價**: 將各供應商回傳的不同欄位結構轉換為一致的 `FlightOffer` 格式。
4. **快取與節流**: 合併重複查詢並限制請求頻率，控管第三方 API 配額成本。

## 後端 API 設計草案

### 端點清單

| 方法與路徑 | 用途 | 主要參數或回傳 |
| :--- | :--- | :--- |
| `GET /api/v1/health` | 健康檢查 | 回傳服務狀態與時間戳 |
| `GET /api/v1/providers/status` | 檢視各機票供應商啟用狀態與快取統計 | 回傳 `defaultProvider`、`serpapi`/`mock` 設定狀態與快取統計 |
| `GET /api/v1/airports` | 機場與城市關鍵字自動補全 | 查詢參數 `q`，回傳 IATA 代碼、城市與機場名稱 |
| `POST /api/v1/flights/search` | 執行即時機票查詢與正規化 | 條件含 `origin`、`destination`、`outboundDate`、`returnDate`、`tripType`、`adults`、`cabinClass`、`currency`、`provider`、`departureToken` |
| `POST /api/v1/flights/booking-options` | 取得指定航班的跨平台訂票報價比較 | 傳入 `bookingToken` 與航班條件，回傳各航空與 OTA 報價清單 |

### 統一報價結構（`FlightOffer`）

```json
{
  "id": "serpapi_tpe_nrt_20270315_ci100",
  "provider": "serpapi_google_flights",
  "price": 11850,
  "currency": "TWD",
  "totalDurationMinutes": 205,
  "stops": 0,
  "segments": [
    {
      "carrier": "CI",
      "flightNumber": "CI100",
      "origin": "TPE",
      "destination": "NRT",
      "departureTime": "2027-03-15T09:30:00+08:00",
      "arrivalTime": "2027-03-15T13:55:00+09:00",
      "durationMinutes": 205
    }
  ],
  "baggageIncluded": true,
  "bookingUrl": "https://example.com/booking-redirect",
  "fetchedAt": "2026-12-22T13:05:00Z"
}
```

## 技術選型（已採用）

| 層級 | 技術棧 | 說明 |
| :--- | :--- | :--- |
| Frontend | React 19 + Vite + TypeScript | 開發埠 `5173`，透過 Vite Proxy 轉發 `/api` 至後端 |
| Backend | Node.js 20 + Express 4 + TypeScript + `zod` | 開發埠 `3001`，自動讀取根目錄 `.env` |
| Cache | 記憶體 TTL 快取 | 預設 `CACHE_TTL_SECONDS=600`（10 分鐘），避免重複消耗配額 |
| 機票資料來源 | `SerpApi`（Google Flights）+ `Mock Provider` | 介面右上角可即時切換，調整 UI 時可改用模擬資料 |

## 快速啟動

### 1. 設定環境變數

確認專案根目錄已有 `.env`（可參考 `.env.example`）:

```env
SERPAPI_KEY=your_serpapi_key_here
PORT=3001
CACHE_TTL_SECONDS=600
```

### 2. 安裝相依套件

```bash
npm run install:all
```

### 3. 同時啟動前端與後端

```bash
npm run dev
```

- 前端介面: `http://localhost:5173`
- 後端 API: `http://127.0.0.1:3001`

### 4. 常用指令

| 指令 | 用途 |
| :--- | :--- |
| `npm run dev:backend` | 僅啟動後端 API（watch 模式） |
| `npm run dev:frontend` | 僅啟動前端 Vite 開發伺服器 |
| `npm run test:backend` | 執行後端 `SerpApi` 解析器單元測試（離線不消耗額度） |
| `npm run build` | 編譯後端與前端正式版本 |

## 機票 API 服務評估摘要

截至 2026 年 12 月，適合作為票價比較（Metasearch）的開放式 API 與受限服務如下。完整比較、價格與串接陷阱請參閱 [docs/api-providers.md](docs/api-providers.md)。

| 供應商 | 狀態與資料類型 | 免費額度 | 入門付費方案 | 適用角色 |
| :--- | :--- | :--- | :--- | :--- |
| `SerpApi`（Google Flights） | 可用，即時查詢 | 每月 250 次 | $25/月（1,000 次） | MVP 即時比價主力 |
| `SearchApi`（Google Flights） | 可用，即時查詢 | 一次性 100 次試用 | $40/月（10,000 次） | 中量擴充與低單價選擇 |
| `FlightAPI.io` | 可用，多 OTA 即時比價 | 20 次試用 | 約 $49/月起 | 跨 OTA 價差補充來源 |
| `Travelpayouts`（Aviasales Data API） | 可用，快取歷史資料 | 免費（註冊即用） | 聯盟分潤模式 | 價格月曆與低價探索 |
| `RapidAPI` 第三方封裝（如 Sky Scrapper） | 可用，第三方包裝 | 依個別 API 提供少量額度 | 依方案計費 | 原型驗證或備援測試 |

受限或已停止自助服務的主要業者:

- `Amadeus Self-Service API`: 已於 2026 年 7 月 17 日永久關閉自助入口與免費額度，現僅開放 Enterprise 合約。
- `Kiwi.com Tequila API`: 已停止新開發者自助註冊，改為邀請制。
- `Duffel API`: 服務條款明文禁止純 Metasearch 比價導購，僅適合未來內建直接付款開票功能時使用。

## 專案結構規劃

```text
singaway/
├── docs/
│   └── api-providers.md    # 機票 API 評估與串接策略
├── backend/                # API 服務、供應商 Adapter、快取與正規化層
├── frontend/               # Web 查詢與比價介面
└── README.md
```

## 開發路線圖

| 階段 | 交付內容 |
| :--- | :--- |
| Phase 0: 規格與選型確認 | 確認首波串接的機票 API 與前後端技術棧 |
| Phase 1: 專案骨架與 Mock 流程 | 建立前後端骨架、完成 `Mock Provider` 與 `FlightOffer` 查詢展示 |
| Phase 2: 串接真實比價 API | 實作 `SerpApi` 與 `Travelpayouts` Adapter，加入短時快取與額度保護 |
| Phase 3: 多來源比價與排序 | 整合多供應商去重、行李標記、幣別統一與導購連結 |
| Phase 4: 進階功能 | 加入彈性日期價格月曆、歷史紀錄儲存與價格異常通知 |
