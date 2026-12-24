// The tests run in Egyptian time, wherever the computer is: that is where the dates went wrong.
process.env.TZ = 'Africa/Cairo';

const node = {
  testEnvironment: 'node',
  transform: { '\\.jsx?$': 'babel-jest' },
};

module.exports = {
  projects: [
    { ...node, displayName: 'unit', testMatch: ['<rootDir>/tests/unit/**/*.test.js'] },
    { preset: 'jest-expo', displayName: 'screens', testMatch: ['<rootDir>/tests/screens/**/*.test.jsx'] },
    // These need the Firestore emulator: npm run test:emulator
    { ...node, displayName: 'emulator', testMatch: ['<rootDir>/tests/emulator/**/*.test.js'] },
  ],
  testTimeout: 60000,
};
