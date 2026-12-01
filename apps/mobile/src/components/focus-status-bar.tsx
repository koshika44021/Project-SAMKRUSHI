import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback } from 'react';

/**
 * Status bar style for the FOCUSED screen only. A plain <StatusBar> in a
 * screen that stays mounted under a pushed screen would keep its style, so
 * light-header screens set "light" on focus and restore "dark" on blur.
 */
export function FocusStatusBar({ style }: { style: 'light' | 'dark' }) {
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(style);
      return () => setStatusBarStyle('dark');
    }, [style]),
  );
  return null;
}
