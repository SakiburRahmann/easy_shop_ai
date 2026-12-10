import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextThemeAfterToggle,
  normalizeThemePreference,
  resolveEffectiveTheme,
  THEME_STORAGE_KEY,
} from './theme-helpers';

test('THEME_STORAGE_KEY stays stable for cross-session persistence', () => {
  assert.equal(THEME_STORAGE_KEY, 'easyshop-theme');
});

test('normalizeThemePreference fail-closes hostile or unknown values to system', () => {
  assert.equal(normalizeThemePreference('light'), 'light');
  assert.equal(normalizeThemePreference('dark'), 'dark');
  assert.equal(normalizeThemePreference('system'), 'system');
  assert.equal(normalizeThemePreference(null), 'system');
  assert.equal(normalizeThemePreference(undefined), 'system');
  assert.equal(normalizeThemePreference('midnight'), 'system');
  assert.equal(normalizeThemePreference('<script>'), 'system');
});

test('resolveEffectiveTheme honors explicit overrides and falls back to OS preference', () => {
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});

test('nextThemeAfterToggle flips cleanly between light and dark', () => {
  assert.equal(nextThemeAfterToggle('light'), 'dark');
  assert.equal(nextThemeAfterToggle('dark'), 'light');
});
