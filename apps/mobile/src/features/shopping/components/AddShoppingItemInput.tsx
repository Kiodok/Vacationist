import { useState, useRef } from 'react';
import { View, TextInput, Pressable, type TextInputInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface AddShoppingItemInputProps {
  onAdd: (title: string) => void;
  isPending: boolean;
}

export function AddShoppingItemInput({ onAdd, isPending }: AddShoppingItemInputProps) {
  const { t } = useTranslation('shopping');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [title, setTitle] = useState('');
  const inputRef = useRef<TextInputInstance>(null);

  const handleSubmit = () => {
    const trimmed = title.trim();
    if (!trimmed || isPending) return;
    onAdd(trimmed);
    setTitle('');
    inputRef.current?.focus();
  };

  return (
    <View className="flex-row items-center px-md pt-sm pb-md gap-sm border-t border-border bg-surface">
      <TextInput
        ref={inputRef}
        className="flex-1 bg-surface-elevated border border-border rounded-sm px-md py-sm text-text-primary text-body"
        placeholderTextColor="#5C5C5C"
        placeholder={t('placeholder.item')}
        value={title}
        onChangeText={setTitle}
        onSubmitEditing={handleSubmit}
        returnKeyType="done"
        maxLength={100}
        blurOnSubmit={false}
      />
      <Pressable
        onPress={handleSubmit}
        disabled={!title.trim() || isPending}
        className={`w-[40px] h-[40px] rounded-sm items-center justify-center ${
          !title.trim() || isPending ? 'bg-surface-elevated' : 'bg-primary'
        }`}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <ThemedIcon
          name="add"
          size={22}
          color={!title.trim() || isPending ? '#5C5C5C' : isColorful ? colors.surface : '#FFFFFF'}
        />
      </Pressable>
    </View>
  );
}
