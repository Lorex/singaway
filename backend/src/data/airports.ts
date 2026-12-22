export interface Airport {
  code: string;
  cityZh: string;
  cityEn: string;
  nameZh: string;
  nameEn: string;
  countryZh: string;
}

export const AIRPORTS: Airport[] = [
  // Taiwan
  { code: 'TPE', cityZh: '台北', cityEn: 'Taipei', nameZh: '台灣桃園國際機場', nameEn: 'Taiwan Taoyuan International Airport', countryZh: '台灣' },
  { code: 'TSA', cityZh: '台北', cityEn: 'Taipei', nameZh: '台北松山機場', nameEn: 'Taipei Songshan Airport', countryZh: '台灣' },
  { code: 'KHH', cityZh: '高雄', cityEn: 'Kaohsiung', nameZh: '高雄國際機場', nameEn: 'Kaohsiung International Airport', countryZh: '台灣' },
  { code: 'RMQ', cityZh: '台中', cityEn: 'Taichung', nameZh: '臺中國際機場', nameEn: 'Taichung International Airport', countryZh: '台灣' },

  // Japan
  { code: 'NRT', cityZh: '東京', cityEn: 'Tokyo', nameZh: '成田國際機場', nameEn: 'Narita International Airport', countryZh: '日本' },
  { code: 'HND', cityZh: '東京', cityEn: 'Tokyo', nameZh: '羽田機場', nameEn: 'Haneda Airport', countryZh: '日本' },
  { code: 'KIX', cityZh: '大阪', cityEn: 'Osaka', nameZh: '關西國際機場', nameEn: 'Kansai International Airport', countryZh: '日本' },
  { code: 'FUK', cityZh: '福岡', cityEn: 'Fukuoka', nameZh: '福岡機場', nameEn: 'Fukuoka Airport', countryZh: '日本' },
  { code: 'CTS', cityZh: '札幌', cityEn: 'Sapporo', nameZh: '新千歲機場', nameEn: 'New Chitose Airport', countryZh: '日本' },
  { code: 'OKA', cityZh: '沖繩', cityEn: 'Okinawa', nameZh: '那霸機場', nameEn: 'Naha Airport', countryZh: '日本' },
  { code: 'NGO', cityZh: '名古屋', cityEn: 'Nagoya', nameZh: '中部國際機場', nameEn: 'Chubu Centrair International Airport', countryZh: '日本' },
  { code: 'SDJ', cityZh: '仙台', cityEn: 'Sendai', nameZh: '仙台機場', nameEn: 'Sendai Airport', countryZh: '日本' },

  // Korea
  { code: 'ICN', cityZh: '首爾', cityEn: 'Seoul', nameZh: '仁川國際機場', nameEn: 'Incheon International Airport', countryZh: '韓國' },
  { code: 'GMP', cityZh: '首爾', cityEn: 'Seoul', nameZh: '金浦國際機場', nameEn: 'Gimpo International Airport', countryZh: '韓國' },
  { code: 'PUS', cityZh: '釜山', cityEn: 'Busan', nameZh: '金海國際機場', nameEn: 'Gimhae International Airport', countryZh: '韓國' },
  { code: 'CJU', cityZh: '濟州', cityEn: 'Jeju', nameZh: '濟州國際機場', nameEn: 'Jeju International Airport', countryZh: '韓國' },

  // HK / Macau / China
  { code: 'HKG', cityZh: '香港', cityEn: 'Hong Kong', nameZh: '香港國際機場', nameEn: 'Hong Kong International Airport', countryZh: '香港' },
  { code: 'MFM', cityZh: '澳門', cityEn: 'Macau', nameZh: '澳門國際機場', nameEn: 'Macau International Airport', countryZh: '澳門' },
  { code: 'PVG', cityZh: '上海', cityEn: 'Shanghai', nameZh: '上海浦東國際機場', nameEn: 'Shanghai Pudong International Airport', countryZh: '中國' },
  { code: 'PEK', cityZh: '北京', cityEn: 'Beijing', nameZh: '北京首都國際機場', nameEn: 'Beijing Capital International Airport', countryZh: '中國' },
  { code: 'CAN', cityZh: '廣州', cityEn: 'Guangzhou', nameZh: '廣州白雲國際機場', nameEn: 'Guangzhou Baiyun International Airport', countryZh: '中國' },

  // Southeast Asia
  { code: 'SIN', cityZh: '新加坡', cityEn: 'Singapore', nameZh: '樟宜機場', nameEn: 'Singapore Changi Airport', countryZh: '新加坡' },
  { code: 'BKK', cityZh: '曼谷', cityEn: 'Bangkok', nameZh: '蘇凡納布國際機場', nameEn: 'Suvarnabhumi Airport', countryZh: '泰國' },
  { code: 'DMK', cityZh: '曼谷', cityEn: 'Bangkok', nameZh: '廊曼國際機場', nameEn: 'Don Mueang International Airport', countryZh: '泰國' },
  { code: 'CNX', cityZh: '清邁', cityEn: 'Chiang Mai', nameZh: '清邁國際機場', nameEn: 'Chiang Mai International Airport', countryZh: '泰國' },
  { code: 'KUL', cityZh: '吉隆坡', cityEn: 'Kuala Lumpur', nameZh: '吉隆坡國際機場', nameEn: 'Kuala Lumpur International Airport', countryZh: '馬來西亞' },
  { code: 'SGN', cityZh: '胡志明市', cityEn: 'Ho Chi Minh City', nameZh: '新山一國際機場', nameEn: 'Tan Son Nhat International Airport', countryZh: '越南' },
  { code: 'HAN', cityZh: '河內', cityEn: 'Hanoi', nameZh: '內排國際機場', nameEn: 'Noi Bai International Airport', countryZh: '越南' },
  { code: 'DAD', cityZh: '峴港', cityEn: 'Da Nang', nameZh: '峴港國際機場', nameEn: 'Da Nang International Airport', countryZh: '越南' },
  { code: 'MNL', cityZh: '馬尼拉', cityEn: 'Manila', nameZh: '尼諾伊·艾奎諾國際機場', nameEn: 'Ninoy Aquino International Airport', countryZh: '菲律賓' },
  { code: 'DPS', cityZh: '峇里島', cityEn: 'Bali', nameZh: '伍拉·賴國際機場', nameEn: 'Ngurah Rai International Airport', countryZh: '印尼' },
  { code: 'CGK', cityZh: '雅加達', cityEn: 'Jakarta', nameZh: '蘇加諾-哈達國際機場', nameEn: 'Soekarno-Hatta International Airport', countryZh: '印尼' },

  // North America
  { code: 'LAX', cityZh: '洛杉磯', cityEn: 'Los Angeles', nameZh: '洛杉磯國際機場', nameEn: 'Los Angeles International Airport', countryZh: '美國' },
  { code: 'SFO', cityZh: '舊金山', cityEn: 'San Francisco', nameZh: '舊金山國際機場', nameEn: 'San Francisco International Airport', countryZh: '美國' },
  { code: 'SEA', cityZh: '西雅圖', cityEn: 'Seattle', nameZh: '西雅圖-塔科馬國際機場', nameEn: 'Seattle-Tacoma International Airport', countryZh: '美國' },
  { code: 'JFK', cityZh: '紐約', cityEn: 'New York', nameZh: '甘迺迪國際機場', nameEn: 'John F. Kennedy International Airport', countryZh: '美國' },
  { code: 'ORD', cityZh: '芝加哥', cityEn: 'Chicago', nameZh: '歐海爾國際機場', nameEn: "O'Hare International Airport", countryZh: '美國' },
  { code: 'YVR', cityZh: '溫哥華', cityEn: 'Vancouver', nameZh: '溫哥華國際機場', nameEn: 'Vancouver International Airport', countryZh: '加拿大' },
  { code: 'YYZ', cityZh: '多倫多', cityEn: 'Toronto', nameZh: '皮爾遜國際機場', nameEn: 'Toronto Pearson International Airport', countryZh: '加拿大' },

  // Europe
  { code: 'LHR', cityZh: '倫敦', cityEn: 'London', nameZh: '希斯洛機場', nameEn: 'Heathrow Airport', countryZh: '英國' },
  { code: 'CDG', cityZh: '巴黎', cityEn: 'Paris', nameZh: '戴高樂國際機場', nameEn: 'Charles de Gaulle Airport', countryZh: '法國' },
  { code: 'FRA', cityZh: '法蘭克福', cityEn: 'Frankfurt', nameZh: '法蘭克福機場', nameEn: 'Frankfurt Airport', countryZh: '德國' },
  { code: 'AMS', cityZh: '阿姆斯特丹', cityEn: 'Amsterdam', nameZh: '史基浦機場', nameEn: 'Amsterdam Airport Schiphol', countryZh: '荷蘭' },
  { code: 'FCO', cityZh: '羅馬', cityEn: 'Rome', nameZh: '費米齊諾機場', nameEn: 'Leonardo da Vinci-Fiumicino Airport', countryZh: '義大利' },
  { code: 'ZRH', cityZh: '蘇黎世', cityEn: 'Zurich', nameZh: '蘇黎世機場', nameEn: 'Zurich Airport', countryZh: '瑞士' },
  { code: 'VIE', cityZh: '維也納', cityEn: 'Vienna', nameZh: '維也納國際機場', nameEn: 'Vienna International Airport', countryZh: '奧地利' },
  { code: 'BCN', cityZh: '巴塞隆納', cityEn: 'Barcelona', nameZh: '埃爾普拉特機場', nameEn: 'Barcelona-El Prat Airport', countryZh: '西班牙' },

  // Oceania & Middle East
  { code: 'SYD', cityZh: '雪梨', cityEn: 'Sydney', nameZh: '金斯福德·史密斯機場', nameEn: 'Sydney Airport', countryZh: '澳洲' },
  { code: 'MEL', cityZh: '墨爾本', cityEn: 'Melbourne', nameZh: '墨爾本機場', nameEn: 'Melbourne Airport', countryZh: '澳洲' },
  { code: 'BNE', cityZh: '布里斯本', cityEn: 'Brisbane', nameZh: '布里斯本機場', nameEn: 'Brisbane Airport', countryZh: '澳洲' },
  { code: 'AKL', cityZh: '奧克蘭', cityEn: 'Auckland', nameZh: '奧克蘭機場', nameEn: 'Auckland Airport', countryZh: '紐西蘭' },
  { code: 'DXB', cityZh: '杜拜', cityEn: 'Dubai', nameZh: '杜拜國際機場', nameEn: 'Dubai International Airport', countryZh: '阿聯酋' },
  { code: 'IST', cityZh: '伊斯坦堡', cityEn: 'Istanbul', nameZh: '伊斯坦堡機場', nameEn: 'Istanbul Airport', countryZh: '土耳其' },
];

export function searchAirports(query: string, limit = 10): Airport[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return AIRPORTS.slice(0, limit);
  }

  const codePrefixMatches: Airport[] = [];
  const otherMatches: Airport[] = [];

  for (const airport of AIRPORTS) {
    const code = airport.code.toLowerCase();
    if (code.startsWith(q)) {
      codePrefixMatches.push(airport);
      continue;
    }

    const haystack = [
      airport.cityZh,
      airport.cityEn,
      airport.nameZh,
      airport.nameEn,
      airport.countryZh,
    ]
      .join(' ')
      .toLowerCase();

    if (haystack.includes(q)) {
      otherMatches.push(airport);
    }
  }

  return [...codePrefixMatches, ...otherMatches].slice(0, limit);
}

export function findAirport(code: string): Airport | undefined {
  const upper = code.trim().toUpperCase();
  return AIRPORTS.find((a) => a.code === upper);
}
