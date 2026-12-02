import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent, ViewToken } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ChatTimelineItem } from '../lib/chatTimeline';
import type { RootStackParamList } from '../types';

type Navigation = NativeStackScreenProps<RootStackParamList, 'Chat'>['navigation'];
type Jump = { key: string; viewPosition: number; attempts: number };

/** Keep new visits at the bottom while leaving history browsing under user control. */
export function useChatScroll(navigation: Navigation, conversationId: string, timeline: readonly ChatTimelineItem[]) {
  const listRef = useRef<FlatList<ChatTimelineItem>>(null);
  const items = useRef(timeline);
  const autoFollow = useRef(true);
  const settlingUntil = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingJump = useRef<Jump | null>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  useLayoutEffect(() => { items.current = timeline; }, [timeline]);

  const clearScrollTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    pendingJump.current = null;
    settlingUntil.current = 0;
  }, []);

  const scheduleScrollToBottom = useCallback((force = false, animated = true) => {
    if (navigation.isFocused?.() === false || (!force && !autoFollow.current)) return;
    const previousSettle = settlingUntil.current;
    clearScrollTimers();
    autoFollow.current = true;
    settlingUntil.current = force ? Date.now() + 650 : previousSettle;
    setShowScrollButton(false);
    // The list, images and keyboard can finish laying out in separate frames.
    timers.current = [0, 80, 180, 320, 500].map((delay) => setTimeout(() => {
      if (autoFollow.current && navigation.isFocused?.() !== false) {
        listRef.current?.scrollToEnd({ animated: animated && delay > 0 });
      }
    }, delay));
  }, [clearScrollTimers, navigation]);

  const scrollToBottom = useCallback((animated = true) => {
    scheduleScrollToBottom(true, animated);
  }, [scheduleScrollToBottom]);

  useLayoutEffect(() => {
    const enter = () => scrollToBottom(false);
    const leave = () => clearScrollTimers();
    enter();
    const focus = navigation.addListener('focus', enter);
    const blur = navigation.addListener('blur', leave);
    return () => { focus(); blur(); clearScrollTimers(); };
  }, [clearScrollTimers, conversationId, navigation, scrollToBottom]);

  const pauseAutoFollow = useCallback(() => {
    clearScrollTimers();
    autoFollow.current = false;
    setShowScrollButton(items.current.length > 0);
  }, [clearScrollTimers]);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Date.now() < settlingUntil.current || pendingJump.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const nearBottom = contentSize.height - contentOffset.y - layoutMeasurement.height < 120;
    autoFollow.current = nearBottom;
    setShowScrollButton(!nearBottom);
  }, []);

  const jumpToItem = useCallback((key: string, viewPosition: number) => {
    if (!items.current.some((item) => item.key === key)) return;
    pauseAutoFollow();
    const target: Jump = { key, viewPosition, attempts: 0 };
    pendingJump.current = target;
    const attempt = () => {
      if (pendingJump.current !== target || navigation.isFocused?.() === false) return;
      const index = items.current.findIndex((item) => item.key === target.key);
      if (index < 0 || !listRef.current) { pendingJump.current = null; return; }
      target.attempts += 1;
      listRef.current.scrollToIndex({ index, viewPosition: target.viewPosition, animated: false });
      // Even an accepted scrollToIndex can use an estimated height. Keep
      // refining until viewability confirms that the actual target is visible.
      if (pendingJump.current !== target) return;
      if (target.attempts < 20) timers.current.push(setTimeout(attempt, 120));
      else pendingJump.current = null;
    };
    timers.current.push(setTimeout(attempt, 0));
  }, [navigation, pauseAutoFollow]);

  const onScrollToIndexFailed = useCallback(({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
    if (!pendingJump.current) return;
    listRef.current?.scrollToOffset({ offset: Math.max(0, averageItemLength * index), animated: false });
  }, []);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<ChatTimelineItem>[] }) => {
    const target = pendingJump.current;
    if (!target || !viewableItems.some((item) => item.isViewable && item.item.key === target.key)) return;
    pendingJump.current = null;
    const index = items.current.findIndex((item) => item.key === target.key);
    if (index >= 0) listRef.current?.scrollToIndex({ index, viewPosition: target.viewPosition, animated: false });
  }, []);

  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 1 }).current;

  return { listRef, autoFollow, showScrollButton, scrollToBottom, scheduleScrollToBottom, clearScrollTimers,
    pauseAutoFollow, onScroll, onScrollToIndexFailed, onViewableItemsChanged, viewabilityConfig, jumpToItem };
}
