// constants/values.ts

// AsyncStorage Keys
export const ALARMS_KEY = '@location_alarms';
export const ALARM_TRIGGERED_KEY = '@alarm_triggered_map';
export const LOCATION_LOGS_KEY = '@location_logs';
export const ACTIVE_ALARM_KEY = '@active_alarm_id'; // Currently ringing alarm

// Background Task Names
export const LOCATION_TASK_NAME = 'BACKGROUND_LOCATION_TRACKING';
export const GEOFENCE_TASK_NAME = 'ALARM_GEOFENCES';
export const MAX_GEOFENCES = 100; // Android's limit for one app

// Alarm Settings
export const DEFAULT_ALARM_RADIUS_METERS = 500; // Used when an alarm has no distance of its own
export const ALARM_RADIUS_OPTIONS = [200, 500, 1000, 2000]; // Choices when creating an alarm
export const MIN_DISTANCE_INTERVAL = 10; // Update location every 10 meters
export const LOCATION_UPDATE_INTERVAL = 5000; // Check location every 5 seconds

// Audio Settings
export const DEFAULT_ALARM_TONE = 'alarm1';
export const ALARM_VOLUME = 1.0;

// Notification Settings
export const ALARM_NOTIFICATION_CHANNEL = 'location-alarms';
export const STOP_ALARM_ACTION = 'STOP_ALARM';

export const LOCATION_TRACKING_INTERVAL_MS = 5000;
export const BATTERY_SETUP_COMPLETE_KEY = '@battery_setup_complete';

export const INSIDE_AREA_MESSAGE =
    'You are already within this alarm\'s distance. It will ring the next time you come back, after you leave the area. ' +
    'To be woken on this trip, choose a shorter distance.';
