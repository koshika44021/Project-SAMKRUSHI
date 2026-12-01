import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar, Card, T } from '@/components/ui';
import { colors } from '@/theme/tokens';

/**
 * Attribution for the bundled photos (licences require it). Source list:
 * apps/mobile/assets/images/photos/CREDITS.md.
 */
const CREDITS = [
  {
    what: 'Market photo',
    title: 'Vegetable vendor at the Mapusa market in Goa, India',
    author: 'Fredericknoronha',
    licence: 'CC BY-SA 4.0',
  },
  {
    what: 'Fruit and vegetable basket',
    title: 'Fruit and vegetables basket',
    author: 'Unknown photographer',
    licence: 'Public domain',
  },
  {
    what: 'Farmer photo',
    title: 'An Indian farmer in his field of cauliflower (Mapillary)',
    author: 'ganeshdhamodkar @ Mapillary.com',
    licence: 'CC BY-SA 4.0',
  },
  {
    what: 'Vegetable basket',
    title: 'A basket of vegetables at Llanfair Show (geograph.org.uk)',
    author: 'Penny Mayes',
    licence: 'CC BY-SA 2.0',
  },
];

export default function CreditsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }}>
      <AppBar title="Image credits" onBack={() => router.back()} line />
      <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }}>
        <T size={13} color={colors.ink2} style={{ paddingHorizontal: 4 }}>
          Photos from Wikimedia Commons, used under the licences shown.
        </T>
        {CREDITS.map((c) => (
          <Card key={c.title} style={{ padding: 16, gap: 2 }}>
            <T size={15} weight="semibold">
              {c.what}
            </T>
            <T size={13} color={colors.ink2}>
              “{c.title}” by {c.author}
            </T>
            <T size={12} weight="medium" color={colors.deep}>
              {c.licence}
            </T>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
