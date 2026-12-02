import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ state: 'active', listener: undefined as undefined | ((state: string) => void), fetch: vi.fn() }));
vi.mock('react-native', () => ({ AppState: { get currentState() { return mocks.state; }, addEventListener: (_event: string, fn: (state: string) => void) => { mocks.listener = fn; return { remove: () => { mocks.listener = undefined; } }; } } }));
vi.mock('../src/services/gatewayApiClient', () => ({ fetchAppUpdate: mocks.fetch }));
vi.mock('../src/store/useAppStore', async () => { const { create } = await import('zustand'); return { useAppStore: create(() => ({ hydrated: true, settings: { serverUrl: 'https://gateway.test' } })) }; });
import { useAppUpdates } from '../src/hooks/useAppUpdates';
import { useAppStore } from '../src/store/useAppStore';
import { APP_VERSION_CODE, useAppUpdateStore } from '../src/lib/appUpdate';
let root: ReactTestRenderer | undefined;
const update = { minimumVersionCode: APP_VERSION_CODE, latestVersion: '1.1.40', latestVersionCode: APP_VERSION_CODE + 1, downloadUrl: 'https://gateway.test/app.apk', message: '更新' };
function Harness() { useAppUpdates(); return null; }
async function mount() { await act(async () => { root = create(createElement(Harness)); }); }
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mocks.state = 'active'; mocks.listener = undefined;
  mocks.fetch.mockReset(); mocks.fetch.mockResolvedValue({ update, web: { version: '1.1.40', versionCode: APP_VERSION_CODE + 1 } });
  useAppStore.setState({ hydrated: true, settings: { ...useAppStore.getState().settings, serverUrl: 'https://gateway.test' } });
  useAppUpdateStore.setState({ serverUrl: '', required: undefined, available: undefined, web: undefined, dismissedAppVersion: undefined, dismissedWebVersion: undefined });
});
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('update checks across app and web lifecycles', () => {
  it('checks on opening, foregrounding and active five-minute intervals', async () => {
    await mount(); expect(mocks.fetch).toHaveBeenCalledOnce(); expect(useAppUpdateStore.getState().available).toEqual(update);
    await act(async () => { mocks.listener?.('active'); }); expect(mocks.fetch).toHaveBeenCalledTimes(2);
    await act(async () => { vi.advanceTimersByTime(5 * 60_000); }); expect(mocks.fetch).toHaveBeenCalledTimes(3);
    mocks.state = 'background'; await act(async () => { vi.advanceTimersByTime(5 * 60_000); }); expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });
  it('does not start a check before hydration', async () => {
    useAppStore.setState({ hydrated: false }); await mount(); expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('ignores late results from a previous server and clears old update notices', async () => {
    let finishOld!: (value: unknown) => void;
    mocks.fetch.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    await mount(); const oldSignal = mocks.fetch.mock.calls[0]![1] as AbortSignal;
    mocks.fetch.mockResolvedValueOnce({ update: null, web: null });
    await act(async () => { useAppStore.setState({ settings: { ...useAppStore.getState().settings, serverUrl: 'https://other.test' } }); });
    expect(oldSignal.aborted).toBe(true);
    await act(async () => { finishOld({ update }); });
    expect(useAppUpdateStore.getState()).toMatchObject({ serverUrl: 'https://other.test', available: undefined, required: undefined });
  });
  it('keeps the last valid policy through network errors and aborts pending checks on unmount', async () => {
    await mount(); mocks.fetch.mockRejectedValueOnce(new Error('network'));
    await act(async () => { mocks.listener?.('active'); }); expect(useAppUpdateStore.getState().available).toEqual(update);
    mocks.fetch.mockImplementationOnce(() => new Promise(() => {}));
    await act(async () => { mocks.listener?.('active'); });
    const signal = mocks.fetch.mock.calls.at(-1)![1] as AbortSignal;
    await act(async () => root!.unmount()); root = undefined;
    expect(signal.aborted).toBe(true); expect(mocks.listener).toBeUndefined();
  });
});
