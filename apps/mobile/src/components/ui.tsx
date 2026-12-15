import type { LucideIcon } from 'lucide-react-native';
import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import { colors, font, type FontWeight, radius } from '@/theme/tokens';

/** Typography (Poppins). Sizes follow the mockups: title 22/700, section 18/700, etc. */
export function T({
  size = 14,
  weight = 'regular',
  color = colors.ink,
  style,
  ...props
}: TextProps & { size?: number; weight?: FontWeight; color?: string }) {
  return (
    <Text
      {...props}
      style={[
        { fontFamily: font[weight], fontSize: size, color, lineHeight: Math.round(size * 1.35) },
        style,
      ]}
    />
  );
}

/** Lucide icon with the mockups' defaults (24 px, stroke 2, ink). */
export function Icon({
  as: Glyph,
  size = 22,
  color = colors.ink,
  strokeWidth = 2,
}: {
  as: LucideIcon;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return <Glyph size={size} color={color} strokeWidth={strokeWidth} />;
}

type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost';

export function Button({
  label,
  variant = 'primary',
  compact = false,
  disabled,
  loading,
  icon,
  trailing,
  style,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: ButtonVariant;
  /** Compact density for m2 screens (decision 86): 44 px high, 15 px label. */
  compact?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  trailing?: ReactNode;
  style?: ViewStyle;
}) {
  const off = disabled || loading;
  const bg = off
    ? colors.disabled
    : variant === 'primary'
      ? colors.orange
      : variant === 'dark'
        ? colors.ink
        : variant === 'outline'
          ? colors.pure
          : 'transparent';
  const fg = off
    ? 'rgba(255,255,255,0.95)'
    : variant === 'outline'
      ? colors.ink
      : variant === 'ghost'
        ? colors.deep
        : colors.pure;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(loading) }}
      disabled={off}
      {...props}
      style={({ pressed }) => [
        styles.btn,
        compact ? styles.btnCompact : null,
        { backgroundColor: bg, opacity: pressed ? 0.88 : 1 },
        variant === 'outline' && !off ? styles.outline : null,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.pure} /> : icon}
      <T size={compact ? 15 : 16} weight="semibold" color={fg}>
        {label}
      </T>
      {trailing}
    </Pressable>
  );
}

/** Round surface button (40 px; 34 px on compact m2 screens) used in app bars. */
export function RoundButton({
  icon,
  label,
  onPress,
  background = colors.surface,
  size = 40,
}: {
  icon: LucideIcon;
  label: string;
  onPress?: () => void;
  background?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={[styles.round, { width: size, height: size, backgroundColor: background }]}
    >
      <Icon as={icon} size={size < 40 ? 19 : 22} />
    </Pressable>
  );
}

/**
 * Generic app bar: back, title (+ subtitle), right slot. `compact` is the m2
 * density (decision 86): 50 px high, 15.5 px title, 34 px buttons.
 */
export function AppBar({
  title,
  subtitle,
  onBack,
  right,
  line = false,
  compact = false,
}: {
  title?: string;
  subtitle?: ReactNode;
  onBack?: () => void;
  right?: ReactNode;
  line?: boolean;
  compact?: boolean;
}) {
  return (
    <View style={[styles.abar, compact ? styles.abarCompact : null, line ? styles.abarLine : null]}>
      {onBack ? (
        <RoundButton icon={ArrowLeft} label="Back" onPress={onBack} size={compact ? 34 : 40} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {title ? (
          <T
            size={compact ? 15.5 : 17}
            weight={compact ? 'bold' : 'semibold'}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {title}
          </T>
        ) : null}
        {typeof subtitle === 'string' ? (
          <T size={compact ? 11 : 12} color={colors.ink2} numberOfLines={1}>
            {subtitle}
          </T>
        ) : (
          subtitle
        )}
      </View>
      {right}
    </View>
  );
}

export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

/** Icon in a 36 px tint box (list rows, info cards). */
export function IconBox({
  icon,
  size = 36,
  color = colors.deep,
}: {
  icon: LucideIcon;
  size?: number;
  color?: string;
}) {
  return (
    <View style={[styles.ibox, { width: size, height: size }]}>
      <Icon as={icon} size={size * 0.55} color={color} />
    </View>
  );
}

/** Small tag (pack pill, DEFAULT, Only N left). */
export function Tag({
  label,
  tone = 'pack',
}: {
  label: string;
  tone?: 'pack' | 'or' | 'dk' | 'ok';
}) {
  const map = {
    pack: { bg: colors.surface, fg: colors.ink2, border: undefined },
    or: { bg: colors.tint2, fg: colors.deep, border: undefined },
    dk: { bg: colors.ink, fg: colors.pure, border: undefined },
    ok: { bg: colors.pure, fg: colors.ink, border: colors.line },
  }[tone];
  return (
    <View
      style={[
        styles.tag,
        { backgroundColor: map.bg },
        map.border ? { borderWidth: 1, borderColor: map.border } : null,
      ]}
    >
      <T size={11} weight={tone === 'pack' ? 'medium' : 'semibold'} color={map.fg}>
        {label}
      </T>
    </View>
  );
}

export const styles = StyleSheet.create({
  btn: {
    height: 52,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  btnCompact: { height: 44, borderRadius: 12 },
  outline: { borderWidth: 1.5, borderColor: colors.line },
  round: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  abar: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 10,
    paddingRight: 12,
    backgroundColor: colors.white,
  },
  abarCompact: { height: 50, gap: 10, paddingLeft: 8, paddingRight: 10 },
  abarLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  card: {
    backgroundColor: colors.pure,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  ibox: {
    borderRadius: 12,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    alignSelf: 'flex-start',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
