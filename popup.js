document.addEventListener('DOMContentLoaded', () => {
  const status = document.getElementById('status');
  const radios = document.getElementsByName('accent');

  // 1. 加载当前设置
  chrome.storage.sync.get({ accent: 'us' }, (items) => {
    for (const radio of radios) {
      if (radio.value === items.accent) {
        radio.checked = true;
      }
    }
  });

  // 2. 监听更改并保存
  for (const radio of radios) {
    radio.addEventListener('change', (e) => {
      const val = e.target.value;
      chrome.storage.sync.set({ accent: val }, () => {
        // 显示保存提示
        status.style.display = 'block';
        setTimeout(() => {
          status.style.display = 'none';
        }, 1500);
      });
    });
  }
});