// hooks/useAlarmHealth.ts
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { checkLocationPermissions } from '@/services/locationService';
import { isBatteryOptimized, requestBatteryOptimizationExemption } from '@/services/batteryOptimizationService';

export interface AlarmHealthIssue {
    message: string;
    fix?: () => Promise<unknown>;
}

const openSettings = () => Linking.openSettings();

/** Phone settings that would stop an alarm from ringing, most serious first. */
export const findAlarmHealthIssue = async (): Promise<AlarmHealthIssue | null> => {
    const [location, servicesOn, notifications, optimized] = await Promise.all([
        checkLocationPermissions(),
        Location.hasServicesEnabledAsync().catch(() => true),
        Notifications.getPermissionsAsync().catch(() => null),
        isBatteryOptimized(),
    ]);

    if (!location.foreground || !location.background) {
        return { message: 'Alarms cannot ring until location access is set to "Allow all the time".', fix: openSettings };
    }
    if (!servicesOn) return { message: 'Your phone\'s location is off. Turn it on so alarms can ring.' };
    if (notifications && !notifications.granted) {
        return { message: 'Notifications are off, so an alarm cannot open over your lock screen.', fix: openSettings };
    }
    if (optimized) {
        return {
            message: 'Battery saving may stop alarms while your screen is off. Allow WakeMeUp to run in the background.',
            fix: requestBatteryOptimizationExemption,
        };
    }
    return null;
};

export const useAlarmHealth = (enabled: boolean) => {
    const [issue, setIssue] = useState<AlarmHealthIssue | null>(null);

    const check = useCallback(async () => {
        setIssue(enabled ? await findAlarmHealthIssue() : null);
    }, [enabled]);

    useFocusEffect(useCallback(() => {
        check();
    }, [check]));

    // The user may have just changed a setting outside the app
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') check();
        });
        return () => subscription.remove();
    }, [check]);

    const fix = useCallback(async () => {
        await issue?.fix?.();
        await check();
    }, [issue, check]);

    return { issue, fix };
};
