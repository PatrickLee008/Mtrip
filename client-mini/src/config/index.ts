export const languages = { 'en-US': 'English', 'my-MM': 'မြန်မာ', 'zh-CN': '简体中文' };
export type Lang = keyof typeof languages;
export type Mode = 'lite' | 'full';
export interface Context {
  lang: Lang;
  siteId: number;
}

export function detectLang(value: string): Lang {
  const code = value.toLowerCase().split(/[-_]/)[0];
  return code === 'zh' ? 'zh-CN' : code === 'my' ? 'my-MM' : 'en-US';
}

export function preferences(saved: unknown, system: string) {
  const prefs = saved && typeof saved === 'object' ? saved : {};
  const lang = 'lang' in prefs && typeof prefs.lang === 'string' &&
    Object.prototype.hasOwnProperty.call(languages, prefs.lang) ? prefs.lang as Lang : undefined;
  return {
    lang: lang ?? detectLang(system),
    chosen: !!lang,
    mode: 'mode' in prefs && prefs.mode === 'full' ? 'full' as const : 'lite' as const,
    siteId: 'siteId' in prefs && typeof prefs.siteId === 'number' && Number.isSafeInteger(prefs.siteId) &&
      prefs.siteId > 0 ? prefs.siteId : 7,
  };
}
