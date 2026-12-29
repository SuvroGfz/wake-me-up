// hooks/useAlarms.ts
import {useState, useCallback} from 'react';
import {Alarm} from '@/models/Alarm';
import {loadAlarms, setAlarmActive, deleteAlarm, deleteAllAlarms} from '@/services/alarmService';
import {getActiveAlarmId, stopAlarm, stopIfRinging} from '@/services/alarmManagerService';
import {syncTracking} from '@/background/startLocationTracking';

export const useAlarms = () => {
    const [alarms, setAlarms] = useState<Alarm[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /**
     * Load all alarms
     */
    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await loadAlarms();
            setAlarms(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load alarms');
            console.error('[useAlarms] Load error:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    /**
     * Toggle alarm active state. Returns the updated alarm.
     */
    const toggle = useCallback(async (id: string, active: boolean) => {
        // Move the switch right away; saving may wait for a location.
        setAlarms((prev) => prev.map((a) => (a.id === id ? { ...a, active } : a)));
        try {
            if (!active) await stopIfRinging(id);
            const updated = await setAlarmActive(id, active);
            if (updated) setAlarms((prev) => prev.map((a) => (a.id === id ? updated : a)));
            await syncTracking();
            return updated;
        } catch (err) {
            setAlarms((prev) => prev.map((a) => (a.id === id ? { ...a, active: !active } : a)));
            setError(err instanceof Error ? err.message : 'Failed to toggle alarm');
            console.error('[useAlarms] Toggle error:', err);
            return null;
        }
    }, []);

    /**
     * Delete alarm
     */
    const remove = useCallback(async (id: string) => {
        try {
            await stopIfRinging(id);
            const success = await deleteAlarm(id);
            if (success) {
                setAlarms((prev) => prev.filter((a) => a.id !== id));
                await syncTracking();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete alarm');
            console.error('[useAlarms] Delete error:', err);
        }
    }, []);

    /**
     * Delete all alarms
     */
    const removeAll = useCallback(async () => {
        try {
            // Delete first, so stopping one alarm cannot start another that was waiting
            await deleteAllAlarms();
            if (await getActiveAlarmId()) await stopAlarm();
            setAlarms([]);
            await syncTracking();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to delete all alarms');
            console.error('[useAlarms] Delete all error:', err);
        }
    }, []);

    return {
        alarms,
        loading,
        error,
        refresh,
        toggle,
        remove,
        removeAll,
    };
};