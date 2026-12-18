import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import locales from '@/generated/locales.json';

const en = {
  language: 'Language', mode: 'Display mode', full: 'Full', simple: 'Lite',
  site: 'Site', recommended: 'Recommended hotels', searchHotel: 'Search hotels',
  failed: 'Could not load data. Please try again.', from: 'From {{price}}',
  listFailed: 'Hotel search is unavailable. Showing recommendations only.',
  pickInfo: 'Your saved hotels will appear here once account linking is available.',
  promoInfo: 'Offers and coupons are coming soon.', browse: 'Explore hotels',
};
const zh: typeof en = {
  language: '语言', mode: '显示模式', full: '完整版', simple: '关怀版',
  site: '站点', recommended: '推荐酒店', searchHotel: '搜索酒店',
  failed: '数据加载失败，请重试', from: '{{price}} 起',
  listFailed: '酒店搜索暂不可用，目前仅展示推荐酒店。',
  pickInfo: '账号绑定功能开放后，可在这里查看收藏的酒店。', promoInfo: '优惠活动与优惠券即将开放。', browse: '浏览酒店',
};
const my: typeof en = {
  language: 'ဘာသာစကား', mode: 'ပြသမှုပုံစံ', full: 'အပြည့်အစုံ', simple: 'ရိုးရှင်း',
  site: 'ဒေသ', recommended: 'အကြံပြုဟိုတယ်များ', searchHotel: 'ဟိုတယ်ရှာပါ',
  failed: 'ရယူ၍မရပါ။ ထပ်ကြိုးစားပါ။', from: '{{price}} မှစ၍',
  listFailed: 'ရှာဖွေ၍မရပါ။ အကြံပြုဟိုတယ်များသာ ပြထားပါသည်။',
  pickInfo: 'အကောင့်ချိတ်ဆက်ပြီးလျှင် သိမ်းထားသောဟိုတယ်များကို ကြည့်နိုင်ပါမည်။',
  promoInfo: 'လျှော့ဈေးနှင့် ကူပွန်များ မကြာမီ ရရှိပါမည်။', browse: 'ဟိုတယ်များကြည့်ရန်',
};
void i18n.use(initReactI18next).init({
  lng: 'en-US', fallbackLng: 'en-US', initImmediate: false, compatibilityJSON: 'v3',
  interpolation: { escapeValue: false },
  resources: {
    'en-US': { translation: { ...locales['en-US'], ...en } },
    'my-MM': { translation: { ...locales['my-MM'], ...my } },
    'zh-CN': { translation: { ...locales['zh-CN'], ...zh } },
  },
});
export default i18n;
