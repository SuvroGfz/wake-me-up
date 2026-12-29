// services/alarmManagerService.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    getAlarmById,
    updateAlarm,
    markAlarmTriggered,
    isAlarmTriggered,
    clearTriggeredStatus,
} from '@/services/alarmService';
import { playAlarmSound, stopAlarmSound, isAlarmPlaying } from '@/services/audioService';
import { sendAlarmNotification, cancelAllNotifications } from '@/services/notificationService';
import { syncTracking } from '@/background/startLocationTracking';
import { ACTIVE_ALARM_KEY } from '@/constants/values';

export interface AlarmEvent {
    type: 'ring' | 'stop';
    alarmId: string;
}

const listeners = new Set<(event: AlarmEvent) => void>();

/** Lets open screens react when an alarm starts or stops. Returns an unsubscribe function. */
export const addAlarmListener = (listener: (event: AlarmEvent) => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

const emit = (event: AlarmEvent) => {
    listeners.forEach((listener) => {
        try {
            listener(event);
        } catch (error) {
            console.error('[AlarmManager] Listener failed:', error);
        }
    });
};

let volumeStopEnabled = false;
let triggering = false;
// Kept only in memory, so it is empty again if Android restarts the app while an alarm rings.
let ringingAlarmId: string | null = null;
let lastStoppedAlarmId: string | null = null;
// Alarms whose area was reached while another alarm was ringing
const waitingAlarmIds = new Set<string>();

/**
 * Trigger an alarm (sound + vibration + notification + alarm screen).
 * Sound and notification are independent: if one fails, the other still alerts the user.
 * Returns false when the alarm did not ring; it is then left ready for another try.
 */
export const triggerAlarm = async (alarmId: string): Promise<boolean> => {
    if (triggering) {
        waitingAlarmIds.add(alarmId);
        return false;
    }
    triggering = true;

    try {
        // Let the current alarm finish; this one rings when that is stopped. The sound alone does
        // not tell, as a phone call can pause it.
        if (ringingAlarmId === alarmId) return false;
        if (ringingAlarmId || (await isAlarmPlaying())) {
            waitingAlarmIds.add(alarmId);
            return false;
        }

        const alarm = await getAlarmById(alarmId);
        if (!alarm || !alarm.active) return false;
        if (await isAlarmTriggered(alarmId)) return false;

        ringingAlarmId = alarmId;
        lastStoppedAlarmId = null;
        waitingAlarmIds.delete(alarmId);
        await markAlarmTriggered(alarmId);
        try {
            await AsyncStorage.setItem(ACTIVE_ALARM_KEY, alarmId);
        } catch (error) {
            console.error('[AlarmManager] Failed to save active alarm:', error);
        }

        const soundPlaying = await playAlarmSound(alarm);
        const notified = await sendAlarmNotification(alarm, { withSound: !soundPlaying });

        if (!soundPlaying && !notified) {
            console.error('[AlarmManager] Could not alert the user, will retry:', alarm.title);
            await stopAlarmSound();
            await clearTriggeredStatus(alarmId);
            await AsyncStorage.removeItem(ACTIVE_ALARM_KEY);
            ringingAlarmId = null;
            return false;
        }

        volumeStopEnabled = true;
        emit({ type: 'ring', alarmId });
        console.log('[AlarmManager] Alarm triggered:', alarm.title);
        return true;
    } catch (error) {
        console.error('[AlarmManager] Failed to trigger alarm:', error);
        return false;
    } finally {
        triggering = false;
    }
};

/**
 * Ring again if Android killed the app while an alarm was ringing and the user never stopped it.
 */
export const resumeInterruptedAlarm = async (): Promise<void> => {
    if (triggering || ringingAlarmId) return;
    const alarmId = await getActiveAlarmId();
    if (!alarmId || triggering || ringingAlarmId || alarmId === lastStoppedAlarmId) return;

    await clearTriggeredStatus(alarmId);
    if (!(await getAlarmById(alarmId))?.active) await AsyncStorage.removeItem(ACTIVE_ALARM_KEY);
    else await triggerAlarm(alarmId);
};

const ringNextWaitingAlarm = async (): Promise<void> => {
    for (const alarmId of [...waitingAlarmIds]) {
        waitingAlarmIds.delete(alarmId);
        if (await triggerAlarm(alarmId)) return;
    }
};

/**
 * Stop the currently ringing alarm
 */
export const stopAlarm = async (alarmId?: string): Promise<boolean> => {
    // Silence everything first, so a storage problem can never keep the alarm going.
    await stopAlarmSound();
    await cancelAllNotifications();
    volumeStopEnabled = false;
    ringingAlarmId = null;

    const activeId = alarmId || (await getActiveAlarmId());
    if (!activeId) return false;
    lastStoppedAlarmId = activeId;
    waitingAlarmIds.delete(activeId);

    let saved = true;
    try {
        await AsyncStorage.removeItem(ACTIVE_ALARM_KEY);
        // Disable the alarm so it doesn't trigger again immediately
        await updateAlarm(activeId, { active: false, color: 'red' });
        console.log('[AlarmManager] Alarm stopped:', activeId);
    } catch (error) {
        saved = false;
        console.error('[AlarmManager] Failed to save stopped alarm:', error);
    }

    emit({ type: 'stop', alarmId: activeId });
    await syncTracking();
    await ringNextWaitingAlarm();
    return saved;
};

/**
 * Stop an alarm only if it is the one ringing (used before disabling or deleting it)
 */
export const stopIfRinging = async (alarmId: string): Promise<void> => {
    if ((await getActiveAlarmId()) === alarmId) await stopAlarm(alarmId);
};

/**
 * Get currently active alarm ID
 */
export const getActiveAlarmId = async (): Promise<string | null> => {
    try {
        return await AsyncStorage.getItem(ACTIVE_ALARM_KEY);
    } catch (error) {
        console.error('[AlarmManager] Failed to get active alarm:', error);
        return null;
    }
};

/**
 * Called by a native listener when volume/power keys are pressed.
 * If an alarm is currently ringing (volumeStopEnabled), this will stop it immediately.
 */
export const handleHardwareButton = async (): Promise<void> => {
    if (volumeStopEnabled) await stopAlarm();
};
