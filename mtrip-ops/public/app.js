function syncControls() {
  const theme = localStorage.getItem('mtrip-ops-theme') || 'glass';
  const density = localStorage.getItem('mtrip-ops-density') || 'dense';
  document.body.dataset.theme = theme;
  document.body.dataset.density = density;
  const themeSelect = document.querySelector('[data-theme-select]');
  const densitySelect = document.querySelector('[data-density-select]');
  if (themeSelect) themeSelect.value = theme;
  if (densitySelect) densitySelect.value = density;
}

document.addEventListener('DOMContentLoaded', syncControls);
document.addEventListener('change', (event) => {
  const themeSelect = event.target.closest('[data-theme-select]');
  if (themeSelect) {
    localStorage.setItem('mtrip-ops-theme', themeSelect.value);
    document.body.dataset.theme = themeSelect.value;
  }

  const densitySelect = event.target.closest('[data-density-select]');
  if (densitySelect) {
    localStorage.setItem('mtrip-ops-density', densitySelect.value);
    document.body.dataset.density = densitySelect.value;
  }
});

// 手机与桌面共用同一个侧栏，保留权限、表单与主题选择。旧浏览器仍显示原导航。
function setupMobileNav() {
  const dialog = document.querySelector('#mobile-nav');
  if (!dialog?.showModal) return;
  const bar = document.querySelector('.mobile-bar');
  const toggle = bar.querySelector('button');
  const rail = document.querySelector('.rail');
  const shell = rail.parentElement;
  const mobile = window.matchMedia('(max-width: 980px)');
  const section = '/' + location.pathname.split('/')[1];
  for (const link of rail.querySelectorAll('nav a')) {
    if (link.pathname === section) link.setAttribute('aria-current', 'page');
  }

  function syncLayout() {
    if (dialog.open) dialog.close();
    bar.hidden = !mobile.matches;
    if (mobile.matches) dialog.append(rail);
    else shell.prepend(rail);
  }

  toggle.addEventListener('click', () => {
    dialog.showModal();
    toggle.setAttribute('aria-expanded', 'true');
  });
  dialog.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('.rail-close, nav a')) dialog.close();
  });
  window.addEventListener('pagehide', () => {
    if (dialog.open) dialog.close();
  });
  mobile.addEventListener('change', syncLayout);
  syncLayout();
}

setupMobileNav();
