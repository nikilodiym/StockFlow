// Native modules are not available under Jest: use the in-memory mock shipped with AsyncStorage.
jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
