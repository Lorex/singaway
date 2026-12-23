# 艙等與票規

同一班飛機的經濟艙可以有多種票價產品。即使票價和行李件數相同，退改條件也可能不同。要核對行李或退改費，請查看同一張報價的條款。

## 長榮航空範例

表格左側是搭乘艙等，上方是票價產品，格內是訂位艙等代碼（RBD）。依[長榮航空票價產品介紹](https://www.evaair.com/zh-tw/plan-and-book/fare-family/introducing-fare-family/)整理，查核日期為 2026-12-23。

| 搭乘艙等 | 輕省 | 基本 | 經典 | 尊寵 |
| --- | --- | --- | --- | --- |
| 經濟艙 | A | V、W、S | Q、H、M | B、Y |
| 豪華經濟艙 | 無 | P | T、L | K |
| 皇璽桂冠艙、桂冠艙、商務艙 | 無 | D | J | C |

以台北往返東京為例，長榮短程經濟艙的輕省和基本都含 1 件 23 公斤託運行李，輕省不可退票，基本可付費退票。單靠件數或重量無法確定訂位代碼。查表補充行李時會核對航線、艙等與票價產品。退改權益仍以該張報價的條款為準。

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

以 BR 184 和 BR 195 的一組來回報價為例，最低價平台只列出 1 件隨身行李，另一平台列出第 1 件託運免費，搜尋結果另有去程 2 件免費的共用資訊。這三筆資料適用範圍不同。航班詳情只顯示最低價平台列出的條件，若票種不明，依長榮各票種的額度顯示「1–2 × 23 kg」供參考。另一平台若明列首件免費，且對照表能確認每件上限，就可顯示「1 × 23 kg」並標註「參考」。其他平台的條件仍可在「方案與費用」查看。

若日後接入新的票規來源，應以該供應商的報價識別碼核對航段、旅客和票價條件。只對上班號、日期、艙等或金額時，不能用另一張票的資料補足缺漏。平台另收的服務費也須與票規中的退改費分列。

## 票種不明時如何判讀

以台北往返沖繩為例，[日本越洋航空 NU 302](https://www.jal.co.jp/tw/zhtw/offers/okinawa-jta/index.html) 在桃園與那霸間的經濟艙託運規定為 2 件、每件 23 公斤。依 [JTA 國際運送條款第 11 條](https://jta-okinawa.com/cms/wp-content/themes/jta_theme-2020/assets/pdf/kokusai_unsoyakkan_jp_20260130.pdf#page=17)，手提行李與個人物品各 1 件，合計 10 公斤。[華航 CI 123](https://www.china-airlines.com/tw/zh/itinerary-booking/ticket-information/fare-family/economy-class) 的亞洲短程經濟艙特惠、基本為 1 件，標準、靈活為 2 件，各限 23 公斤。若平台僅提供手提件數，畫面會在華航回程顯示「1–2 × 23 kg」與「參考」，並列出各票種的件數。跨航司開票仍須核對實際機票。

[日本航空國內線](https://www.jal.co.jp/jp/en/dom/baggage/checked/) 的託運按總重計算，國際機票內的國內航段則依國際票規。若報價只有件數而無法確認適用票規，保留件數，不換算為公斤數。[日航手提限制](https://www.jal.co.jp/jp/en/dom/boarding_attention/)還須依機型座位數確認尺寸。

## 行李對照表的涵蓋範圍

[航空公司行李清單](baggage-catalog.md)收錄全球 614 個航空公司代碼，資料在 2026 年 12 月 23 日取自各航空公司官網，每條規則都附來源，多數另附原文短句。內容包含各艙等與票種的託運和手提額度，以及嬰兒、運動器材、樂器、行動電源、超重和超大行李等特殊規則。官網查不到時以第三方資料補充並註明，仍查不到就留空。訂票平台明列的限重、費用和不含行李條款優先。例外航線、共掛和轉機行程可能需要直接向承運航司確認。

[經濟艙比較資料](../backend/data/baggage-reference.json)分開保留兩組來源，方便追查差異。

- [Travel Lote](https://travellote.com/baggage/) 收錄 78 個代碼，保留手提尺寸、重量、個人物品、託運重量和首件費用等欄位。一般費用沒有對應到特定報價，不能直接算進票價。
- [BagFacts 託運表](https://bagfacts.com/checked-bag-size/) 收錄 97 個代碼，另參考[手提限制](https://bagfacts.com/)、[座位下方物品](https://bagfacts.com/personal-item-size/)和[行李費用](https://bagfacts.com/checked-bag-fees/)。兩份對照資料合計 103 個不重複代碼，其中 OG 僅留在比較資料。重量有多個選項、按總重計算或依航線而異時，不直接換算成每件限重。只有符合國內航線適用範圍的費用才作為費用參考。
- [TFT 常旅客](https://www.the-frequent-traveler.com.tw/wp-content/uploads/2026/11/tft-baggage-reference-zh-tw-20261109-214810.pdf)、[Money101](https://www.money101.com.tw/blog/航空公司行李規定) 和 [The Savvy Packer](https://thesavvypacker.com/checked-baggage-size-by-airline/) 供查找票種與航司規定時交叉核對。未能核實的資料不作為免費額度依據。
