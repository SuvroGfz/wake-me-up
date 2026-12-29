// components/map/MapAttribution.tsx
// Credit required by the OpenStreetMap and OpenMapTiles licences. Keep it visible on every map.
import React from 'react';
import { Linking, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

const open = (url: string) => () => {
  Linking.openURL(url).catch(() => {});
};

export default function MapAttribution({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.container, style]}>
      <Text style={styles.text}>
        <Text style={styles.link} onPress={open('https://openfreemap.org')}>
          OpenFreeMap
        </Text>
        {' © '}
        <Text style={styles.link} onPress={open('https://www.openmaptiles.org/')}>
          OpenMapTiles
        </Text>
        {' Data from '}
        <Text style={styles.link} onPress={open('https://www.openstreetmap.org/copyright')}>
          OpenStreetMap
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  text: { fontSize: 11, color: '#334155' },
  link: { textDecorationLine: 'underline' },
});
