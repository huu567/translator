/**
 * 英中翻译助手 - Content Script
 * 支持单词模式和段落模式
 */

(function () {
  'use strict';

  // ==================== 状态管理 ====================
  let currentMode = 'word'; // 'word' | 'paragraph'
  let isEnabled = true;     // 总开关
  let tooltip = null;
  let hideTimer = null;
  let translateTimer = null;
  let lastTranslatedText = '';

  // 鼠标当前坐标
  let lastMouseX = 0;
  let lastMouseY = 0;

  // ==================== 初始化 ====================
  function init() {
    createTooltip();
    loadMode();
    bindEvents();

    // 监听来自 popup 的消息（兜底，部分场景仍有效）
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'MODE_CHANGE') {
        currentMode = message.mode;
        hideTooltip();
      } else if (message.type === 'ENABLED_CHANGE') {
        applyEnabled(message.enabled);
      }
    });

    // 直接监听 storage 变化，无需依赖消息传递，实时生效
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.translationEnabled !== undefined) {
        applyEnabled(changes.translationEnabled.newValue);
      }
      if (changes.translationMode !== undefined) {
        currentMode = changes.translationMode.newValue;
        hideTooltip();
      }
    });
  }

  // ==================== 加载模式设置 + 开关状态 ====================
  function loadMode() {
    chrome.storage.sync.get(['translationMode', 'translationEnabled'], (result) => {
      if (result.translationMode) {
        currentMode = result.translationMode;
      }
      if (result.translationEnabled !== undefined) {
        isEnabled = result.translationEnabled;
      }
    });
  }

  // ==================== 应用开关状态 ====================
  function applyEnabled(enabled) {
    isEnabled = enabled;
    if (!isEnabled) {
      clearTimeout(translateTimer);
      hideTooltip();
    }
  }

  // ==================== 创建悬浮提示窗 ====================
  function createTooltip() {
    tooltip = document.createElement('div');
    tooltip.id = 'en-zh-translator-tooltip';
    tooltip.innerHTML = `
      <div class="translator-header">
        <span class="translator-icon">🌐</span>
        <span class="translator-title">翻译</span>
        <button class="translator-close" title="关闭">✕</button>
      </div>
      <div class="translator-original"></div>
      <div class="translator-divider"></div>
      <div class="translator-result">
        <div class="translator-loading">
          <span class="loading-dot"></span>
          <span class="loading-dot"></span>
          <span class="loading-dot"></span>
        </div>
      </div>
      <div class="translator-footer">
        <span class="translator-source">MyMemory</span>
      </div>
    `;
    document.body.appendChild(tooltip);

    // 关闭按钮：点击关闭，并冻结一段时间不再自动弹出
    tooltip.querySelector('.translator-close').addEventListener('click', (e) => {
      e.stopPropagation();
      hideTooltip(true); // true = 用户主动关闭，冻结一段时间
    });
  }

  // ==================== 绑定鼠标事件 ====================
  // 核心改动：完全用 mousemove 防抖驱动翻译，不依赖 mouseover/mouseout
  function bindEvents() {
    document.addEventListener('mousemove', onMouseMove, true);
  }

  // 用户主动关闭后的冻结状态（ms），期间不自动弹出
  let frozenUntil = 0;

  function onMouseMove(e) {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;

    // 总开关关闭时不处理
    if (!isEnabled) return;

    // 忽略移到悬浮窗自身上的移动
    if (e.target && e.target.closest && e.target.closest('#en-zh-translator-tooltip')) {
      return;
    }

    // 忽略输入框等
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
      clearTimeout(translateTimer);
      scheduleHide(300);
      return;
    }

    // 冻结期内不触发
    if (Date.now() < frozenUntil) return;

    // 鼠标移动时，重置翻译计时器（防抖 400ms）
    clearTimeout(translateTimer);
    translateTimer = setTimeout(() => {
      triggerTranslate(e);
    }, 400);

    // 鼠标移动时，如果悬浮窗可见，延迟隐藏（给翻译计时器留时间）
    scheduleHide(800);
  }

  // ==================== 触发翻译 ====================
  function triggerTranslate(e) {
    // 再次检查冻结
    if (Date.now() < frozenUntil) return;

    let text = '';
    if (currentMode === 'word') {
      text = extractWordAtCursor(e);
    } else {
      text = extractParagraphAtCursor(e);
    }

    if (!text || text.trim().length === 0) {
      scheduleHide(200);
      return;
    }
    if (!hasEnglishContent(text)) {
      scheduleHide(200);
      return;
    }

    if (text === lastTranslatedText) {
      // 相同内容，只刷新位置和显示
      showTooltip(e.clientX, e.clientY);
      return;
    }

    lastTranslatedText = text;
    showTooltipLoading(text, e.clientX, e.clientY);
    translateText(text);
  }

  // ==================== 提取光标处单词 ====================
  function extractWordAtCursor(e) {
    let range;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(e.clientX, e.clientY);
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
      if (!pos) return '';
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
      range.setEnd(pos.offsetNode, pos.offset);
    }

    if (!range || range.startContainer.nodeType !== Node.TEXT_NODE) return '';

    const textNode = range.startContainer;
    const text = textNode.textContent;
    const offset = range.startOffset;

    // 向前找单词起始
    let start = offset;
    while (start > 0 && isWordChar(text[start - 1])) start--;

    // 向后找单词结束
    let end = offset;
    while (end < text.length && isWordChar(text[end])) end++;

    return text.slice(start, end).trim();
  }

  function isWordChar(ch) {
    return /[a-zA-Z0-9'\-]/.test(ch);
  }

  // ==================== 基于光标坐标提取段落内容 ====================
  function extractParagraphAtCursor(e) {
    let textNode = null;
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
        textNode = range.startContainer;
      }
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
      if (pos && pos.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
        textNode = pos.offsetNode;
      }
    }

    const blockTags = ['P', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
      'BLOCKQUOTE', 'ARTICLE', 'SECTION', 'FIGCAPTION', 'CAPTION'];

    let startEl = textNode ? textNode.parentElement : e.target;
    let el = startEl;
    let text = '';

    while (el && el !== document.body) {
      const tag = el.tagName;
      if (blockTags.includes(tag)) {
        const candidate = (el.innerText || el.textContent || '').trim();
        if (candidate.length > 3 && candidate.length <= 800) {
          text = candidate;
          break;
        }
      }
      el = el.parentElement;
    }

    if (!text && startEl) {
      text = (startEl.innerText || startEl.textContent || '').trim();
    }

    if (text.length > 500) {
      text = text.slice(0, 500) + '...';
    }

    return text;
  }

  // ==================== 判断是否为英文内容 ====================
  function hasEnglishContent(text) {
    const englishChars = (text.match(/[a-zA-Z]/g) || []).length;
    if (englishChars <= 2) return false;

    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const total = englishChars + chineseChars;
    if (total === 0) return false;

    return englishChars / total > 0.4;
  }

  // ==================== 翻译文本 ====================
  async function translateText(text) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.responseStatus === 200 && data.responseData) {
        showTranslationResult(text, data.responseData.translatedText);
      } else {
        await translateWithGoogle(text);
      }
    } catch (err) {
      try {
        await translateWithGoogle(text);
      } catch (e) {
        showTranslationError();
      }
    }
  }

  async function translateWithGoogle(text) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
    const response = await fetch(url);
    const data = await response.json();

    let result = '';
    if (data && data[0]) {
      result = data[0].map(item => item[0]).filter(Boolean).join('');
    }

    if (result) {
      showTranslationResult(text, result);
    } else {
      showTranslationError();
    }
  }

  // ==================== 显示悬浮窗（加载中）====================
  function showTooltipLoading(originalText, x, y) {
    const originalEl = tooltip.querySelector('.translator-original');
    const resultEl = tooltip.querySelector('.translator-result');

    const displayText = originalText.length > 60
      ? originalText.slice(0, 60) + '...'
      : originalText;
    originalEl.textContent = displayText;
    originalEl.title = originalText;

    resultEl.innerHTML = `
      <div class="translator-loading">
        <span class="loading-dot"></span>
        <span class="loading-dot"></span>
        <span class="loading-dot"></span>
      </div>
    `;

    showTooltip(x, y);
  }

  // ==================== 显示翻译结果 ====================
  function showTranslationResult(original, translated) {
    if (!tooltip.classList.contains('visible')) return;

    const resultEl = tooltip.querySelector('.translator-result');
    resultEl.innerHTML = `<span class="translator-text">${escapeHtml(translated)}</span>`;

    adjustTooltipPosition();
  }

  function showTranslationError() {
    if (!tooltip.classList.contains('visible')) return;
    const resultEl = tooltip.querySelector('.translator-result');
    resultEl.innerHTML = `<span class="translator-error">翻译失败，请检查网络</span>`;
  }

  // ==================== 显示/隐藏悬浮窗 ====================
  function showTooltip(x, y) {
    clearTimeout(hideTimer);
    tooltip.classList.add('visible');
    positionTooltip(x, y);
  }

  function positionTooltip(x, y) {
    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;
    const vpWidth = window.innerWidth;
    const vpHeight = window.innerHeight;

    const tooltipWidth = 280;
    const tooltipHeight = tooltip.offsetHeight || 120;
    const offset = 18;

    let left = x + scrollX + offset;
    let top = y + scrollY + offset;

    // 防止超出右边界
    if (x + offset + tooltipWidth > vpWidth) {
      left = x + scrollX - tooltipWidth - offset;
    }

    // 防止超出下边界
    if (y + offset + tooltipHeight > vpHeight) {
      top = y + scrollY - tooltipHeight - offset;
    }

    if (left < scrollX) left = scrollX + 5;
    if (top < scrollY) top = scrollY + 5;

    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }

  function adjustTooltipPosition() {
    positionTooltip(lastMouseX, lastMouseY);
  }

  /**
   * @param {boolean} [userClosed] - 是否用户主动关闭，若是则冻结 2 秒不自动弹出
   */
  function hideTooltip(userClosed) {
    clearTimeout(hideTimer);
    // 只有用户主动关闭或开关关闭时才取消翻译计时器
    // 自动隐藏（scheduleHide）不应打断正在等待触发的翻译
    if (userClosed) {
      clearTimeout(translateTimer);
      frozenUntil = Date.now() + 2000; // 冻结 2 秒
    }
    tooltip.classList.remove('visible');
    lastTranslatedText = '';
  }

  function scheduleHide(delay) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      tooltip.classList.remove('visible');
      lastTranslatedText = '';
    }, delay);
  }

  // ==================== 工具函数 ====================
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(text));
    return div.innerHTML;
  }

  // ==================== 启动 ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
