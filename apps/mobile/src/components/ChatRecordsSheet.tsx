import { useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText as Text, ThemedTextInput as TextInput } from './ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../hooks/useAppTheme';
import { chatCalendarDays, chatClock, chatDateLabel, chatDayKey, chatDayLabel, chatMonth, parseChatDate, searchChatMessages, type ChatTimelineItem } from '../lib/chatTimeline';

type Props = {
  visible: boolean;
  companionName?: string;
  timeline: readonly ChatTimelineItem[];
  onClose: () => void;
  onJumpMessage: (messageId: string) => void;
  onJumpDay: (dividerKey: string) => void;
};

/** WeChat-style in-chat records sheet: keyword search plus jump-to-day browsing. */
export function ChatRecordsSheet({ visible, companionName, timeline, onClose, onJumpMessage, onJumpDay }: Props) {
  const theme = useAppTheme();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'search' | 'days'>('search');
  const [month, setMonth] = useState(() => chatMonth(Date.now()));
  const [dateQuery, setDateQuery] = useState('');
  const [dateError, setDateError] = useState('');
  const [choosingMonth, setChoosingMonth] = useState(false);
  const messages = useMemo(() => timeline.flatMap((item) => item.type === 'message' ? [item.message] : []), [timeline]);
  const hits = useMemo(() => mode === 'search' ? searchChatMessages(messages, query) : [], [messages, mode, query]);
  const days = useMemo(() => {
    const grouped = new Map<string, Extract<ChatTimelineItem, { type: 'date' }>>();
    for (const item of timeline) {
      if (item.type !== 'date') continue;
      const key = chatDayKey(item.timestamp);
      const previous = grouped.get(key);
      grouped.set(key, previous ? { ...previous, messageCount: previous.messageCount + item.messageCount } : item);
    }
    return [...grouped.values()].sort((a, b) => b.timestamp - a.timestamp);
  }, [timeline]);
  const daysByKey = useMemo(() => new Map(days.map((day) => [chatDayKey(day.timestamp), day])), [days]);
  const months = useMemo(() => [...new Set(days.map((day) => chatMonth(day.timestamp)))], [days]);
  const monthDays = useMemo(() => days.filter((day) => chatMonth(day.timestamp) === month), [days, month]);
  const calendar = useMemo(() => chatCalendarDays(month), [month]);
  const monthLabel = (value: number) => `${Math.floor(value / 12)}年${value % 12 + 1}月`;
  const newestMonth = months[0] ?? chatMonth(Date.now());
  const oldestMonth = months.at(-1) ?? newestMonth;

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setDateQuery('');
    setDateError('');
    setMode('search');
    setChoosingMonth(false);
    setMonth(newestMonth);
    // Snapshot the newest month on opening; incoming messages must not reset a search.
  }, [visible]);

  const jumpToDate = () => {
    Keyboard.dismiss();
    const timestamp = parseChatDate(dateQuery);
    if (timestamp === undefined) { setDateError('请输入有效日期，例如 2026-12-02。'); return; }
    setMonth(chatMonth(timestamp));
    const day = daysByKey.get(chatDayKey(timestamp));
    if (!day) { setDateError(`${chatDateLabel(timestamp)}没有聊天记录。`); return; }
    setDateError('');
    onJumpDay(day.key);
  };

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}>
        <Pressable style={styles.backdrop} accessibilityLabel="关闭聊天记录" onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: theme.colors.background }]}>
          <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
            <Text style={[styles.title, { color: theme.colors.text }]}>聊天记录</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭聊天记录" onPress={onClose} hitSlop={8} style={styles.closeButton}>
              <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.body}>
            <View style={[styles.search, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              <Ionicons name="search" size={17} color={theme.colors.textTertiary} />
              <TextInput
                value={query}
                onChangeText={(value) => { setQuery(value); setMode('search'); }}
                placeholder="搜索聊天内容、附件名称"
                placeholderTextColor={theme.colors.textTertiary}
                style={[styles.searchInput, { color: theme.colors.text }]}
                returnKeyType="search"
                accessibilityLabel="搜索当前对话的聊天记录"
              />
              {!!query && (
                <Pressable accessibilityRole="button" accessibilityLabel="清空搜索" hitSlop={8} onPress={() => setQuery('')}>
                  <Ionicons name="close-circle" size={18} color={theme.colors.textTertiary} />
                </Pressable>
              )}
            </View>
            <View style={styles.tabs}>
              {(['search', 'days'] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === value }}
                  accessibilityLabel={value === 'search' ? '按关键词查找' : '按日期查找'}
                  onPress={() => { Keyboard.dismiss(); setMode(value); }}
                  style={[styles.tab, mode === value ? { backgroundColor: theme.colors.primarySoft } : { backgroundColor: theme.colors.surface }]}
                >
                  <Ionicons name={value === 'search' ? 'search' : 'calendar-outline'} size={13} color={mode === value ? theme.colors.primary : theme.colors.textSecondary} />
                  <Text style={{ color: mode === value ? theme.colors.primary : theme.colors.textSecondary, fontSize: 12, fontWeight: '700' }}>{value === 'search' ? '查找内容' : '按日期查找'}</Text>
                </Pressable>
              ))}
            </View>
            {mode === 'search' ? (
              <FlatList
                key="search"
                style={styles.recordsList}
                keyboardShouldPersistTaps="handled"
                data={hits}
                keyExtractor={(hit) => hit.message.id}
                contentContainerStyle={hits.length ? styles.list : styles.emptyList}
                ListHeaderComponent={query.trim() && hits.length ? <Text style={[styles.resultCount, { color: theme.colors.textSecondary }]}>找到 {hits.length} 条记录</Text> : null}
                ListEmptyComponent={(
                  <View style={styles.empty}>
                    <Ionicons name={query.trim() ? 'search-outline' : 'chatbubbles-outline'} size={26} color={theme.colors.textTertiary} />
                    <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>{query.trim() ? '没有找到相关内容，换个关键词试试。' : '输入关键词查找这段对话里的消息，点击结果跳到原消息。'}</Text>
                  </View>
                )}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`跳转到匹配消息：${item.snippet}`}
                    onPress={() => onJumpMessage(item.message.id)}
                    style={({ pressed }) => [styles.hitRow, { borderBottomColor: theme.colors.border }, pressed && styles.pressed]}
                  >
                    <View style={styles.hitMain}>
                      <View style={styles.hitLine}>
                        <Text numberOfLines={2} style={[styles.snippet, { color: theme.colors.text }]}>
                          {highlight(item.snippet, item.match, theme.colors.primary)}
                        </Text>
                      </View>
                      <Text style={[styles.hitMeta, { color: theme.colors.textTertiary }]}>
                        {item.message.role === 'user' ? '我' : (companionName || 'Nova')} · {chatDateLabel(item.message.createdAt)} {chatClock(item.message.createdAt)}
                        {item.message.attachments.length ? ` · ${item.message.attachments.length} 个附件` : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
                  </Pressable>
                )}
              />
            ) : (
              <FlatList
                key={choosingMonth ? 'months' : 'days'}
                style={styles.recordsList}
                keyboardShouldPersistTaps="handled"
                data={choosingMonth ? [] : monthDays}
                keyExtractor={(item) => item.key}
                contentContainerStyle={styles.list}
                ListHeaderComponent={(
                  <View>
                    <View style={styles.dateSearch}>
                      <TextInput
                        value={dateQuery}
                        onChangeText={(value) => { setDateQuery(value); setDateError(''); }}
                        onSubmitEditing={jumpToDate}
                        placeholder="输入日期，如 2026-12-02"
                        placeholderTextColor={theme.colors.textTertiary}
                        accessibilityLabel="输入聊天记录日期"
                        returnKeyType="search"
                        style={[styles.dateInput, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
                      />
                      <Pressable accessibilityRole="button" accessibilityLabel="查找指定日期" onPress={jumpToDate} style={[styles.findDate, { backgroundColor: theme.colors.primarySoft }]}>
                        <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>查找</Text>
                      </Pressable>
                    </View>
                    {!!dateError && <Text accessibilityRole="alert" style={[styles.dateError, { color: theme.colors.textSecondary }]}>{dateError}</Text>}
                    <View style={styles.monthHeader}>
                      <Pressable accessibilityRole="button" accessibilityLabel="上个月" disabled={month <= oldestMonth} onPress={() => { setMonth(month - 1); setChoosingMonth(false); setDateError(''); }} style={styles.monthArrow}>
                        <Ionicons name="chevron-back" size={20} color={month <= oldestMonth ? theme.colors.textTertiary : theme.colors.primary} />
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel="选择聊天记录月份" onPress={() => { setChoosingMonth(!choosingMonth); Keyboard.dismiss(); }} style={styles.monthTitle}>
                        <Text style={[styles.monthText, { color: theme.colors.text }]}>{monthLabel(month)}</Text>
                        <Ionicons name={choosingMonth ? 'chevron-up' : 'chevron-down'} size={15} color={theme.colors.textSecondary} />
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel="下个月" disabled={month >= newestMonth} onPress={() => { setMonth(month + 1); setChoosingMonth(false); setDateError(''); }} style={styles.monthArrow}>
                        <Ionicons name="chevron-forward" size={20} color={month >= newestMonth ? theme.colors.textTertiary : theme.colors.primary} />
                      </Pressable>
                    </View>
                    {choosingMonth ? months.map((value) => (
                      <Pressable key={value} accessibilityRole="button" accessibilityLabel={`查看${monthLabel(value)}的聊天记录`} onPress={() => { setMonth(value); setChoosingMonth(false); setDateError(''); }} style={[styles.dayRow, { borderBottomColor: theme.colors.border }]}>
                        <Ionicons name="calendar-outline" size={18} color={theme.colors.primary} />
                        <Text style={[styles.dayLabel, { color: theme.colors.text }]}>{monthLabel(value)}</Text>
                        {value === month && <Ionicons name="checkmark" size={18} color={theme.colors.primary} />}
                      </Pressable>
                    )) : (
                      <>
                        <View style={styles.calendar}>
                          {['日', '一', '二', '三', '四', '五', '六'].map((label) => <View key={label} style={styles.calendarCell}><Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>{label}</Text></View>)}
                          {calendar.map((timestamp, index) => {
                            const day = timestamp === null ? undefined : daysByKey.get(chatDayKey(timestamp));
                            return (
                              <Pressable key={index} style={styles.calendarCell} disabled={!day} accessibilityRole="button" accessibilityState={{ disabled: !day }} accessibilityLabel={timestamp === null ? '空白日期' : `${chatDateLabel(timestamp)}${day ? `，${day.messageCount}条消息` : '，没有聊天记录'}`} onPress={() => { if (day) onJumpDay(day.key); }}>
                                {timestamp !== null && <View style={[styles.calendarDay, day && { backgroundColor: theme.colors.primarySoft }]}><Text style={{ color: day ? theme.colors.primary : theme.colors.textTertiary, fontSize: 14, fontWeight: day ? '700' : '400' }}>{new Date(timestamp).getDate()}</Text></View>}
                              </Pressable>
                            );
                          })}
                        </View>
                        <Text style={[styles.calendarHint, { color: theme.colors.textSecondary }]}>高亮日期有聊天记录，点击跳到当天。点击月份可快速切换。</Text>
                      </>
                    )}
                  </View>
                )}
                ListEmptyComponent={(
                  choosingMonth ? null :
                  <View style={styles.empty}>
                    <Ionicons name="calendar-outline" size={26} color={theme.colors.textTertiary} />
                    <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>{days.length ? '这个月没有聊天记录，请选择其他月份。' : '这段对话还没有消息。'}</Text>
                  </View>
                )}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`跳转到${chatDateLabel(item.timestamp)}，共${item.messageCount}条消息`}
                    onPress={() => onJumpDay(item.key)}
                    style={({ pressed }) => [styles.dayRow, { borderBottomColor: theme.colors.border }, pressed && styles.pressed]}
                  >
                    <Ionicons name="calendar-outline" size={18} color={theme.colors.primary} />
                    <View style={styles.dayMain}>
                      <Text style={[styles.dayLabel, { flex: 0, color: theme.colors.text }]}>{chatDateLabel(item.timestamp)}</Text>
                      <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>{chatDayLabel(item.timestamp)}</Text>
                    </View>
                    <Text style={[styles.dayCount, { color: theme.colors.textTertiary }]}>{item.messageCount} 条消息</Text>
                    <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function highlight(snippet: string, match: string, color: string) {
  const at = snippet.toLocaleLowerCase().indexOf(match.toLocaleLowerCase());
  if (!match || at < 0) return snippet;
  return (
    <>
      {snippet.slice(0, at)}
      <Text style={{ color, fontWeight: '800' }}>{snippet.slice(at, at + match.length)}</Text>
      {snippet.slice(at + match.length)}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1 },
  sheet: { height: '88%', maxWidth: 640, width: '100%', alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 13 },
  title: { fontSize: 16, fontWeight: '800' },
  closeButton: { position: 'absolute', right: 12, top: 8, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minHeight: 0, paddingHorizontal: 14, paddingTop: 12 },
  recordsList: { flex: 1, marginTop: 8 },
  resultCount: { fontSize: 12, marginVertical: 8 },
  dateSearch: { flexDirection: 'row', gap: 8, marginTop: 8 },
  dateInput: { flex: 1, minWidth: 0, height: 42, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 10, fontSize: 14 },
  findDate: { minWidth: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dateError: { fontSize: 12, marginTop: 8, lineHeight: 18 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  monthArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  monthText: { fontSize: 16, fontWeight: '700' },
  calendar: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' },
  calendarDay: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  calendarHint: { fontSize: 12, lineHeight: 18, marginTop: 8, marginBottom: 12 },
  search: { height: 44, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 15, marginLeft: 7, height: 42 },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 10 },
  tab: { flex: 1, minHeight: 36, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  list: { paddingBottom: 16, marginTop: 4 },
  emptyList: { flexGrow: 1 },
  empty: { flex: 1, minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 28 },
  emptyText: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  hitRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  hitMain: { flex: 1, gap: 5 },
  hitLine: { flexDirection: 'row' },
  snippet: { flex: 1, fontSize: 14, lineHeight: 20 },
  hitMeta: { fontSize: 11 },
  dayRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  dayLabel: { flex: 1, fontSize: 15, fontWeight: '700' },
  dayMain: { flex: 1, gap: 3 },
  dayCount: { fontSize: 12 },
  pressed: { opacity: 0.72 },
});
