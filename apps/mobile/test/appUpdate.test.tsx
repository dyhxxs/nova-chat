import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ platform: 'android', open: vi.fn(async () => {}), flush: vi.fn(async () => {}), reload: vi.fn() }));
vi.mock('react-native', () => ({
  Linking: { openURL: mocks.open }, Platform: { get OS() { return mocks.platform; } },
  Modal: 'Modal', View: 'View', Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
vi.mock('../src/components/ThemedText', () => ({ ThemedText: 'Text' }));
vi.mock('../src/hooks/useAppTheme', () => ({ useAppTheme: () => ({ colors: {} }) }));
vi.mock('../src/hooks/useAppUpdates', () => ({ useAppUpdates: () => {} }));
vi.mock('../src/store/useAppStore', () => ({ useAppStore: { getState: () => ({ flushPersistence: mocks.flush }) } }));
import { AppUpdateNotice } from '../src/components/AppUpdateNotice';
import { APP_VERSION_CODE, applyAppUpdate, applyWebUpdate, dismissAppUpdate, resetAppUpdate, useAppUpdateStore } from '../src/lib/appUpdate';

const server = 'https://gateway.test';
const policy = (code = APP_VERSION_CODE + 1, minimum = APP_VERSION_CODE) => ({ minimumVersionCode: minimum,
  latestVersion: '1.1.40', latestVersionCode: code, downloadUrl: server + '/download.apk', message: '更新', releaseNotes: '聊天体验改进' });
const webPolicy = (code = APP_VERSION_CODE + 1) => ({ version: '1.1.40', versionCode: code, releaseNotes: '聊天体验改进' });
let root: ReactTestRenderer | undefined;
async function mount() { await act(async () => { root = create(createElement(AppUpdateNotice)); }); }
const button = (label: string) => root!.root.findAllByType('Pressable' as any).find((node) => node.props.accessibilityLabel === label)!;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('window', { location: { reload: mocks.reload } });
  mocks.platform = 'android'; mocks.open.mockReset(); mocks.flush.mockReset(); mocks.reload.mockReset();
  mocks.open.mockResolvedValue(undefined); mocks.flush.mockResolvedValue(undefined);
  useAppUpdateStore.setState({ serverUrl: '', required: undefined, available: undefined, web: undefined, dismissedAppVersion: undefined, dismissedWebVersion: undefined });
});
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; vi.unstubAllGlobals(); });

describe('optional and required update notices', () => {
  it('offers an optional update without raising the minimum supported version', async () => {
    applyAppUpdate(server, policy()); await mount();
    expect(useAppUpdateStore.getState().required).toBeUndefined();
    await act(async () => { button('下载最新版 App').props.onPress(); });
    expect(mocks.open).toHaveBeenCalledWith(server + '/download.apk');
    await act(async () => { button('稍后更新').props.onPress(); });
    expect(root!.toJSON()).toBeNull();
    await act(async () => { applyAppUpdate(server, policy()); });
    expect(root!.toJSON()).toBeNull();
    await act(async () => { applyAppUpdate(server, policy(APP_VERSION_CODE + 2)); });
    expect(button('稍后更新')).toBeDefined();
  });

  it('keeps the required update visible despite dismissal and system back', async () => {
    applyAppUpdate(server, policy(APP_VERSION_CODE + 1, APP_VERSION_CODE + 1)); await mount();
    expect(root!.root.findAllByType('Pressable' as any).some((node) => node.props.accessibilityLabel === '稍后更新')).toBe(false);
    await act(async () => { dismissAppUpdate('app'); root!.root.findByType('Modal' as any).props.onRequestClose(); });
    expect(button('下载最新版 App')).toBeDefined();
  });

  it('does not announce the current version or an invalid download policy', async () => {
    applyAppUpdate(server, policy(APP_VERSION_CODE)); await mount(); expect(root!.toJSON()).toBeNull();
    await act(async () => { applyAppUpdate(server, { ...policy(), downloadUrl: 'http://unsafe.test/app.apk' }); });
    expect(root!.toJSON()).toBeNull();
  });

  it('clears the prior gateway policy and dismissals when changing servers', () => {
    applyAppUpdate(server, policy()); applyWebUpdate(server, webPolicy()); dismissAppUpdate('app');
    resetAppUpdate('https://other.test');
    expect(useAppUpdateStore.getState()).toMatchObject({ serverUrl: 'https://other.test', required: undefined, available: undefined, web: undefined, dismissedAppVersion: undefined });
  });
});

describe('web refresh notices', () => {
  it('uses the deployed web version independently of the advertised APK', async () => {
    mocks.platform = 'web'; applyAppUpdate(server, policy()); await mount(); expect(root!.toJSON()).toBeNull();
    await act(async () => { applyWebUpdate(server, webPolicy()); });
    expect(button('刷新到最新网页版')).toBeDefined();
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it('saves drafts before reloading the page', async () => {
    mocks.platform = 'web'; applyWebUpdate(server, webPolicy());
    let saved!: () => void;
    mocks.flush.mockImplementation(() => new Promise<void>((resolve) => { saved = resolve; }));
    await mount(); await act(async () => { button('刷新到最新网页版').props.onPress(); });
    expect(mocks.flush).toHaveBeenCalledOnce(); expect(mocks.reload).not.toHaveBeenCalled();
    await act(async () => { saved(); }); expect(mocks.reload).toHaveBeenCalledOnce();
  });

  it('keeps the page open and displays a retryable error if saving fails', async () => {
    mocks.platform = 'web'; applyWebUpdate(server, webPolicy()); mocks.flush.mockRejectedValueOnce(new Error('disk'));
    await mount(); await act(async () => { button('刷新到最新网页版').props.onPress(); });
    expect(mocks.reload).not.toHaveBeenCalled();
    expect(root!.root.findAllByType('Text' as any).some((node) => String(node.props.children).includes('草稿暂时未能保存'))).toBe(true);
  });
});
