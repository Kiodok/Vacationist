import { useState } from 'react';
import { TextInput, View, Text, type TextInputProps } from 'react-native';
import { useThemeColors } from '../theme';

interface InputProps extends Omit<TextInputProps, 'className'> {
  label?: string;
  /** Appends a red asterisk to the label instead of relying on "(optional)" suffix text — mark only genuinely required fields. */
  required?: boolean;
  error?: string;
  className?: string;
}

export function Input({ label, required = false, error, className = '', ...props }: InputProps) {
  const [focused, setFocused] = useState(false);
  const themeColors = useThemeColors();

  const borderColor = error
    ? 'border-danger'
    : focused
      ? 'border-primary'
      : 'border-border';

  return (
    <View className={`gap-sm ${className}`}>
      {label && (
        <Text className="text-label text-text-secondary uppercase">
          {label}{required && <Text className="text-danger"> *</Text>}
        </Text>
      )}
      <TextInput
        className={`min-h-[48px] rounded-sm bg-surface border ${borderColor} px-md text-body text-text-primary`}
        placeholderTextColor={themeColors.textMuted}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        {...props}
      />
      {!!error && <Text className="text-body-small text-danger">{error}</Text>}
    </View>
  );
}
