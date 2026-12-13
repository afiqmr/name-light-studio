import { DEFAULT_PARAMS, type DesignParams } from '../geometry/types';

export interface Settings {
  text: string;
  fontId: string;
  params: DesignParams;
  printerId: string;
  bedMargin: number;
  shellColor: string;
  theme: 'light' | 'dark' | 'auto';
  lighting: 'day' | 'night';
  ledColor: string;
  glow: number;
  showDiffusers: boolean;
  ledOn: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  text: 'AFIQ',
  fontId: 'montserrat',
  params: DEFAULT_PARAMS,
  printerId: 'bambu-a1',
  bedMargin: 3,
  shellColor: '#c8642d',
  theme: 'light',
  lighting: 'day',
  ledColor: '#ffd2a1',
  glow: 1,
  showDiffusers: true,
  ledOn: false,
};

const KEY = 'name-light-studio:last-settings:v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const s = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...s, params: { ...DEFAULT_PARAMS, ...(s.params ?? {}) } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked */
  }
}
