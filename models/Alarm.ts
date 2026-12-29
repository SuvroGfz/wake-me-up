// models/Alarm.ts

export type AlarmTone = 'alarm1' | 'alarm2' | 'alarm3';

export interface Coordinates {
    latitude: number;
    longitude: number;
}

export interface Alarm {
    id: string;
    title: string;
    coords: Coordinates;
    tone: AlarmTone;
    active: boolean;
    createdAt: string;
    triggeredAt?: string;
    activatedAt?: string;         // ISO timestamp of last activation (for cooldown)
    radius?: number;              // trigger distance in meters (missing on alarms made before v1.0.8)
    needsExit?: boolean;          // activated while already inside the area; rings only after leaving it
    customToneUri?: string | null;       // file:// or content:// tone
    vibrate?: boolean;            // vibration enabled
    color?: 'green' | 'red';      // map display color
}

export const createAlarm = (
    title: string,
    coords: Coordinates,
    tone: AlarmTone,
    radius: number
): Alarm => {
    const now = new Date().toISOString();
    return {
        id: `alarm_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
        title,
        coords,
        tone,
        radius,
        customToneUri: null,
        vibrate: true,
        color: 'green',
        active: true,
        createdAt: now,
        activatedAt: now,
    };
};
