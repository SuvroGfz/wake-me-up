// test-utils/this.ts
// A simulated phone for tests: GPS, geofences, speaker, notifications and permissions.
// test-utils/setup.tsx connects the native modules to it, so tests run the app's real code.

interface Region { identifier: string; latitude: number; longitude: number; radius: number }
interface Point { latitude: number; longitude: number }
type Task = (body: { data: unknown; error: null }) => Promise<void>;

const freshState = () => ({
    position: null as Point | null,
    permissions: { foreground: true, background: true, notifications: true },
    locationOn: true,
    batteryOptimized: false,
    tracking: null as Record<string, any> | null,
    regions: null as Region[] | null,
    soundWorks: true,
    playing: new Set<object>(),
    notifications: [] as any[],
    openedSettings: [] as string[],
});

class Phone {
    tasks: Record<string, Task> = {};
    onNotificationInBackground: ((event: any) => Promise<void>) | null = null;

    constructor() {
        this.reset();
    }

    reset() {
        Object.assign(this, freshState());
    }

    get isRinging() {
        return this.playing.size > 0;
    }

    /** Move the user. Reaches the app only if it is tracking, as on a real phone. */
    async moveTo(position: Point) {
        this.position = position;
        if (!this.tracking) return;
        await this.tasks.BACKGROUND_LOCATION_TRACKING({
            data: { locations: [{ coords: position, timestamp: Date.now() }] },
            error: null,
        });
    }

    /** Google Play services reports a geofence, even if location tracking has died. */
    async crossGeofence(id: string, direction: 'enter' | 'exit') {
        const region = this.regions?.find((r) => r.identifier === id);
        if (!region) return;
        await this.tasks.ALARM_GEOFENCES({
            data: { eventType: direction === 'enter' ? 1 : 2, region },
            error: null,
        });
    }

    async pressStopOnNotification() {
        await this.onNotificationInBackground?.({
            type: 2, // EventType.ACTION_PRESS
            detail: { notification: this.notifications[0], pressAction: { id: 'STOP_ALARM' } },
        });
    }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface Phone extends ReturnType<typeof freshState> {}

export const phone = new Phone();
