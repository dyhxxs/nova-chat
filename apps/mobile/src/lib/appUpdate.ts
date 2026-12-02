import { create } from 'zustand';
import { APP_VERSION_HEADER, APP_VERSION_CODE_HEADER, appUpdateSchema, webReleaseSchema, type AppUpdate, type WebRelease } from '@nova-chat/protocol';
import appConfig from '../../app.json';
import { normalizeServerUrl } from './connection';

// These values are bundled with this binary; version headers must match the installed APK.
export const APP_VERSION = appConfig.expo.version;
export const APP_VERSION_CODE = appConfig.expo.android.versionCode;
export const appVersionHeaders = {
  [APP_VERSION_HEADER]: APP_VERSION,
  [APP_VERSION_CODE_HEADER]: String(APP_VERSION_CODE),
};
export const useAppUpdateStore = create<{
  serverUrl: string; required?: AppUpdate; available?: AppUpdate; web?: WebRelease;
  dismissedAppVersion?: number; dismissedWebVersion?: number;
}>(() => ({ serverUrl: '' }));

export function resetAppUpdate(serverUrl: string) {
  const normalized = normalizeServerUrl(serverUrl);
  if (useAppUpdateStore.getState().serverUrl !== normalized) {
    useAppUpdateStore.setState({ serverUrl: normalized, required: undefined, available: undefined, web: undefined,
      dismissedAppVersion: undefined, dismissedWebVersion: undefined });
  }
}

export function applyAppUpdate(serverUrl: string, value: unknown) {
  resetAppUpdate(serverUrl);
  const parsed = appUpdateSchema.safeParse(value);
  useAppUpdateStore.setState({
    serverUrl: normalizeServerUrl(serverUrl),
    required: parsed.success && parsed.data.minimumVersionCode > APP_VERSION_CODE ? parsed.data : undefined,
    available: parsed.success && parsed.data.latestVersionCode > APP_VERSION_CODE ? parsed.data : undefined,
  });
}

export function applyWebUpdate(serverUrl: string, value: unknown) {
  resetAppUpdate(serverUrl);
  const parsed = webReleaseSchema.safeParse(value);
  useAppUpdateStore.setState({ web: parsed.success && parsed.data.versionCode > APP_VERSION_CODE ? parsed.data : undefined });
}

export function dismissAppUpdate(platform: 'web' | 'app') {
  const state = useAppUpdateStore.getState();
  if (platform === 'web') useAppUpdateStore.setState({ dismissedWebVersion: state.web?.versionCode });
  else useAppUpdateStore.setState({ dismissedAppVersion: state.available?.latestVersionCode });
}

export function reportUpgradeRequired(serverUrl: string, error: { code?: unknown; details?: unknown }) {
  if (error.code === 'upgrade_required') applyAppUpdate(serverUrl, error.details);
}
