import React from 'react';
import TestRenderer from 'react-test-renderer';
import { useTheme } from '../../src/hooks/use-theme';
import { useThemeStore } from '../../src/store/themeStore';

function getHookValue() {
  let value: any;
  function Component() {
    value = useTheme();
    return null;
  }
  TestRenderer.act(() => {
    TestRenderer.create(React.createElement(Component));
  });
  return value;
}

describe('use-theme hook', () => {
  test('useTheme returns hybrid theme by default with emerald primary', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'hybrid', primaryColor: 'green' });
    });
    const theme = getHookValue();
    expect(theme.mode).toBe('hybrid');
    expect(theme.primary).toBe('#10B981');
  });

  test('useTheme returns teal hex when primaryColor is teal', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'dark', primaryColor: 'teal' });
    });
    const theme = getHookValue();
    expect(theme.mode).toBe('dark');
    expect(theme.primary).toBe('#14B8A6');
  });

  test('useTheme returns purple hex when primaryColor is purple', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'light', primaryColor: 'purple' });
    });
    const theme = getHookValue();
    expect(theme.primary).toBe('#8B5CF6');
  });

  test('useTheme returns rose hex when primaryColor is rose', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ primaryColor: 'rose' });
    });
    const theme = getHookValue();
    expect(theme.primary).toBe('#F43F5E');
  });

  test('useTheme returns orange hex when primaryColor is orange', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ primaryColor: 'orange' });
    });
    const theme = getHookValue();
    expect(theme.primary).toBe('#F97316');
  });

  test('useTheme returns sky hex when primaryColor is sky', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ primaryColor: 'sky' });
    });
    const theme = getHookValue();
    expect(theme.primary).toBe('#0EA5E9');
  });

  test('useTheme unknown color defaults to emerald hex', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ primaryColor: 'unknown' as any });
    });
    const theme = getHookValue();
    expect(theme.primary).toBe('#10B981');
  });

  test('useTheme applies color combination surfaces for both light and dark modes', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'light', colorCombo: 'ocean', primaryColor: 'sky' });
    });
    const lightOcean = getHookValue();
    expect(lightOcean.background).toBe('#EEF6FF');
    expect(lightOcean.primary).toBe('#0EA5E9');
    expect(lightOcean.heroGradient).toEqual(['#0EA5E9', '#0284C7', '#075985']);

    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'dark', colorCombo: 'ocean', primaryColor: 'sky' });
    });
    const darkOcean = getHookValue();
    expect(darkOcean.background).toBe('#081426');
    expect(darkOcean.surface).toBe('#11223D');
    expect(darkOcean.primary).toBe('#0EA5E9');
  });

  test('useTheme supports mixing a color combination with a custom accent color', () => {
    TestRenderer.act(() => {
      useThemeStore.setState({ mode: 'dark', colorCombo: 'carbon', primaryColor: 'rose' });
    });
    const mixed = getHookValue();
    expect(mixed.background).toBe('#060608');
    expect(mixed.surface).toBe('#141418');
    expect(mixed.primary).toBe('#F43F5E');
    expect(mixed.heroGradient[0]).toBe('#F43F5E');
  });
});
