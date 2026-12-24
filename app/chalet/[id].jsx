import React, { useState, useEffect } from 'react';
import { View, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { TextInput, Button, Switch, Text, useTheme } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Calendar } from 'react-native-calendars';
import { watchBookedNights } from '../../src/data/bookings';
import { deleteChalet, updateChalet, watchChalet, watchOwnerContact } from '../../src/data/chalets';
import { db } from '../../src/firebase';
import { errorMessage, fieldMessage } from '../../src/messages';
import { useSession } from '../../src/session';
import { confirm, tell } from '../../src/ui/dialogs';
import ErrorText from '../../src/ui/ErrorText';

const ChaletDetailScreen = () => {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { user, isAdmin, isStaff, loading: loadingSession } = useSession();
  const [chalet, setChalet] = useState(null);
  const [ownerContact, setOwnerContact] = useState('');
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editedDescription, setEditedDescription] = useState('');
  const [editedPrice, setEditedPrice] = useState('');
  const [editedResort, setEditedResort] = useState('');
  const [editedOwnerContact, setEditedOwnerContact] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [markedDates, setMarkedDates] = useState({});
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    if (loadingSession || !user) return undefined;
    const showProblem = (error) => {
      setProblem(errorMessage(error));
      setLoading(false);
    };
    const stops = [
      watchChalet(
        db,
        id,
        (found) => {
          setChalet(found);
          setLoading(false);
        },
        showProblem,
      ),
      watchBookedNights(
        db,
        id,
        (nights) => {
          const marked = {};
          Object.keys(nights).forEach((night) => {
            marked[night] = { selected: true, selectedColor: '#6200ea', accessibilityLabel: 'محجوز' };
          });
          setMarkedDates(marked);
        },
        showProblem,
      ),
    ];
    if (isStaff) stops.push(watchOwnerContact(db, id, setOwnerContact, showProblem));
    return () => stops.forEach((stop) => stop());
  }, [id, loadingSession, user, isStaff]);

  const startEditing = () => {
    setEditedDescription(chalet.description);
    setEditedPrice(chalet.price.toString());
    setEditedResort(chalet.resort);
    setEditedOwnerContact(ownerContact);
    setIsPublic(chalet.isPublic);
    setErrors({});
    setProblem('');
    setIsEditing(true);
  };

  const handleSaveButtonPress = async () => {
    setBusy(true);
    setErrors({});
    setProblem('');
    try {
      await updateChalet(db, chalet.id, {
        name: chalet.name,
        description: editedDescription,
        price: editedPrice,
        resort: editedResort,
        ownerContact: editedOwnerContact,
        isPublic,
      });
      setIsEditing(false);
      tell('نجاح', 'تم حفظ تفاصيل الشاليه بنجاح!');
    } catch (error) {
      if (error.code === 'invalid-form') setErrors(error.details);
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const sure = await confirm(
      'حذف الشاليه',
      'هل أنت متأكد من أنك تريد حذف هذا الشاليه؟ سيتم حذف كل حجوزاته أيضًا.',
      'حذف',
      'الغاء',
    );
    if (!sure) return;
    setBusy(true);
    setProblem('');
    try {
      await deleteChalet(db, chalet.id);
      if (router.canGoBack()) router.back();
      else router.replace('/chaletList');
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.spinnerContainer}>
        <ActivityIndicator size="large" color="#0000ff" />
      </View>
    );
  }

  if (!chalet) {
    return (
      <View style={styles.container}>
        <Text>لم يتم العثور على الشاليه</Text>
        <ErrorText>{problem}</ErrorText>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {isEditing ? (
        <>
          <TextInput
            label="اسم الشاليه"
            accessibilityLabel="اسم الشاليه"
            value={chalet.name}
            mode="outlined"
            style={styles.input}
            editable={false}
            textAlign="right"
          />
          <TextInput
            label="الوصف"
            accessibilityLabel="الوصف"
            value={editedDescription}
            onChangeText={setEditedDescription}
            mode="outlined"
            multiline
            numberOfLines={5}
            style={styles.input}
            textAlign="right"
          />
          <ErrorText>{fieldMessage('description', errors.description)}</ErrorText>
          <TextInput
            label="السعر (EGP)"
            accessibilityLabel="السعر (EGP)"
            value={editedPrice}
            onChangeText={setEditedPrice}
            keyboardType="numeric"
            mode="outlined"
            style={styles.input}
            textAlign="right"
          />
          <ErrorText>{fieldMessage('price', errors.price)}</ErrorText>
          <TextInput
            label="القرية"
            accessibilityLabel="القرية"
            value={editedResort}
            onChangeText={setEditedResort}
            mode="outlined"
            style={styles.input}
            textAlign="right"
          />
          <ErrorText>{fieldMessage('resort', errors.resort)}</ErrorText>
          <TextInput
            label="رقم المالك"
            accessibilityLabel="رقم المالك"
            value={editedOwnerContact}
            onChangeText={setEditedOwnerContact}
            keyboardType="phone-pad"
            mode="outlined"
            style={styles.input}
            textAlign="right"
          />
          <ErrorText>{fieldMessage('ownerContact', errors.ownerContact)}</ErrorText>
          <View style={styles.switchContainer}>
            <Text style={styles.label}>عام:</Text>
            <Switch
              value={isPublic}
              onValueChange={setIsPublic}
              color={theme.colors.primary}
            />
          </View>
          <Button mode="contained" onPress={handleSaveButtonPress} disabled={busy} style={styles.button}>
            حفظ التغييرات
          </Button>
        </>
      ) : (
        <>
          <TextInput
            label="اسم الشاليه"
            accessibilityLabel="اسم الشاليه"
            value={chalet.name}
            mode="outlined"
            style={styles.input}
            editable={false}
            textAlign="right"
          />
          <TextInput
            label="الوصف"
            accessibilityLabel="الوصف"
            value={chalet.description}
            mode="outlined"
            multiline
            numberOfLines={5}
            style={styles.input}
            editable={false}
            textAlign="right"
          />
          <TextInput
            label="السعر (EGP)"
            accessibilityLabel="السعر (EGP)"
            value={chalet.price.toString()}
            mode="outlined"
            style={styles.input}
            editable={false}
            textAlign="right"
          />
          <TextInput
            label="القرية"
            accessibilityLabel="القرية"
            value={chalet.resort}
            mode="outlined"
            style={styles.input}
            editable={false}
            textAlign="right"
          />
          {isStaff && (
            <TextInput
              label="رقم المالك"
              accessibilityLabel="رقم المالك"
              value={ownerContact}
              mode="outlined"
              style={styles.input}
              editable={false}
              textAlign="right"
            />
          )}
          <View style={styles.switchContainer}>
            <Text style={styles.label}>عام:</Text>
            <Switch
              value={chalet.isPublic}
              disabled
            />
          </View>
        </>
      )}
      {isAdmin && !isEditing && (
        <View style={styles.buttonContainer}>
          <Button mode="contained" onPress={startEditing} disabled={busy} style={styles.button}>
            تعديل
          </Button>
          <Button mode="contained" onPress={handleDelete} disabled={busy} buttonColor="#b00020" style={styles.button}>
            حذف الشاليه
          </Button>
        </View>
      )}
      <ErrorText>{problem}</ErrorText>
      <Calendar testID="calendar" markedDates={markedDates} />
      {isStaff ? (
        <>
          <Button
            mode="contained"
            onPress={() => router.push({ pathname: '/submitReservationScreen', params: { chaletId: chalet.id } })}
            style={styles.button}
          >
            تقديم حجز
          </Button>
          <Button
            mode="contained"
            onPress={() => router.push({ pathname: '/chaletReservationsScreen', params: { chaletId: chalet.id } })}
            style={styles.button}
          >
            عرض الحجوزات
          </Button>
        </>
      ) : (
        <Text style={styles.staffOnly}>الحجز متاح لفريق العمل فقط.</Text>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 16,
    backgroundColor: '#fff',
  },
  input: {
    marginBottom: 10,
    textAlign: 'right', 
  },
  button: {
    marginBottom: 10,
  },
  spinnerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonContainer: {
    flexDirection: 'col',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  label: {
    marginRight: 10,
    textAlign: 'right',
  },
  staffOnly: {
    textAlign: 'center',
    marginTop: 10,
  },
});

export default ChaletDetailScreen;
