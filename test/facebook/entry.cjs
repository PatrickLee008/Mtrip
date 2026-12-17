// Run with the dependencies already installed by client-app/npm ci.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test } = require('node:test');
const app = createRequire(resolve(__dirname, '../../client-app/package.json'));
const React = app('react');
const ShallowRenderer = app('react-shallow-renderer');
const ts = app('typescript');
const source = readFileSync(app.resolve('./src/components/user/FacebookLoginEntry.tsx'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
} }).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));

function render(outcome, platform = 'android') {
  let siteId = 7;
  const calls = [];
  class ApiError extends Error { code = 40301; }
  const mocks = {
    react: React,
    'react-native': { Platform: { OS: platform }, StyleSheet: { create: s => s },
      Pressable: 'button', Text: 'text', Modal: 'modal', View: 'view', ActivityIndicator: 'spinner' },
    'react-i18next': { useTranslation: () => ({ t: key => key }) },
    '@react-navigation/native': { useNavigation: () => ({ reset: nav => calls.push(nav.routes[0].params.screen) }) },
    '@/api/request': { ApiError },
    '@/api/types': { API_CODE: { FORBIDDEN: 40301 } },
    '@/api/facebook': {
      facebookAndroidSettings: async () => { calls.push('settings'); return { appId: '123', consentVersion: 'v1' }; },
      facebookAndroidLogin: async (token, version) => {
        calls.push([token, version]);
        if (outcome === 'restricted') throw new ApiError();
        if (outcome === 'switch') siteId++;
        return { token: 'mtrip' };
      },
    },
    '@/components/user/SocialIcon': 'icon',
    '@/config/theme': { colors: {}, radius: {} },
    '@/config/typography': { fonts: {} },
    '@/store/commonStore': { useCommonStore: select => select({ showToast: key => calls.push(key) }) },
    '@/store/siteStore': { useSiteStore: { getState: () => ({ siteId }) } },
    '@/store/userStore': { useUserStore: { getState: () => ({ acceptSocialAuth: auth => calls.push(auth.token) }) } },
    '@/utils/facebook': { canUseFacebookWeb: () => false },
    '@/utils/facebookNative': { loginWithFacebook: outcome === 'missing' ? null : async id => {
      calls.push(id);
      if (outcome === 'fail') throw new Error();
      return outcome === 'cancel' ? null : 'sdk';
    } },
  };
  const exports = {};
  new Function('require', 'exports', compiled)(key => mocks[key], exports);
  const renderer = new ShallowRenderer();
  renderer.render(React.createElement(exports.default));
  const children = () => renderer.getRenderOutput().props.children;
  return { calls, open: () => children()[0].props.onPress(), modal: () => children()[1].props };
}

for (const [outcome, expected] of [
  ['success', [['sdk', 'v1'], 'mtrip', 'HomeTab']],
  ['cancel', ['user.facebook.cancelled']],
  ['fail', ['user.facebook.failed']],
  ['restricted', [['sdk', 'v1'], 'user.facebook.restricted']],
  ['switch', [['sdk', 'v1'], 'user.facebook.expired']],
]) {
  test('Android consent, duplicate taps and ' + outcome, async () => {
    const entry = render(outcome);
    entry.open();
    entry.open();
    await tick();
    assert.deepEqual(entry.calls, ['settings']);
    assert.equal(entry.modal().visible, true);
    const buttons = entry.modal().children.props.children.props.children.filter(el => el.type === 'button');
    const confirm = buttons.find(el => el.props.children.props.children === 'user.facebook.agreeContinue');
    confirm.props.onPress();
    confirm.props.onPress();
    await tick();
    assert.deepEqual(entry.calls, ['settings', '123', ...expected]);
    assert.equal(entry.modal().visible, false);
  });
}

for (const [os, message] of [['android', 'user.facebook.unavailable'], ['ios', 'home.comingSoon'], ['web', 'user.facebook.httpsRequired']]) {
  test('No SDK invocation on ' + os + ' when unavailable', async () => {
    const entry = render('missing', os);
    entry.open();
    await tick();
    assert.deepEqual(entry.calls, [message]);
    assert.equal(entry.modal().visible, false);
  });
}
