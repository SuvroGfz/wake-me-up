import { evaluateAlarm, evaluateGeofence, getAlarmRadius, getGeofenceRadius } from '@/utils/alarmLogic';
import type { Alarm } from '@/models/Alarm';

const NOW = Date.parse('2026-01-01T10:00:00Z');
const STOP = { latitude: 23.8, longitude: 90.4 };

const alarm = (extra: Partial<Alarm> = {}): Alarm => ({
    id: 'a', title: 'Home', coords: STOP, tone: 'alarm1', active: true, radius: 500,
    createdAt: new Date(NOW - 3_600_000).toISOString(),
    ...extra,
});
// One degree of latitude is about 111 km
const at = (meters: number, secondsAgo = 0) => ({
    latitude: STOP.latitude + meters / 111_000,
    longitude: STOP.longitude,
    timestamp: NOW - secondsAgo * 1000,
});

test('rings inside the chosen distance, not outside it', () => {
    expect(evaluateAlarm(alarm(), [at(400)], NOW).ring).toBe(true);
    expect(evaluateAlarm(alarm(), [at(700)], NOW).ring).toBe(false);
    expect(evaluateAlarm(alarm({ radius: 1000 }), [at(700)], NOW).ring).toBe(true);
});

test('old alarms without a distance use 500 m', () => {
    expect(getAlarmRadius({})).toBe(500);
    expect(evaluateAlarm(alarm({ radius: undefined }), [at(400)], NOW).ring).toBe(true);
});

test('does not miss a stop passed in the middle of a batch', () => {
    expect(evaluateAlarm(alarm(), [at(-900, 40), at(0, 20), at(900)], NOW).ring).toBe(true);
});

test('ignores old points in a batch, whatever their order', () => {
    expect(evaluateAlarm(alarm(), [at(2000), at(0, 600)], NOW).ring).toBe(false);
});

test('waits a minute after activation', () => {
    const activatedAt = new Date(NOW - 30_000).toISOString();
    expect(evaluateAlarm(alarm({ activatedAt }), [at(0)], NOW).ring).toBe(false);
    expect(evaluateAlarm(alarm({ activatedAt }), [at(0)], NOW + 40_000).ring).toBe(true);
});

test('a phone clock that moved back does not block the alarm', () => {
    const activatedAt = new Date(NOW + 3_600_000).toISOString();
    expect(evaluateAlarm(alarm({ activatedAt }), [at(0)], NOW).ring).toBe(true);
});

test('set while already inside: arms on leaving, rings on return', () => {
    const inside = alarm({ needsExit: true });
    expect(evaluateAlarm(inside, [at(100)], NOW)).toEqual({ ring: false, leftArea: false });
    expect(evaluateAlarm(inside, [at(550)], NOW).leftArea).toBe(false); // GPS jitter at the edge
    expect(evaluateAlarm(inside, [at(700)], NOW)).toEqual({ ring: false, leftArea: true });
    expect(evaluateAlarm(alarm({ needsExit: false }), [at(300)], NOW).ring).toBe(true);
});

test('ignores alarms with unusable coordinates', () => {
    expect(evaluateAlarm(alarm({ coords: { latitude: NaN, longitude: 90 } }), [at(0)], NOW).ring).toBe(false);
});

test('a rough location neither rings the alarm nor counts as leaving', () => {
    const rough = (meters: number, accuracy: number) => ({ ...at(meters), accuracy });
    expect(evaluateAlarm(alarm(), [rough(0, 1500)], NOW).ring).toBe(false);
    expect(evaluateAlarm(alarm(), [rough(0, 300)], NOW).ring).toBe(true);
    expect(evaluateAlarm(alarm({ radius: 2000 }), [rough(0, 1500)], NOW).ring).toBe(true);
    const inside = alarm({ needsExit: true });
    expect(evaluateAlarm(inside, [rough(900, 1500)], NOW).leftArea).toBe(false);
    expect(evaluateAlarm(inside, [rough(900, 400)], NOW).leftArea).toBe(false);
    expect(evaluateAlarm(inside, [rough(900, 50)], NOW).leftArea).toBe(true);
});

test('geofence: rings on entering, arms on leaving, silent just after activation', () => {
    const none = { ring: false, leftArea: false };
    expect(evaluateGeofence(alarm(), true, NOW)).toEqual({ ring: true, leftArea: false });
    expect(evaluateGeofence(alarm(), false, NOW)).toEqual(none);
    expect(evaluateGeofence(alarm({ needsExit: true }), true, NOW)).toEqual(none);
    expect(evaluateGeofence(alarm({ needsExit: true }), false, NOW)).toEqual({ ring: false, leftArea: true });
    expect(evaluateGeofence(alarm({ activatedAt: new Date(NOW - 5_000).toISOString() }), true, NOW)).toEqual(none);
    expect(getGeofenceRadius(alarm())).toBe(500);
    expect(getGeofenceRadius(alarm({ needsExit: true }))).toBe(600);
});
