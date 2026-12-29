import { getMysteryRevealDateTime } from '@vacationist/utils';
import type { Activity } from '@vacationist/types';

// Ask the server at the floating reveal minute. Never unmask a cached
// placeholder locally. A device ahead of its synced zone retries slowly.
export function revealInterval(items: Activity[] = [], now = Date.now()): number | false {
  let delay = Infinity;
  for (const a of items) {
    if (!a.is_masked) continue;
    const target = getMysteryRevealDateTime(a);
    if (!target) continue;
    const ms = Date.parse(target.date + 'T' + target.time) - now;
    if (Number.isFinite(ms)) delay = Math.min(delay, ms <= 0 ? 60_000 : ms + 500);
  }
  return delay === Infinity ? false : Math.min(delay, 86_400_000);
}
