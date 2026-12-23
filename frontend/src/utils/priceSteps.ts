/** Round price limits for a menu. Each step admits more flights than the one before, but not all. */
export function priceSteps(prices: number[]) {
  const sorted = [...prices].sort((a, b) => a - b);
  const max = sorted.at(-1) ?? 0;
  const steps = new Set<number>();
  for (const share of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    const price = sorted[Math.floor((sorted.length - 1) * share)] ?? 0;
    // Two leading digits, such as 13,000 for 12,142.
    const unit = 10 ** Math.max(0, Math.floor(Math.log10(price || 1)) - 1);
    const step = Math.ceil(price / unit) * unit;
    if (step > 0 && step < max) steps.add(step);
  }
  const admits = (step: number) => sorted.filter((p) => p <= step).length;
  return [...steps].filter((step, i, all) => !i || admits(step) > admits(all[i - 1]));
}
