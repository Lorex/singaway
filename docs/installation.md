# SingAway 安裝指南

[回到產品介紹](../README.md) · [操作指南](usage.md) · [技術規格](SPEC.md)

首次安裝可以直接使用模擬航班，無須申請 API 金鑰或另外啟動資料庫服務。以下指令從專案根目錄執行。

## 1. 準備開發環境

安裝 Git、Node.js 和 npm。這份流程已在 Linux、Node.js 20.19.4 和 npm 10.8.2 上驗證。使用其他版本時，請確認 Node.js 與專案的 `better-sqlite3` 版本相容。

```sh
git --version
node --version
npm --version
```

若尚未取得專案，先下載並進入目錄。已有本機副本可以跳過這一步。

```sh
git clone https://github.com/Lorex/singaway.git
cd singaway
```

## 2. 安裝套件並啟動

```sh
npm run install:all
npm run dev
```

第一行會依序安裝根目錄、後端與前端的套件。第二行同時啟動兩個開發服務。保留終端機視窗，使用結束後按 `Ctrl+C` 停止。

| 服務 | 預設網址 | 正常狀態 |
| --- | --- | --- |
| 前端 | [localhost:5173](http://localhost:5173) | 顯示搜尋頁，修改前端程式會自動更新 |
| 後端 | [127.0.0.1:3001/api/v1/health](http://127.0.0.1:3001/api/v1/health) | 回傳的 `status` 為 `ok` |
| 前後端連線 | [localhost:5173/api/v1/providers/status](http://localhost:5173/api/v1/providers/status) | 未設定金鑰時，`defaultProvider` 為 `mock` |

搜尋一次台北往返東京的行程。為其中一班加上星號，再用相同條件搜尋，確認它在符合篩選的班機中排在前面。選完去回程後，右側應顯示旅程與模擬報價。

## 3. 選用真實航班資料

若只需要模擬資料，可以略過本節。首次設定時，在專案根目錄複製一份 `.env.example` 並命名為 `.env`。已有 `.env` 時直接編輯，以保留原本的金鑰。

macOS 或 Linux 可執行以下指令。

```sh
cp -n .env.example .env
```

Windows PowerShell 可執行以下指令。

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

| 變數 | 使用時機 |
| --- | --- |
| `SERPAPI_KEY` | 填入 [SerpApi](https://serpapi.com/) 金鑰，啟用 Google Flights 搜尋及訂票方案查詢。留空使用模擬航班。 |
| `AVIATIONSTACK_KEY` | 選填。搭配真實搜尋補充航廈、登機門與班機動態，資料範圍依 [AviationStack](https://aviationstack.com/) 方案而定。 |

儲存後重新啟動開發服務並重新整理頁面。真實搜尋、展開航班詳情及查詢訂票方案可能消耗供應商額度。請將金鑰保留在本機的 `.env`，不要填入會提交到 Git 的 `.env.example`。

## 本機儲存

- `npm run install:all` 會在安裝後端時建立 `backend/data/singaway.sqlite`，並從專案內的 JSON 匯入行李對照表。這一步不需要外部 API 金鑰。安裝與執行時，使用者都需要該目錄的寫入權限。SQLite 檔案與暫存檔已排除於 Git 之外。
- 更新行李資料後，可在根目錄執行 `npm --prefix backend run seed:baggage`。開發及正式啟動後端前也會檢查資料版本，更新時保留星號收藏。
- 星號依瀏覽器 Cookie 區分。重新啟動後端仍會保留資料，換瀏覽器或清除 Cookie 後則無法讀取原本的星號。搜尋偏好、搜尋紀錄和目的地收藏另存在該瀏覽器。
- 備份 SQLite 前先停止後端，再複製資料庫檔案。還原時也要使用原本的瀏覽器 Cookie 才能對應到原有收藏。

## 常見問題

| 狀況 | 處理方式 |
| --- | --- |
| `better-sqlite3` 安裝失敗 | 先確認 Node.js 版本與平台相符，並確認能下載原生套件。若需本機編譯，請準備 Python、C++ 編譯工具和建置工具，再執行 `npm run install:all`。 |
| 前端網址打不開 | 依 Vite 終端機輸出的網址開啟。5173 已被占用時，Vite 可能選用另一個連接埠。 |
| 前端正常但搜尋失敗 | 先確認後端健康檢查。若變更 `PORT`，同步修改 [Vite 代理目標](../frontend/vite.config.ts) 並重新啟動。 |
| 沒填金鑰卻啟用了真實搜尋 | 檢查程序環境變數、根目錄和後端的 `.env`。任何非空的 `SERPAPI_KEY` 都會啟用真實搜尋。 |
| 星號沒有保留 | 確認瀏覽器允許 Cookie、前後兩次使用相同主機名稱與資料來源，並檢查後端的資料庫寫入權限。 |

需要分開啟動、執行測試或建置時，請參閱[技術規格與開發指南](SPEC.md)。
