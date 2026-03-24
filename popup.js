/**
 * 英中翻译助手 - Popup Script
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnWord = document.getElementById('btn-word');
  const btnParagraph = document.getElementById('btn-paragraph');
  const statusText = document.getElementById('status-text');
  const statusDot = document.getElementById('status-dot');
  const tipWord = document.getElementById('tip-word');
  const tipParagraph = document.getElementById('tip-paragraph');
  const toggleEnabled = document.getElementById('toggle-enabled');
  const popupContainer = document.querySelector('.popup-container');

  let currentMode = 'word';

  const modeConfig = {
    word: {
      statusText: '单词模式已启用',
      activeBtn: btnWord,
      inactiveBtn: btnParagraph,
      activeTip: tipWord,
      inactiveTip: tipParagraph,
    },
    paragraph: {
      statusText: '段落模式已启用',
      activeBtn: btnParagraph,
      inactiveBtn: btnWord,
      activeTip: tipParagraph,
      inactiveTip: tipWord,
    },
  };

  // 加载当前模式 + 开关状态
  chrome.storage.sync.get(['translationMode', 'translationEnabled'], (result) => {
    currentMode = result.translationMode || 'word';
    const enabled = result.translationEnabled !== false; // 默认开启
    applyMode(currentMode);
    applyEnabled(enabled, false); // false = 不通知 content script（初始化阶段）
    toggleEnabled.checked = enabled;
  });

  // 绑定模式按钮
  btnWord.addEventListener('click', () => switchMode('word'));
  btnParagraph.addEventListener('click', () => switchMode('paragraph'));

  // 绑定开关
  toggleEnabled.addEventListener('change', () => {
    const enabled = toggleEnabled.checked;
    chrome.storage.sync.set({ translationEnabled: enabled });
    applyEnabled(enabled, true);
  });

  function switchMode(mode) {
    currentMode = mode;
    chrome.storage.sync.set({ translationMode: mode });

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'MODE_CHANGE',
          mode: mode,
        }).catch(() => {});
      }
    });

    applyMode(mode);
  }

  function applyMode(mode) {
    const config = modeConfig[mode];
    if (!config) return;

    config.activeBtn.classList.add('active');
    config.inactiveBtn.classList.remove('active');
    config.activeTip.classList.remove('hidden');
    config.inactiveTip.classList.add('hidden');

    // 只在开启状态下更新状态文字
    if (toggleEnabled.checked) {
      statusText.textContent = config.statusText;
    }
  }

  function applyEnabled(enabled, notify) {
    // 更新 UI 状态
    if (enabled) {
      popupContainer.classList.remove('disabled');
      statusDot.classList.add('active');
      statusText.textContent = modeConfig[currentMode]?.statusText || '单词模式已启用';
    } else {
      popupContainer.classList.add('disabled');
      statusDot.classList.remove('active');
      statusText.textContent = '翻译已关闭';
    }

    // 通知 content script
    if (notify) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]?.id) {
          chrome.tabs.sendMessage(tabs[0].id, {
            type: 'ENABLED_CHANGE',
            enabled: enabled,
          }).catch(() => {});
        }
      });
    }
  }
});
