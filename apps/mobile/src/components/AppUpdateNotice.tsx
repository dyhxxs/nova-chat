import { useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText as Text } from './ThemedText';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAppUpdates } from '../hooks/useAppUpdates';
import { dismissAppUpdate, useAppUpdateStore } from '../lib/appUpdate';
import { useAppStore } from '../store/useAppStore';

export function AppUpdateNotice() {
  useAppUpdates();
  const theme = useAppTheme();
  const update = useAppUpdateStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const web = Platform.OS === 'web';
  const required = Boolean(update.required);
  const notice = web ? (update.web ?? update.required) : (update.required ?? update.available);
  const version = web ? update.web?.version : (update.required ?? update.available)?.latestVersion;
  const dismissed = web ? update.dismissedWebVersion === update.web?.versionCode
    : update.dismissedAppVersion === update.available?.latestVersionCode;
  // Web clients refresh the deployed page; APK download policy never advertises a web build.
  if (!notice || (!required && dismissed)) return null;
  const close = () => {
    if (required || busy) return;
    setError('');
    dismissAppUpdate(web ? 'web' : 'app');
  };
  const install = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (web) {
        await useAppStore.getState().flushPersistence();
        window.location.reload();
      } else {
        const app = update.required ?? update.available;
        if (app) await Linking.openURL(app.downloadUrl);
      }
    } catch {
      setError(web ? '草稿暂时未能保存，请稍后重试刷新。' : '暂时无法打开下载地址，请稍后重试。');
    } finally { setBusy(false); }
  };
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.backdrop}>
      <View accessibilityRole="alert" style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Text style={[styles.title, { color: theme.colors.text }]}>{web ? '网页有新版本' : required ? '请更新 Nova Chat' : '发现新版本'}</Text>
        <Text style={[styles.body, { color: theme.colors.textSecondary }]}>{version ? `Nova Chat ${version} 已发布。` : '当前网页需要更新。'}{web ? '刷新后即可使用新功能，当前草稿会先保存。' : required ? '当前版本需要升级后才能继续使用，请直接覆盖安装。' : '可以直接覆盖安装，已有聊天记录会保留。'}</Text>
        {!!notice.releaseNotes && <Text style={[styles.body, { color: theme.colors.textSecondary }]}>{notice.releaseNotes}</Text>}
        {!!error && <Text accessibilityRole="alert" style={{ color: theme.colors.danger }}>{error}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={web ? '刷新到最新网页版' : '下载最新版 App'} disabled={busy} onPress={() => { void install(); }} style={[styles.button, { backgroundColor: theme.colors.primary }]}>
          <Text style={styles.buttonText}>{busy ? '正在处理…' : web ? '立即刷新' : '立即更新'}</Text>
        </Pressable>
        {!required && <Pressable accessibilityRole="button" accessibilityLabel="稍后更新" disabled={busy} onPress={close} style={styles.later}>
          <Text style={{ color: theme.colors.textSecondary }}>稍后</Text>
        </Pressable>}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 24, gap: 16 },
  title: { fontSize: 21, fontWeight: '800' },
  body: { fontSize: 15, lineHeight: 23 },
  button: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  later: { minHeight: 36, alignItems: 'center', justifyContent: 'center' },
});
