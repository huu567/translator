/**
 * 英中翻译助手 - Background Service Worker
 */

// 插件安装时初始化默认设置
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.set({
    translationMode: 'word',
  });
  console.log('[翻译助手] 插件已安装，默认模式：单词模式');
});

// 监听来自 content script 的消息（备用翻译通道）
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'TRANSLATE') {
    fetchTranslation(message.text)
      .then((result) => sendResponse({ success: true, result }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // 保持消息通道开放（异步响应）
  }
});

async function fetchTranslation(text) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh`;
  const response = await fetch(url);
  const data = await response.json();

  if (data.responseStatus === 200) {
    return data.responseData.translatedText;
  }
  throw new Error('翻译失败');
}
