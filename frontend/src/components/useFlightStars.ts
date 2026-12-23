import { useState } from 'react';
import { saveFlightStar } from '../api/client';
import type { FlightOffer } from '../types/flight';

export function useFlightStars() {
  // Override older results on this board without changing the selected offer objects.
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function isStarred(offer: FlightOffer) {
    return changes[offer.provider + ':' + offer.starKey] ?? !!offer.starred;
  }

  async function toggle(offer: FlightOffer) {
    if (!offer.starKey || saving) return;
    const next = !isStarred(offer);
    const key = offer.provider + ':' + offer.starKey;
    setError('');
    setSaving(true);
    try {
      await saveFlightStar(offer.provider, offer.starKey, next);
      setChanges((prev) => ({ ...prev, [key]: next }));
    } catch {
      setError('星號儲存失敗，請再試一次');
    } finally {
      setSaving(false);
    }
  }

  return { isStarred, toggle, saving, error };
}
