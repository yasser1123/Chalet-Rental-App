import React, { useEffect, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Text, Button, Card, useTheme } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import { cancelBooking, watchReservations } from '../src/data/bookings';
import { dateOf } from '../src/domain/dates';
import { db } from '../src/firebase';
import { errorMessage } from '../src/messages';
import { useSession } from '../src/session';
import { confirm, tell } from '../src/ui/dialogs';
import ErrorText from '../src/ui/ErrorText';

const ChaletReservationsScreen = () => {
  const { chaletId } = useLocalSearchParams();
  const { user, loading: loadingSession } = useSession();
  const [reservations, setReservations] = useState(null); // null: not loaded yet
  const [problem, setProblem] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const theme = useTheme();

  useEffect(() => {
    if (loadingSession || !user) return undefined;
    return watchReservations(
      db,
      chaletId,
      (found) => {
        setReservations(found);
        setProblem('');
      },
      (error) => setProblem(errorMessage(error)),
    );
  }, [chaletId, loadingSession, user]);

  const deleteReservation = async (reservationId) => {
    const sure = await confirm('حذف الحجز', 'هل أنت متأكد أنك تريد حذف هذا الحجز؟', 'حذف', 'إلغاء');
    if (!sure) return;
    setCancelling(reservationId);
    setProblem('');
    try {
      await cancelBooking(db, chaletId, reservationId);
      tell('نجاح', 'تم حذف الحجز بنجاح.');
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setCancelling(null);
    }
  };

  const renderItem = ({ item }) => (
    <Card style={styles.item}>
      <Card.Content>
        <Text style={styles.text}>تاريخ البداية: {dateOf(item.checkIn).toDateString()}</Text>
        <Text style={styles.text}>تاريخ النهاية: {dateOf(item.checkOut).toDateString()}</Text>
        <Text style={styles.text}>اسم العميل: {item.customerName}</Text>
        <Text style={styles.text}>هاتف العميل: {item.customerPhone}</Text>
        <Text style={styles.text}>عدد الأشخاص: {item.numberOfPeople}</Text>
        <Text style={styles.text}>ملاحظات: {item.notes}</Text>
      </Card.Content>
      <Card.Actions>
        <Button
          mode="contained"
          onPress={() => deleteReservation(item.id)}
          disabled={cancelling !== null}
          color={theme.colors.error}
        >
          حذف الحجز
        </Button>
      </Card.Actions>
    </Card>
  );

  return (
    <View style={styles.container}>
      <ErrorText>{problem}</ErrorText>
      {reservations?.length === 0 ? (
        <Text style={styles.noReservationsText}>لا توجد حجوزات لهذا الشاليه.</Text>
      ) : (
        <FlatList
          data={reservations}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContainer}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  noReservationsText: {
    fontSize: 18,
    textAlign: 'center',
    marginTop: 20,
  },
  listContainer: {
    padding: 16,
  },
  item: {
    marginBottom: 16,
  },

});

export default ChaletReservationsScreen;
