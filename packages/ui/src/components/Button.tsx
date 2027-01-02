import { Platform, Pressable, Text, ActivityIndicator } from 'react-native';
import { useResolvedTheme } from '../themeContext';
import { useThemeColors } from '../theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  className?: string;
}

const variantStyles: Record<ButtonVariant, { container: string; text: string }> = {
  primary: {
    container: 'bg-primary',
    text: 'font-semibold',
  },
  secondary: {
    container: 'bg-transparent border border-primary',
    text: 'text-primary font-semibold',
  },
  ghost: {
    container: 'bg-transparent',
    text: 'text-primary',
  },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  className = '',
}: ButtonProps) {
  const theme = useResolvedTheme();
  const colors = useThemeColors();
  const styles = variantStyles[variant];
  const isDisabled = disabled || loading;
  const isColorful = theme === 'colorful';

  // In colorful mode, bg-primary is #6B3A75 — use brighter surfaceElevated (#FEE0AD) for
  // primary text/spinner, and surface pill + textPrimary (#690F0C) for secondary/ghost so
  // contrast passes comfortably against both #FDA444 and #FECE8A.
  const webShadow = isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : undefined;
  const containerStyle = isColorful
    ? variant === 'primary'
      ? webShadow
      : variant === 'secondary'
        ? {
            backgroundColor: colors.surface,
            borderWidth: 2,
            borderColor: colors.primary,
            ...webShadow,
          }
        : undefined
    : undefined;

  const textColor = isColorful
    ? variant === 'primary'
      ? colors.surfaceElevated
      : colors.textPrimary
    : variant === 'primary'
      ? '#FFFFFF'
      : colors.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      className={`min-h-[48px] rounded-md px-lg items-center justify-center flex-row gap-sm ${styles.container} ${isDisabled ? 'opacity-50' : ''} ${className}`}
      style={containerStyle}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon}
          <Text className={`text-body ${styles.text}`} style={{ color: textColor }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}
