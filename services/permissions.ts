// services/permissions.ts
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

export const requestPermissions = async () => {
    try {
        if (Platform.OS === 'android') {
            // Background location
            const { status: bgStatus } =
                await Location.requestBackgroundPermissionsAsync();
            console.log('[Permissions] Background location:', bgStatus);
        }

        if (Platform.OS === 'ios') {
            // Notification + background location
            await Notifications.requestPermissionsAsync();
            const { status: bgStatus } =
                await Location.requestBackgroundPermissionsAsync();
            console.log('[Permissions] iOS background location:', bgStatus);
        }
    } catch (e) {
        console.error('[Permissions] Error:', e);
    }
};
