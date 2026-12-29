import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

function applyTheme(value: string | null, blocked = false) {
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  runInNewContext(THEME_INIT_SCRIPT, {
    document: { documentElement: root },
    localStorage: { getItem: () => { if (blocked) throw new Error('blocked'); return value; } },
  });
  return root;
}

describe('Theme before first paint', () => {
  it('applies the saved light theme synchronously before hydration', () => {
    const root = applyTheme('light');
    expect(root.dataset['theme']).toBe('light');
    expect(root.style['colorScheme']).toBe('light');
  });
  it('keeps dark as the default without a saved preference', () => {
    expect(applyTheme(null).dataset['theme']).toBe('dark');
  });
  it('keeps the app usable when browser storage is blocked', () => {
    expect(applyTheme(null, true).dataset['theme']).toBe('dark');
  });
});
