const { withAndroidStyles } = require('expo/config-plugins');

// Keep Android Autofill enabled, without its default yellow overlay on themed inputs.
module.exports = function withAutofillHighlight(config) {
  return withAndroidStyles(config, (mod) => {
    const theme = mod.modResults.resources.style.find((style) => style.$.name === 'AppTheme');
    const name = 'android:autofilledHighlight';
    theme.item = (theme.item || []).filter((item) => item.$.name !== name);
    theme.item.push({ $: { name }, _: '@android:color/transparent' });
    return mod;
  });
};
