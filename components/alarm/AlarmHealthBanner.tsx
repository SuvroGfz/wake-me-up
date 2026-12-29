// components/alarm/AlarmHealthBanner.tsx
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAlarmHealth } from '@/hooks/useAlarmHealth';

/** Warns when a phone setting would stop active alarms from ringing. */
export default function AlarmHealthBanner({ hasActiveAlarms }: { hasActiveAlarms: boolean }) {
    const { issue, fix } = useAlarmHealth(hasActiveAlarms);
    if (!issue) return null;

    return (
        <View style={styles.banner}>
            <Text style={styles.text}>⚠️ {issue.message}</Text>
            {issue.fix && (
                <TouchableOpacity style={styles.button} onPress={fix} accessibilityRole="button">
                    <Text style={styles.buttonText}>Fix</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: '#fef3c7',
        padding: 12,
        marginHorizontal: 16,
        marginTop: 16,
        borderRadius: 8,
    },
    text: { flex: 1, color: '#92400e', fontSize: 14, lineHeight: 20 },
    button: { backgroundColor: '#92400e', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 10 },
    buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});
