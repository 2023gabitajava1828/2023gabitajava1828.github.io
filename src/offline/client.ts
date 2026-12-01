export interface OfflineStatus {
  state: 'checking' | 'ready' | 'incomplete' | 'unsupported' | 'error';
  buildId?: string;
  assets?: number;
  missing?: number;
  totalBytes?: number;
  updateWaiting?: boolean;
}

export async function getOfflineStatus(): Promise<OfflineStatus> {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return { state: 'unsupported' };
  try {
    const existing = await navigator.serviceWorker.getRegistration('./');
    const registration =
      existing ||
      (await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }));
    // An installed shell can report its cache while the origin is unavailable.
    // A failed update check must not turn a healthy offline installation into an error.
    if (existing) void existing.update().catch(() => {});
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);
    if (!ready || !navigator.serviceWorker.controller)
      return { state: 'incomplete', updateWaiting: !!registration.waiting };
    const channel = new MessageChannel();
    const response = await new Promise<{
      ready: boolean;
      buildId: string;
      assets: number;
      missing: number;
      totalBytes: number;
    } | null>((resolve) => {
      const timeout = setTimeout(() => {
        channel.port1.close();
        resolve(null);
      }, 5000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timeout);
        resolve(event.data);
        channel.port1.close();
      };
      navigator.serviceWorker.controller!.postMessage({ type: 'OFFLINE_STATUS' }, [channel.port2]);
    });
    return response
      ? { state: response.ready ? 'ready' : 'incomplete', ...response, updateWaiting: !!registration.waiting }
      : { state: 'incomplete' };
  } catch {
    return { state: 'error' };
  }
}
