import React, { useState } from 'react';
import { StyleSheet, ScrollView } from 'react-native';
import { TextInput, Button } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { bookStay } from '../src/data/bookings';
import { addDays, dateKeyOf } from '../src/domain/dates';
import { db } from '../src/firebase';
import { errorMessage, fieldMessage } from '../src/messages';
import { useSession } from '../src/session';
import DateField from '../src/ui/DateField';
import { tell } from '../src/ui/dialogs';
import ErrorText from '../src/ui/ErrorText';

const SubmitReservationScreen = () => {
  const { chaletId } = useLocalSearchParams();
  const router = useRouter();
  const { user } = useSession();
  const today = dateKeyOf(new Date());
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState(addDays(today, 1));
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [numberOfPeople, setNumberOfPeople] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const handleReservation = async () => {
    setBusy(true);
    setErrors({});
    setProblem('');
    try {
      await bookStay(db, user.uid, chaletId, { checkIn, checkOut, customerName, customerPhone, numberOfPeople, notes });
      tell('نجاح', 'تم تقديم الحجز بنجاح!');
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/chalet/[id]', params: { id: chaletId } });
    } catch (error) {
      if (error.code === 'invalid-form') setErrors(error.details);
      setProblem(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <DateField label="تاريخ بداية الإيجار:" value={checkIn} onChange={setCheckIn} />
      <ErrorText>{fieldMessage('checkIn', errors.checkIn)}</ErrorText>

      <DateField label="تاريخ نهاية الإيجار:" value={checkOut} onChange={setCheckOut} />
      <ErrorText>{fieldMessage('checkOut', errors.checkOut)}</ErrorText>

      <TextInput
        label="اسم العميل"
        accessibilityLabel="اسم العميل"
        value={customerName}
        onChangeText={setCustomerName}
        mode="outlined"
        style={styles.input}
        textAlign="right"
      />
      <ErrorText>{fieldMessage('customerName', errors.customerName)}</ErrorText>

      <TextInput
        label="رقم هاتف العميل"
        accessibilityLabel="رقم هاتف العميل"
        value={customerPhone}
        onChangeText={setCustomerPhone}
        keyboardType="phone-pad"
        mode="outlined"
        style={styles.input}
        textAlign="right"
      />
      <ErrorText>{fieldMessage('customerPhone', errors.customerPhone)}</ErrorText>

      <TextInput
        label="عدد الأشخاص"
        accessibilityLabel="عدد الأشخاص"
        value={numberOfPeople}
        onChangeText={setNumberOfPeople}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
        textAlign="right"
      />
      <ErrorText>{fieldMessage('numberOfPeople', errors.numberOfPeople)}</ErrorText>

      <TextInput
        label="ملاحظات"
        accessibilityLabel="ملاحظات"
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={5}
        mode="outlined"
        style={[styles.input, styles.notes]}
        textAlign="right"
      />
      <ErrorText>{fieldMessage('notes', errors.notes)}</ErrorText>

      <ErrorText>{problem}</ErrorText>
      <Button mode="contained" onPress={handleReservation} disabled={busy} style={styles.button}>
        {busy ? 'جاري الحفظ...' : 'تقديم الحجز'}
      </Button>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    textAlign: "right",
  },
  input: {
    marginBottom: 16,
    textAlign: 'right', 
  },
  notes: {
    height: 100,
    textAlignVertical: 'top',
    textAlign: 'right', 
  },
  button: {
    marginTop: 16,
  },
});

export default SubmitReservationScreen;
