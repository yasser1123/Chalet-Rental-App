import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';

/** The phone's date picker has no browser version, so the web uses the browser's own date input. */
export default function DateField({ label, value, onChange }) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <input
        type="date"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        style={{ font: 'inherit', fontSize: 16, padding: 8, marginBottom: 16, alignSelf: 'center' }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 18,
    marginBottom: 8,
    writingDirection: 'rtl', // see ErrorText.jsx
  },
});
