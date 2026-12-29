// Functional tests: real screens, navigation, storage and background tasks on a simulated phone.
import { Alert, AppState, Linking } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import '@/background/locationTask';
import '@/background/geofenceTask';
import '@/background/notificationEvents';
import { phone } from '@/test-utils/phone';
import { createAlarm, type Alarm } from '@/models/Alarm';
import { loadAlarms, saveAlarms } from '@/services/alarmService';
import { stopAlarm } from '@/services/alarmManagerService';
import { syncTracking } from '@/background/startLocationTracking';
import { BATTERY_SETUP_COMPLETE_KEY } from '@/constants/values';

const STOP = { latitude: 23.8, longitude: 90.4 };
const NEAR_STOP = { latitude: 23.803, longitude: 90.4 }; // about 330 m away
const FAR = { latitude: 23.9, longitude: 90.4 }; // about 11 km away

const alert = jest.spyOn(Alert, 'alert');

const minutesPass = (minutes: number) => jest.setSystemTime(Date.now() + minutes * 60_000);
const move = (position: typeof STOP) => act(() => phone.moveTo(position));

const openApp = async () => {
    renderRouter('./app', { initialUrl: '/' });
    await screen.findByText('📍 Location Alarms');
    await act(async () => { await syncTracking(); });
};

/** An alarm saved earlier, with the app already set up. */
const savedAlarm = async (changes: Partial<Alarm> = {}): Promise<Alarm> => {
    const alarm = { ...createAlarm('Office', STOP, 'alarm1', 500), ...changes };
    await saveAlarms([...(await loadAlarms()), alarm]);
    minutesPass(5);
    return alarm;
};

const pressAlertButton = async (label: string) => {
    const buttons = alert.mock.calls[alert.mock.calls.length - 1][2];
    await act(async () => { await buttons?.find((b) => b.text === label)?.onPress?.(); });
};

beforeEach(async () => {
    // Only the clock is simulated; timers stay real
    jest.useFakeTimers({
        now: new Date('2026-01-01T08:00:00Z'),
        doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
            'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
            'cancelIdleCallback', 'performance', 'hrtime'],
    });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await stopAlarm();
    await AsyncStorage.clear();
    await AsyncStorage.setItem(BATTERY_SETUP_COMPLETE_KEY, 'true');
    phone.reset();
    phone.position = FAR;
    alert.mockReset();
});

afterEach(() => {
    jest.useRealTimers();
});

test('create an alarm, travel there, get woken, stop it', async () => {
    await openApp();
    expect(screen.getByText('No Location Alarms')).toBeTruthy();
    expect(phone.tracking).toBeNull(); // no alarm, so no battery use

    fireEvent.press(screen.getByText('+'));
    fireEvent.changeText(await screen.findByPlaceholderText('e.g., Wake up at Home'), 'Mohakhali stop');
    fireEvent.changeText(screen.getByPlaceholderText(/Lat,Lng/), '23.8, 90.4');
    fireEvent.press(screen.getByText('Use These Coordinates'));
    fireEvent.press(screen.getByText('1km'));
    fireEvent.press(screen.getByText('✅ Create Alarm'));

    expect(await screen.findByText('Mohakhali stop')).toBeTruthy();
    expect(alert).toHaveBeenLastCalledWith('Alarm saved', 'It will ring within 1km of your destination.');
    expect(screen.getByText('1 active alarm · 1 total')).toBeTruthy();
    expect(phone.tracking?.foregroundService).toBeTruthy(); // keeps Android from killing the app
    expect(phone.regions).toEqual([expect.objectContaining({ ...STOP, radius: 1000 })]);

    minutesPass(10);
    await move({ latitude: 23.82, longitude: 90.4 }); // 2.2 km: too early
    expect(phone.isRinging).toBe(false);

    await move({ latitude: 23.807, longitude: 90.4 }); // 780 m
    expect(phone.isRinging).toBe(true);
    expect(await screen.findByText('WAKE UP!')).toBeTruthy();
    expect(phone.notifications).toHaveLength(1);

    fireEvent.press(await screen.findByText('🛑 STOP ALARM'));
    await waitFor(() => expect(phone.isRinging).toBe(false));
    expect(await screen.findByText('0 active alarms · 1 total')).toBeTruthy();
    expect(phone.notifications).toHaveLength(0);
    await waitFor(() => expect(phone.tracking).toBeNull());
    expect(phone.regions).toBeNull();
});

test('the form refuses missing or impossible input', async () => {
    await openApp();
    fireEvent.press(screen.getByText('+'));
    fireEvent.press(await screen.findByText('✅ Create Alarm'));
    expect(alert).toHaveBeenLastCalledWith('Missing Title', expect.any(String));

    fireEvent.changeText(screen.getByPlaceholderText('e.g., Wake up at Home'), 'Home');
    fireEvent.press(screen.getByText('✅ Create Alarm'));
    expect(alert).toHaveBeenLastCalledWith('Missing Location', expect.any(String));

    for (const bad of ['95, 90', '23.8', 'abc, def', '23.8,']) {
        fireEvent.changeText(screen.getByPlaceholderText(/Lat,Lng/), bad);
        fireEvent.press(screen.getByText('Use These Coordinates'));
        expect(alert).toHaveBeenLastCalledWith('Invalid Coordinates', expect.any(String));
    }
    expect(await loadAlarms()).toHaveLength(0);
});

test('edit an alarm: the new distance is used', async () => {
    await savedAlarm();
    await openApp();
    fireEvent.press(await screen.findByText('✏️ Edit'));
    expect(await screen.findByDisplayValue('Office')).toBeTruthy();
    fireEvent.press(screen.getByText('200m'));
    fireEvent.press(screen.getByText('✅ Update Alarm'));
    await waitFor(async () => expect((await loadAlarms())[0].radius).toBe(200));
    await waitFor(() => expect(phone.regions?.[0].radius).toBe(200));

    minutesPass(5);
    await move(NEAR_STOP); // 330 m: outside the new distance
    expect(phone.isRinging).toBe(false);
    await move(STOP);
    expect(phone.isRinging).toBe(true);
});

test('switching off stops tracking; switching on inside the area waits until the user leaves', async () => {
    await savedAlarm();
    phone.position = STOP;
    await openApp();
    fireEvent(await screen.findByLabelText('Office alarm'), 'valueChange', false);
    await waitFor(() => expect(phone.tracking).toBeNull());

    fireEvent(screen.getByLabelText('Office alarm'), 'valueChange', true);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Already in this area', expect.any(String)));
    await waitFor(() => expect(phone.tracking).not.toBeNull());

    minutesPass(5);
    await move(STOP);
    expect(phone.isRinging).toBe(false);
    await move(FAR);
    await move(STOP);
    expect(phone.isRinging).toBe(true);
});

test('delete one alarm, then all', async () => {
    await savedAlarm();
    await savedAlarm({ id: 'b', title: 'Home' });
    await savedAlarm({ id: 'c', title: 'Gym' });
    await openApp();
    expect(phone.regions).toHaveLength(3);

    fireEvent.press((await screen.findAllByText('🗑️ Delete'))[0]);
    await pressAlertButton('Delete');
    expect(screen.queryByText('Office')).toBeNull();
    await waitFor(() => expect(phone.regions).toHaveLength(2));

    fireEvent.press(screen.getByText('🗑️ All'));
    await pressAlertButton('Delete All');
    expect(await screen.findByText('No Location Alarms')).toBeTruthy();
    expect(phone.tracking).toBeNull();
    expect(phone.regions).toBeNull();
});

test('deleting an alarm while it rings silences it', async () => {
    await savedAlarm();
    await openApp();
    await move(STOP);
    expect(phone.isRinging).toBe(true);
    fireEvent.press(screen.getByText('🗑️ Delete', { includeHiddenElements: true }));
    await pressAlertButton('Delete');
    expect(phone.isRinging).toBe(false);
    expect(await loadAlarms()).toHaveLength(0);
});

test('stop from the notification closes the alarm screen', async () => {
    await savedAlarm();
    await openApp();
    await move(STOP);
    expect(await screen.findByText('WAKE UP!')).toBeTruthy();
    await act(() => phone.pressStopOnNotification());
    expect(phone.isRinging).toBe(false);
    await waitFor(() => expect(screen.queryByText('WAKE UP!')).toBeNull());
    expect((await loadAlarms())[0].active).toBe(false);
});

test('opening the app while an alarm rings shows the alarm screen', async () => {
    await savedAlarm();
    await syncTracking();
    await phone.moveTo(STOP); // rings with no screen open
    expect(phone.isRinging).toBe(true);
    renderRouter('./app', { initialUrl: '/' });
    expect(await screen.findByText('WAKE UP!')).toBeTruthy();
});

test('the geofence rings the alarm if location tracking has died', async () => {
    const alarm = await savedAlarm();
    await syncTracking();
    phone.tracking = null; // Android killed it
    await phone.moveTo(STOP);
    expect(phone.isRinging).toBe(false);
    await phone.crossGeofence(alarm.id, 'enter');
    expect(phone.isRinging).toBe(true);
    await phone.crossGeofence(alarm.id, 'enter');
    expect(phone.notifications).toHaveLength(1);
});

test('the geofence arms an alarm that was set inside its area', async () => {
    const alarm = await savedAlarm({ needsExit: true });
    await syncTracking();
    await phone.crossGeofence(alarm.id, 'enter');
    expect(phone.isRinging).toBe(false);
    await phone.crossGeofence(alarm.id, 'exit');
    await phone.crossGeofence(alarm.id, 'enter');
    expect(phone.isRinging).toBe(true);
});

test('an alarm cut off by a killed app rings again on the next update, until stopped', async () => {
    const alarm = await savedAlarm();
    // What storage holds after Android kills the app mid-alarm
    await AsyncStorage.multiSet([
        ['@active_alarm_id', alarm.id],
        ['@alarm_triggered_map', JSON.stringify({ [alarm.id]: '2026-01-01T08:00:00Z' })],
    ]);
    await syncTracking();
    await phone.moveTo(NEAR_STOP);
    expect(phone.isRinging).toBe(true);
    await stopAlarm();
    await phone.moveTo(STOP);
    expect(phone.isRinging).toBe(false);
});

test('two alarms on one trip both ring, and tracking lasts until the second', async () => {
    await savedAlarm({ id: 'first', coords: NEAR_STOP, radius: 200 });
    await savedAlarm({ id: 'second', coords: STOP, radius: 200 });
    await syncTracking();
    await phone.moveTo(NEAR_STOP);
    expect(phone.notifications[0].data.alarmId).toBe('first');
    await stopAlarm();
    expect(phone.tracking).not.toBeNull();
    await phone.moveTo(STOP);
    expect(phone.notifications[0].data.alarmId).toBe('second');
    await stopAlarm();
    expect(phone.tracking).toBeNull();
});

test('stopping an alarm while a location update is being saved keeps it stopped', async () => {
    const alarm = await savedAlarm({ id: 'x' });
    await savedAlarm({ id: 'other', coords: STOP, needsExit: true });
    await syncTracking();
    await phone.moveTo(NEAR_STOP);
    await Promise.all([stopAlarm(alarm.id), phone.moveTo(FAR)]);
    const [first, other] = await loadAlarms();
    expect(first.active).toBe(false);
    expect(other).toMatchObject({ active: true, needsExit: false });
});

test('an alarm is not brought back by a slow location after the user switched it off', async () => {
    await savedAlarm({ active: false });
    await openApp();
    let locationFound = () => {};
    jest.spyOn(Location, 'getLastKnownPositionAsync').mockImplementationOnce(() => new Promise((resolve) => {
        locationFound = () => resolve({ coords: STOP } as any);
    }));
    const toggle = await screen.findByLabelText('Office alarm');
    fireEvent(toggle, 'valueChange', true);
    await waitFor(async () => expect((await loadAlarms())[0].active).toBe(true));
    fireEvent(toggle, 'valueChange', false);
    await waitFor(async () => expect((await loadAlarms())[0].active).toBe(false));
    await act(async () => locationFound());
    await act(async () => { await syncTracking(); });
    expect((await loadAlarms())[0].active).toBe(false);
    expect(phone.tracking).toBeNull();
});

test('editing an alarm that is off offers to turn it on', async () => {
    await savedAlarm({ active: false });
    await openApp();
    fireEvent.press(await screen.findByText('✏️ Edit'));
    await screen.findByDisplayValue('Office');
    fireEvent.press(screen.getByText('1km'));
    fireEvent.press(screen.getByText('✅ Update Alarm'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('This alarm is off', expect.any(String), expect.any(Array), expect.anything()));
    await pressAlertButton('Turn on');
    expect(await screen.findByText('1 active alarm · 1 total')).toBeTruthy();
    expect(phone.regions?.[0].radius).toBe(1000);
});

test('a second tap while saving does not create the alarm twice', async () => {
    await openApp();
    fireEvent.press(screen.getByText('+'));
    fireEvent.changeText(await screen.findByPlaceholderText('e.g., Wake up at Home'), 'Home');
    fireEvent.changeText(screen.getByPlaceholderText(/Lat,Lng/), '23.8,90.4');
    fireEvent.press(screen.getByText('Use These Coordinates'));
    const create = screen.getByText('✅ Create Alarm');
    fireEvent.press(create);
    fireEvent.press(create);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Alarm saved', expect.any(String)));
    expect(await loadAlarms()).toHaveLength(1);
});

test('with overlapping areas and no location updates, the second alarm rings after the first is stopped', async () => {
    await savedAlarm({ id: 'first' });
    await savedAlarm({ id: 'second' });
    await syncTracking();
    phone.tracking = null;
    await phone.crossGeofence('first', 'enter');
    await phone.crossGeofence('second', 'enter');
    expect(phone.notifications[0].data.alarmId).toBe('first');
    await stopAlarm();
    expect(phone.notifications[0].data.alarmId).toBe('second');
});

test('deleting everything while alarms ring and wait leaves silence', async () => {
    await savedAlarm({ id: 'first' });
    await savedAlarm({ id: 'second' });
    await openApp();
    await move(STOP);
    expect(phone.isRinging).toBe(true);
    fireEvent.press(screen.getByText('🗑️ All', { includeHiddenElements: true }));
    await pressAlertButton('Delete All');
    expect(phone.isRinging).toBe(false);
    expect(phone.tracking).toBeNull();
});

test('a storage read error never switches tracking off', async () => {
    await savedAlarm();
    await syncTracking();
    jest.spyOn(console, 'error').mockImplementationOnce(() => {});
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
    expect((await syncTracking()).success).toBe(false);
    expect(phone.tracking).not.toBeNull();
    expect(phone.regions).toHaveLength(1);
});

test('geofences lost while location was off come back with the next location', async () => {
    await savedAlarm();
    phone.locationOn = false;
    await syncTracking({ refresh: true });
    phone.regions = null; // Android refuses them while location is off
    phone.locationOn = true;
    await phone.moveTo(FAR);
    expect(phone.regions).toHaveLength(1);
});

describe('warnings about phone settings', () => {
    test('battery saving: explained, and fixed in one tap', async () => {
        await savedAlarm();
        phone.batteryOptimized = true;
        await openApp();
        expect(await screen.findByText(/Battery saving may stop alarms/)).toBeTruthy();
        fireEvent.press(screen.getByText('Fix'));
        await waitFor(() => expect(screen.queryByText(/Battery saving may stop alarms/)).toBeNull());
        expect(phone.openedSettings).toEqual(['android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS']);
    });

    test('location permission removed: warns, opens settings, recovers', async () => {
        const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
        const addListener = jest.mocked(AppState.addEventListener);
        addListener.mockClear();
        await savedAlarm();
        phone.permissions.background = false;
        await openApp();
        expect(await screen.findByText(/Allow all the time/)).toBeTruthy();
        expect(phone.tracking).toBeNull();
        fireEvent.press(screen.getByText('Fix'));
        expect(settings).toHaveBeenCalled();

        phone.permissions.background = true;
        await act(async () => { addListener.mock.calls.forEach(([, listener]) => listener('active')); });
        await waitFor(() => expect(screen.queryByText(/Allow all the time/)).toBeNull());
        await waitFor(() => expect(phone.tracking).not.toBeNull());
    });

    test('location switched off', async () => {
        await savedAlarm();
        phone.locationOn = false;
        await openApp();
        expect(await screen.findByText(/location is off/)).toBeTruthy();
    });

    test('no warning when there is no active alarm', async () => {
        phone.batteryOptimized = true;
        await openApp();
        expect(screen.queryByText(/Battery saving/)).toBeNull();
    });
});
