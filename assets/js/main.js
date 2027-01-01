/* Ask Mantosh: isolated vanilla-JS chat client. External rendering libraries are lazy-loaded. */
const PORTFOLIO_QUESTIONS = [
  "Which project should I explore first?",
  "How did Mantosh modernize validation infrastructure?",
  "What problems has Mantosh solved with Python?",
  "Tell me about Mantosh's engineering experience.",
  "What are Mantosh's strongest technical skills?"
];

const PAGE_QUESTIONS = {
  "/projects/legacy-validation-framework-migration.html": ["Why was this migration difficult?", "How was rollout coordinated?", "What changed after migration?"],
  "/projects/photosahi.html": ["Why was PhotoSahi built without a backend?", "How does PhotoSahi protect privacy?", "How does browser-side image processing work?"],
  "/projects/validation-platform-optical-networking.html": ["What problem does the validation platform solve?", "How does it investigate failures?", "How does it improve release decisions?"],
  "/projects/gtt-price-calculator.html": ["What does the GTT calculator help investors check?", "What safety boundaries does it preserve?", "Why is the calculation kept separate from trading?"],
  "/projects/workflow-automation-toolkit.html": ["Which workflows does the toolkit automate?", "Why does it process files locally?", "How does it preserve user control?"],
  "/projects/engineering-knowledge-system.html": ["How does Ask Mantosh stay grounded in evidence?", "Why combine lexical and semantic retrieval?", "How is unsupported content prevented?"]
};

const DEFAULT_READING = [
  { title: "Projects", url: "/projects/", category: "Portfolio" },
  { title: "Engineering experience", url: "/experience/", category: "Experience" },
  { title: "Engineering notes", url: "/insights/", category: "Insights" },
  { title: "Résumé", url: "/resume/", category: "Résumé" }
];

function shuffled(values) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function welcomeQuestions(pathname) {
  return PAGE_QUESTIONS[pathname] || shuffled(PORTFOLIO_QUESTIONS).slice(0, 3);
}

class MarkdownService {
  constructor() { this.loader = null; }

  appendInline(target, text) {
    const inlinePattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*/g;
    let cursor = 0;
    for (const match of text.matchAll(inlinePattern)) {
      target.append(document.createTextNode(text.slice(cursor, match.index)));
      if (match[3]) {
        const strong = document.createElement("strong"); strong.textContent = match[3]; target.append(strong);
      } else {
        try {
          const url = new URL(match[2], window.location.origin);
          if (url.origin !== window.location.origin && url.protocol !== "https:") throw new Error("Unsupported link");
          const link = document.createElement("a");
          link.href = url.href; link.textContent = match[1];
          if (url.origin !== window.location.origin) { link.target = "_blank"; link.rel = "noopener noreferrer"; }
          target.append(link);
        } catch { target.append(document.createTextNode(match[1])); }
      }
      cursor = match.index + match[0].length;
    }
    target.append(document.createTextNode(text.slice(cursor)));
  }

  renderBasic(markdown, target) {
    target.replaceChildren();
    let list = null;
    const lines = markdown.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const rawLine = lines[index];
      const openingFence = /^ {0,3}(`{3,})[^`]*$/.exec(rawLine);
      if (openingFence) {
        let closingIndex = -1;
        for (let candidateIndex = index + 1; candidateIndex < lines.length; candidateIndex += 1) {
          const closingFence = /^ {0,3}(`+)[ \t]*\r?$/.exec(lines[candidateIndex]);
          if (closingFence && closingFence[1].length >= openingFence[1].length) {
            closingIndex = candidateIndex;
            break;
          }
        }
        if (closingIndex >= 0) {
          list = null;
          const pre = document.createElement("pre");
          const code = document.createElement("code");
          const codeLines = lines.slice(index + 1, closingIndex);
          code.textContent = codeLines.length ? `${codeLines.join("\n")}\n` : "";
          pre.append(code);
          target.append(pre);
          index = closingIndex;
          continue;
        }
      }
      const line = rawLine.trim();
      if (!line) { list = null; continue; }
      const heading = /^(#{1,4})\s+(.+)$/.exec(line);
      if (heading) {
        list = null;
        const node = document.createElement(heading[1].length <= 2 ? "h2" : "h3");
        this.appendInline(node, heading[2]); target.append(node); continue;
      }
      const ordered = /^(\d+)[.)]\s+(.+)$/.exec(line);
      const bullet = /^[-*•]\s+(.+)$/.exec(line);
      if (ordered || bullet) {
        const kind = ordered ? "ol" : "ul";
        if (!list || list.localName !== kind) {
          list = document.createElement(kind);
          if (ordered) list.setAttribute("start", ordered[1]);
          target.append(list);
        }
        const item = document.createElement("li");
        this.appendInline(item, ordered ? ordered[2] : bullet[1]);
        list.append(item); continue;
      }
      list = null;
      const paragraph = document.createElement("p"); this.appendInline(paragraph, line); target.append(paragraph);
    }
  }

  async load() {
    if (!this.loader) {
      this.loader = Promise.all([
        import("https://cdn.jsdelivr.net/npm/marked@15.0.7/+esm"),
        import("https://cdn.jsdelivr.net/npm/dompurify@3.2.4/+esm"),
        import("https://cdn.jsdelivr.net/npm/highlight.js@11.11.1/es/common.min.js")
      ]).then(([markedModule, purifierModule, highlightModule]) => ({
        marked: markedModule.marked,
        sanitize: purifierModule.default.sanitize.bind(purifierModule.default),
        highlight: highlightModule.default
      }));
    }
    return this.loader;
  }

  async render(markdown, target, isCurrent = () => true) {
    this.renderBasic(markdown, target);
    let tools;
    try { tools = await this.load(); } catch { return; }
    if (!isCurrent()) return;
    const { marked, sanitize, highlight } = tools;
    target.innerHTML = sanitize(marked.parse(markdown, { gfm: true, breaks: true }));
    target.querySelectorAll("a").forEach((link) => { link.target = "_blank"; link.rel = "noopener noreferrer"; });
    target.querySelectorAll("pre code").forEach((code) => {
      highlight.highlightElement(code);
      const pre = code.parentElement;
      const language = [...code.classList].find((name) => name.startsWith("language-"))?.replace("language-", "") || "text";
      const toolbar = document.createElement("div");
      toolbar.className = "ask-mantosh-code-toolbar";
      const languageLabel = document.createElement("span");
      languageLabel.textContent = language;
      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.setAttribute("data-copy-code", "");
      copyButton.setAttribute("aria-label", `Copy ${language} code`);
      copyButton.textContent = "Copy code";
      toolbar.append(languageLabel, copyButton);
      pre.prepend(toolbar);
    });
  }
}

class ChatApi {
  constructor(url) { this.url = url; }

  async stream(question, conversationId, signal, onEvent) {
    if (!this.url) throw new Error("Ask Mantosh is not configured yet.");
    const response = await fetch(this.url, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ question, conversationId })
    });
    if (!response.ok || !response.body) {
      const payload = await response.json().catch(() => ({}));
      const error = new Error(payload.error?.message || "I couldn't answer that right now. Please try again.");
      error.status = response.status;
      error.code = payload.error?.code;
      throw error;
    }
    const contentType = response.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      const payload = await response.json();
      if (typeof payload?.answer !== "string" || !payload.answer.trim()) {
        throw new Error("I couldn't answer that right now. Please try again.");
      }
      onEvent("metadata", payload);
      if (payload.answer) onEvent("response.output_text.delta", { delta: payload.answer });
      onEvent("done", {});
      return;
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let receivedDone = false;
    const handleEvent = (type, data) => {
      if (type === "done") receivedDone = true;
      onEvent(type, data);
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const frames = buffer.split("\n\n");
      buffer = frames.pop();
      frames.forEach((frame) => this.parseFrame(frame, handleEvent));
    }
    if (buffer.trim()) this.parseFrame(buffer, handleEvent);
    if (!receivedDone) throw new Error("The response stream was interrupted.");
  }

  parseFrame(frame, onEvent) {
    const type = frame.match(/^event:\s*(.+)$/m)?.[1] || "message";
    const raw = frame.match(/^data:\s*(.+)$/m)?.[1];
    if (!raw) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; /* Ignore malformed upstream frames. */ }
    onEvent(type, data);
  }
}

class ConversationView {
  constructor({ messages, suggestions, jump, status, markdown }) {
    this.messages = messages; this.suggestions = suggestions; this.jump = jump; this.status = status; this.markdown = markdown;
    this.nodes = new Map(); this.followUps = []; this.copyFeedback = new WeakMap();
    messages.addEventListener("scroll", () => this.updateJump());
    jump.addEventListener("click", (event) => {
      if (event.detail === 0 && document.activeElement === jump) this.messages.focus({ preventScroll: true });
      this.scrollToLatest(true);
    });
    messages.addEventListener("click", (event) => this.handleAction(event));
  }

  isNearBottom() { return this.messages.scrollHeight - this.messages.scrollTop - this.messages.clientHeight < 96; }
  scrollToLatest(force = false) { if (force || this.isNearBottom()) this.messages.scrollTo({ top: this.messages.scrollHeight, behavior: "auto" }); this.updateJump(); }
  scrollToMessageStart(node) {
    const messagesRect = this.messages.getBoundingClientRect();
    const messageRect = node.getBoundingClientRect();
    const top = this.messages.scrollTop + messageRect.top - messagesRect.top - 4;
    this.messages.scrollTo({ top: Math.max(0, top), behavior: "auto" });
    this.updateJump();
  }
  updateJump() { this.jump.hidden = this.isNearBottom(); }
  setStatus(text) { this.status.textContent = text; }
  setStreaming(active) {
    this.messages.setAttribute("aria-busy", String(active));
    this.messages.setAttribute("aria-live", active ? "off" : "polite");
  }

  showEmpty(onAsk) {
    this.messages.innerHTML = "";
    this.setSuggestions(welcomeQuestions(window.location.pathname), onAsk);
    this.updateJump();
  }

  add(message) {
    const shouldScroll = this.isNearBottom();
    this.messages.querySelector(".ask-mantosh-empty")?.remove();
    const node = document.createElement("article");
    node.className = `ask-mantosh-message ${message.role}`;
    node.dataset.messageId = message.id;
    if (message.role === "user") node.innerHTML = `<header><span>You</span></header><p></p>`;
    else node.innerHTML = "<header><span>Ask Mantosh</span><div class=\"ask-mantosh-message-actions\"><button type=\"button\" data-copy-answer aria-label=\"Copy answer\">Copy</button><button type=\"button\" data-copy-markdown aria-label=\"Copy answer as Markdown\">Markdown</button></div></header><div class=\"ask-mantosh-answer\"></div>";
    if (message.role === "user") node.querySelector("p").textContent = message.text;
    this.messages.append(node); this.nodes.set(message.id, node);
    if (message.role === "assistant") this.updateAssistant(message, { streaming: true });
    if (shouldScroll) this.scrollToLatest(true); else this.updateJump();
  }

  updateAssistant(message, { streaming = false, focus = true } = {}) {
    const node = this.nodes.get(message.id); if (!node) return;
    const answer = node.querySelector(".ask-mantosh-answer");
    for (const button of node.querySelectorAll("[data-copy-answer], [data-copy-markdown]")) {
      button.disabled = !message.text;
    }
    let rendered;
    if (streaming) { node.querySelector(".ask-mantosh-response-meta")?.remove(); answer.textContent = message.text; }
    else {
      const renderedText = message.text;
      const isCurrentRender = () => message.text === renderedText && !node.classList.contains("is-streaming");
      rendered = this.markdown.render(renderedText, answer, isCurrentRender).catch(() => {
        if (isCurrentRender()) answer.textContent = renderedText;
      });
    }
    node.classList.toggle("is-streaming", streaming);
    if (streaming) {
      if (!node.querySelector(".ask-mantosh-cursor")) answer.insertAdjacentHTML("beforeend", "<span class=\"ask-mantosh-cursor\" aria-hidden=\"true\"></span>");
      if (!message.text) answer.innerHTML = "<span class=\"ask-mantosh-typing\" aria-label=\"Ask Mantosh is thinking\"><span></span><span></span><span></span></span>";
    } else {
      this.renderMeta(node, message);
    }
    if (!streaming && focus) rendered.finally(() => requestAnimationFrame(() => {
      if (this.nodes.get(message.id) === node && this.messages.contains(node)) {
        this.scrollToMessageStart(node);
      }
    }));
    else this.updateJump();
  }

  renderMeta(node, message) {
    node.querySelector(".ask-mantosh-answer")?.parentElement.querySelector(".ask-mantosh-response-meta")?.remove();
    const meta = document.createElement("div"); meta.className = "ask-mantosh-response-meta";
    if (message.error) meta.innerHTML = `<div class=\"ask-mantosh-error\"><p>${this.escape(message.error)}</p><button type=\"button\" data-retry-id=\"${this.escape(String(message.id)).replaceAll('"', "&quot;")}\">${message.reuseQuestion ? "Use this question" : "Try again"}</button></div>`;
    if (message.action?.type === "navigate" && message.action.url) {
      meta.insertAdjacentHTML("beforeend", `<a class=\"button secondary\" href=\"${this.safeUrl(message.action.url)}\" target=\"_blank\" rel=\"noopener noreferrer\">Open ${this.escape(message.action.label || "page")} <span aria-hidden=\"true\">↗</span></a>`);
    }
    if (!message.error) {
      const related = this.relatedReading(message);
      if (related.length) meta.insertAdjacentHTML("beforeend", `<section class=\"ask-mantosh-related\"><h4>Related reading</h4><div class=\"ask-mantosh-reading-list\">${related.map((item) => `<a href=\"${this.safeUrl(item.url)}\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"ask-mantosh-reading-link\"><span>${this.escape(item.category || "Read")}</span><strong>${this.escape(item.title)}</strong><span aria-hidden=\"true\">→</span></a>`).join("")}</div></section>`);
      if (message.sources?.length) {
        const footer = document.createElement("footer");
        footer.className = "ask-mantosh-sources";
        const heading = document.createElement("h4");
        heading.textContent = "Grounded in";
        const sourceList = document.createElement("div");
        message.sources.forEach((source) => {
          const link = document.createElement("a");
          link.className = "ask-mantosh-source";
          link.href = this.safeUrl(source.url);
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.setAttribute("data-summary", source.summary || "Published engineering knowledge");
          const icon = document.createElement("span");
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = "✓";
          const label = document.createElement("span");
          label.textContent = source.label || "";
          link.append(icon, label);
          sourceList.append(link);
        });
        footer.append(heading, sourceList);
        meta.append(footer);
      }
    }
    if (meta.childElementCount) node.append(meta);
  }

  relatedReading(message) {
    const candidates = [...(message.recommendations || [])];
    if (message.action?.url) candidates.unshift({ title: message.action.label || "Open page", url: message.action.url, category: message.action.destinationType || "Page" });
    if (!candidates.length && !message.sources?.length) return [];
    candidates.push(...DEFAULT_READING);
    const seen = new Set();
    return candidates.filter((item) => {
      if (!item?.url || !item.title) return false;
      const safe = this.safeUrl(item.url);
      if (safe === "#" || seen.has(safe)) return false;
      seen.add(safe); return true;
    }).slice(0, 2);
  }

  setSuggestions(questions, onAsk, compact = false) {
    this.followUps = (questions || []).map((question) => question.replace(/(\babout\s+[a-z]+)-([a-z]+\?)/gi, "$1 $2").replace(/\?+\s*$/, "?"));
    const visible = compact ? this.followUps.slice(0, 1) : this.followUps;
    this.suggestions.hidden = !this.followUps.length;
    this.suggestions.classList.toggle("is-compact", compact && visible.length > 0);
    const group = document.createElement("div");
    visible.forEach((question) => {
      const button = document.createElement("button");
      button.className = `ask-mantosh-chip${compact ? " ask-mantosh-next" : ""}`;
      button.type = "button";
      button.dataset.suggestion = question;
      if (compact) {
        const label = document.createElement("span");
        label.className = "ask-mantosh-next-label";
        label.textContent = "Next question";
        button.append(label);
      }
      const text = document.createElement("span");
      text.textContent = question;
      button.append(text);
      if (compact) {
        const arrow = document.createElement("span");
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "→";
        button.append(arrow);
      }
      group.append(button);
    });
    this.suggestions.replaceChildren(group);
    this.onAsk = onAsk;
  }
  handleAction(event) {
    const copy = event.target.closest("[data-copy-answer], [data-copy-markdown], [data-copy-code]");
    if (copy) {
      const article = copy.closest(".ask-mantosh-message"); const message = this.getMessage?.(article?.dataset.messageId);
      const content = copy.hasAttribute("data-copy-code") ? copy.closest("pre")?.querySelector("code")?.innerText : message?.text;
      if (content) {
        let state = this.copyFeedback.get(copy);
        if (!state) {
          state = { label: copy.textContent, timer: null, request: 0 };
          this.copyFeedback.set(copy, state);
        }
        const request = ++state.request;
        if (state.timer !== null) clearTimeout(state.timer);
        state.timer = null;
        copy.textContent = state.label;

        try {
          const clipboard = navigator.clipboard;
          if (typeof clipboard?.writeText !== "function") return;
          const write = clipboard.writeText(content);
          if (!write || typeof write.then !== "function") return;
          Promise.resolve(write).then(() => {
            if (state.request !== request) return;
            copy.textContent = "Copied";
            state.timer = setTimeout(() => {
              if (state.request !== request) return;
              copy.textContent = state.label;
              state.timer = null;
            }, 1200);
          }).catch(() => {
            if (state.request !== request) return;
            copy.textContent = state.label;
            state.timer = null;
          });
        } catch {
          if (state.request === request) {
            copy.textContent = state.label;
            state.timer = null;
          }
        }
      }
    }
    const retry = event.target.closest("[data-retry-id]"); if (retry) this.onRetry?.(retry.dataset.retryId);
    const suggestion = event.target.closest("[data-suggestion]"); if (suggestion) this.onAsk?.(suggestion.dataset.suggestion);
  }
  escape(value) { const div = document.createElement("div"); div.textContent = value || ""; return div.innerHTML; }
  safeUrl(value) { try { const url = new URL(value, window.location.origin); return url.protocol === "https:" || url.origin === window.location.origin ? url.href : "#"; } catch { return "#"; } }
}

class AskMantoshApp {
  constructor(elements) {
    this.elements = elements; this.messages = []; this.id = 0; this.controller = null; this.generation = 0;
    this.emptyStatusTimer = null;
    this.storageKey = "ask-mantosh-conversation-v1";
    this.clientScript = document.currentScript;
    this.conversationId = this.newConversationId();
    this.view = new ConversationView({ ...elements, markdown: new MarkdownService() }); this.view.getMessage = (id) => this.messages.find((message) => String(message.id) === String(id));
    this.api = new ChatApi(elements.panel.dataset.apiUrl || window.ASK_MANTOSH_API_URL || "");
  }
  newConversationId() { return `web_${crypto.randomUUID().replaceAll("-", "_")}`; }
  loadSession() {
    const previousMessages = this.messages;
    const previousId = this.id;
    const previousConversationId = this.conversationId;
    const previousNodes = new Map(this.view.nodes);
    try {
      const snapshot = JSON.parse(window.sessionStorage.getItem(this.storageKey) || "null");
      if (!snapshot || !Array.isArray(snapshot.messages)) return false;
      if (/^[a-zA-Z0-9_-]{16,128}$/.test(snapshot.conversationId || "")) this.conversationId = snapshot.conversationId;
      this.messages = snapshot.messages.slice(-20)
        .filter((message) => message && ["user", "assistant"].includes(message.role) && typeof message.text === "string")
        .map((message) => ({ ...message, sources: Array.isArray(message.sources) ? message.sources : [], recommendations: Array.isArray(message.recommendations) ? message.recommendations : [], suppressFollowUps: message.suppressFollowUps === true, followUps: message.suppressFollowUps === true ? [] : Array.isArray(message.followUps) ? message.followUps : [], attemptErrors: Array.isArray(message.attemptErrors) ? message.attemptErrors : [] }));
      this.messages.forEach((message) => {
        if (message.role === "assistant" && !message.text && !message.error) message.error = "The previous response was interrupted. Try again.";
        this.view.add(message);
        if (message.role === "assistant") this.view.updateAssistant(message, { focus: false });
      });
      this.id = this.messages.reduce((highest, message) => Math.max(highest, Number(message.id) || 0), 0);
      const latestAssistant = [...this.messages].reverse().find((message) => message.role === "assistant");
      if (latestAssistant?.suppressFollowUps === true) {
        this.view.setSuggestions([], (question) => this.ask(question), true);
      } else if (latestAssistant?.followUps?.length && !latestAssistant.error) {
        latestAssistant.followUps = this.unaskedFollowUps(this.usableFollowUps(latestAssistant.followUps));
        if (!latestAssistant.followUps.length) latestAssistant.followUps = this.unaskedFollowUps(this.contextualFollowUps(latestAssistant));
        this.view.setSuggestions(latestAssistant.followUps, (question) => this.ask(question), true);
      }
      return this.messages.length > 0;
    } catch {
      this.messages = previousMessages;
      this.id = previousId;
      this.conversationId = previousConversationId;
      this.view.nodes = previousNodes;
      return false;
    }
  }
  saveSession() {
    try {
      const messages = this.messages.slice(-20).map(({ id, role, text, question, sources, recommendations, followUps, error, action, attemptErrors, reuseQuestion, suppressFollowUps }) => ({ id, role, text, question, sources, recommendations, followUps, error, action, attemptErrors, reuseQuestion, suppressFollowUps }));
      window.sessionStorage.setItem(this.storageKey, JSON.stringify({ conversationId: this.conversationId, messages }));
    } catch { /* Chat remains usable when storage is unavailable. */ }
  }
  init() {
    const { toggle, exportButton, minimize, clear, backdrop, panel, form, input, send, suggestions } = this.elements;
    send.style.transitionProperty = "transform";
    toggle.addEventListener("click", () => this.open()); exportButton.addEventListener("click", () => this.exportConversation()); minimize.addEventListener("click", () => this.close()); clear.addEventListener("click", () => this.clearConversation()); backdrop.addEventListener("click", () => this.close());
    form.addEventListener("submit", (event) => { event.preventDefault(); this.ask(input.value); });
    suggestions.addEventListener("click", (event) => { const button = event.target.closest("[data-suggestion]"); if (button) this.ask(button.dataset.suggestion); });
    input.addEventListener("input", () => this.resize()); input.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); this.ask(input.value); } });
    document.addEventListener("keydown", (event) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); this.open(); } if (event.key === "Escape" && !panel.hidden) this.close(); });
    panel.addEventListener("keydown", (event) => this.trapFocus(event));
    this.view.onAsk = (question) => this.ask(question);
    this.view.onRetry = (messageId) => {
      if (this.controller) {
        this.showTemporaryStatus("Please wait for the current answer.");
        return;
      }
      this.retry(messageId);
    };
    if (!this.loadSession()) this.view.showEmpty((question) => this.ask(question));
    this.updateExportAvailability();
    this.resize();
  }
  open() {
    if (this.elements.panel.hidden) {
      this.previousFocus = document.activeElement;
      this.elements.panel.hidden = false;
      this.elements.backdrop.hidden = false;
      document.body.classList.add("ask-mantosh-open");
      this.elements.toggle.setAttribute("aria-expanded", "true");
      this.priorInertStates = [];
      for (const child of document.body.children) {
        if (child === this.elements.panel || child === this.elements.backdrop) continue;
        this.priorInertStates.push({
          element: child,
          priorInert: child.getAttribute("inert")
        });
        child.setAttribute("inert", "");
      }
      requestAnimationFrame(() => { if (!this.elements.panel.hidden) this.elements.input.focus(); });
    }
  }
  close() {
    if (!this.elements.panel.hidden) {
      this.elements.panel.hidden = true;
      this.elements.backdrop.hidden = true;
      document.body.classList.remove("ask-mantosh-open");
      this.elements.toggle.setAttribute("aria-expanded", "false");
      for (const { element, priorInert } of this.priorInertStates || []) {
        if (priorInert === null) element.removeAttribute("inert");
        else element.setAttribute("inert", priorInert);
      }
      this.priorInertStates = null;
      this.clientScript?.remove();
      this.clientScript = null;
      this.previousFocus?.focus?.();
      const active = document.activeElement;
      if (!active || active === document || active === document.body
        || active === document.documentElement || active.isConnected === false
        || this.elements.panel.contains(active)) {
        this.elements.toggle.focus({ preventScroll: true });
      }
    }
  }
  clearConversation() {
    if (this.messages.length && !window.confirm("Close Ask Mantosh and clear this conversation?")) return;
    this.generation += 1;
    this.controller?.abort(); this.controller = null; this.messages = []; this.id = 0; this.conversationId = this.newConversationId();
    try { window.sessionStorage.removeItem(this.storageKey); window.localStorage.removeItem("ask-mantosh-audience-v1"); } catch { /* The visible conversation can still be cleared. */ }
    this.view.nodes.clear(); this.view.setStreaming(false); this.view.setStatus(""); this.view.showEmpty((question) => this.ask(question));
    this.updateExportAvailability();
    this.elements.input.value = ""; this.resize(); this.close();
  }
  updateExportAvailability() {
    const hasAssistantRecord = this.messages.some((message) => message.role === "assistant" && (message.text.trim() || message.error));
    const isGenerating = Boolean(this.controller);
    const unavailableMessage = "Available when the answer finishes.";
    this.elements.exportButton.hidden = !hasAssistantRecord && !isGenerating;
    this.elements.exportButton.setAttribute("aria-disabled", String(isGenerating));
    this.elements.exportButton.setAttribute("aria-label", isGenerating ? `Export conversation as TXT. ${unavailableMessage}` : "Export conversation as TXT");
    this.elements.exportButton.title = isGenerating ? unavailableMessage : "Export visible conversation as TXT";
    if (isGenerating) this.elements.exportButton.dataset.tooltip = unavailableMessage;
    else delete this.elements.exportButton.dataset.tooltip;
  }
  exportConversation() {
    if (this.controller) return;
    const visibleMessages = this.messages.filter((message) => message.text.trim() || message.error);
    if (!visibleMessages.some((message) => message.role === "assistant")) return;
    const transcript = [
      "Ask Mantosh conversation",
      "",
      ...visibleMessages.flatMap((message) => {
        const failedAttempts = (message.attemptErrors || []).map((error) => `[Previous attempt failed: ${error}]`);
        const content = [
          message.text.trim(),
          message.error ? `[Error: ${message.error}]` : ""
        ].filter(Boolean).join("\n");
        return [message.role === "user" ? "You" : "Ask Mantosh", ...failedAttempts, content, ""];
      })
    ].join("\n").trimEnd() + "\n";
    const blob = new Blob([transcript], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ask-mantosh-conversation-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    this.view.setStatus("Conversation exported as TXT.");
  }
  trapFocus(event) {
    if (event.key !== "Tab") return;
    const panel = this.elements.panel;
    const selector = "button, [href], input, select, textarea, [tabindex]";
    const focusable = [...panel.querySelectorAll(selector)].filter((element) => {
      if (element.matches(":disabled") || (element.getAttribute("aria-disabled") === "true" && element !== this.elements.exportButton)) return false;
      if (element.closest("[hidden], [inert]")) return false;
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && element.tabIndex >= 0;
    });
    if (!focusable.length) { event.preventDefault(); panel.focus(); return; }
    const first = focusable[0]; const last = focusable.at(-1);
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panel.contains(active))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
      event.preventDefault(); first.focus();
    }
  }
  resize() { const { input } = this.elements; input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 150)}px`; }
  add(role, text, extra = {}) { const message = { id: ++this.id, role, text, ...extra }; this.messages.push(message); this.view.add(message); this.saveSession(); return message; }
  retry(messageId) {
    const assistant = this.messages.find((message) => String(message.id) === String(messageId) && message.role === "assistant");
    if (!assistant?.question || this.controller) return;
    if (assistant.reuseQuestion) {
      const { input } = this.elements;
      if (input.value === "") {
        input.value = assistant.question;
        this.resize();
        this.showTemporaryStatus("Original question ready. You can send it after the stated wait.");
      } else if (input.value.trim() !== assistant.question.trim()) {
        this.showTemporaryStatus("Your draft is unchanged. Replace it with the original question manually if you prefer.");
      } else {
        this.showTemporaryStatus("Original question is ready to send after the stated wait.");
      }
      input.focus();
      return;
    }
    assistant.attemptErrors ||= [];
    if (assistant.error) assistant.attemptErrors.push(assistant.error);
    assistant.error = "";
    assistant.action = null;
    assistant.text = "";
    assistant.sources = [];
    assistant.recommendations = [];
    assistant.followUps = [];
    assistant.suppressFollowUps = false;
    if (document.activeElement?.getAttribute("data-retry-id") === String(assistant.id)) {
      this.elements.input.focus({ preventScroll: true });
    }
    this.ask(assistant.question, { retryAssistant: assistant });
  }
  showTemporaryStatus(message) {
    clearTimeout(this.emptyStatusTimer);
    this.view.setStatus(message);
    this.emptyStatusTimer = setTimeout(() => {
      this.view.setStatus(this.controller ? "Searching published engineering knowledge…" : "");
      this.emptyStatusTimer = null;
    }, 1800);
  }
  async ask(rawQuestion, { retryAssistant = null } = {}) {
    const question = rawQuestion.trim();
    if (this.controller) {
      this.showTemporaryStatus("Please wait for the current answer.");
      this.elements.input.focus();
      return;
    }
    if (!question) {
      this.showTemporaryStatus("Type a question first.");
      this.elements.input.focus();
      return;
    }
    clearTimeout(this.emptyStatusTimer); this.emptyStatusTimer = null; this.open();
    const activeSuggestion = document.activeElement;
    if (!retryAssistant && activeSuggestion?.matches("button[data-suggestion]")
      && this.elements.suggestions.contains(activeSuggestion)
      && activeSuggestion.dataset.suggestion.trim() === question) {
      this.elements.input.focus({ preventScroll: true });
    }
    const generation = this.generation;
    const assistant = retryAssistant || (this.add("user", question), this.add("assistant", "", { question, sources: [], attemptErrors: [] }));
    if (retryAssistant) this.view.updateAssistant(assistant, { streaming: true });
    if (!retryAssistant) this.elements.input.value = ""; this.resize(); this.view.setSuggestions([], () => this.ask()); this.view.setStreaming(true); this.view.setStatus("Searching published engineering knowledge…");
    const controller = new AbortController(); this.controller = controller; let frameId = 0;
    this.updateExportAvailability();
    const render = () => { frameId = 0; this.view.updateAssistant(assistant, { streaming: true }); };
    const cancelPendingRender = () => { if (frameId) { cancelAnimationFrame(frameId); frameId = 0; } };
    try {
      await this.api.stream(question, this.conversationId, controller.signal, (type, data) => {
        if (generation !== this.generation) return;
        if (type === "metadata") {
          assistant.sources = data.sources || [];
          assistant.recommendations = data.recommendations || [];
          assistant.followUps = data.followUpQuestions || data.suggestedQuestions || [];
          assistant.suppressFollowUps = data.suppressFollowUps === true || data.relevanceGate?.decision === "clearly_unrelated";
          assistant.action = data.action || null;
          if (/^[a-zA-Z0-9_-]{16,128}$/.test(data.conversationId || "")) this.conversationId = data.conversationId;
        }
        if (type === "response.output_text.delta") { assistant.text += data.delta || ""; if (!frameId) frameId = requestAnimationFrame(render); }
        if (type === "error") throw new Error(data.message || "The response stream was interrupted.");
      });
      cancelPendingRender();
      if (generation !== this.generation) return;
      this.finish(assistant);
    } catch (error) {
      cancelPendingRender();
      if (generation !== this.generation) return;
      if (error.name === "AbortError") { assistant.text ||= "Response stopped."; this.finish(assistant); }
      else {
        assistant.error = error instanceof TypeError
          ? "Ask Mantosh couldn't be reached. Check your connection and try again."
          : (error.message || "I couldn't answer that right now. Please try again.");
        assistant.reuseQuestion = error.status === 429 && error.code === "request_rate_limit_reached";
        this.finish(assistant);
      }
    } finally { if (this.controller === controller) { this.controller = null; this.updateExportAvailability(); } }
  }
  finish(message) {
    if (message.suppressFollowUps === true) {
      message.followUps = [];
    } else {
      message.followUps = this.unaskedFollowUps(this.usableFollowUps(message.followUps));
      if (!message.followUps.length) message.followUps = this.unaskedFollowUps(this.contextualFollowUps(message));
    }
    message.text = this.stripResponseSections(message.text);
    this.view.setStreaming(false);
    this.view.updateAssistant(message);
    this.view.setSuggestions(message.error ? [] : message.followUps, (question) => this.ask(question), true);
    this.saveSession();
    this.updateExportAvailability();
    this.view.setStatus("");
  }
  stripResponseSections(text) { return text.replace(/\n*##\s+(?:Sources|Follow-up Questions)\s*\n[\s\S]*$/i, "").trim(); }
  followUps(text) { const match = /^##\s+Follow-up Questions\s*$([\s\S]*?)(?=^##\s+|$)/im.exec(text); return match ? match[1].split("\n").map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim()).filter((line) => line.endsWith("?")).slice(0, 3) : []; }
  usableFollowUps(questions) {
    return (questions || []).map((question) => String(question || "").trim())
      .filter((question) => question.endsWith("?") && question.length <= 72 && question.split(/\s+/).length <= 12)
      .slice(0, 3);
  }
  followUpKey(question) {
    const ignored = new Set(["a", "an", "the", "what", "which", "did", "does", "do", "has", "have", "had", "is", "are", "was", "were", "mantosh", "he", "his", "him", "personally", "during", "this", "that"]);
    return String(question || "").toLowerCase().match(/[a-z0-9]+/g)?.filter((token) => !ignored.has(token)).sort().join(" ") || "";
  }
  unaskedFollowUps(questions) {
    const asked = new Set(this.messages.filter((message) => message.role === "user").map((message) => this.followUpKey(message.text)).filter(Boolean));
    return (questions || []).filter((question) => !asked.has(this.followUpKey(question))).slice(0, 3);
  }
  contextualFollowUps(message) {
    const generated = this.followUps(message.text); if (generated.length) return generated;
    const value = `${message.question || ""} ${message.sources?.map((source) => source.title).join(" ") || ""}`.toLowerCase();
    if (/photosahi|photo|privacy|browser-side/.test(value)) return ["What did Mantosh personally own?", "Which skills does PhotoSahi demonstrate?", "Where could this experience add value?"];
    if (/migration|validation|rollout|regression/.test(value)) return ["What did Mantosh personally own?", "What outcomes did the migration produce?", "Which skills does this project demonstrate?"];
    if (/skill|experience|engineer|hire|python/.test(value)) return ["Where could Mantosh add the most value?", "Which projects best demonstrate his fit?", "What has Mantosh personally owned?"];
    return ["Which project best demonstrates Mantosh's fit?", "What has Mantosh personally owned?", "Where could Mantosh add the most value?"];
  }
}

const initializeAskMantosh = () => {
  document.querySelector("[data-year]")?.replaceChildren(String(new Date().getFullYear()));
  const byId = (id) => document.getElementById(id);
  const elements = { toggle: byId("ask-mantosh-toggle"), exportButton: byId("ask-mantosh-export"), minimize: byId("ask-mantosh-minimize"), clear: byId("ask-mantosh-clear"), backdrop: byId("ask-mantosh-backdrop"), panel: byId("ask-mantosh-panel"), form: byId("ask-mantosh-form"), input: byId("ask-mantosh-input"), send: byId("ask-mantosh-send"), messages: byId("ask-mantosh-messages"), suggestions: byId("ask-mantosh-suggestions"), jump: byId("ask-mantosh-jump"), status: byId("ask-mantosh-status") };
  if (Object.values(elements).every(Boolean)) {
    const app = new AskMantoshApp(elements);
    app.init();
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest('a[href="#ask-mantosh"], [data-open-ask-mantosh]');
      if (!trigger) return;
      event.preventDefault();
      app.open();
    });
    if (window.location.hash === "#ask-mantosh") app.open();
  }
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeAskMantosh);
else initializeAskMantosh();
