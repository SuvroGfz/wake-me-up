import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee from '@notifee/react-native';
import * as Notifications from 'expo-notifications';
import { Audio } from 'expo-av';
import { addAlarmListener, getActiveAlarmId, stopAlarm, triggerAlarm } from '@/services/alarmManagerService';
import { getAlarmById, isAlarmTriggered, saveAlarms, setAlarmActive } from '@/services/alarmService';
import type { Alarm } from '@/models/Alarm';

const createSound = Audio.Sound.createAsync as jest.Mock;
const display = notifee.displayNotification as jest.Mock;
const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

const workingSound = () => {
    const status = { isLoaded: true, isPlaying: true };
    return {
        sound: {
            playAsync: jest.fn(async () => status),
            getStatusAsync: jest.fn(async () => status),
            stopAsync: jest.fn(async () => {}),
            unloadAsync: jest.fn(async () => {}),
        },
    };
};

const ALARM: Alarm = {
    id: 'a', title: 'Home', coords: { latitude: 23.8, longitude: 90.4 }, tone: 'alarm2',
    active: true, radius: 500, createdAt: '2026-01-01T00:00:00Z',
};

beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    createSound.mockImplementation(async () => workingSound());
    display.mockImplementation(async () => 'id');
    schedule.mockImplementation(async () => 'id');
    await stopAlarm();
    await AsyncStorage.clear();
    await saveAlarms([ALARM]);
    jest.clearAllMocks();
});

test('rings: sound, one notification with a stop button, and the alarm screen event', async () => {
    const events: string[] = [];
    const unsubscribe = addAlarmListener((e) => events.push(`${e.type}:${e.alarmId}`));

    expect(await triggerAlarm('a')).toBe(true);
    expect(createSound).toHaveBeenCalledTimes(1);
    expect(display).toHaveBeenCalledTimes(1);
    expect(display.mock.calls[0][0].android.actions[0].pressAction.id).toBe('STOP_ALARM');
    expect(schedule).not.toHaveBeenCalled();
    expect(await getActiveAlarmId()).toBe('a');

    await stopAlarm('a');
    expect(events).toEqual(['ring:a', 'stop:a']);
    expect((await getAlarmById('a'))?.active).toBe(false);
    expect(await getActiveAlarmId()).toBeNull();
    unsubscribe();
});

test('the same alarm can ring again after being turned back on', async () => {
    await triggerAlarm('a');
    await stopAlarm('a');
    await setAlarmActive('a', true);
    expect(await triggerAlarm('a')).toBe(true);
});

test('uses the default tone when the chosen one fails', async () => {
    createSound.mockRejectedValueOnce(new Error('broken file'));
    expect(await triggerAlarm('a')).toBe(true);
    expect(createSound).toHaveBeenCalledTimes(2);
});

test('no sound at all: still notifies, using the audible channel', async () => {
    createSound.mockRejectedValue(new Error('no audio'));
    expect(await triggerAlarm('a')).toBe(true);
    expect(display.mock.calls[0][0].android.channelId).toBe('full-screen-alarms-sound');
});

test('full-screen notification fails: falls back to a plain one', async () => {
    display.mockRejectedValue(new Error('notifee failed'));
    expect(await triggerAlarm('a')).toBe(true);
    expect(schedule).toHaveBeenCalledTimes(1);
});

test('everything fails: stays armed so the next location update retries', async () => {
    createSound.mockRejectedValue(new Error('no audio'));
    display.mockRejectedValue(new Error('notifee failed'));
    schedule.mockRejectedValue(new Error('expo failed'));
    expect(await triggerAlarm('a')).toBe(false);
    expect(await isAlarmTriggered('a')).toBe(false);
    expect(await getActiveAlarmId()).toBeNull();

    createSound.mockImplementation(async () => workingSound());
    expect(await triggerAlarm('a')).toBe(true);
});

test('two updates at once ring only once', async () => {
    const results = await Promise.all([triggerAlarm('a'), triggerAlarm('a')]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(display).toHaveBeenCalledTimes(1);
});

test('a second alarm waits for the first, then rings', async () => {
    await saveAlarms([ALARM, { ...ALARM, id: 'b' }]);
    await triggerAlarm('a');
    expect(await triggerAlarm('b')).toBe(false);
    expect(await isAlarmTriggered('b')).toBe(false);
    await stopAlarm('a');
    expect(await getActiveAlarmId()).toBe('b');
});

test('a second alarm does not replace the first when a phone call pauses its sound', async () => {
    await saveAlarms([ALARM, { ...ALARM, id: 'b' }]);
    const paused = workingSound();
    createSound.mockResolvedValueOnce(paused);
    await triggerAlarm('a');
    paused.sound.getStatusAsync.mockResolvedValue({ isLoaded: true, isPlaying: false });
    expect(await triggerAlarm('b')).toBe(false);
    expect(await getActiveAlarmId()).toBe('a');
});

test('stop silences everything even if storage is full', async () => {
    createSound.mockRejectedValue(new Error('no audio')); // the notification makes the sound
    await triggerAlarm('a');
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('full'));
    expect(await stopAlarm('a')).toBe(false);
    expect(notifee.cancelAllNotifications).toHaveBeenCalled();
});
