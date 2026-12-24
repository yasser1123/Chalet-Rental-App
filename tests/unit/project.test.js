// Small checks on the project itself, each for a mistake it once had.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const filesIn = (folder) =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return filesIn(path);
    return /\.jsx?$/.test(name) ? [path] : [];
  });
const read = (path) => readFileSync(path, 'utf8');
const appFiles = [...filesIn('app'), ...filesIn('src')];
const { dependencies, devDependencies } = JSON.parse(read('package.json'));

test('every file in app/ is a screen, because the router turns each of them into a page', () => {
  filesIn('app').forEach((path) => expect({ path, screen: /^export default /m.test(read(path)) }).toEqual({ path, screen: true }));
});

test('Firebase is started in one place', () => {
  const starting = appFiles.filter((path) => /\b(initializeApp|initializeAuth|getAuth|getFirestore)\(/.test(read(path)));
  expect(starting).toEqual([join('src', 'firebase.js')]);
});

test('nobody is an admin because of an email address', () => {
  [...appFiles, 'firestore.rules'].forEach((path) => expect({ path, found: /@gmail\.com/.test(read(path)) }).toEqual({ path, found: false }));
});

const importedPackages = (paths) =>
  new Set(
    paths
      .flatMap((path) => [...read(path).matchAll(/(?:from|require\()\s*['"]([^'".][^'"]*)['"]/g)].map((match) => match[1]))
      .filter((name) => !name.startsWith('node:'))
      .map((name) => name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/')),
  );

test('every package the app imports is listed in package.json', () => {
  const missing = [...importedPackages(appFiles)].filter((name) => !dependencies[name]);
  expect(missing).toEqual([]);
});

test('every package the scripts and tests import is listed too', () => {
  const listed = { ...dependencies, ...devDependencies };
  const missing = [...importedPackages([...filesIn('scripts'), ...filesIn('tests')])].filter((name) => !listed[name]);
  expect(missing).toEqual([]);
});

test('no package is listed that nothing uses', () => {
  // Expo and its router load these themselves.
  const loadedByExpo = ['expo', 'expo-constants', 'expo-linking', 'expo-status-bar', 'react', 'react-dom', 'react-native-safe-area-context', 'react-native-screens', 'react-native-web'];
  const imported = importedPackages(appFiles);
  expect(Object.keys(dependencies).filter((name) => !imported.has(name) && !loadedByExpo.includes(name))).toEqual([]);
});
