import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { TextInput, Button, Switch, Text, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { addChalet } from '../src/data/chalets';
import { db } from '../src/firebase';
import { errorMessage, fieldMessage } from '../src/messages';
import ErrorText from '../src/ui/ErrorText';

const AddChaletScreen = () => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [resort, setResort] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const theme = useTheme();

  const handleAddChalet = async () => {
    setBusy(true);
    setErrors({});
    setProblem('');
    try {
      await addChalet(db, { name, description, price, resort, ownerContact, isPublic });
      if (router.canGoBack()) router.back();
      else router.replace('/chaletList');
    } catch (error) {
      if (error.code === 'invalid-form') setErrors(error.details);
      setProblem(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        label="اسم الشاليه"
        accessibilityLabel="اسم الشاليه"
        value={name}
        onChangeText={setName}
        mode="outlined"
        style={styles.input}
      />
      <ErrorText>{fieldMessage('name', errors.name)}</ErrorText>
      <TextInput
        label="المواصفات"
        accessibilityLabel="المواصفات"
        value={description}
        onChangeText={setDescription}
        mode="outlined"
        multiline
        numberOfLines={5}
        style={styles.input}
      />
      <ErrorText>{fieldMessage('description', errors.description)}</ErrorText>
      <TextInput
        label="السعر "
        accessibilityLabel="السعر"
        value={price}
        onChangeText={setPrice}
        keyboardType="numeric"
        mode="outlined"
        style={styles.input}
      />
      <ErrorText>{fieldMessage('price', errors.price)}</ErrorText>
      <TextInput
        label="المنتجع"
        accessibilityLabel="المنتجع"
        value={resort}
        onChangeText={setResort}
        mode="outlined"
        style={styles.input}
      />
      <ErrorText>{fieldMessage('resort', errors.resort)}</ErrorText>
      <TextInput
        label="رقم مالك الشاليه"
        accessibilityLabel="رقم مالك الشاليه"
        value={ownerContact}
        onChangeText={setOwnerContact}
        keyboardType="phone-pad"
        mode="outlined"
        style={styles.input}
      />
      <ErrorText>{fieldMessage('ownerContact', errors.ownerContact)}</ErrorText>
      <View style={styles.switchContainer}>
        <Text style={styles.label}>عام</Text>
        <Switch
          value={isPublic}
          onValueChange={setIsPublic}
          color={theme.colors.primary}
        />
      </View>
      <ErrorText>{problem}</ErrorText>
      <Button mode="contained" onPress={handleAddChalet} disabled={busy} style={styles.button}>
      إضافة شاليه
      </Button>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  input: {
    marginBottom: 12,
    width: '100%',
  },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  label: {
    fontSize: 18,
    marginRight: 8,
  },
  button: {
    marginTop: 20,
    width: '100%',
  },
});

export default AddChaletScreen;
