export const isOnline = () => navigator.onLine !== false;
export class OfflineError extends Error { constructor(msg) { super(msg || 'No internet connection. You can still view your saved words.'); this.name = 'OfflineError'; } }
export class NotFoundError extends Error { constructor(msg) { super(msg || 'No results found.'); this.name = 'NotFoundError'; } }
export function requireOnline(what) {
  if (!isOnline()) throw new OfflineError(what ? `${what} needs an internet connection. Your saved words and photos are still available.` : undefined);
}
export function onNetworkChange(cb) {
  window.addEventListener('online', () => cb(true));
  window.addEventListener('offline', () => cb(false));
}
