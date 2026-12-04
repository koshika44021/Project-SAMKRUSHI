import { SUPPORT_ATTACHMENT_POLICY } from '@samkrushi/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/**
 * Support photos (decision 44, ADR-0016). Gallery only (Android photo picker,
 * no storage or camera permission). Every photo is re-encoded to JPEG here,
 * which drops EXIF/GPS metadata, and scaled so it stays well under the size
 * limit. The server still checks and strips metadata when it is attached.
 */
export interface PreparedPhoto {
  uri: string;
  width: number;
  height: number;
}

const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.8;

/** Long edge capped at MAX_EDGE; smaller photos keep their size. */
export function fitWithin(width: number, height: number, max = MAX_EDGE) {
  if (width <= max && height <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

export async function pickPhotos(remaining: number): Promise<PreparedPhoto[]> {
  if (remaining <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: remaining > 1,
    selectionLimit: remaining,
    quality: 1,
    exif: false,
  });
  if (result.canceled) return [];
  const prepared: PreparedPhoto[] = [];
  for (const asset of result.assets.slice(0, remaining)) {
    const context = ImageManipulator.manipulate(asset.uri);
    const size = fitWithin(asset.width, asset.height);
    if (size) context.resize(size);
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
    prepared.push({ uri: saved.uri, width: saved.width, height: saved.height });
  }
  return prepared;
}

export const MAX_PHOTOS = SUPPORT_ATTACHMENT_POLICY.maxPerMessage;
