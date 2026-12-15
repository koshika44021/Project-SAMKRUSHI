import { DAY_PACK_NAMES, type HomeBanner } from '@samkrushi/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronRight, type LucideIcon, X } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, type Ref, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppConfig } from '@/features/data/queries';
import { rupees } from '@/lib/format';
import { isPhoto, productImageUrl, resolveImageUrl } from '@/lib/images';
import { useCartStore } from '@/store/cart-store';
import { colors, font, gradients, radius, shadow } from '@/theme/tokens';
import { Button, Icon, T } from './ui';

const logoColor = require('../../assets/images/samkrushi-logo-color.png') as number;
const logoWhite = require('../../assets/images/samkrushi-logo-white.png') as number;

/** Brand logo (business decision 26). The supplied crops are 1585 × 430. */
export function Logo({
  variant = 'color',
  width = 220,
}: {
  variant?: 'color' | 'white';
  width?: number;
}) {
  return (
    <Image
      source={variant === 'white' ? logoWhite : logoColor}
      style={{ width, height: (width * 430) / 1585 }}
      contentFit="contain"
      accessibilityLabel="SAMKRUSHI"
    />
  );
}

/** Square tint tile with a cut-out (or full-bleed photo) and a label below. */
export function CategoryTile({
  name,
  imageKey,
  onPress,
  testID,
}: {
  name: string;
  imageKey: string | null;
  onPress: () => void;
  testID?: string;
}) {
  const url = productImageUrl(imageKey);
  const photo = isPhoto(url);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={styles.cat}
      testID={testID}
    >
      <View style={styles.catTile}>
        {url ? (
          <Image
            source={{ uri: url }}
            style={photo ? styles.fill : styles.catCut}
            contentFit={photo ? 'cover' : 'contain'}
          />
        ) : null}
      </View>
      <T size={10.5} weight="medium" style={styles.catLabel} numberOfLines={3}>
        {name}
      </T>
    </Pressable>
  );
}

/** Section heading with optional subtitle and a right action (m2 density: 15 px title). */
export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: { label?: string; onPress: () => void };
}) {
  return (
    <View style={styles.secH}>
      <View style={{ flex: 1 }}>
        <T size={15} weight="bold" style={{ letterSpacing: -0.2 }} accessibilityRole="header">
          {title}
        </T>
        {subtitle ? (
          <T size={11} color={colors.ink2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {action ? (
        action.label ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8}>
            <T size={12.5} weight="semibold" color={colors.deep}>
              {action.label}
            </T>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`See all ${title}`}
            onPress={action.onPress}
            hitSlop={8}
            style={styles.circleBtn}
          >
            <Icon as={ChevronRight} size={16} strokeWidth={2.2} />
          </Pressable>
        )
      ) : null}
    </View>
  );
}

/**
 * Floating pack bar (design m2-app 05): the selected pack with its estimate,
 * its items and the number of packs in the cart, and View packs.
 */
export function CartBar({ bottom = 12 }: { bottom?: number }) {
  const cart = useCartStore((s) => s.cart);
  const types = useAppConfig().data?.packs.types;
  const current = cart.packs.find((p) => p.packType === cart.selected) ?? cart.packs[0];
  if (!current) return null;
  const lines = current.lines;
  const name =
    types?.find((t) => t.code === current.packType)?.name ?? DAY_PACK_NAMES[current.packType];
  const packCount = cart.packs.length;
  // Display estimate from the prices seen when adding; the server quote decides.
  const estimate = lines.reduce((sum, l) => sum + l.snapshot.pricePaise * l.quantity, 0);
  const subtitle = `${lines.length} ${lines.length === 1 ? 'item' : 'items'} · ${packCount} ${
    packCount === 1 ? 'pack' : 'packs'
  }`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View packs, ${name}, ${subtitle}, about ${rupees(estimate)}`}
      onPress={() => router.push('/cart')}
      style={[styles.cartbar, { bottom }]}
      testID="cart-bar"
    >
      <View style={styles.thumbs}>
        {lines.slice(0, 2).map((l, i) => (
          <View key={l.skuId} style={[styles.thumb, i > 0 ? { marginLeft: -12 } : null]}>
            {l.snapshot.imageUrl ? (
              <Image
                source={{ uri: resolveImageUrl(l.snapshot.imageUrl) ?? undefined }}
                style={styles.thumbImg}
                contentFit="contain"
              />
            ) : null}
          </View>
        ))}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} weight="bold" color={colors.pure} numberOfLines={1}>
          {`${name} · ${rupees(estimate)}`}
        </T>
        <T size={11} color="rgba(255,255,255,0.92)" numberOfLines={1}>
          {subtitle}
        </T>
      </View>
      <View style={styles.go}>
        <T size={13} weight="bold" color={colors.pure}>
          View packs
        </T>
        <Icon as={ChevronRight} size={15} color={colors.pure} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}

/**
 * Bottom sheet: 45 % black dim, 24 px top radius, grabber, title with close.
 * `compact` is the m2 density (decision 86): 17 px title, 14 px side padding.
 */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  compact = false,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const side = compact ? 14 : 16;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {/* Edge-to-edge windows don't resize for the keyboard, so the sheet moves up itself. */}
      <KeyboardAvoidingView behavior="padding" style={styles.sheetRoot}>
        <Pressable style={styles.dim} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            compact ? { paddingTop: 8 } : null,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <View style={[styles.grabber, compact ? styles.grabberCompact : null]} />
          <View style={[styles.sheetHead, compact ? styles.sheetHeadCompact : null]}>
            <View style={{ flex: 1 }}>
              <T size={compact ? 17 : 22} weight="bold" accessibilityRole="header">
                {title}
              </T>
              {subtitle ? (
                <T size={compact ? 12 : 13} color={colors.ink2}>
                  {subtitle}
                </T>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={10}
            >
              <Icon as={X} size={compact ? 20 : 24} />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: side, flexShrink: 1 }}>{children}</View>
          {footer ? (
            <View style={{ paddingHorizontal: side, paddingTop: compact ? 12 : 16 }}>{footer}</View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Centered state (empty cart, no internet, errors): ringed circle, title, body, CTA. */
export function StateView({
  icon,
  image,
  title,
  body,
  action,
  secondary,
}: {
  icon?: LucideIcon;
  image?: number;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
  secondary?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      <View style={[styles.ring, image ? { width: 180, height: 180, borderRadius: 90 } : null]}>
        {image ? (
          <Image
            source={image}
            style={{ width: 140, height: 140, borderRadius: 70 }}
            contentFit="cover"
          />
        ) : icon ? (
          <View style={styles.ringInner}>
            <Icon as={icon} size={30} color={colors.deep} />
          </View>
        ) : null}
      </View>
      <T
        size={22}
        weight="bold"
        style={{ textAlign: 'center', marginTop: 24 }}
        accessibilityRole="header"
      >
        {title}
      </T>
      {body ? (
        <T
          size={14}
          color={colors.ink2}
          style={{ textAlign: 'center', marginTop: 8, lineHeight: 21 }}
        >
          {body}
        </T>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          style={{ marginTop: 24, width: 200 }}
        />
      ) : null}
      {secondary}
    </View>
  );
}

/**
 * Text field (mockups `.field`), with label, focus ring and inline error.
 * `compact` is the m2 density (decision 86): 46 px high, 14 px text.
 */
export function Field({
  label,
  error,
  leading,
  trailing,
  containerStyle,
  style,
  onFocus,
  onBlur,
  compact = false,
  ref,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  containerStyle?: ViewStyle;
  compact?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={containerStyle}>
      {label ? (
        <T size={12} weight="medium" color={colors.ink2} style={{ marginBottom: 6 }}>
          {label}
        </T>
      ) : null}
      <View
        style={[
          styles.ring4,
          compact ? { borderRadius: 16 } : null,
          focused ? styles.ring4On : null,
        ]}
      >
        <View
          style={[
            styles.field,
            compact ? styles.fieldCompact : null,
            focused ? styles.fieldFocus : null,
            error ? { borderColor: colors.deep } : null,
          ]}
        >
          {leading}
          <TextInput
            ref={ref}
            placeholderTextColor={colors.ink3}
            accessibilityLabel={label}
            {...props}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={[styles.input, compact ? { fontSize: 14 } : null, style]}
          />
          {trailing}
        </View>
      </View>
      {error ? (
        <T size={12} color={colors.deep} style={{ marginTop: 6 }} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
    </View>
  );
}

/** Banner carousel item (mockups `.bn`): photo, orange shade, copy, pill CTA. */
export function BannerCard({ banner, width }: { banner: HomeBanner; width: number }) {
  const url = productImageUrl(banner.imageKey);
  const go = banner.categoryCode
    ? () =>
        router.push({ pathname: '/category/[code]', params: { code: banner.categoryCode ?? '' } })
    : undefined;
  if (banner.style === 'story') {
    return (
      <Pressable accessibilityRole={go ? 'button' : undefined} onPress={go} style={[styles.story]}>
        {url ? (
          <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <LinearGradient
          colors={['rgba(0,0,0,0.82)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.bnText}>
          {banner.eyebrow ? (
            <T size={10} weight="semibold" color={colors.orange} style={{ letterSpacing: 1.2 }}>
              {banner.eyebrow}
            </T>
          ) : null}
          <T size={15} weight="bold" color={colors.pure} style={{ lineHeight: 19, marginTop: 2 }}>
            {banner.title}
          </T>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole={go ? 'button' : undefined}
      onPress={go}
      style={[styles.bn, { width }]}
    >
      {url ? (
        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <LinearGradient
        colors={gradients.bannerShade}
        locations={[0, 0.46, 0.78]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bnText}>
        {banner.eyebrow ? (
          <T
            size={9.5}
            weight="semibold"
            color={colors.pure}
            style={{ letterSpacing: 1.2, opacity: 0.9 }}
          >
            {banner.eyebrow}
          </T>
        ) : null}
        <T
          size={15}
          weight="bold"
          color={colors.pure}
          numberOfLines={2}
          style={{ lineHeight: 19, marginTop: 2, marginBottom: 8 }}
        >
          {banner.title}
        </T>
        {banner.ctaLabel ? (
          <View style={styles.pill}>
            <T size={11.5} weight="semibold">
              {banner.ctaLabel}
            </T>
            <Icon as={ChevronRight} size={13} strokeWidth={2.4} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function Dots({ count, active }: { count: number; active: number }) {
  if (count < 2) return null;
  return (
    <View style={styles.dots}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i === active ? styles.dotOn : null]} />
      ))}
    </View>
  );
}

/** Info strip (tint background, deep text). */
export function InfoStrip({
  icon,
  text,
  dark = false,
}: {
  icon: LucideIcon;
  text: string;
  dark?: boolean;
}) {
  return (
    <View style={[styles.strip, dark ? { backgroundColor: colors.ink } : null]}>
      <Icon as={icon} size={15} color={dark ? colors.orange : colors.deep} strokeWidth={2.4} />
      <T
        size={12}
        weight={dark ? 'regular' : 'semibold'}
        color={dark ? colors.pure : colors.deep}
        style={{ flexShrink: 1 }}
      >
        {text}
      </T>
    </View>
  );
}

/** Line-height-free style for a placeholder skeleton block. */
export function Skeleton({ style }: { style: ViewStyle }) {
  return <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg }, style]} />;
}

export const fontFamily = font;

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  cat: { alignItems: 'center', gap: 3 },
  catTile: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 14,
    backgroundColor: colors.tint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  catCut: { width: '86%', height: '86%' },
  catLabel: { textAlign: 'center', lineHeight: 13 },
  secH: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  circleBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartbar: {
    position: 'absolute',
    left: 10,
    right: 10,
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 8,
    gap: 8,
    zIndex: 10,
    ...shadow.orange,
  },
  thumbs: { flexDirection: 'row' },
  thumb: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.pure,
    borderWidth: 2,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: 26, height: 26 },
  go: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(0,0,0,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  dim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.dim },
  sheet: {
    maxHeight: '100%',
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0,0,0,0.15)',
    marginBottom: 14,
  },
  grabberCompact: { width: 36, backgroundColor: 'rgba(0,0,0,0.18)', marginBottom: 10 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  sheetHeadCompact: { alignItems: 'center', paddingHorizontal: 14, marginBottom: 12 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  ring: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.pure,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  ring4: { borderRadius: 18, borderWidth: 4, borderColor: 'transparent', margin: -4 },
  ring4On: { borderColor: colors.focusRing },
  field: {
    height: 54,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.pure,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  fieldCompact: { height: 46, borderRadius: 12 },
  fieldFocus: { borderWidth: 2, borderColor: colors.orange },
  input: { flex: 1, fontFamily: font.medium, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  bn: { height: 116, borderRadius: 16, overflow: 'hidden' },
  story: { height: 130, borderRadius: 16, overflow: 'hidden' },
  bnText: { position: 'absolute', left: 14, top: 12, width: 190 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.pure,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  dots: { flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.15)' },
  dotOn: { width: 18, backgroundColor: colors.orange },
  strip: {
    backgroundColor: colors.tint,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
});
