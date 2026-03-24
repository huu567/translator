/**
 * 英中翻译助手 - Popup Script
 */

document.addEventListener('DOMContentLoaded', () => {
  const btnWord = document.getElementById('btn-word');
  const btnParagraph = document.getElementById('btn-paragraph');
  const statusText = document.getElementById('status-text');
  const tipWord = document.getElementById('tip-word');
  const tipParagraph = document.getElementById('tip-paragraph');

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

  // 加载当前模式
  chrome.storage.sync.get(['translationMode'], (result) => {
    const mode = result.translationMode || 'word';
    applyMode(mode);
  });

  // 绑定按钮事件
  btnWord.addEventListener('click', () => switchMode('word'));
  btnParagraph.addEventListener('click', () => switchMode('paragraph'));

  function switchMode(mode) {
    // 保存到 storage
    chrome.storage.sync.set({ translationMode: mode });

    // 通知当前标签页的 content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, {
          type: 'MODE_CHANGE',
          mode: mode,
        }).catch(() => {
          // 忽略无法发送消息的情况（如特殊页面）
        });
      }
    });

    applyMode(mode);
  }

  function applyMode(mode) {
    const config = modeConfig[mode];
    if (!config) return;

    // 更新按钮状态
    config.activeBtn.classList.add('active');
    config.inactiveBtn.classList.remove('active');

    // 更新状态文字
    statusText.textContent = config.statusText;

    // 更新提示
    config.activeTip.classList.remove('hidden');
    config.inactiveTip.classList.add('hidden');
  }
});
