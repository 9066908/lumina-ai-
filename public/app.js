(() => {
  const STORAGE_KEY_CHATS = "lumina_ai_chats_v1";
  const STORAGE_KEY_ACTIVE = "lumina_ai_active_chat_v1";
  const STORAGE_KEY_THEME = "lumina_ai_theme_v1";

  const sidebar = document.getElementById("sidebar");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  const openSidebarBtn = document.getElementById("openSidebarBtn");
  const closeSidebarBtn = document.getElementById("closeSidebarBtn");
  const newChatBtn = document.getElementById("newChatBtn");
  const clearChatBtn = document.getElementById("clearChatBtn");
  const clearAllBtn = document.getElementById("clearAllBtn");
  const themeToggleBtn = document.getElementById("themeToggleBtn");
  const themeIconSun = document.getElementById("themeIconSun");
  const themeIconMoon = document.getElementById("themeIconMoon");
  const historyList = document.getElementById("historyList");
  const chatTitle = document.getElementById("chatTitle");
  const modelBadge = document.getElementById("modelBadge");
  const apiStatusPill = document.getElementById("apiStatusPill");
  const apiStatusText = document.getElementById("apiStatusText");
  const chatContainer = document.getElementById("chatContainer");
  const welcomeScreen = document.getElementById("welcomeScreen");
  const messagesList = document.getElementById("messagesList");
  const chatForm = document.getElementById("chatForm");
  const messageInput = document.getElementById("messageInput");
  const sendBtn = document.getElementById("sendBtn");

  let chats = [];
  let activeChatId = null;
  let isGenerating = false;

  // ---------- Theme ----------
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEY_THEME, theme);
    if (theme === "light") {
      themeIconSun.classList.add("hidden");
      themeIconMoon.classList.remove("hidden");
    } else {
      themeIconSun.classList.remove("hidden");
      themeIconMoon.classList.add("hidden");
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEY_THEME);
    if (saved === "light" || saved === "dark") {
      applyTheme(saved);
      return;
    }
    const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    applyTheme(prefersLight ? "light" : "dark");
  }

  // ---------- Storage & State ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CHATS);
      const parsed = raw ? JSON.parse(raw) : [];
      chats = Array.isArray(parsed) ? parsed : [];
    } catch {
      chats = [];
    }

    const savedActive = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (savedActive && chats.some((c) => c.id === savedActive)) {
      activeChatId = savedActive;
    } else if (chats.length > 0) {
      activeChatId = chats[0].id;
    } else {
      createNewChat(false);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY_CHATS, JSON.stringify(chats));
    if (activeChatId) {
      localStorage.setItem(STORAGE_KEY_ACTIVE, activeChatId);
    }
  }

  function getActiveChat() {
    return chats.find((c) => c.id === activeChatId) || null;
  }

  function createNewChat(shouldRender = true) {
    const id = "chat_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    const chat = {
      id,
      title: "New chat",
      createdAt: Date.now(),
      messages: [],
    };
    chats.unshift(chat);
    activeChatId = id;
    saveState();
    if (shouldRender) {
      renderAll();
      closeMobileSidebar();
      messageInput.focus();
    }
    return chat;
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    if (activeChatId === id) {
      if (chats.length > 0) {
        activeChatId = chats[0].id;
      } else {
        createNewChat(false);
      }
    }
    saveState();
    renderAll();
  }

  function clearCurrentChat() {
    const chat = getActiveChat();
    if (!chat) return;
    chat.messages = [];
    chat.title = "New chat";
    saveState();
    renderAll();
    messageInput.focus();
  }

  function clearAllChats() {
    chats = [];
    createNewChat(false);
    saveState();
    renderAll();
    closeMobileSidebar();
  }

  // ---------- Safe Markdown Renderer ----------
  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatInline(text) {
    const codeTokens = [];
    let out = text.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `@@INLINE_CODE_${idx}@@`;
    });

    // Links: [label](https://...)
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Bold & Italic
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");

    out = out.replace(/@@INLINE_CODE_(\d+)@@/g, (_, idx) => codeTokens[Number(idx)] || "");
    return out;
  }

  function renderMarkdown(rawText) {
    const escaped = escapeHtml(rawText || "");
    const codeBlocks = [];

    const withPlaceholders = escaped.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const safeLang = lang || "code";
      const cleanCode = code.replace(/\n$/, "");
      codeBlocks.push(
        `<div class="code-block">` +
          `<div class="code-block-header"><span>${safeLang}</span>` +
          `<button type="button" class="copy-code-btn" data-copy-code>Copy</button></div>` +
          `<pre><code>${cleanCode}</code></pre>` +
        `</div>`
      );
      return `\n@@CODE_BLOCK_${idx}@@\n`;
    });

    const lines = withPlaceholders.split("\n");
    const htmlParts = [];
    let listType = null;

    function closeList() {
      if (listType) {
        htmlParts.push(listType === "ul" ? "</ul>" : "</ol>");
        listType = null;
      }
    }

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const trimmed = line.trim();

      const blockMatch = trimmed.match(/^@@CODE_BLOCK_(\d+)@@$/);
      if (blockMatch) {
        closeList();
        htmlParts.push(codeBlocks[Number(blockMatch[1])] || "");
        continue;
      }

      if (!trimmed) {
        closeList();
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        closeList();
        const level = headingMatch[1].length;
        htmlParts.push(`<h${level}>${formatInline(headingMatch[2])}</h${level}>`);
        continue;
      }

      if (trimmed.startsWith("&gt; ")) {
        closeList();
        htmlParts.push(`<blockquote>${formatInline(trimmed.slice(5))}</blockquote>`);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          htmlParts.push("<ul>");
        }
        htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          htmlParts.push("<ol>");
        }
        htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
    }

    closeList();
    return htmlParts.join("");
  }

  // ---------- Rendering ----------
  function renderHistory() {
    historyList.innerHTML = "";
    if (chats.length === 0) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = "No conversations yet.";
      historyList.appendChild(empty);
      return;
    }

    for (const chat of chats) {
      const li = document.createElement("li");
      li.className = "history-item" + (chat.id === activeChatId ? " active" : "");
      li.dataset.chatId = chat.id;

      const titleSpan = document.createElement("span");
      titleSpan.className = "history-item-title";
      titleSpan.textContent = chat.title || "New chat";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "history-delete-btn";
      delBtn.title = "Delete chat";
      delBtn.setAttribute("aria-label", "Delete chat");
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteChat(chat.id);
      });

      li.appendChild(titleSpan);
      li.appendChild(delBtn);
      li.addEventListener("click", () => {
        if (isGenerating) return;
        activeChatId = chat.id;
        saveState();
        renderAll();
        closeMobileSidebar();
      });

      historyList.appendChild(li);
    }
  }

  function createAssistantAvatar() {
    const avatar = document.createElement("div");
    avatar.className = "avatar assistant";
    avatar.setAttribute("aria-hidden", "true");
    avatar.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M12 3l2.1 6.4L20.5 11.5l-6.4 2.1L12 20l-2.1-6.4L3.5 11.5l6.4-2.1z" fill="currentColor"/></svg>`;
    return avatar;
  }

  function createMessageElement(msg) {
    const row = document.createElement("div");
    row.className = `message-row ${msg.role}${msg.isError ? " error" : ""}`;

    if (msg.role === "assistant") {
      row.appendChild(createAssistantAvatar());
    }

    const wrap = document.createElement("div");
    wrap.className = "message-body-wrap";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";

    if (msg.role === "user") {
      bubble.textContent = msg.content;
    } else if (msg.isError) {
      bubble.textContent = msg.content;
    } else {
      bubble.classList.add("markdown-content");
      bubble.innerHTML = renderMarkdown(msg.content);
    }

    wrap.appendChild(bubble);

    if (msg.role === "assistant" && !msg.isError) {
      const actions = document.createElement("div");
      actions.className = "message-actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "msg-action-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => {
        navigator.clipboard?.writeText(msg.content).then(() => {
          copyBtn.textContent = "Copied!";
          setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
        });
      });

      actions.appendChild(copyBtn);
      wrap.appendChild(actions);
    }

    row.appendChild(wrap);
    return row;
  }

  function renderMessages() {
    const chat = getActiveChat();
    const messages = chat ? chat.messages : [];
    chatTitle.textContent = chat?.title && chat.title !== "New chat" ? chat.title : "Lumina AI";

    messagesList.innerHTML = "";
    if (messages.length === 0) {
      welcomeScreen.classList.remove("hidden");
      messagesList.classList.add("hidden");
      return;
    }

    welcomeScreen.classList.add("hidden");
    messagesList.classList.remove("hidden");
    for (const msg of messages) {
      messagesList.appendChild(createMessageElement(msg));
    }
    scrollToBottom();
  }

  function renderAll() {
    renderHistory();
    renderMessages();
  }

  function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
  }

  function showTypingIndicator() {
    welcomeScreen.classList.add("hidden");
    messagesList.classList.remove("hidden");

    const row = document.createElement("div");
    row.id = "typingIndicator";
    row.className = "message-row assistant";
    row.appendChild(createAssistantAvatar());

    const wrap = document.createElement("div");
    wrap.className = "message-body-wrap";
    wrap.innerHTML = `<div class="typing-dots" aria-label="Lumina AI is typing"><span></span><span></span><span></span></div>`;
    row.appendChild(wrap);

    messagesList.appendChild(row);
    scrollToBottom();
  }

  function removeTypingIndicator() {
    const el = document.getElementById("typingIndicator");
    if (el) el.remove();
  }

  // ---------- Sidebar Mobile / Desktop ----------
  function openSidebar() {
    if (window.innerWidth <= 860) {
      sidebar.classList.add("open");
      sidebarBackdrop.classList.add("visible");
    } else {
      sidebar.classList.toggle("collapsed");
    }
  }

  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.remove("visible");
  }

  // ---------- Input & Send ----------
  function autoResizeInput() {
    messageInput.style.height = "auto";
    messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + "px";
    updateSendButton();
  }

  function updateSendButton() {
    const hasText = messageInput.value.trim().length > 0;
    sendBtn.disabled = isGenerating || !hasText;
  }

  async function sendMessage(text) {
    const trimmed = (text || "").trim();
    if (!trimmed || isGenerating) return;

    const chat = getActiveChat() || createNewChat(false);
    const historyForApi = chat.messages
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg = { role: "user", content: trimmed };
    chat.messages.push(userMsg);
    if (chat.title === "New chat") {
      chat.title = trimmed.length > 36 ? trimmed.slice(0, 36) + "…" : trimmed;
    }
    saveState();

    messageInput.value = "";
    autoResizeInput();
    isGenerating = true;
    updateSendButton();

    renderAll();
    showTypingIndicator();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
        }),
      });

      const data = await res.json().catch(() => ({}));
      removeTypingIndicator();

      if (!res.ok) {
        chat.messages.push({
          role: "assistant",
          content: data?.error || `Request failed (${res.status}). Please try again.`,
          isError: true,
        });
      } else {
        chat.messages.push({
          role: "assistant",
          content: data?.reply || "I received an empty response.",
        });
        if (data?.model) {
          modelBadge.textContent = data.model;
        }
      }
    } catch {
      removeTypingIndicator();
      chat.messages.push({
        role: "assistant",
        content: "Network error: unable to reach the server. Please check your internet connection and try again.",
        isError: true,
      });
    } finally {
      isGenerating = false;
      saveState();
      renderAll();
      updateSendButton();
      messageInput.focus();
    }
  }

  // ---------- Health Check ----------
  async function checkHealth() {
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      if (res.ok && data.configured) {
        apiStatusPill.className = "status-pill online";
        apiStatusText.textContent = "Gemini AI Connected";
        if (data.model) modelBadge.textContent = data.model;
      } else {
        apiStatusPill.className = "status-pill offline";
        apiStatusText.textContent = "API Key Needed";
      }
    } catch {
      apiStatusPill.className = "status-pill offline";
      apiStatusText.textContent = "Server Offline";
    }
  }

  // ---------- Event Wiring ----------
  openSidebarBtn.addEventListener("click", openSidebar);
  closeSidebarBtn.addEventListener("click", closeMobileSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  newChatBtn.addEventListener("click", () => {
    if (!isGenerating) createNewChat(true);
  });

  clearChatBtn.addEventListener("click", () => {
    if (!isGenerating) clearCurrentChat();
  });

  clearAllBtn.addEventListener("click", () => {
    if (!isGenerating) clearAllChats();
  });

  themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  messageInput.addEventListener("input", autoResizeInput);
  messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!sendBtn.disabled) {
        sendMessage(messageInput.value);
      }
    }
  });

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage(messageInput.value);
  });

  document.querySelectorAll(".starter-card").forEach((card) => {
    card.addEventListener("click", () => {
      const prompt = card.dataset.prompt || "";
      if (prompt) sendMessage(prompt);
    });
  });

  // Delegate Copy Code button clicks
  messagesList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copy-code]");
    if (!btn) return;
    const codeEl = btn.closest(".code-block")?.querySelector("pre code");
    if (!codeEl) return;
    navigator.clipboard?.writeText(codeEl.textContent || "").then(() => {
      btn.textContent = "Copied!";
      setTimeout(() => { btn.textContent = "Copy"; }, 1500);
    });
  });

  // ---------- Init ----------
  initTheme();
  loadState();
  renderAll();
  autoResizeInput();
  checkHealth();
})();
