// background/notificationEvents.ts
// Handles the "Stop Alarm" button while the app is in the background or closed.
import notifee, { EventType } from '@notifee/react-native';
import { stopAlarm } from '@/services/alarmManagerService';
import { STOP_ALARM_ACTION } from '@/constants/values';

notifee.onBackgroundEvent(async ({ type, detail }) => {
    if (type === EventType.ACTION_PRESS && detail.pressAction?.id === STOP_ALARM_ACTION) {
        await stopAlarm(detail.notification?.data?.alarmId as string | undefined);
    }
});
