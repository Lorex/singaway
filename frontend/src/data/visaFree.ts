import countryAirports from './countryAirports.json';
import { regions } from './regions';

/** For holders of a Republic of China (Taiwan) passport. Visas on arrival and e-visas are left out. */
export const visaSource = {
  url: 'https://www.boca.gov.tw/fp-37-220-9f130-1.html',
  updated: '2026/12/17',
};

/** Country, length of stay, and * where a travel authorisation must be applied for online first. */
const lists: Record<string, [id: string, countries: string]> = {
  亞洲: [
    'asia',
    'JP 90 天,KR 90 天,TH 30 天,SG 30 天,MY 30 天,PH 14 天,MO 30 天,BN 14 天,IL 90 天*,OM 14 天',
  ],
  大洋洲: [
    'oceania',
    'NZ 90 天*,GU 45/90 天,MP 45/90 天,PW 90 天,FJ 120 天,PF 90 天,NC 90 天,WS 60 天,FM 30 天,MH 90 天,CK 31 天,' +
      'NU 30 天,TV 90 天,WF 90 天,AS 30 天*',
  ],
  美洲: [
    'america',
    'US 90 天*,CA 180 天*,CL 90 天,PE 90 天,PA 90 天,CR 30 天,GT 30 至 90 天,DO 30 天,PY 90 天,HN 90 天,BZ 90 天,' +
      'PR 90 天*,VI 90 天*,AW 30 天,CW 30 天,BM 90 天,KY 30 天,TC 30 天,LC 42 天,AG 30 天,KN 90 天,VC 30 天,DM 3 個月,' +
      'HT 90 天,SX 90 天,GP 90 天,MQ 90 天,GF 90 天,BQ 90 天,VG 1 個月,AI 1 個月,MS 6 個月,BL 90 天,MF 90 天,' +
      'PM 90 天,FK 12 個月',
  ],
  歐洲: [
    'europe',
    // The Schengen countries, without a length because their days count together.
    'FR,DE,IT,ES,NL,CH,AT,GR,PT,CZ,BE,PL,HU,HR,DK,SE,NO,FI,IS,LU,MT,SI,SK,EE,LV,LT,BG,RO,FO,GL,' +
      'GB 6 個月*,IE 90 天,CY 90 天,AL 90 天,BA 90 天,ME 90 天,MK 90 天,XK 90 天,GI 90 天',
  ],
  非洲: ['africa', 'RE 90 天,YT 90 天,SZ 90 天,ZM 90 天'],
};

const airports: Record<string, string[]> = countryAirports;
const known = [...regions.flatMap((r) => r.main), ...regions.flatMap((r) => r.others)];
const rank = (code: string) => (known.includes(code) ? known.indexOf(code) : known.length);

export const visaFree = Object.entries(lists).map(([name, [id, text]]) => {
  const countries = text.split(',').flatMap((entry) => {
    const [, country, stay, applies] = /^(\w\w) ?(.*?)(\*?)$/.exec(entry)!;
    if (!airports[country]) return [];
    const [zh, , codes] = airports[country];
    const list = codes.split(' ');
    // A country with one airport is chosen as that airport.
    return { name: zh, place: list.length > 1 ? '@' + country : list[0], codes: list, stay, applies: !!applies };
  });
  return {
    name,
    id: '@visa-free-' + id,
    countries,
    // Well-known airports of every country first, because long lists are searched in parts.
    codes: countries.flatMap((c) => c.codes).sort((a, b) => rank(a) - rank(b)),
  };
});
