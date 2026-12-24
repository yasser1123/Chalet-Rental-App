import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { Stack, router, useSegments } from 'expo-router';
import { SessionProvider, useSession } from '../src/session';

I18nManager.forceRTL(true);
I18nManager.allowRTL(true);
// The two lines above do nothing in a browser, where the page itself has a language and a direction.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
}

const Screens = () => {
  const { user, loading } = useSession();
  const onSignInScreen = useSegments().length === 0;

  // Every other screen needs someone who is signed in, also when it is opened by a link.
  useEffect(() => {
    if (!loading && !user && !onSignInScreen) router.replace('/');
  }, [loading, user, onSignInScreen]);

  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="chaletList" options={{ title: 'قائمة الشاليهات' }} />
      <Stack.Screen name="chalet/[id]" options={{ title: 'تفاصيل الشاليه' }} />
      <Stack.Screen name="submitReservationScreen" options={{ title: 'تقديم الحجز' }} />
      <Stack.Screen name="chaletReservationsScreen" options={{ title: 'حجوزات الشاليه' }} />
      <Stack.Screen name="AddChalet" options={{ title: 'إضافة شاليه' }} />
    </Stack>
  );
};

const RootLayout = () => (
  <PaperProvider>
    <SessionProvider>
      <Screens />
    </SessionProvider>
  </PaperProvider>
);

export default RootLayout;
