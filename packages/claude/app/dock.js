'use strict';
const btn = document.getElementById('dock-btn');
if (btn && window.dockHost) {
  window.dockHost.onState((state) => {
    document.documentElement.setAttribute('data-theme', state.theme === 'dark' ? 'dark' : 'light');
    btn.classList.toggle('is-paused', !state.ocean);
    btn.classList.toggle('is-open', !!state.settingsOpen);
    btn.title = state.ocean
      ? 'ASCII 海洋设置（左键打开 · 右键暂停 · Ctrl+Alt+Shift+S）'
      : 'ASCII 海洋已暂停（左键打开设置 · 右键恢复）';
  });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    window.dockHost.openSettings();
  });
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.dockHost.toggleOcean();
  });
}
