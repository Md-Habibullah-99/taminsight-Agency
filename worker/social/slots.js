/** The next occurrences of weekly slots after `now`, earliest first. */
export function upcomingSlots(slots, now, weeks = 8) {
  const start = new Date(now);
  const midnight = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const out = new Set();
  for (let day = 0; day < weeks * 7; day++) {
    const date = midnight + day * 86400_000;
    for (const x of slots.filter((v) => v.day_of_week === new Date(date).getUTCDay())) {
      const [h, m] = x.time_utc.split(':').map(Number);
      const at = date + (h * 60 + m) * 60_000;
      if (at > now) out.add(at);
    }
  }
  return [...out].sort((x, y) => x - y);
}
