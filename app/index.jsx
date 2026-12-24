import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { Button, TextInput, Text, Title } from 'react-native-paper';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { router } from 'expo-router';
import { AppError } from '../src/data/errors';
import { createProfile } from '../src/data/users';
import { auth, db } from '../src/firebase';
import { errorMessage } from '../src/messages';
import { useSession } from '../src/session';
import ErrorText from '../src/ui/ErrorText';

const AuthScreen = ({ email, setEmail, password, setPassword, isLogin, setIsLogin, handleAuthentication, username, setUsername, busy, problem }) => (
  <View style={styles.authContainer}>
    <Title style={styles.title}>{isLogin ? 'تسجيل الدخول' : 'إنشاء حساب'}</Title>
    {!isLogin && (
      <TextInput
        style={styles.input}
        label="اسم المستخدم"
        accessibilityLabel="اسم المستخدم"
        value={username}
        onChangeText={setUsername}
        mode="outlined"
      />
    )}
    <TextInput
      style={styles.input}
      label="البريد الإلكتروني"
      accessibilityLabel="البريد الإلكتروني"
      value={email}
      onChangeText={setEmail}
      mode="outlined"
      keyboardType="email-address"
      autoCapitalize="none"
    />
    <TextInput
      style={styles.input}
      label="كلمة المرور"
      accessibilityLabel="كلمة المرور"
      value={password}
      onChangeText={setPassword}
      secureTextEntry
      mode="outlined"
    />
    <ErrorText>{problem}</ErrorText>
    <Button mode="contained" onPress={handleAuthentication} disabled={busy} style={styles.button}>
      {isLogin ? 'تسجيل الدخول' : 'إنشاء حساب'}
    </Button>
    <Button onPress={() => setIsLogin(!isLogin)} style={styles.toggleButton}>
      {isLogin ? 'هل تحتاج إلى حساب؟ إنشاء حساب' : 'هل لديك حساب بالفعل؟ تسجيل الدخول'}
    </Button>
  </View>
);

const AuthenticatedScreen = ({ user, handleLogout, username, problem }) => (
  <View style={styles.authContainer}>
    <Title style={styles.title}>مرحبا, {username || 'User'}!</Title>
    <Text style={styles.emailText}>{user.email}</Text>
    <ErrorText>{problem}</ErrorText>
    <Button mode="contained" onPress={() => router.push('/chaletList')} style={styles.button}>
      انتقل إلى الشاشة الرئيسية
    </Button>
    <Button mode="contained" onPress={handleLogout} style={styles.logoutButton}>
      تسجيل الخروج
    </Button>
  </View>
);

const App = () => {
  const { user, username: savedUsername, loading } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const handleAuthentication = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        // Before the account is created, because the database refuses such a name afterwards.
        if (!username.trim()) throw new AppError('missing-username');
        if (username.trim().length > 100) throw new AppError('long-username');
        const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await createProfile(db, userCredential.user, username);
      }
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setPassword('');
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  if (loading) {
    return (
      <View style={styles.spinnerContainer}>
        <ActivityIndicator size="large" color="#6200ea" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {user ? (
        <AuthenticatedScreen user={user} handleLogout={handleLogout} username={savedUsername} problem={problem} />
      ) : (
        <AuthScreen
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          isLogin={isLogin}
          setIsLogin={(value) => {
            setProblem('');
            setIsLogin(value);
          }}
          handleAuthentication={handleAuthentication}
          username={username}
          setUsername={setUsername}
          busy={busy}
          problem={problem}
        />
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#f5f5f5',
  },
  authContainer: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    elevation: 3,
  },
  title: {
    fontSize: 24,
    marginBottom: 16,
    textAlign: 'center',
    color: '#6200ea',
  },
  input: {
    marginBottom: 16,
  },
  button: {
    marginTop: 16,
    backgroundColor: '#6200ea',
  },
  toggleButton: {
    marginTop: 16,
    color: '#6200ea',
  },
  emailText: {
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
  logoutButton: {
    marginTop: 20,
    backgroundColor: '#b00020',
  },
  spinnerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default App;
