import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const { createElement } = await import('react');
  return {
    Keyboard: { dismiss: vi.fn() }, Platform: { OS: 'android' },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    Modal: 'Modal', View: 'View', Pressable: 'Pressable', KeyboardAvoidingView: 'KeyboardAvoidingView',
    FlatList: (props: any) => createElement('FlatList', props,
      props.ListHeaderComponent,
      props.data.length ? props.data.map((item: any) => createElement('Row', { key: props.keyExtractor(item) }, props.renderItem({ item }))) : props.ListEmptyComponent,
    ),
  };
});
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('../src/components/ThemedText', () => ({ ThemedText: 'Text', ThemedTextInput: 'TextInput' }));
vi.mock('../src/hooks/useAppTheme', () => ({ useAppTheme: () => ({ colors: {} }) }));
import { ChatRecordsSheet } from '../src/components/ChatRecordsSheet';
import { buildChatTimeline } from '../src/lib/chatTimeline';

let root: ReactTestRenderer | undefined;
const jumpDay = vi.fn();
const jumpMessage = vi.fn();
const messages = [
  { id: 'old', role: 'user' as const, content: '去年保存的消息', attachments: [], status: 'complete' as const, createdAt: new Date(2024, 1, 29, 23, 59).getTime() },
  { id: 'new', role: 'assistant' as const, content: '今天的消息', attachments: [], status: 'complete' as const, createdAt: new Date(2026, 11, 2, 9, 0).getTime() },
];
const timeline = buildChatTimeline(messages);
function screen(visible = true, items = timeline) {
  return createElement(ChatRecordsSheet, { visible, timeline: items, onClose: vi.fn(), onJumpDay: jumpDay, onJumpMessage: jumpMessage });
}
const button = (label: string) => root!.root.findAllByType('Pressable' as any).find((node) => node.props.accessibilityLabel === label)!;
const input = (label: string) => root!.root.findAllByType('TextInput' as any).find((node) => node.props.accessibilityLabel === label)!;
async function click(label: string) { await act(async () => { button(label).props.onPress(); }); }
async function dates() { await click('按日期查找'); }

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  jumpDay.mockReset(); jumpMessage.mockReset();
  await act(async () => { root = create(screen()); });
});
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; vi.unstubAllGlobals(); });

describe('chat records calendar', () => {
  it('opens the newest month and enables only days containing messages', async () => {
    await dates();
    expect(button('2026年12月2日，1条消息').props.disabled).toBe(false);
    expect(button('2026年12月1日，没有聊天记录').props.disabled).toBe(true);
    await click('2026年12月2日，1条消息');
    expect(jumpDay).toHaveBeenCalledWith(timeline[2]!.key);
  });

  it('selects an older year directly from the month list and jumps to a leap day', async () => {
    await dates(); await click('选择聊天记录月份'); await click('查看2024年2月的聊天记录');
    await click('2024年2月29日，1条消息');
    expect(jumpDay).toHaveBeenCalledWith(timeline[0]!.key);
  });

  it('looks up an exact date and reports invalid or empty dates without jumping', async () => {
    await dates();
    await act(async () => { input('输入聊天记录日期').props.onChangeText('2025-02-29'); });
    await click('查找指定日期');
    expect(jumpDay).not.toHaveBeenCalled();
    expect(root!.root.findAllByType('Text' as any).some((node) => String(node.props.children).includes('有效日期'))).toBe(true);
    await act(async () => { input('输入聊天记录日期').props.onChangeText('2026-12-01'); });
    await click('查找指定日期');
    expect(jumpDay).not.toHaveBeenCalled();
    expect(root!.root.findAllByType('Text' as any).some((node) => String(node.props.children).includes('2026年12月1日没有聊天记录'))).toBe(true);
    await act(async () => { input('输入聊天记录日期').props.onChangeText('2024-02-29'); });
    await click('查找指定日期');
    expect(jumpDay).toHaveBeenCalledWith(timeline[0]!.key);
  });

  it('keeps a search when new records arrive and clears it for the next visit', async () => {
    await act(async () => { input('搜索当前对话的聊天记录').props.onChangeText('保存'); });
    const updated = buildChatTimeline([...messages, { ...messages[1]!, id: 'future', createdAt: new Date(2027, 0, 1).getTime() }]);
    await act(async () => { root!.update(screen(true, updated)); });
    expect(input('搜索当前对话的聊天记录').props.value).toBe('保存');
    await click('跳转到匹配消息：去年保存的消息');
    expect(jumpMessage).toHaveBeenCalledWith('old');
    await act(async () => { root!.update(screen(false, updated)); });
    await act(async () => { root!.update(screen(true, updated)); });
    expect(input('搜索当前对话的聊天记录').props.value).toBe('');
    await dates();
    expect(button('2027年1月1日，1条消息').props.disabled).toBe(false);
  });
});
