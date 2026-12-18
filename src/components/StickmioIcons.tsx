import React from 'react';
import {StyleSheet, View} from 'react-native';
import {COLORS, s} from '../theme/theme';
import {MainTab} from '../types/stremio';

interface LogoProps {
  size?: number;
}

const WOOD = '#A8693A';
const WOOD_DARK = '#6B3F1E';
const TWINE = '#E8D3A0';

type Pt = [number, number];

/** Rotated bar (a "stick") between two points, in a box of `size` px. */
const stickStyle = (a: Pt, b: Pt, size: number, thick: number) => {
  const ax = a[0] * size;
  const ay = a[1] * size;
  const bx = b[0] * size;
  const by = b[1] * size;
  const len = Math.hypot(bx - ax, by - ay);
  const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  return {
    position: 'absolute' as const,
    width: len,
    height: thick,
    left: (ax + bx) / 2 - len / 2,
    top: (ay + by) / 2 - thick / 2,
    borderRadius: thick / 2,
    transform: [{rotate: `${angle}deg`}],
  };
};

/** Stickmio logo: a play triangle built from three lashed wooden sticks. */
export const StickmioLogoMark: React.FC<LogoProps> = ({size = s(44)}) => {
  const thick = Math.max(3, Math.round(size * 0.13));
  const knot = Math.max(3, Math.round(size * 0.12));
  const A: Pt = [0.26, 0.17];
  const B: Pt = [0.26, 0.83];
  const C: Pt = [0.82, 0.5];
  const sticks: Array<[Pt, Pt]> = [
    [A, B],
    [A, C],
    [B, C],
  ];

  return (
    <View
      style={[
        styles.logoOuter,
        {width: size, height: size, borderRadius: Math.round(size * 0.22)},
      ]}>
      {sticks.map(([from, to], i) => (
        <View
          key={i}
          style={[
            stickStyle(from, to, size, thick),
            styles.stick,
            {borderWidth: Math.max(1, Math.round(size * 0.02))},
          ]}
        />
      ))}
      {[A, B, C].map((pt, i) => (
        <View
          key={`k${i}`}
          style={[
            styles.knot,
            {
              width: knot,
              height: knot,
              borderRadius: knot / 2,
              left: pt[0] * size - knot / 2,
              top: pt[1] * size - knot / 2,
            },
          ]}
        />
      ))}
    </View>
  );
};
export const PlayTriangleIcon: React.FC<{
  size?: number;
  color?: string;
}> = ({size = s(14), color = COLORS.text}) => {
  const h = Math.round(size * 0.65);
  return (
    <View
      style={[
        styles.playTri,
        {
          borderLeftWidth: size,
          borderTopWidth: h,
          borderBottomWidth: h,
          borderLeftColor: color,
          marginLeft: Math.round(size * 0.15),
        },
      ]}
    />
  );
};

interface NavIconProps {
  tab: MainTab;
  active?: boolean;
  size?: number;
}

export const NavIcon: React.FC<NavIconProps> = ({
  tab,
  active = false,
  size = s(22),
}) => {
  const color = active ? COLORS.text : COLORS.textSecondary;

  if (tab === 'home') {
    const roofSize = Math.round(size * 0.48);
    const bodyW = Math.round(size * 0.64);
    const bodyH = Math.round(size * 0.42);
    return (
      <View style={[styles.iconBox, {width: size, height: size}]}>
        <View
          style={[
            styles.homeRoof,
            {
              borderBottomWidth: roofSize,
              borderLeftWidth: roofSize,
              borderRightWidth: roofSize,
              borderBottomColor: color,
            },
          ]}
        />
        <View
          style={[
            styles.homeBody,
            {width: bodyW, height: bodyH, backgroundColor: color},
          ]}
        />
      </View>
    );
  }

  if (tab === 'search') {
    const ring = Math.round(size * 0.62);
    const handle = Math.round(size * 0.34);
    return (
      <View style={[styles.iconBox, {width: size, height: size}]}>
        <View
          style={[
            styles.searchRing,
            {
              width: ring,
              height: ring,
              borderRadius: ring / 2,
              borderColor: color,
            },
          ]}
        />
        <View
          style={[
            styles.searchHandle,
            {
              width: handle,
              backgroundColor: color,
              bottom: Math.round(size * 0.14),
              right: Math.round(size * 0.08),
            },
          ]}
        />
      </View>
    );
  }

  if (tab === 'library') {
    const w = Math.round(size * 0.56);
    const h = Math.round(size * 0.72);
    return (
      <View style={[styles.iconBox, {width: size, height: size}]}>
        <View
          style={[
            styles.bookmarkBack,
            {width: w, height: h, borderColor: color},
          ]}
        />
        <View
          style={[
            styles.bookmarkBar,
            {width: Math.round(w * 0.6), backgroundColor: color},
          ]}
        />
      </View>
    );
  }

  if (tab === 'addons') {
    const sq = Math.round(size * 0.34);
    const gap = Math.round(size * 0.1);
    return (
      <View style={[styles.iconBox, {width: size, height: size}]}>
        <View style={[styles.gridRow, {gap}]}>
          <View style={[styles.gridCell, {width: sq, height: sq, backgroundColor: color}]} />
          <View style={[styles.gridCell, {width: sq, height: sq, backgroundColor: active ? COLORS.accentBright : color}]} />
        </View>
        <View style={[styles.gridRow, {gap, marginTop: gap}]}>
          <View style={[styles.gridCell, {width: sq, height: sq, backgroundColor: color}]} />
          <View style={[styles.gridCell, {width: sq, height: sq, backgroundColor: color}]} />
        </View>
      </View>
    );
  }

  // account / settings sliders
  const barW = Math.round(size * 0.78);
  const knob = Math.round(size * 0.24);
  return (
    <View style={[styles.iconBox, {width: size, height: size}]}>
      <View style={[styles.sliderTrack, {width: barW, backgroundColor: color}]}>
        <View style={[styles.sliderKnob, {width: knob, height: knob, borderRadius: knob / 2, backgroundColor: color, left: Math.round(barW * 0.15)}]} />
      </View>
      <View style={[styles.sliderTrack, {width: barW, backgroundColor: color, marginTop: Math.round(size * 0.22)}]}>
        <View style={[styles.sliderKnob, {width: knob, height: knob, borderRadius: knob / 2, backgroundColor: color, right: Math.round(barW * 0.15)}]} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  logoOuter: {
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
  },
  stick: {
    backgroundColor: WOOD,
    borderColor: WOOD_DARK,
  },
  knot: {
    position: 'absolute',
    backgroundColor: TWINE,
  },
  playTri: {
    width: 0,
    height: 0,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#FFFFFF',
  },
  iconBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeRoof: {
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  homeBody: {
    borderBottomLeftRadius: s(3),
    borderBottomRightRadius: s(3),
    marginTop: s(1),
  },
  searchRing: {
    borderWidth: s(2.5),
    marginRight: s(3),
    marginBottom: s(3),
  },
  searchHandle: {
    position: 'absolute',
    height: s(2.5),
    borderRadius: s(2),
    transform: [{rotate: '45deg'}],
  },
  bookmarkBack: {
    borderWidth: s(2.2),
    borderRadius: s(4),
  },
  bookmarkBar: {
    position: 'absolute',
    height: s(2.2),
    borderRadius: s(2),
  },
  gridRow: {
    flexDirection: 'row',
  },
  gridCell: {
    borderRadius: s(2.5),
  },
  sliderTrack: {
    height: s(2.2),
    borderRadius: s(2),
    justifyContent: 'center',
  },
  sliderKnob: {
    position: 'absolute',
  },
});
