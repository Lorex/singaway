export interface Quota {
  id: string;
  label: string;
  remaining?: number;
  total?: number;
  renews?: string;
}

/** How full the bar is. The last tenth of a plan counts as low. */
export function quotaLevel({ remaining, total }: Quota) {
  if (remaining === undefined || !total) return { percent: 0, low: false };
  const percent = Math.min(100, Math.max(0, (remaining / total) * 100));
  return { percent, low: percent <= 10 };
}
