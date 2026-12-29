// utils/alarmLogic.ts
// Pure decision logic for location alarms (no native modules, so it can be unit tested).
import { getDistance } from 'geolib';
import type { Alarm, Coordinates } from '@/models/Alarm';
import { DEFAULT_ALARM_RADIUS_METERS } from '@/constants/values';

/** A newly activated alarm cannot ring for this long. */
export const ACTIVATION_COOLDOWN_MS = 60_000;
/** How far past the radius the user must go before we count them as having left. */
export const EXIT_MARGIN_METERS = 100;
/** Within a batch, ignore points older than this relative to the newest one. */
export const MAX_BATCH_AGE_MS = 2 * 60_000;

/** Location fixes less exact than this are ignored, unless the alarm's own distance is larger. */
export const MAX_INACCURACY_METERS = 500;

export interface LocationPoint extends Coordinates {
    timestamp: number;
    /** Possible error in meters, if known. */
    accuracy?: number | null;
}

export interface AlarmDecision {
    /** The alarm should ring now. */
    ring: boolean;
    /** The user started inside the area and has now left it, so the alarm is armed. */
    leftArea: boolean;
}

export const getAlarmRadius = (alarm: { radius?: number }): number =>
    alarm.radius && alarm.radius > 0 ? alarm.radius : DEFAULT_ALARM_RADIUS_METERS;

export const hasValidCoords = (coords?: Coordinates | null): coords is Coordinates =>
    !!coords &&
    Number.isFinite(coords.latitude) &&
    Number.isFinite(coords.longitude) &&
    !(coords.latitude === 0 && coords.longitude === 0);

/** True just after activation. A clock that was moved back never blocks the alarm. */
const isCoolingDown = (alarm: Alarm, now: number): boolean => {
    const elapsed = now - new Date(alarm.activatedAt ?? alarm.createdAt).getTime();
    return elapsed >= 0 && elapsed < ACTIVATION_COOLDOWN_MS;
};

/**
 * Decide what a batch of location updates means for one active alarm.
 * Every recent point is checked, so a fast vehicle is not missed when Android
 * delivers several updates at once.
 */
export const evaluateAlarm = (alarm: Alarm, points: LocationPoint[], now: number): AlarmDecision => {
    if (points.length === 0 || !hasValidCoords(alarm.coords)) return { ring: false, leftArea: false };

    const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp);
    const newest = sorted[sorted.length - 1].timestamp;
    const radius = getAlarmRadius(alarm);

    const coolingDown = isCoolingDown(alarm, now);

    let needsExit = !!alarm.needsExit;
    let leftArea = false;

    for (const point of sorted) {
        if (newest - point.timestamp > MAX_BATCH_AGE_MS) continue;
        const inaccuracy = point.accuracy ?? 0;
        if (inaccuracy > Math.max(radius, MAX_INACCURACY_METERS)) continue;
        const distance = getDistance(point, alarm.coords);

        if (needsExit) {
            // Certainly outside, even at the edge of the possible error
            if (distance - inaccuracy > radius + EXIT_MARGIN_METERS) {
                needsExit = false;
                leftArea = true;
            }
            continue;
        }
        if (!coolingDown && distance <= radius) return { ring: true, leftArea };
    }
    return { ring: false, leftArea };
};

/** While an alarm waits for the user to leave, its geofence is wider, so GPS drift is not an exit. */
export const getGeofenceRadius = (alarm: Alarm): number =>
    getAlarmRadius(alarm) + (alarm.needsExit ? EXIT_MARGIN_METERS : 0);

/**
 * Decide what entering or leaving an alarm's geofence means. Android also reports the
 * current state right after registration, which the cooldown filters out.
 */
export const evaluateGeofence = (alarm: Alarm, entered: boolean, now: number): AlarmDecision => {
    if (isCoolingDown(alarm, now)) return { ring: false, leftArea: false };
    return { ring: entered && !alarm.needsExit, leftArea: !entered && !!alarm.needsExit };
};
