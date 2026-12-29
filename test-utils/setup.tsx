// test-utils/setup.tsx
// Replaces native modules with the simulated phone. Loaded before every test file.
/* eslint-disable @typescript-eslint/no-require-imports */

const getPhone = () => (require('./phone') as typeof import('./phone')).phone;
(globalThis as any).__getPhone = getPhone;

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('expo-task-manager', () => {
    const phone = (globalThis as any).__getPhone();
    return {
        defineTask: (name: string, task: any) => { phone.tasks[name] = task; },
        isTaskDefined: (name: string) => name in phone.tasks,
        getTaskOptionsAsync: async () => ({ regions: phone.regions ?? undefined }),
    };
});

jest.mock('expo-location', () => {
    const phone = (globalThis as any).__getPhone();
    const permission = (granted: boolean) => ({ granted, status: granted ? 'granted' : 'denied' });
    const foreground = async () => permission(phone.permissions.foreground);
    const background = async () => permission(phone.permissions.background);
    const position = async () => (phone.position ? { coords: phone.position, timestamp: Date.now() } : null);
    return {
        Accuracy: { Balanced: 3, High: 4, Highest: 5 },
        GeofencingEventType: { Enter: 1, Exit: 2 },
        getForegroundPermissionsAsync: foreground,
        requestForegroundPermissionsAsync: foreground,
        getBackgroundPermissionsAsync: background,
        requestBackgroundPermissionsAsync: background,
        hasServicesEnabledAsync: async () => phone.locationOn,
        getLastKnownPositionAsync: position,
        getCurrentPositionAsync: async () => {
            const current = await position();
            if (!current) throw new Error('No location');
            return current;
        },
        watchPositionAsync: async () => ({ remove: () => {} }),
        hasStartedLocationUpdatesAsync: async () => !!phone.tracking,
        startLocationUpdatesAsync: jest.fn(async (_name: string, options: any) => { phone.tracking = options; }),
        stopLocationUpdatesAsync: jest.fn(async () => { phone.tracking = null; }),
        hasStartedGeofencingAsync: async () => !!phone.regions,
        startGeofencingAsync: jest.fn(async (_name: string, regions: any) => { phone.regions = regions; }),
        stopGeofencingAsync: jest.fn(async () => { phone.regions = null; }),
    };
});

jest.mock('expo-av', () => {
    const phone = (globalThis as any).__getPhone();
    return {
        Audio: {
            setAudioModeAsync: jest.fn(async () => {}),
            Sound: {
                createAsync: jest.fn(async () => {
                    if (!phone.soundWorks) throw new Error('No audio');
                    const sound = {
                        getStatusAsync: async () => ({ isLoaded: true, isPlaying: phone.playing.has(sound) }),
                        playAsync: async () => { phone.playing.add(sound); return { isLoaded: true, isPlaying: true }; },
                        stopAsync: async () => { phone.playing.delete(sound); },
                        unloadAsync: async () => { phone.playing.delete(sound); },
                        setOnPlaybackStatusUpdate: () => {},
                    };
                    return { sound };
                }),
            },
        },
    };
});

jest.mock('@notifee/react-native', () => {
    const phone = (globalThis as any).__getPhone();
    // The library's real rule, which a pattern starting with 0 used to break
    const { isValidVibratePattern } = jest.requireActual('@notifee/react-native/dist/validators/validate');
    return {
        __esModule: true,
        default: {
            createChannel: jest.fn(async (channel: any) => {
                if (!isValidVibratePattern(channel.vibrationPattern)) throw new Error('bad vibrationPattern');
                return channel.id;
            }),
            displayNotification: jest.fn(async (notification: any) => {
                phone.notifications.push(notification);
                return 'id';
            }),
            cancelAllNotifications: jest.fn(async () => { phone.notifications = []; }),
            onForegroundEvent: () => () => {},
            onBackgroundEvent: (handler: any) => { phone.onNotificationInBackground = handler; },
        },
        EventType: { PRESS: 1, ACTION_PRESS: 2 },
        AndroidImportance: { HIGH: 4 },
        AndroidCategory: { ALARM: 'alarm' },
        AndroidFlags: { FLAG_INSISTENT: 4 },
        AndroidVisibility: { PUBLIC: 1 },
    };
});

jest.mock('expo-notifications', () => {
    const phone = (globalThis as any).__getPhone();
    const permission = async () => ({
        granted: phone.permissions.notifications,
        status: phone.permissions.notifications ? 'granted' : 'denied',
    });
    return {
        setNotificationHandler: () => {},
        getPermissionsAsync: permission,
        requestPermissionsAsync: permission,
        setNotificationChannelAsync: async () => {},
        setNotificationCategoryAsync: async () => {},
        addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
        scheduleNotificationAsync: jest.fn(async (request: any) => {
            phone.notifications.push(request.content);
            return 'id';
        }),
        dismissAllNotificationsAsync: jest.fn(async () => {}),
        AndroidNotificationPriority: { MAX: 'max' },
        AndroidImportance: { MAX: 5 },
        AndroidNotificationVisibility: { PUBLIC: 1 },
    };
});

jest.mock('expo-battery', () => ({
    isBatteryOptimizationEnabledAsync: async () => (globalThis as any).__getPhone().batteryOptimized,
}));

jest.mock('expo-intent-launcher', () => ({
    ActivityAction: {
        REQUEST_IGNORE_BATTERY_OPTIMIZATIONS: 'android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
        IGNORE_BATTERY_OPTIMIZATION_SETTINGS: 'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS',
    },
    startActivityAsync: jest.fn(async (action: string) => {
        const phone = (globalThis as any).__getPhone();
        phone.openedSettings.push(action);
        phone.batteryOptimized = false; // the user taps Allow
    }),
}));

jest.mock('@maplibre/maplibre-react-native', () => {
    const { View } = require('react-native');
    const Stub = ({ children }: any) => <View>{children}</View>;
    return { Map: Stub, Camera: () => null, UserLocation: () => null, Marker: Stub, GeoJSONSource: Stub, Layer: () => null };
});

jest.mock('expo-splash-screen', () => ({
    preventAutoHideAsync: async () => {},
    hideAsync: async () => {},
}));
