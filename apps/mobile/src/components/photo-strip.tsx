import { Image } from 'expo-image';
import { ImagePlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MAX_PHOTOS, pickPhotos, type PreparedPhoto } from '@/lib/photos';
import { colors, radius } from '@/theme/tokens';
import { Icon, T } from './ui';

/** Up to three photos for a support message (decision 44), re-encoded on pick. */
export function PhotoStrip({
  photos,
  onChange,
  disabled = false,
}: {
  photos: PreparedPhoto[];
  onChange: (photos: PreparedPhoto[]) => void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remaining = MAX_PHOTOS - photos.length;

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const picked = await pickPhotos(remaining);
      if (picked.length) onChange([...photos, ...picked].slice(0, MAX_PHOTOS));
    } catch {
      setError('That photo could not be added. Try another one.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        {photos.map((photo, index) => (
          <View key={photo.uri} style={styles.thumb}>
            <Image source={{ uri: photo.uri }} style={styles.fill} contentFit="cover" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${index + 1}`}
              onPress={() => onChange(photos.filter((p) => p.uri !== photo.uri))}
              hitSlop={8}
              style={styles.remove}
            >
              <Icon as={X} size={14} color={colors.pure} />
            </Pressable>
          </View>
        ))}
        {remaining > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photo"
            accessibilityState={{ disabled: disabled || busy, busy }}
            disabled={disabled || busy}
            onPress={() => void add()}
            style={[styles.thumb, styles.add]}
            testID="add-photo"
          >
            <Icon as={ImagePlus} size={24} color={colors.deep} />
          </Pressable>
        ) : null}
      </View>
      <T size={12} color={error ? colors.deep : colors.ink2}>
        {error ?? `Up to ${MAX_PHOTOS} photos. Location and camera details are removed.`}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  fill: { width: '100%', height: '100%' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.orange,
    backgroundColor: colors.tint,
  },
});
