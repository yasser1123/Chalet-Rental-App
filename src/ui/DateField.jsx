import { useState } from 'react';
import { StyleSheet } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Button, Text } from 'react-native-paper';
import { dateKeyOf, dateOf } from '../domain/dates';

/** A date on a phone. `value` and `onChange` use plain text like '2027-01-31'. DateField.web.jsx is the browser version. */
export default function DateField({ label, value, onChange }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <Button onPress={() => setOpen(true)}>{dateOf(value).toDateString()}</Button>
      {open && (
        <DateTimePicker
          value={dateOf(value)}
          mode="date"
          display="default"
          onChange={(event, picked) => {
            setOpen(false);
            if (event.type === 'set' && picked) onChange(dateKeyOf(picked));
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 18,
    marginBottom: 8,
  },
});
