import { Alert, Platform } from 'react-native';

// React Native's Alert does nothing in a browser, so the web version uses the browser's own dialogs.

export function tell(title, message) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(title, message);
}

/** Asks before something that cannot be undone. Resolves to true or false. */
export function confirm(title, message, yes, no) {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: no, style: 'cancel', onPress: () => resolve(false) },
        { text: yes, style: 'destructive', onPress: () => resolve(true) },
      ],
      { onDismiss: () => resolve(false) },
    );
  });
}
