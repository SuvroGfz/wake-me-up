// services/notificationService.ts
import * as Notifications from 'expo-notifications';
import notifee, {
    AndroidImportance,
    AndroidCategory,
    AndroidFlags,
    AndroidVisibility,
} from '@notifee/react-native';
import { Platform } from 'react-native';
import { Alarm } from '@/models/Alarm';
import { ALARM_NOTIFICATION_CHANNEL, STOP_ALARM_ACTION } from '@/constants/values';

const ALARM_CATEGORY = 'alarm-triggered';
// Notifee rejects patterns containing 0 or with an odd number of values.
const VIBRATION_PATTERN = [300, 400, 300, 400];

/**
 * Setup notification channel for Android (expo-notifications, used only as a fallback)
 */
export const setupNotificationChannel = async (): Promise<void> => {
    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(ALARM_NOTIFICATION_CHANNEL, {
            name: 'Location Alarms',
            importance: Notifications.AndroidImportance.MAX,
            sound: 'default',
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#dc2626',
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            bypassDnd: true,
            enableLights: true,
            enableVibrate: true,
        });
    }
};

/**
 * Setup notification categories with actions
 */
export const setupNotificationCategories = async (): Promise<void> => {
    if (Platform.OS === 'ios') {
        await notifee.setNotificationCategories([
            { id: ALARM_CATEGORY, actions: [{ id: STOP_ALARM_ACTION, title: '🛑 Stop Alarm', destructive: true }] },
        ]);
        return;
    }
    await Notifications.setNotificationCategoryAsync(ALARM_CATEGORY, [
        {
            identifier: STOP_ALARM_ACTION,
            buttonTitle: '🛑 Stop Alarm',
            options: {
                isDestructive: true,
                isAuthenticationRequired: false,
            },
        },
    ]);
};

const sendFullScreenNotification = async (alarm: Alarm, withSound: boolean): Promise<void> => {
    // Android fixes a channel's sound when it is created, so silent and audible need separate channels.
    const channelId = await notifee.createChannel({
        id: withSound ? 'full-screen-alarms-sound' : 'full-screen-alarms',
        name: withSound ? 'Full Screen Alarms (backup sound)' : 'Full Screen Alarms',
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        bypassDnd: true,
        vibration: true,
        vibrationPattern: VIBRATION_PATTERN,
        lights: true,
        lightColor: '#dc2626',
        ...(withSound ? { sound: 'default' } : {}),
    });

    await notifee.displayNotification({
        title: `🚨 ${alarm.title}`,
        body: `Wake up! You're close to your destination.`,
        data: { alarmId: alarm.id, type: 'location_alarm_triggered' },
        ios: { categoryId: ALARM_CATEGORY, ...(withSound ? { sound: 'default' } : {}) },
        android: {
            channelId,
            category: AndroidCategory.ALARM,
            visibility: AndroidVisibility.PUBLIC,
            fullScreenAction: {
                id: 'default',
                launchActivity: 'default', // Launches MainActivity (with showWhenLocked)
            },
            ongoing: true,      // Cannot be swiped away
            autoCancel: false,  // Stays until the alarm is stopped
            flags: [AndroidFlags.FLAG_INSISTENT],
            loopSound: withSound,
            importance: AndroidImportance.HIGH,
            pressAction: { id: 'default', launchActivity: 'default' },
            actions: [{ title: '🛑 Stop Alarm', pressAction: { id: STOP_ALARM_ACTION } }],
        },
    });
};

/**
 * Show the alarm notification. Falls back to a plain notification if the
 * full-screen one fails. Never throws; returns whether anything was shown.
 */
export const sendAlarmNotification = async (
    alarm: Alarm,
    { withSound }: { withSound: boolean }
): Promise<boolean> => {
    try {
        await sendFullScreenNotification(alarm, withSound);
        return true;
    } catch (error) {
        console.error('[Notifications] Full-screen notification failed:', error);
    }

    try {
        await Notifications.scheduleNotificationAsync({
            content: {
                title: `🚨 ${alarm.title}`,
                body: `Wake up! You're close to your destination.`,
                data: { alarmId: alarm.id, type: 'location_alarm_triggered' },
                categoryIdentifier: ALARM_CATEGORY,
                sticky: true,
                priority: Notifications.AndroidNotificationPriority.MAX,
            },
            trigger: Platform.OS === 'android' ? { channelId: ALARM_NOTIFICATION_CHANNEL } : null,
        });
        return true;
    } catch (error) {
        console.error('[Notifications] Fallback notification failed:', error);
        return false;
    }
};

/**
 * Cancel all notifications (both expo-notifications and notifee)
 */
export const cancelAllNotifications = async (): Promise<void> => {
    await Promise.allSettled([
        Notifications.dismissAllNotificationsAsync(),
        notifee.cancelAllNotifications(),
    ]);
};
