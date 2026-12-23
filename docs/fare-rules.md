# 艙等與票規

同一班飛機的經濟艙可以有多種票價產品。即使票價和行李件數相同，退改條件也可能不同。要核對行李或退改費，請查看同一張報價的條款。

## 長榮航空範例

表格左側是搭乘艙等，上方是票價產品，格內是訂位艙等代碼（RBD）。依[長榮航空票價產品介紹](https://www.evaair.com/zh-tw/plan-and-book/fare-family/introducing-fare-family/)整理，查核日期為 2026-12-23。

| 搭乘艙等 | 輕省 | 基本 | 經典 | 尊寵 |
| --- | --- | --- | --- | --- |
| 經濟艙 | A | V、W、S | Q、H、M | B、Y |
| 豪華經濟艙 | 無 | P | T、L | K |
| 皇璽桂冠艙、桂冠艙、商務艙 | 無 | D | J | C |

以台北往返東京為例，長榮短程經濟艙的輕省和基本都含 1 件 23 公斤託運行李，輕省不可退票，基本可付費退票。單靠件數或重量無法確定訂位代碼。這份對照只適用於長榮列出的產品，程式不使用它推估個別機票的權益。

## 資料來源與限制

| 來源 | 可取得的資訊 | 使用範圍 |
| --- | --- | --- |
| [SerpApi 航班結果](https://serpapi.com/google-flights-results) | 每段的 `flights[].travel_class` | 已串接。搜尋參數是希望搭乘的艙等，回應才是各班次的艙等。 |
| [SerpApi 訂票方案](https://serpapi.com/google-flights-booking-options) | 方案名 `option_title`、行李 `baggage_prices`、其他條件 `extensions` | 已串接。欄位可能缺漏，文件沒有保證提供 RBD、票價基礎碼（fare basis）、公斤數或退改金額。 |
| [AviationStack](aviationstack.md) | 班表、航廈和航班動態 | 已串接，用於核對班次，無法識別旅客買到的票種。 |
| [Travelport AirPrice](https://support.travelport.com/webhelp/JSONAPIs/Airv11/Content/Air11/Price/APIRef_AirPriceReferencePayload.htm) | 報價可包含 `classOfService`、`fareBasisCode`、`BaggageAllowance` 及重量單位 | 尚未串接。需要對應供應商的報價與存取權限，實際欄位依航空公司提供的內容而定。 |
| [Travelport Fare Rules](https://support.travelport.com/webhelp/jsonapis/airv11/content/air11/price/FareRulesGuide.htm) | 改票、取消、退票等票規 | 尚未串接。GDS 與 NDC 支援的規則種類和格式不同。 |
| [易遊網訂票與退改說明](https://blog.eztravel.com.tw/how-to-buy-flights/) | 平台的退改流程與服務費說明 | 另向訂票平台核對實際費用。公開說明沒有指明特定報價的上游供應商。 |

## 如何核對報價

以 BR 184 和 BR 195 的一組來回報價為例，最低價平台只列出 1 件隨身行李，另一平台列出第 1 件託運免費，搜尋結果另有去程 2 件免費的共用資訊。這三筆資料適用範圍不同。航班詳情只顯示最低價平台列出的條件，託運標示為「託運資料未提供」。其他平台的條件仍可在「方案與費用」查看。

若日後接入新的票規來源，應以該供應商的報價識別碼核對航段、旅客和票價條件。只對上班號、日期、艙等或金額時，不能用另一張票的資料補足缺漏。平台另收的服務費也須與票規中的退改費分列。
