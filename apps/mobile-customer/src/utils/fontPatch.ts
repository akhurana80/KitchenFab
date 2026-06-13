import React from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

/**
 * Applies the Inter typeface app-wide by mapping each fontWeight to its
 * matching loaded Inter family. React Native ignores `fontWeight` when a
 * custom `fontFamily` is set, so we resolve weight → family here once instead
 * of editing every style block. Styles that already set an explicit
 * `fontFamily` are left untouched.
 *
 * Only four faces are bundled (400/600/700/800); 500 rounds to SemiBold and
 * 900 rounds to ExtraBold so nothing falls back to the system font.
 */
const WEIGHT_TO_FAMILY: Record<string, string> = {
  '100': 'Inter_400Regular',
  '200': 'Inter_400Regular',
  '300': 'Inter_400Regular',
  '400': 'Inter_400Regular',
  normal: 'Inter_400Regular',
  '500': 'Inter_600SemiBold',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  bold: 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
  '900': 'Inter_800ExtraBold',
};

function resolveFamily(style: any): string | null {
  const flat = StyleSheet.flatten(style) || {};
  if (flat.fontFamily) return null; // explicit family already chosen — respect it
  const weight = flat.fontWeight != null ? String(flat.fontWeight) : '400';
  return WEIGHT_TO_FAMILY[weight] ?? 'Inter_400Regular';
}

let patched = false;

/** Call once, as early as possible (module import in App). Safe to call twice. */
export function applyInterFont(): void {
  if (patched) return;
  patched = true;

  for (const Component of [Text, TextInput] as any[]) {
    const original = Component.render;
    if (typeof original !== 'function') continue;
    Component.render = function patchedRender(...args: any[]) {
      const element = original.apply(this, args);
      if (!element) return element;
      try {
        const family = resolveFamily(element.props?.style);
        if (!family) return element;
        return React.cloneElement(element, {
          style: [{ fontFamily: family }, element.props.style],
        });
      } catch {
        return element;
      }
    };
  }
}
