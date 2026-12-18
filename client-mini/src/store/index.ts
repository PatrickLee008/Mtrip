import Taro from '@tarojs/taro';
import { create } from 'zustand';
import i18n from '@/i18n';
import { preferences, type Context, type Lang, type Mode } from '@/config';
import { loadContext, loadHome } from '@/api/catalog';
import type { Site, Hotel } from '@/api/models';

const key = 'mtrip:mini:' + MINI_API_URL + ':preferences';
function restore() {
  try {
    return preferences(Taro.getStorageSync(key), Taro.getSystemInfoSync().language);
  } catch {
    return preferences(null, 'en-US');
  }
}
const initial = restore();
void i18n.changeLanguage(initial.lang);

interface State extends Context {
  chosen: boolean;
  mode: Mode;
  site?: Site;
  choices: Site[];
  rows: Hotel[];
  loading: boolean;
  failed: boolean;
  change: (patch: Partial<Context & { mode: Mode }>) => void;
  reload: () => Promise<void>;
}

let sequence = 0;
export const useApp = create<State>((set, get) => ({
  ...initial, choices: [], rows: [], loading: false, failed: false,
  change(patch) {
    const current = get();
    const { lang, mode, siteId } = { ...current, ...patch };
    const chosen = current.chosen || !!patch.lang;
    if (lang !== current.lang) void i18n.changeLanguage(lang);
    set({ lang, mode, siteId, chosen });
    try {
      Taro.setStorageSync(key, { lang: chosen ? lang : undefined, mode, siteId });
    } catch {
      Taro.showToast({ icon: 'none', title: i18n.t('failed') });
    }
    if (lang !== current.lang || siteId !== current.siteId) void get().reload();
  },
  async reload() {
    const request = ++sequence;
    const { lang, siteId } = get();
    const ctx = { lang, siteId };
    set({ loading: true, failed: false, rows: [], site: undefined });
    try {
      const state = await loadContext(ctx);
      if (request !== sequence) return;
      set(state);
      const rows = await loadHome(ctx);
      if (request === sequence) set({ rows });
    } catch {
      if (request === sequence) set({ failed: true });
    } finally {
      if (request === sequence) set({ loading: false });
    }
  },
}));

void useApp.getState().reload();
