import { getAirportNameZh, getCityNameZh } from '../utils/format';

/** Places offered before typing, in the order shown: main airports first, then the others. */
const lists: Record<string, [main: string, others: string]> = {
  台灣: ['TPE TSA KHH RMQ', 'TNN CYI HUN TTT KNH MZG LZN MFK'],
  日韓: [
    'NRT HND KIX NGO FUK CTS OKA ICN GMP PUS CJU',
    'ITM UKB SDJ HIJ OKJ TAK MYJ KOJ KMJ KMI NGS OIT HSG KKJ KIJ TOY KMQ FSZ IBR AOJ AXT HNA HKD AKJ ISG MMY SHI ' +
      'TAE CJJ MWX',
  ],
  東南亞: [
    'BKK DMK SIN KUL SGN HAN DAD MNL CEB CGK DPS HKT',
    'CNX CEI KBV USM HDY CXR PQC HPH DLI PEN LGK JHB BKI KCH CRK MPH KLO PPS DVO SUB YIA MDC KTI SAI VTE LPQ RGN ' +
      'MDL BWN DIL',
  ],
  港澳大陸: [
    'HKG MFM PVG SHA PEK PKX CAN SZX XMN HGH CTU TFU CKG',
    'FOC NKG WUH CSX XIY TAO DLC TNA TSN SHE NGB WNZ WUX KMG LJG KWL KWE NNG HAK SYX ZHA CGO HFE KHN DYG TYN HRB ' +
      'LXA URC',
  ],
  美洲: [
    'LAX SFO SEA JFK EWR ORD DFW IAH ATL BOS IAD YVR YYZ MEX GRU',
    'LAS SAN PDX PHX DEN SLC DTW MSP MIA MCO LGA PHL ONT SJC HNL OGG KOA LIH ANC YYC YUL YOW CUN HAV PTY LIM BOG UIO ' +
      'SCL EZE GIG',
  ],
  歐洲: [
    'LHR CDG FRA AMS MUC ZRH VIE FCO MXP MAD BCN IST',
    'LGW MAN EDI DUB ORY NCE LYS BRU LUX BER DUS HAM GVA SZG PRG BUD WAW KRK VCE FLR NAP BLQ SVQ AGP LIS OPO ATH JTR ' +
      'HEL ARN OSL TOS CPH KEF ZAG DBV LJU RIX TLL VNO BEG OTP SOF MLA SVO',
  ],
  紐澳: ['SYD MEL BNE PER AKL CHC', 'OOL CNS ADL CBR HBA DRW AYQ HTI WLG ZQN DUD ROT NPE'],
  其他: [
    'DXB AUH DOH DEL BOM CAI JNB GUM ROR',
    'TLV AMM RUH JED MCT BAH KWI AYT ASR BLR MAA CCU CMB MLE KTM PBH DAC UBN TAS ALA TBS CMN RAK TUN NBO JRO ZNZ ADD ' +
      'MRU SEZ CPT SPN NAN PPT NOU',
  ],
};
export const regions = Object.entries(lists).map(([name, [main, others]]) => ({
  name,
  main: main.split(' '),
  others: others.split(' '),
  codes: [main, others].join(' ').split(' '),
}));

/** The city, and the airport where the region lists more than one for that city. */
export function placeParts(code: string, codes: string[]) {
  // Taoyuan serves Taipei, but people in Taiwan know it by its own name.
  if (code === 'TPE') return { city: '桃園', airport: '' };
  const city = getCityNameZh(code);
  const shared = codes.filter((c) => getCityNameZh(c) === city).length > 1;
  return {
    city,
    airport: shared ? getAirportNameZh(code).replace(city, '').replace('機場', '') : '',
  };
}
