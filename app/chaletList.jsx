import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { Text, Button, Card, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { watchChalets } from '../src/data/chalets';
import { db } from '../src/firebase';
import { errorMessage } from '../src/messages';
import { useSession } from '../src/session';
import ErrorText from '../src/ui/ErrorText';

const ChaletList = () => {
  const { user, isAdmin, loading: loadingSession } = useSession();
  const [chalets, setChalets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const router = useRouter();
  const theme = useTheme();

  useEffect(() => {
    if (loadingSession || !user) return undefined;
    return watchChalets(
      db,
      isAdmin,
      (found) => {
        setChalets(found);
        setProblem('');
        setLoading(false);
      },
      (error) => {
        setProblem(errorMessage(error));
        setLoading(false);
      },
    );
  }, [loadingSession, user, isAdmin]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    
    <View style={styles.container}>
      <Text style={styles.title}>Chalets' List</Text>
      <ErrorText>{problem}</ErrorText>
      <FlatList
        data={chalets}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Card style={styles.chaletItem}>
            <Card.Content>
              <Text style={styles.chaletName}>الاسم: {item.name}</Text>
            </Card.Content>
            <Card.Actions>
              <Button onPress={() => router.push({ pathname: '/chalet/[id]', params: { id: item.id } })}>
                عرض التفاصيل
              </Button>
            </Card.Actions>
          </Card>
        )}
      />
      {isAdmin && (
        <Button mode="contained" onPress={() => router.push('/AddChalet')}>
          إضافة شاليه
        </Button>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chaletItem: {
    marginBottom: 12,
  },
  chaletName: {
    fontSize: 18,
  },
  title: {
    fontSize: 32,         // Larger font size
    fontWeight: 'bold',   // Make it bold
    color: '#2E86C1',     // Choose a primary color (adjust as needed)
    textAlign: 'center',  // Center the text
    marginVertical: 20,   // Add some spacing around the title
  },
});

export default ChaletList;
