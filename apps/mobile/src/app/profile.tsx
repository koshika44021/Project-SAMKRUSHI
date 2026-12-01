import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field } from '@/components/blocks';
import { AppBar, Button, T } from '@/components/ui';
import { useSession } from '@/features/data/auth';
import { useProfile, useUpdateProfile } from '@/features/data/queries';
import { displayPhone } from '@/lib/format';
import { colors } from '@/theme/tokens';

/** Edit profile (ANDROID §4.9): name and optional email; the phone is the sign-in identity. */
export default function ProfileScreen() {
  const { session } = useSession();
  const profile = useProfile(Boolean(session));
  if (session && profile.isLoading)
    return <View style={{ flex: 1, backgroundColor: colors.white }} />;
  // Keyed on the loaded profile: the form starts from the saved values.
  return <ProfileForm key={profile.dataUpdatedAt} />;
}

function ProfileForm() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const profile = useProfile(Boolean(session));
  const update = useUpdateProfile();
  const [name, setName] = useState(profile.data?.fullName ?? '');
  const [email, setEmail] = useState(profile.data?.email ?? '');
  const [error, setError] = useState<{ name?: string; email?: string }>({});

  const save = () => {
    if (!name.trim()) {
      setError({ name: 'Enter your name' });
      return;
    }
    update.mutate(
      { fullName: name, email },
      {
        onSuccess: () => router.back(),
        onError: (e) => {
          const msg = String((e as { message?: string }).message ?? '');
          if (msg.toLowerCase().includes('email'))
            setError({ email: 'Enter a valid email address' });
          else Alert.alert('Could not save', 'Please check your connection and try again.');
        },
      },
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top }}
      behavior="height"
    >
      <AppBar title="Your profile" onBack={() => router.back()} line />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Field
          label="Name"
          value={name}
          onChangeText={(v) => (setName(v), setError({}))}
          error={error.name}
          autoComplete="name"
          testID="profile-name"
        />
        <Field
          label="Email (optional)"
          value={email}
          onChangeText={(v) => (setEmail(v), setError({}))}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={error.email}
        />
        <View>
          <T size={12} weight="medium" color={colors.ink2}>
            Mobile number
          </T>
          <T size={15} weight="medium" style={{ marginTop: 6 }}>
            {displayPhone(profile.data?.phone ?? session?.user.phone ?? null)}
          </T>
          <T size={12} color={colors.ink2} style={{ marginTop: 2 }}>
            You sign in with this number, so it can&apos;t be changed here.
          </T>
        </View>
      </ScrollView>
      <View style={{ padding: 16, paddingBottom: insets.bottom + 10 }}>
        <Button label="Save" loading={update.isPending} onPress={save} testID="profile-save" />
      </View>
    </KeyboardAvoidingView>
  );
}
