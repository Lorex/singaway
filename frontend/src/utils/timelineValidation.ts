import type { FlightOffer, Layover } from '../types/flight';

export type GapSeverity = 'ok' | 'warning' | 'error';

export type GapKind =
  | 'ok'
  | 'conflict'
  | 'very_tight_connection'
  | 'tight_connection'
  | 'airport_change_tight'
  | 'unknown';

export interface LegGapAssessment {
  severity: GapSeverity;
  kind: GapKind;
  gapMinutes: number | null;
  sameAirport: boolean;
  fromAirport: string;
  toAirport: string;
  message: string;
}

export interface InternalLayoverAssessment {
  severity: 'ok' | 'warning';
  message: string | null;
}

export function parseLocalDateTimeMs(datetime: string): number | null {
  if (!datetime) return null;
  const trimmed = datetime.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (match) {
    const [, yyyy, mm, dd, hh, min] = match;
    return Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min));
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatShortDateTime(datetime: string): string {
  if (!datetime) return '--/-- --:--';
  const match = datetime.trim().match(/^\d{4}-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (match) {
    return `${match[1]}/${match[2]} ${match[3]}`;
  }
  return datetime;
}

export function formatGapDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const days = Math.floor(safe / 1440);
  const hours = Math.floor((safe % 1440) / 60);
  const mins = safe % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} 天`);
  if (hours > 0) parts.push(`${hours} 時`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins} 分`);
  return parts.join(' ');
}

export function evaluateLegGap(
  prevOffer: FlightOffer,
  nextOffer: FlightOffer,
  prevFallbackDest: string,
  nextFallbackOrigin: string,
): LegGapAssessment {
  const prevLastSeg = prevOffer.segments[prevOffer.segments.length - 1];
  const nextFirstSeg = nextOffer.segments[0];
  const fromAirport = prevLastSeg?.destinationCode || prevFallbackDest;
  const toAirport = nextFirstSeg?.originCode || nextFallbackOrigin;
  const sameAirport = fromAirport.toUpperCase() === toAirport.toUpperCase();

  const prevArrMs = parseLocalDateTimeMs(prevLastSeg?.arrivalTime ?? '');
  const nextDepMs = parseLocalDateTimeMs(nextFirstSeg?.departureTime ?? '');

  if (prevArrMs === null || nextDepMs === null) {
    return {
      severity: 'ok',
      kind: 'unknown',
      gapMinutes: null,
      sameAirport,
      fromAirport,
      toAirport,
      message: sameAirport ? '無法計算間隔時間' : `地面銜接 ${fromAirport} → ${toAirport}`,
    };
  }

  const gapMinutes = Math.round((nextDepMs - prevArrMs) / 60000);

  if (gapMinutes <= 0) {
    return {
      severity: 'error',
      kind: 'conflict',
      gapMinutes,
      sameAirport,
      fromAirport,
      toAirport,
      message:
        gapMinutes === 0
          ? '時間衝突：前段抵達時間與下段出發時間重疊'
          : `時間衝突：前段抵達晚於下段出發（重疊 ${formatGapDuration(Math.abs(gapMinutes))}）`,
    };
  }

  if (!sameAirport && gapMinutes < 240) {
    return {
      severity: 'warning',
      kind: 'airport_change_tight',
      gapMinutes,
      sameAirport,
      fromAirport,
      toAirport,
      message: `跨機場轉機時間不足：需由 ${fromAirport} 移動至 ${toAirport}，間隔僅 ${formatGapDuration(gapMinutes)}（建議 ≥ 4 小時）`,
    };
  }

  if (sameAirport && gapMinutes < 60) {
    return {
      severity: 'error',
      kind: 'very_tight_connection',
      gapMinutes,
      sameAirport,
      fromAirport,
      toAirport,
      message: `轉機時間極度不足：同機場間隔僅 ${formatGapDuration(gapMinutes)}，極可能趕不上下段航班`,
    };
  }

  if (sameAirport && gapMinutes < 120) {
    return {
      severity: 'warning',
      kind: 'tight_connection',
      gapMinutes,
      sameAirport,
      fromAirport,
      toAirport,
      message: `轉機時間偏緊：間隔 ${formatGapDuration(gapMinutes)}（建議預留至少 2 小時）`,
    };
  }

  return {
    severity: 'ok',
    kind: 'ok',
    gapMinutes,
    sameAirport,
    fromAirport,
    toAirport,
    message: `${sameAirport ? '轉機／停留' : `地面銜接 ${fromAirport}→${toAirport}`} · ${formatGapDuration(gapMinutes)}`,
  };
}

export function evaluateInternalLayover(layover: Layover): InternalLayoverAssessment {
  if (layover.durationMinutes < 60) {
    return {
      severity: 'warning',
      message: `段內轉機偏緊（僅 ${layover.durationMinutes} 分鐘，請確認行李直掛與轉機時間）`,
    };
  }
  return {
    severity: 'ok',
    message: null,
  };
}
