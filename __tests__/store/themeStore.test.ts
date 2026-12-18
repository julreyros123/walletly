import { useThemeStore } from '../../src/store/themeStore';
import { storage } from '../../src/utils/storage';

describe('themeStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useThemeStore.setState({ mode: 'hybrid', primaryColor: 'green', colorCombo: 'classic' });
  });

  test('setMode updates mode and persists to storage', async () => {
    const setItemSpy = jest.spyOn(storage, 'setItem');
    await useThemeStore.getState().setMode('dark');

    expect(useThemeStore.getState().mode).toBe('dark');
    expect(setItemSpy).toHaveBeenCalledWith('cbudget_theme_mode', 'dark');
  });

  test('setPrimaryColor updates color and persists to storage', async () => {
    const setItemSpy = jest.spyOn(storage, 'setItem');
    await useThemeStore.getState().setPrimaryColor('purple');

    expect(useThemeStore.getState().primaryColor).toBe('purple');
    expect(setItemSpy).toHaveBeenCalledWith('cbudget_primary_color', 'purple');
  });

  test('hydrate restores saved theme preferences from storage', async () => {
    jest.spyOn(storage, 'getItem').mockImplementation(async (key: string) => {
      if (key === 'cbudget_theme_mode') return 'light';
      if (key === 'cbudget_primary_color') return 'teal';
      return null;
    });

    await useThemeStore.getState().hydrate();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().primaryColor).toBe('teal');
  });

  test('hydrate with null values in storage falls back to defaults hybrid, green, and classic', async () => {
    jest.spyOn(storage, 'getItem').mockResolvedValue(null);

    await useThemeStore.getState().hydrate();
    expect(useThemeStore.getState().mode).toBe('hybrid');
    expect(useThemeStore.getState().primaryColor).toBe('green');
    expect(useThemeStore.getState().colorCombo).toBe('classic');
  });

  test('applyColorCombination updates both colorCombo and paired recommendedAccent and persists both', async () => {
    const setItemSpy = jest.spyOn(storage, 'setItem');
    await useThemeStore.getState().applyColorCombination('lavender');

    expect(useThemeStore.getState().colorCombo).toBe('lavender');
    expect(useThemeStore.getState().primaryColor).toBe('purple');
    expect(setItemSpy).toHaveBeenCalledWith('cbudget_color_combo', 'lavender');
    expect(setItemSpy).toHaveBeenCalledWith('cbudget_primary_color', 'purple');
  });

  test('setColorCombo updates only colorCombo so users can mix and match accents', async () => {
    useThemeStore.setState({ mode: 'dark', primaryColor: 'rose', colorCombo: 'classic' });
    await useThemeStore.getState().setColorCombo('ocean');

    expect(useThemeStore.getState().colorCombo).toBe('ocean');
    expect(useThemeStore.getState().primaryColor).toBe('rose');
  });
});
