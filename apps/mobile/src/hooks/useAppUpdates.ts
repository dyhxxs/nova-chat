import { useEffect } from 'react';
import { AppState } from 'react-native';
import { applyAppUpdate, applyWebUpdate, resetAppUpdate } from '../lib/appUpdate';
import { fetchAppUpdate } from '../services/gatewayApiClient';
import { useAppStore } from '../store/useAppStore';

/** Check on opening, returning to the foreground and during long-lived web visits. */
export function useAppUpdates() {
  const hydrated = useAppStore((state) => state.hydrated);
  const serverUrl = useAppStore((state) => state.settings.serverUrl);
  useEffect(() => {
    resetAppUpdate(serverUrl);
    if (!hydrated || !serverUrl.trim()) return;
    let disposed = false;
    let currentRequest: AbortController | undefined;
    const check = async () => {
      currentRequest?.abort();
      const controller = new AbortController();
      currentRequest = controller;
      const timeout = setTimeout(() => controller.abort(), 15_000);
      try {
        const result = await fetchAppUpdate(serverUrl, controller.signal);
        if (!disposed && !controller.signal.aborted) {
          applyAppUpdate(serverUrl, result.update);
          applyWebUpdate(serverUrl, result.web);
        }
      } catch {
        // Keep the last valid policy during temporary network failures.
      } finally { clearTimeout(timeout); }
    };
    void check();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void check(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void check(); }, 5 * 60_000);
    return () => { disposed = true; currentRequest?.abort(); clearInterval(timer); subscription.remove(); };
  }, [hydrated, serverUrl]);
}
