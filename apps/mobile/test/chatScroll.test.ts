import { createElement, StrictMode } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatScroll } from '../src/hooks/useChatScroll';
import { buildChatTimeline, type ChatTimelineItem } from '../src/lib/chatTimeline';

let root: ReactTestRenderer | undefined;
let scroll: ReturnType<typeof useChatScroll>;
let focused = true;
const listeners = new Map<string, Set<() => void>>();
const navigation = {
  isFocused: () => focused,
  addListener: (event: string, fn: () => void) => {
    const set = listeners.get(event) ?? new Set();
    listeners.set(event, set);
    set.add(fn);
    return () => set.delete(fn);
  },
};
const list = { scrollToEnd: vi.fn(), scrollToIndex: vi.fn(), scrollToOffset: vi.fn() };
const timeline = buildChatTimeline(Array.from({ length: 150 }, (_, index) => ({
  id: `message-${index}`, role: 'user' as const, content: '内容', attachments: [],
  status: 'complete' as const, createdAt: new Date(2026, 11, 2).getTime() + index,
})));

function Harness({ id = 'a', items = timeline }: { id?: string; items?: ChatTimelineItem[] }) {
  scroll = useChatScroll(navigation as any, id, items);
  return createElement('FlatList', { ref: scroll.listRef });
}
async function mount(strict = false) {
  await act(async () => {
    const screen = createElement(Harness);
    root = create(strict ? createElement(StrictMode, null, screen) : screen, { createNodeMock: () => list });
  });
}
async function tick(ms = 700) { await act(async () => { vi.advanceTimersByTime(ms); }); }
async function visit(event: 'focus' | 'blur') {
  await act(async () => { focused = event === 'focus'; listeners.get(event)?.forEach((fn) => fn()); });
}
const at = (y: number) => ({ nativeEvent: { contentOffset: { y }, contentSize: { height: 5000 }, layoutMeasurement: { height: 600 } } }) as any;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  focused = true;
  listeners.clear();
  list.scrollToEnd.mockReset(); list.scrollToIndex.mockReset(); list.scrollToOffset.mockReset();
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe('chat scroll lifecycle', () => {
  it('opens at the bottom despite the initial top scroll event and resets the same chat on return', async () => {
    await mount();
    await act(async () => { scroll.onScroll(at(0)); });
    await tick();
    expect(list.scrollToEnd).toHaveBeenCalledTimes(5);
    expect(list.scrollToEnd.mock.calls.every(([options]) => options.animated === false)).toBe(true);
    await act(async () => { scroll.pauseAutoFollow(); scroll.onScroll(at(100)); });
    expect(scroll.showScrollButton).toBe(true);
    await visit('blur');
    list.scrollToEnd.mockClear();
    await visit('focus'); await tick();
    expect(list.scrollToEnd).toHaveBeenCalledTimes(5);
    expect(scroll.showScrollButton).toBe(false);
    expect(scroll.autoFollow.current).toBe(true);
  });

  it('keeps history in place during content growth and follows again after returning to the bottom', async () => {
    await mount(); await tick(); list.scrollToEnd.mockClear();
    await act(async () => { scroll.pauseAutoFollow(); scroll.onScroll(at(100)); scroll.scheduleScrollToBottom(); });
    await tick();
    expect(list.scrollToEnd).not.toHaveBeenCalled();
    await act(async () => { scroll.onScroll(at(4400)); scroll.scheduleScrollToBottom(); });
    await tick();
    expect(list.scrollToEnd).toHaveBeenCalled();
  });

  it('stops a pending automatic scroll when the user starts dragging', async () => {
    await mount(); await tick(90);
    await act(async () => { scroll.pauseAutoFollow(); scroll.onScroll(at(100)); });
    const calls = list.scrollToEnd.mock.calls.length;
    await tick();
    expect(list.scrollToEnd).toHaveBeenCalledTimes(calls);
    expect(scroll.autoFollow.current).toBe(false);
  });

  it('switches conversations at the bottom and cancels an older history jump', async () => {
    await mount(); await tick();
    list.scrollToIndex.mockImplementation(({ index }) => scroll.onScrollToIndexFailed({ index, averageItemLength: 80 }));
    await act(async () => { scroll.jumpToItem('message-100', 0.5); }); await tick(1);
    expect(list.scrollToIndex).toHaveBeenCalledOnce();
    list.scrollToEnd.mockClear();
    await act(async () => { root!.update(createElement(Harness, { id: 'b' })); }); await tick();
    expect(list.scrollToEnd).toHaveBeenCalledTimes(5);
    expect(list.scrollToIndex).toHaveBeenCalledOnce();
  });

  it('removes focus listeners and delayed work on blur and unmount, including StrictMode', async () => {
    await mount(true);
    await visit('blur'); await tick();
    expect(list.scrollToEnd).not.toHaveBeenCalled();
    await visit('focus');
    await act(async () => root!.unmount()); root = undefined;
    await tick();
    expect(list.scrollToEnd).not.toHaveBeenCalled();
    expect([...listeners.values()].every((set) => set.size === 0)).toBe(true);
  });
});

describe('long history jumps', () => {
  it('retries unmeasured messages and resolves the stable key after new rows are inserted', async () => {
    await mount(); await tick(); list.scrollToEnd.mockClear();
    list.scrollToIndex.mockImplementationOnce(({ index }) => scroll.onScrollToIndexFailed({ index, averageItemLength: 80 }));
    await act(async () => { scroll.jumpToItem('message-100', 0.5); }); await tick(1);
    expect(list.scrollToOffset).toHaveBeenCalledWith({ offset: 8080, animated: false });
    await act(async () => { root!.update(createElement(Harness, { items: [timeline[0]!, ...timeline] })); });
    await tick(120);
    expect(list.scrollToIndex).toHaveBeenLastCalledWith({ index: 102, viewPosition: 0.5, animated: false });
    await act(async () => { scroll.onViewableItemsChanged({ viewableItems: [{ item: timeline[101]!, key: 'message-100', index: 102, isViewable: true }] }); });
    const attempts = list.scrollToIndex.mock.calls.length;
    await tick();
    expect(list.scrollToIndex).toHaveBeenCalledTimes(attempts);
    expect(list.scrollToEnd).not.toHaveBeenCalled();
    expect(scroll.autoFollow.current).toBe(false);
  });

  it('refines accepted approximate jumps until the target is actually visible', async () => {
    await mount(); await tick();
    await act(async () => { scroll.jumpToItem('message-100', 0.5); }); await tick(250);
    expect(list.scrollToIndex).toHaveBeenCalledTimes(3);
    await act(async () => { scroll.onViewableItemsChanged({ viewableItems: [{ item: timeline[101]!, key: 'message-100', index: 101, isViewable: true }] }); });
    expect(list.scrollToIndex).toHaveBeenCalledTimes(4);
    await tick();
    expect(list.scrollToIndex).toHaveBeenCalledTimes(4);
  });

  it('aligns date dividers to the top and bounds retries', async () => {
    await mount(); await tick();
    list.scrollToIndex.mockImplementation(({ index }) => scroll.onScrollToIndexFailed({ index, averageItemLength: 80 }));
    await act(async () => { scroll.jumpToItem(timeline[0]!.key, 0); }); await tick(3000);
    expect(list.scrollToIndex).toHaveBeenCalledTimes(20);
    expect(list.scrollToIndex).toHaveBeenLastCalledWith({ index: 0, viewPosition: 0, animated: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels retries after manual dragging and ignores unknown messages', async () => {
    await mount(); await tick();
    await act(async () => { scroll.jumpToItem('missing', 0); }); await tick();
    expect(list.scrollToIndex).not.toHaveBeenCalled();
    list.scrollToIndex.mockImplementation(({ index }) => scroll.onScrollToIndexFailed({ index, averageItemLength: 80 }));
    await act(async () => { scroll.jumpToItem('message-100', 0.5); }); await tick(1);
    await act(async () => { scroll.pauseAutoFollow(); }); await tick();
    expect(list.scrollToIndex).toHaveBeenCalledOnce();
  });
});
