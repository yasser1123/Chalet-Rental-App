import { HelperText } from 'react-native-paper';

/** A message under a field or above a button. Takes no space when there is nothing to say. */
export default function ErrorText({ children }) {
  if (!children) return null;
  return (
    <HelperText type="error" padding="none" accessibilityRole="alert" style={{ fontSize: 14 }}>
      {children}
    </HelperText>
  );
}
