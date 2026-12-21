import React, { useEffect, useRef } from 'react';
import { findNodeHandle, Platform, StyleSheet, TextInput, type TextInputProps } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const mask = Platform.OS === 'android'
  ? requireOptionalNativeModule<{ applyMask(tag: number): Promise<void> }>('MtripPasswordMask')
  : null;

/** Keep the native secure field and autofill. Only the view tag crosses the native bridge. */
export default function PasswordInput({ secureTextEntry = true, style, ...props }: TextInputProps) {
  const input = useRef<TextInput>(null);
  useEffect(() => {
    if (!mask || !secureTextEntry) return;
    const tag = findNodeHandle(input.current);
    if (tag != null) {
      // A dismissed screen may already have released this tag. Native masking stays active.
      void mask.applyMask(tag).catch(() => undefined);
    }
  }, [secureTextEntry]);

  return (
    <TextInput
      autoCorrect={false}
      spellCheck={false}
      {...props}
      ref={input}
      secureTextEntry={secureTextEntry}
      style={[style, Platform.OS === 'android' && secureTextEntry && styles.masked]}
    />
  );
}

const styles = StyleSheet.create({
  masked: { fontFamily: 'monospace', includeFontPadding: false, textAlignVertical: 'center', paddingVertical: 0 },
});
