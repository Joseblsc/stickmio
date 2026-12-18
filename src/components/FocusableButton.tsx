import React, {useState} from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  ViewStyle,
} from 'react-native';
import {COLORS, fs, s} from '../theme/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface FocusableButtonProps {
  label: string;
  onPress: () => void;
  onFocus?: () => void;
  variant?: ButtonVariant;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  pill?: boolean;
  hasTVPreferredFocus?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export const FocusableButton: React.FC<FocusableButtonProps> = ({
  label,
  onPress,
  onFocus,
  variant = 'secondary',
  active = false,
  disabled = false,
  compact = false,
  pill = false,
  hasTVPreferredFocus = false,
  accessibilityHint,
  style,
  textStyle,
  testID,
}) => {
  const [focused, setFocused] = useState(false);

  const variantStyle =
    variant === 'primary'
      ? styles.primary
      : variant === 'danger'
      ? styles.danger
      : variant === 'ghost'
      ? styles.ghost
      : styles.secondary;

  return (
    <Pressable
      testID={testID}
      role="button"
      aria-label={label}
      accessibilityHint={accessibilityHint || label}
      disabled={disabled}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onPress={onPress}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onBlur={() => setFocused(false)}
      style={[
        styles.base,
        compact && styles.compact,
        pill && styles.pill,
        variantStyle,
        active && styles.active,
        focused && styles.focused,
        focused && variant === 'primary' && styles.primaryFocused,
        disabled && styles.disabled,
        style,
      ]}>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          compact && styles.compactLabel,
          active && styles.activeLabel,
          focused && styles.focusedLabel,
          textStyle,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: s(24),
    paddingVertical: s(13),
    borderRadius: s(12),
    borderWidth: s(3),
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: {
    paddingHorizontal: s(16),
    paddingVertical: s(8),
    borderRadius: s(10),
  },
  pill: {
    borderRadius: s(999),
  },
  primary: {
    backgroundColor: COLORS.accent,
  },
  primaryFocused: {
    backgroundColor: '#8B6DF8',
  },
  secondary: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.border,
  },
  ghost: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  danger: {
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  active: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  focused: {
    borderColor: COLORS.focusBorder,
    backgroundColor: COLORS.surfaceFocused,
    transform: [{scale: 1.04}],
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    color: COLORS.text,
    fontSize: fs(20),
    fontWeight: '600',
  },
  compactLabel: {
    fontSize: fs(17),
  },
  activeLabel: {
    color: COLORS.text,
    fontWeight: '700',
  },
  focusedLabel: {
    color: COLORS.text,
    fontWeight: '700',
  },
});
