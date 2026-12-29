// app/_layout.tsx
import React, { useCallback, useEffect, useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import notifee, { EventType } from '@notifee/react-native';
import { AppState, Platform, DeviceEventEmitter } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { startBackgroundLocationTracking, syncTracking } from '@/background/startLocationTracking';
import { initAudioMode } from '@/services/audioService';
import { setupNotificationChannel, setupNotificationCategories } from '@/services/notificationService';
import { addAlarmListener, stopAlarm, getActiveAlarmId, handleHardwareButton } from '@/services/alarmManagerService';
import { STOP_ALARM_ACTION } from '@/constants/values';

const ALARM_SCREEN = '/alarm-triggered';

// Prevent auto-hiding so we control when it goes away
SplashScreen.preventAutoHideAsync().catch(() => {});

Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
    }),
});

export default function RootLayout() {
    const router = useRouter();
    // The alarm whose screen is open, so several events for one alarm open it only once.
    const shownAlarmId = useRef<string | null>(null);

    const openAlarmScreen = useCallback((alarmId: string) => {
        if (shownAlarmId.current === alarmId) return;
        const alreadyOpen = shownAlarmId.current !== null;
        shownAlarmId.current = alarmId;
        const target = { pathname: ALARM_SCREEN, params: { alarmId } } as const;
        if (alreadyOpen) router.replace(target);
        else router.push(target);
    }, [router]);

    const openActiveAlarm = useCallback(async () => {
        const alarmId = await getActiveAlarmId();
        if (alarmId) openAlarmScreen(alarmId);
    }, [openAlarmScreen]);

    useEffect(() => {
        if (Platform.OS === 'android') {
            const sub = DeviceEventEmitter.addListener('hardwareButtonPress', handleHardwareButton);
            return () => sub.remove();
        }
    }, []);

    // An alarm starts or stops while the app is running
    useEffect(() => addAlarmListener((event) => {
        if (event.type === 'ring') openAlarmScreen(event.alarmId);
        else shownAlarmId.current = null; // its screen closes itself
    }), [openAlarmScreen]);

    // Alarm notification pressed while the app is open
    useEffect(() => notifee.onForegroundEvent(({ type, detail }) => {
        const alarmId = detail.notification?.data?.alarmId;
        if (typeof alarmId !== 'string') return;
        if (type === EventType.ACTION_PRESS && detail.pressAction?.id === STOP_ALARM_ACTION) {
            stopAlarm(alarmId);
        } else if (type === EventType.PRESS) {
            openActiveAlarm();
        }
    }), [openActiveAlarm]);

    // Fallback notification (expo-notifications) pressed
    useEffect(() => {
        const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
            const { alarmId } = response.notification.request.content.data;
            if (typeof alarmId !== 'string') return;
            if (response.actionIdentifier === STOP_ALARM_ACTION) stopAlarm(alarmId);
            else openActiveAlarm();
        });
        return () => subscription.remove();
    }, [openActiveAlarm]);

    // App comes back to the front
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (nextAppState) => {
            if (nextAppState !== 'active') return;
            openActiveAlarm();
            // The user may have just allowed location in the phone settings
            syncTracking({ refresh: true });
        });
        return () => subscription.remove();
    }, [openActiveAlarm]);

    useEffect(() => {
        const init = async () => {
            // App was opened by an alarm that rang while it was closed
            await openActiveAlarm();
            await SplashScreen.hideAsync().catch(() => {});

            try {
                await setupNotificationChannel();
                await setupNotificationCategories();
                await initAudioMode();

                // Never cover a ringing alarm with permission dialogs
                if (await getActiveAlarmId()) {
                    await syncTracking({ refresh: true });
                    return;
                }

                const { status } = await Notifications.requestPermissionsAsync();
                if (status !== 'granted') console.warn('[App] Notification permission not granted');

                const result = await startBackgroundLocationTracking();
                if (!result.success) console.error('[App] Failed to start tracking:', result.error);
            } catch (error) {
                console.error('[App] Initialization error:', error);
            }
        };
        init();
    }, [openActiveAlarm]);

    return (
        <SafeAreaProvider>
            <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}>
                <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="new-alarm" options={{ presentation: 'modal', headerShown: false }} />
                    <Stack.Screen name="alarm-triggered" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
                </Stack>
            </SafeAreaView>
        </SafeAreaProvider>
    );
}
