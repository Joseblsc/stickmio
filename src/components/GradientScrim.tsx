import React from 'react';
import {StyleProp, StyleSheet, View, ViewStyle} from 'react-native';

export type ScrimDirection = 'bottom' | 'top' | 'left' | 'right';

interface GradientScrimProps {
  direction?: ScrimDirection;
  color?: string;
  maxOpacity?: number;
  style?: StyleProp<ViewStyle>;
}

const STOPS = [0.04, 0.12, 0.24, 0.42, 0.62, 0.8, 0.93, 1.0];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  return hex;
}

export const GradientScrim: React.FC<GradientScrimProps> = ({
  direction = 'bottom',
  color = '#0C0B13',
  maxOpacity = 1,
  style,
}) => {
  const isHorizontal = direction === 'left' || direction === 'right';
  const orderedStops =
    direction === 'top' || direction === 'left'
      ? [...STOPS].reverse()
      : STOPS;

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        isHorizontal ? styles.row : styles.col,
        style,
      ]}>
      {orderedStops.map((stop, idx) => (
        <View
          key={idx}
          style={[
            styles.band,
            {backgroundColor: hexToRgba(color, stop * maxOpacity)},
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
  },
  col: {
    flexDirection: 'column',
  },
  row: {
    flexDirection: 'row',
  },
  band: {
    flex: 1,
  },
});
