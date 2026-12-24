import { HelperText } from 'react-native-paper';

/** A message under a field or above a button. Takes no space when there is nothing to say. */
export default function ErrorText({ children }) {
  if (!children) return null;
  // The direction is set here because a browser does not know the app's I18nManager setting, and then
  // the full stop stands on the wrong side of the sentence.
  return (
    <HelperText type="error" padding="none" accessibilityRole="alert" style={{ fontSize: 14, writingDirection: 'rtl' }}>
      {children}
    </HelperText>
  );
}
