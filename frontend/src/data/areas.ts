import countryAirports from './countryAirports.json';
import { regions } from './regions';
import { visaFree } from './visaFree';

export interface Area {
  /** Starts with @, so that it never looks like an airport code. */
  id: string;
  name: string;
  kind: '國家' | '地區' | '城市';
  /** Other names to search by. */
  names: string[];
  /** Best known first, because long lists are searched in parts. */
  codes: string[];
}

const nicknames: Record<string, string> = {
  AE: '阿聯酋 UAE',
  AU: '澳大利亞',
  CN: '大陸 中國大陸',
  CZ: '捷克共和國',
  GB: '大不列顛 UK Britain England',
  IT: '意大利',
  KR: '南韓 大韓民國 Korea',
  LA: '老撾',
  NZ: '新西蘭',
  TR: 'Turkey',
  US: '美利堅 USA America',
};
const countries: Area[] = Object.entries(countryAirports)
  // A country with one airport is found as that airport.
  .filter(([, [, , codes]]) => codes.includes(' '))
  .map(([id, [zh, en, codes]]) => ({
  id: '@' + id,
  name: zh,
  kind: '國家',
  names: [en, ...(nicknames[id]?.split(' ') ?? [])],
  codes: codes.split(' '),
}));

/** id | name | other names, separated by commas | airports */
const parse = (kind: Area['kind'], lines: string) =>
  lines
    .trim()
    .split('\n')
    .map((line): Area => {
      const [id, name, names, codes] = line.split('|').map((part) => part.trim());
      return { id: '@' + id, name, kind, names: names.split(',').filter(Boolean), codes: codes.split(' ') };
    });

const parts = parse(
  '地區',
  `
north-taiwan|北台灣|台灣北部,北部|TPE TSA
south-taiwan|南台灣|台灣南部,南部|KHH TNN CYI
east-taiwan|東台灣|台灣東部,東部,花東|HUN TTT
taiwan-islands|台灣離島|離島,外島,金馬澎|KNH MZG LZN MFK
hokkaido|北海道|日本北海道,Hokkaido|CTS HKD AKJ KUH OBO MMB WKJ
tohoku|日本東北|東北地方,Tohoku|SDJ AOJ AXT HNA FKS GAJ MSJ
kanto|關東|日本關東,關東地方,Kanto|NRT HND IBR
chubu|日本中部|中部北陸,北陸,東海,Chubu,Hokuriku|NGO FSZ KMQ TOY KIJ MMJ NTQ
kansai|關西|日本關西,近畿,關西地方,京阪神,Kansai|KIX ITM UKB SHM TJH
chugoku|日本中國地方|山陽山陰,山陰,山陽,中國地方,Chugoku|HIJ OKJ YGJ TTJ IZO UBJ IWK
shikoku|四國|日本四國,Shikoku|TAK MYJ TKS KCZ
kyushu|九州|日本九州,Kyushu|FUK KMJ KOJ KMI NGS OIT HSG KKJ
okinawa|沖繩離島|沖繩群島,琉球,沖繩縣,八重山,Okinawa|OKA ISG MMY SHI UEO OGN
east-china|華東|中國華東,江浙滬,East China|PVG SHA HGH NKG NGB WNZ WUX
south-china|華南|中國華南,South China|CAN SZX XMN FOC HAK SYX ZHA
north-china|華北|中國華北,North China|PEK PKX TSN TNA TAO TYN DLC
west-china|西南中國|中國西南,川渝,Southwest China|CTU TFU CKG KMG KWE LJG LXA
greater-bay|港澳與廣深|大灣區,粵港澳,港澳,香港澳門,Greater Bay Area|HKG MFM CAN SZX ZUH
south-thailand|泰國南部|泰南,泰國海島,Southern Thailand|HKT KBV USM HDY
north-vietnam|越南北部|北越,Northern Vietnam|HAN HPH
central-vietnam|越南中部|中越,Central Vietnam|DAD CXR HUI
south-vietnam|越南南部|南越,Southern Vietnam|SGN PQC DLI
visayas|菲律賓中部|米沙鄢,維薩亞斯,菲律賓海島,Visayas|CEB MPH KLO PPS ILO TAG BCD
borneo|婆羅洲|東馬,Borneo|BKI KCH BWN LBU MYY SDK TWU
west-coast|美國西岸|美西,西岸,美國西部,West Coast|LAX SFO SEA SAN LAS PDX SJC
east-coast|美國東岸|美東,東岸,美國東部,East Coast|JFK EWR BOS IAD PHL MIA ATL
central-us|美國中部|美中,美國中西部|ORD DFW IAH DEN MSP DTW MDW
california|加州|加利福尼亞,California|LAX SFO SAN SJC ONT OAK SNA
hawaii|夏威夷|夏威夷群島,Hawaii|HNL OGG KOA LIH ITO
queensland|昆士蘭|澳洲東北部,Queensland|BNE OOL CNS TSV MCY HTI
canary-islands|加納利群島|Canary Islands|LPA TFS TFN ACE FUE SPC
greek-islands|希臘離島|希臘海島,愛琴海,Greek Islands|JTR JMK HER RHO CHQ CFU KGS
northeast-asia|東北亞|Northeast Asia|NRT HND KIX ICN GMP FUK CTS OKA NGO PUS CJU
indochina|中南半島|中印半島,Indochina|BKK DMK SGN HAN DAD KTI SAI VTE LPQ RGN MDL CNX HKT PQC
south-asia|南亞|South Asia|DEL BOM CMB MLE KTM DAC BLR MAA CCU LHE ISB KHI HYD COK
middle-east|中東|西亞,Middle East|DXB AUH DOH TLV AMM RUH JED MCT BAH KWI
central-asia|中亞|Central Asia|TAS ALA NQZ BSZ DYU SKD GYD TBS
west-europe|西歐|Western Europe|LHR CDG AMS BRU LGW ORY MAN EDI DUB LUX NCE LYS
central-europe|中歐|Central Europe|FRA MUC ZRH VIE PRG BUD WAW BER GVA DUS HAM SZG KRK BSL
south-europe|南歐|Southern Europe|FCO MXP MAD BCN LIS ATH VCE NAP OPO FLR BLQ AGP SVQ JTR
north-europe|北歐|Nordics,Scandinavia,Northern Europe|CPH ARN OSL HEL KEF BGO TOS GOT RVN
east-europe|東歐|Eastern Europe|WAW PRG BUD KRK OTP SOF BEG RIX TLL VNO
balkans|巴爾幹半島|巴爾幹,前南斯拉夫,Balkans|ZAG DBV SPU LJU BEG SJJ TIA SKP TGD SOF
baltics|波羅的海三國|波海三國,Baltics|RIX TLL VNO
benelux|荷比盧|Benelux|AMS BRU LUX CRL EIN RTM
north-america|北美|北美洲,North America|LAX SFO SEA JFK YVR YYZ EWR ORD DFW IAH ATL BOS IAD YUL LAS SAN DEN MIA PHX MSP YYC
latin-america|中南美|拉丁美洲,南美,中美,南美洲,Latin America,South America|MEX GRU EZE SCL LIM BOG CUN GIG PTY UIO HAV SJO MVD
north-africa|北非|North Africa|CAI CMN RAK TUN ALG HRG
africa|非洲|Africa|JNB CPT NBO ADD CAI CMN RAK TUN JRO ZNZ MRU SEZ LOS ACC DAR
micronesia|南太平洋島嶼|太平洋海島,大洋洲海島,密克羅尼西亞,Pacific Islands|GUM ROR SPN NAN PPT NOU APW TBU VLI
`,
);

const cities = parse(
  '城市',
  `
TYO|東京|Tokyo|NRT HND
OSA|大阪|Osaka,京都,神戶|KIX ITM UKB
NAGOYA|名古屋|Nagoya|NGO NKM
MIYAKO|宮古島|Miyako,Miyakojima|MMY SHI
SEL|首爾|Seoul,漢城|ICN GMP
TPE|台北|Taipei,大台北|TPE TSA
SHA|上海|Shanghai|PVG SHA
BJS|北京|Beijing|PEK PKX
CTU|成都|Chengdu|CTU TFU
BKK|曼谷|Bangkok|BKK DMK
KUL|吉隆坡|Kuala Lumpur|KUL SZB
JKT|雅加達|Jakarta|CGK HLP
JOG|日惹|Yogyakarta|YIA JOG
IST|伊斯坦堡|Istanbul|IST SAW
DXB|杜拜|Dubai,迪拜|DXB DWC
THR|德黑蘭|Tehran|IKA THR
MOW|莫斯科|Moscow|SVO DME VKO ZIA
LON|倫敦|London|LHR LGW STN LTN LCY SEN
PAR|巴黎|Paris|CDG ORY BVA
MIL|米蘭|Milan|MXP LIN BGY
ROM|羅馬|Rome|FCO CIA
BRU|布魯塞爾|Brussels|BRU CRL
STO|斯德哥爾摩|Stockholm|ARN BMA NYO
NYC|紐約|New York,NYC|JFK EWR LGA
WAS|華盛頓|Washington|IAD DCA BWI
CHI|芝加哥|Chicago|ORD MDW
LAX|洛杉磯|Los Angeles|LAX ONT SNA BUR LGB
SFO|舊金山灣區|舊金山,San Francisco,Bay Area,矽谷|SFO SJC OAK
DFW|達拉斯|Dallas|DFW DAL
HOU|休士頓|Houston|IAH HOU
MIA|邁阿密|Miami|MIA FLL
YTO|多倫多|Toronto|YYZ YTZ
SAO|聖保羅|Sao Paulo|GRU CGH VCP
RIO|里約熱內盧|Rio de Janeiro|GIG SDU
BUE|布宜諾斯艾利斯|Buenos Aires|EZE AEP
`,
).map((area) => ({ ...area, id: '@city-' + area.id.slice(1) }));

const tab = (name: string) => regions.find((r) => r.name === name)!;
const wide: Area[] = [
  ['@japan-korea', '日韓', '日本韓國,Japan and Korea'],
  ['@southeast-asia', '東南亞', '東協,Southeast Asia,ASEAN'],
  ['@china-hk-mo', '港澳大陸', '兩岸三地,Greater China'],
  ['@americas', '美洲', 'Americas'],
  ['@europe', '歐洲', 'Europe,歐陸'],
  ['@oceania', '紐澳', '澳紐,大洋洲,Oceania'],
].map(([id, name, names]) => ({
  id,
  name,
  kind: '地區',
  names: names.split(','),
  codes: tab(name).codes,
}));

const withoutVisa = visaFree.map(
  ({ id, name, codes }): Area => ({
    id,
    name: name + '免簽國',
    kind: '地區',
    names: ['免簽', '免簽國', '免簽證', name + '免簽', name + '免簽證'],
    codes,
  }),
);

export const areas: Area[] = [...cities, ...countries, ...wide, ...parts, ...withoutVisa];

/** Offered above the airports of each region before typing. */
export const shortcuts: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    台灣: 'TW city-TPE north-taiwan south-taiwan east-taiwan taiwan-islands',
    日韓: 'japan-korea JP KR hokkaido tohoku kanto chubu kansai chugoku shikoku kyushu okinawa',
    東南亞: 'southeast-asia TH VN PH MY ID KH indochina',
    港澳大陸: 'china-hk-mo greater-bay east-china south-china north-china west-china',
    美洲: 'north-america US CA west-coast east-coast hawaii latin-america',
    歐洲: 'europe west-europe central-europe south-europe north-europe east-europe GB FR DE IT ES',
    紐澳: 'oceania AU NZ',
    其他: 'middle-east south-asia central-asia africa micronesia TR IN',
  }).map(([name, ids]) => [name, ids.split(' ').map((id) => '@' + id)]),
);
