// Bare number of times the app had to show the "translator busy" state.
// Stored in the same local kv store as everything else: no text, no identifiers,
// nothing leaves the device.
import { kvGet, kvSet } from '../js/store.js';

const KEY = 'busy:translator';

export async function countBusy() {
  try {
    const n = Number(await kvGet(KEY)) || 0;
    const next = n + 1;
    await kvSet(KEY, next);
    return next;
  } catch (e) {
    return 0;
  }
}

export async function busyCount() {
  try {
    return Number(await kvGet(KEY)) || 0;
  } catch (e) {
    return 0;
  }
}
