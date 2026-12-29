// services/audioService.ts — add imports
import { Audio, type AVPlaybackSource } from 'expo-av';
import { Vibration } from 'react-native';
import { Alarm, AlarmTone } from '@/models/Alarm';
import { alarmTones } from '@/assets/audio/alarm-tones';
import { ALARM_VOLUME, DEFAULT_ALARM_TONE } from '@/constants/values';

let currentSound: Audio.Sound | null = null;


/**
 * Initialize audio mode for background playback
 */
export const initAudioMode = async (): Promise<void> => {
    try {
        await Audio.setAudioModeAsync({
            playsInSilentModeIOS: true,
            staysActiveInBackground: true,
            shouldDuckAndroid: true,
            playThroughEarpieceAndroid: false,
        });
    } catch (error) {
        console.error('[AudioService] Failed to set audio mode:', error);
    }
};

/**
 * Play the alarm sound on a loop, with vibration if enabled.
 * Falls back to the default tone if the chosen one fails.
 * Never throws; returns whether a sound is playing.
 */
export const playAlarmSound = async (alarm: Alarm): Promise<boolean> => {
    await stopAlarmSound();

    if (alarm.vibrate !== false) {
        try {
            Vibration.vibrate([0, 400, 200, 400, 200], true);
        } catch (error) {
            console.warn('[AudioService] Vibration failed or not available:', error);
        }
    }

    // The app may have been started in the background without any screen.
    await initAudioMode();

    const sources: AVPlaybackSource[] = [
        alarm.customToneUri ? { uri: alarm.customToneUri } : alarmTones[alarm.tone],
        alarmTones[DEFAULT_ALARM_TONE],
    ].filter(Boolean);

    for (const source of sources) {
        try {
            const { sound } = await Audio.Sound.createAsync(source, {
                isLooping: true,
                volume: ALARM_VOLUME,
            });
            currentSound = sound;
            const status = await sound.playAsync();
            if (status.isLoaded) return true;
        } catch (error) {
            console.error('[AudioService] Failed to play alarm tone:', error);
        }
        await currentSound?.unloadAsync().catch(() => {});
        currentSound = null;
    }
    return false;
};

/**
 * Stop alarm sound and vibration
 */
export const stopAlarmSound = async (): Promise<void> => {
    try {
        // Stop vibration first
        try {
            Vibration.cancel();
        } catch (vErr) {
            console.warn('[AudioService] Failed to cancel vibration:', vErr);
        }

        if (currentSound) {
            // For safety check status then stop + unload
            const status = await currentSound.getStatusAsync();
            if (status?.isLoaded) {
                if (status.isPlaying) {
                    await currentSound.stopAsync();
                }
                await currentSound.unloadAsync();
            }
            currentSound = null;
            console.log('[AudioService] Alarm stopped');
        }
    } catch (error) {
        console.error('[AudioService] Failed to stop alarm:', error);
    }
};


/**
 * Check if alarm is currently playing
 */
export const isAlarmPlaying = async (): Promise<boolean> => {
    if (!currentSound) return false;

    try {
        const status = await currentSound.getStatusAsync();
        return status.isLoaded && status.isPlaying;
    } catch (error) {
        console.error('[AudioService] Failed to check playing status:', error);
        return false;
    }
};

/**
 * Set alarm volume
 */
export const setAlarmVolume = async (volume: number): Promise<void> => {
    if (!currentSound) return;

    try {
        await currentSound.setVolumeAsync(Math.max(0, Math.min(1, volume)));
    } catch (error) {
        console.error('[AudioService] Failed to set volume:', error);
    }
};

/** -----------------------------
 * TONE PREVIEW PLAYER
 * -----------------------------
 */

let previewSound: Audio.Sound | null = null;

/**
 * Stop preview tone
 */
export const stopPreviewTone = async (): Promise<void> => {
    try {
        if (previewSound) {
            const status = await previewSound.getStatusAsync();
            if (status?.isLoaded) {
                await previewSound.stopAsync();
                await previewSound.unloadAsync();
            }
            previewSound = null;
        }
    } catch (error) {
        console.error('[AudioService] Failed to stop preview tone:', error);
    }
};

/**
 * Play a one-time tone preview when selecting alarm tones.
 */
export const playPreviewTone = async (tone: AlarmTone): Promise<void> => {
    try {
        // stop any previous preview
        await stopPreviewTone();

        const source = alarmTones[tone]; // local asset

        const { sound } = await Audio.Sound.createAsync(
            source,
            {
                isLooping: false,
                volume: 0.9,
                shouldPlay: true,
            }
        );

        previewSound = sound;

        await sound.playAsync();

        // auto-clean after completion
        sound.setOnPlaybackStatusUpdate(async (status) => {
            if (status.isLoaded && status.didJustFinish) {
                await stopPreviewTone();
            }
        });

    } catch (error) {
        console.error('[AudioService] Failed to play preview tone:', error);
    }
};
