// background/geofenceTask.ts
import * as TaskManager from 'expo-task-manager';
import { GeofencingEventType, type LocationRegion } from 'expo-location';
import { getAlarmById, updateAlarm } from '@/services/alarmService';
import { resumeInterruptedAlarm, triggerAlarm } from '@/services/alarmManagerService';
import { markGeofencesStale, syncTracking } from '@/background/startLocationTracking';
import { evaluateGeofence } from '@/utils/alarmLogic';
import { GEOFENCE_TASK_NAME } from '@/constants/values';

/**
 * Backup for the location task: Google Play services reports when the user enters or
 * leaves an alarm's area, even if Android has stopped our own tracking.
 */
TaskManager.defineTask(GEOFENCE_TASK_NAME, async ({ data, error }) => {
    try {
        if (error) {
            console.error('[GeofenceTask] Error:', error);
            markGeofencesStale();
            return;
        }
        await resumeInterruptedAlarm();

        const { eventType, region } = data as { eventType: GeofencingEventType; region: LocationRegion };
        const alarm = region.identifier ? await getAlarmById(region.identifier) : null;
        if (!alarm?.active) return;

        const { ring, leftArea } = evaluateGeofence(alarm, eventType === GeofencingEventType.Enter, Date.now());
        if (leftArea) {
            await updateAlarm(alarm.id, { needsExit: false });
            await syncTracking(); // back to the normal geofence size
        }
        if (ring) await triggerAlarm(alarm.id);
    } catch (err) {
        console.error('[GeofenceTask] Fatal error:', err);
    }
});
