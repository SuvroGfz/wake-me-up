// background/locationTask.ts
import * as TaskManager from 'expo-task-manager';
import type { LocationObject } from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadAlarms, updateAlarm } from '@/services/alarmService';
import { resumeInterruptedAlarm, triggerAlarm } from '@/services/alarmManagerService';
import { markGeofencesStale, restoreGeofences } from '@/background/startLocationTracking';
import { evaluateAlarm, type LocationPoint } from '@/utils/alarmLogic';
import { LOCATION_TASK_NAME, ALARM_TRIGGERED_KEY } from '@/constants/values';

/**
 * Background location tracking task.
 * Runs even when the app is closed or in the background.
 */
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
    try {
        if (error) {
            console.error('[LocationTask] Error:', error);
            return;
        }

        const locations = (data as { locations?: LocationObject[] } | null)?.locations;
        if (!locations || locations.length === 0) return;

        await resumeInterruptedAlarm();

        const activeAlarms = (await loadAlarms()).filter((a) => a.active);
        if (activeAlarms.length === 0) return;

        let triggeredMap: Record<string, string> = {};
        try {
            const raw = await AsyncStorage.getItem(ALARM_TRIGGERED_KEY);
            if (raw) triggeredMap = JSON.parse(raw);
        } catch (e) {
            console.error('[LocationTask] Failed to load triggered statuses', e);
        }

        const points: LocationPoint[] = locations.map((l) => ({
            latitude: l.coords.latitude,
            longitude: l.coords.longitude,
            timestamp: l.timestamp,
            accuracy: l.coords.accuracy,
        }));

        for (const alarm of activeAlarms) {
            try {
                if (triggeredMap[alarm.id]) continue;

                const { ring, leftArea } = evaluateAlarm(alarm, points, Date.now());
                if (leftArea) {
                    await updateAlarm(alarm.id, { needsExit: false });
                    markGeofencesStale(); // its geofence goes back to the normal size
                }
                // triggerAlarm records the triggered status itself, and undoes it
                // when nothing could alert the user, so the next update retries.
                if (ring) await triggerAlarm(alarm.id);
            } catch (innerError) {
                console.error(`[LocationTask] Error checking alarm ${alarm.id}:`, innerError);
            }
        }
        await restoreGeofences();
    } catch (err) {
        console.error('[LocationTask] Fatal error:', err);
    }
});

