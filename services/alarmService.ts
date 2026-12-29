// services/alarmService.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alarm, AlarmTone, Coordinates, createAlarm } from '@/models/Alarm';
import { getRecentLocation, calculateDistance } from '@/services/locationService';
import { getAlarmRadius } from '@/utils/alarmLogic';
import { ALARMS_KEY, ALARM_TRIGGERED_KEY } from '@/constants/values';

let storageQueue: Promise<unknown> = Promise.resolve();

/**
 * Run changes to stored alarms one at a time. Screens and background tasks both write them,
 * and overlapping writes could bring back an alarm the user has just stopped.
 */
const withStorageLock = <T>(change: () => Promise<T>): Promise<T> => {
    const result = storageQueue.then(change);
    storageQueue = result.catch(() => {});
    return result;
};

/**
 * Read all alarms. Throws if storage cannot be read, so callers never mistake that for "no alarms".
 */
export const readAlarms = async (): Promise<Alarm[]> => {
    const raw = await AsyncStorage.getItem(ALARMS_KEY);
    return raw ? JSON.parse(raw) : [];
};

/**
 * Load all alarms from storage, or none if it cannot be read
 */
export const loadAlarms = async (): Promise<Alarm[]> => {
    try {
        return await readAlarms();
    } catch (error) {
        console.error('[AlarmService] Failed to load alarms:', error);
        return [];
    }
};

/**
 * Save alarms to storage
 */
export const saveAlarms = async (alarms: Alarm[]): Promise<void> => {
    try {
        await AsyncStorage.setItem(ALARMS_KEY, JSON.stringify(alarms));
    } catch (error) {
        console.error('[AlarmService] Failed to save alarms:', error);
        throw error;
    }
};

const startFields = () => ({
    active: true,
    color: 'green' as const,
    activatedAt: new Date().toISOString(),
    needsExit: false,
});

/**
 * If the user is already inside a newly started alarm's area, make it wait until they
 * leave, instead of ringing straight away. The alarm is saved before this, because finding
 * the location can take seconds; meanwhile the activation cooldown keeps it quiet.
 */
const waitForExitIfInside = async (alarm: Alarm): Promise<Alarm | null> => {
    const here = await getRecentLocation();
    const inside = !!here && calculateDistance(here, alarm.coords) <= getAlarmRadius(alarm);
    // The user may have stopped or restarted the alarm in the meantime
    return updateAlarm(alarm.id, (current) =>
        inside && current.active && current.activatedAt === alarm.activatedAt ? { needsExit: true } : {}
    );
};

export interface AlarmInput {
    title: string;
    coords: Coordinates;
    tone: AlarmTone;
    radius: number;
}

/**
 * Add a new alarm
 */
export const addAlarm = async ({ title, coords, tone, radius }: AlarmInput): Promise<Alarm> => {
    const newAlarm = createAlarm(title, coords, tone, radius);
    await withStorageLock(async () => saveAlarms([...(await readAlarms()), newAlarm]));
    return (await waitForExitIfInside(newAlarm)) ?? newAlarm;
};

/**
 * Save changes made on the edit screen. Restarts the alarm if its area changed.
 */
export const editAlarm = async (id: string, input: AlarmInput): Promise<Alarm | null> => {
    let restarted = false;
    const updated = await updateAlarm(id, (alarm) => {
        const areaChanged =
            alarm.coords.latitude !== input.coords.latitude ||
            alarm.coords.longitude !== input.coords.longitude ||
            getAlarmRadius(alarm) !== input.radius;
        restarted = alarm.active && areaChanged;
        return restarted ? { ...input, ...startFields() } : input;
    });
    if (!updated || !restarted) return updated;

    await clearTriggeredStatus(id);
    return waitForExitIfInside(updated);
};

type AlarmChanges = Partial<Omit<Alarm, 'id' | 'createdAt'>>;

/**
 * Update an existing alarm
 */
export const updateAlarm = async (
    id: string,
    updates: AlarmChanges | ((current: Alarm) => AlarmChanges)
): Promise<Alarm | null> =>
    withStorageLock(async () => {
        const alarms = await readAlarms();
        const index = alarms.findIndex((a) => a.id === id);

        if (index === -1) return null;

        const changes = typeof updates === 'function' ? updates(alarms[index]) : updates;
        alarms[index] = { ...alarms[index], ...changes };
        await saveAlarms(alarms);
        return alarms[index];
    });

/**
 * Delete an alarm
 */
export const deleteAlarm = async (id: string): Promise<boolean> => {
    const deleted = await withStorageLock(async () => {
        const alarms = await readAlarms();
        const filtered = alarms.filter((a) => a.id !== id);
        if (filtered.length === alarms.length) return false;
        await saveAlarms(filtered);
        return true;
    });

    if (deleted) await clearTriggeredStatus(id);
    return deleted;
};

/**
 * Delete every alarm
 */
export const deleteAllAlarms = async (): Promise<void> => {
    await withStorageLock(() => saveAlarms([]));
    await clearAllTriggeredStatuses();
};

/**
 * Turn an alarm on or off. Returns the updated alarm.
 */
export const setAlarmActive = async (id: string, active: boolean): Promise<Alarm | null> => {
    if (!active) return updateAlarm(id, { active: false, color: 'red' });

    const started = await updateAlarm(id, startFields());
    if (!started) return null;

    await clearTriggeredStatus(id);
    return waitForExitIfInside(started);
};

/**
 * Get alarm by ID
 */
export const getAlarmById = async (id: string): Promise<Alarm | null> => {
    const alarms = await loadAlarms();
    return alarms.find((a) => a.id === id) || null;
};

const updateTriggered = (change: (triggered: Record<string, string>) => Record<string, string>): Promise<void> =>
    withStorageLock(async () => {
        const raw = await AsyncStorage.getItem(ALARM_TRIGGERED_KEY);
        await AsyncStorage.setItem(ALARM_TRIGGERED_KEY, JSON.stringify(change(raw ? JSON.parse(raw) : {})));
    });

/**
 * Mark alarm as triggered
 */
export const markAlarmTriggered = async (id: string): Promise<void> => {
    try {
        await updateTriggered((triggered) => ({ ...triggered, [id]: new Date().toISOString() }));
    } catch (error) {
        console.error('[AlarmService] Failed to mark triggered:', error);
    }
};

/**
 * Check if alarm was triggered
 */
export const isAlarmTriggered = async (id: string): Promise<boolean> => {
    try {
        const raw = await AsyncStorage.getItem(ALARM_TRIGGERED_KEY);
        const triggered: Record<string, string> = raw ? JSON.parse(raw) : {};
        return !!triggered[id];
    } catch (error) {
        console.error('[AlarmService] Failed to check triggered:', error);
        return false;
    }
};

/**
 * Clear triggered status for an alarm
 */
export const clearTriggeredStatus = async (id: string): Promise<void> => {
    try {
        await updateTriggered(({ [id]: _removed, ...others }) => others);
    } catch (error) {
        console.error('[AlarmService] Failed to clear triggered:', error);
    }
};

/**
 * Clear all triggered statuses
 */
export const clearAllTriggeredStatuses = async (): Promise<void> => {
    try {
        await updateTriggered(() => ({}));
    } catch (error) {
        console.error('[AlarmService] Failed to clear all triggered:', error);
    }
};
