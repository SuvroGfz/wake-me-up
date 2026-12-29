// background/startLocationTracking.ts
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { readAlarms } from '@/services/alarmService';
import { checkLocationPermissions, requestLocationPermissions } from '@/services/locationService';
import { getGeofenceRadius, hasValidCoords } from '@/utils/alarmLogic';
import type { Alarm } from '@/models/Alarm';
import { GEOFENCE_TASK_NAME, LOCATION_TASK_NAME, MAX_GEOFENCES, MIN_DISTANCE_INTERVAL } from '@/constants/values';

export interface TrackingResult {
    success: boolean;
    error?: string;
}

const startLocationUpdates = () =>
    Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.High,
        distanceInterval: MIN_DISTANCE_INTERVAL,
        deferredUpdatesInterval: 5000,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: {
            notificationTitle: '📍 Location Alarm Active',
            notificationBody: 'Tracking your location for destination alarms',
            notificationColor: '#007AFF',
        },
    });

const toRegions = (alarms: Alarm[]): Location.LocationRegion[] =>
    alarms
        .filter((alarm) => hasValidCoords(alarm.coords))
        .slice(0, MAX_GEOFENCES)
        .map((alarm) => ({
            identifier: alarm.id,
            latitude: alarm.coords.latitude,
            longitude: alarm.coords.longitude,
            radius: getGeofenceRadius(alarm),
        }));

const describe = (regions: Location.LocationRegion[] = []) =>
    regions.map((r) => [r.identifier, r.latitude, r.longitude, r.radius].join()).join('|');

// Android drops geofences when location is switched off or the phone restarts.
let geofencesStale = true;

export const markGeofencesStale = () => {
    geofencesStale = true;
};

/**
 * Geofences are a second way to wake the app: Google Play services watches them,
 * so they still work if Android has stopped our own tracking.
 */
const syncGeofences = async (alarms: Alarm[], refresh: boolean): Promise<void> => {
    try {
        const regions = toRegions(alarms);
        const running = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK_NAME);
        if (regions.length === 0) {
            if (running) await Location.stopGeofencingAsync(GEOFENCE_TASK_NAME);
            return;
        }
        if (running && !refresh && !geofencesStale) {
            const current = await TaskManager.getTaskOptionsAsync<{ regions?: Location.LocationRegion[] }>(
                GEOFENCE_TASK_NAME
            );
            if (describe(current?.regions) === describe(regions)) return;
        }
        await Location.startGeofencingAsync(GEOFENCE_TASK_NAME, regions);
        // Registration has no effect while location is off, so try again later in that case.
        geofencesStale = !(await Location.hasServicesEnabledAsync());
    } catch (error) {
        // Location updates still work without geofences.
        console.warn('[Tracking] Geofences not updated:', error);
    }
};

const sync = async (refresh: boolean): Promise<TrackingResult> => {
    try {
        const alarms = (await readAlarms()).filter((alarm) => alarm.active);
        const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);

        if (alarms.length === 0) {
            if (running) await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
            await syncGeofences([], refresh);
            return { success: true };
        }

        const permissions = await checkLocationPermissions();
        if (!permissions.foreground || !permissions.background) {
            return { success: false, error: 'Location permission is not set to "Allow all the time"' };
        }

        await syncGeofences(alarms, refresh);
        if (!running || refresh) await startLocationUpdates();
        return { success: true };
    } catch (error) {
        console.error('[Tracking] Failed to sync:', error);
        return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
};

let queue: Promise<unknown> = Promise.resolve();

/**
 * Track location only while there is an active alarm. Call after any alarm change.
 * Never asks for permission. `refresh` registers everything again even if it already runs.
 */
export const syncTracking = ({ refresh = false } = {}): Promise<TrackingResult> => {
    // One at a time, so a slow start cannot finish after a later stop.
    const result = queue.then(() => sync(refresh));
    queue = result;
    return result;
};

/** Register geofences again if Android may have dropped them. Call when a location arrives. */
export const restoreGeofences = async (): Promise<void> => {
    if (geofencesStale) await syncTracking();
};

/**
 * Ask for location permission, then track if there is an active alarm.
 */
export const startBackgroundLocationTracking = async (): Promise<TrackingResult> => {
    await requestLocationPermissions();
    return syncTracking({ refresh: true });
};
