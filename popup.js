let state = {
  notionToken: "",
  databases: [],
  activeDbId: "",
  tabId: null,
  tabTitle: "",
  tabUrl: "",
  selectionText: "",
  description: "",
  articleParagraphs: [],
  captureMode: "page",
};

const els = {
  tabClip: document.getElementById("tab-clip"),
  tabSettings: document.getElementById("tab-settings"),
  panelClip: document.getElementById("panel-clip"),
  panelSettings: document.getElementById("panel-settings"),
  emptyTip: document.getElementById("empty-config-tip"),
  goSettingsBtn: document.getElementById("go-settings-btn"),
  clipFormWrap: document.getElementById("clip-form-wrap"),
  dbPickerBtn: document.getElementById("db-picker-btn"),
  dbPickerLabel: document.getElementById("db-picker-label"),
  dbMenu: document.getElementById("db-menu"),
  refreshSchemaBtn: document.getElementById("refresh-schema-btn"),
  titleWrap: document.getElementById("title-wrap"),
  modeBtns: document.querySelectorAll(".mode-pill"),
  articleHint: document.getElementById("article-hint"),
  highlightBox: document.getElementById("highlight-box"),
  highlightInput: document.getElementById("highlight-input"),
  clearHighlightBtn: document.getElementById("clear-highlight-btn"),
  dynamicFields: document.getElementById("dynamic-fields"),
  noteInput: document.getElementById("note-input"),
  saveDefaultsBtn: document.getElementById("save-defaults-btn"),
  saveBtn: document.getElementById("save-btn"),
  statusMsg: document.getElementById("status-msg"),
  tokenInput: document.getElementById("token-input"),
  toggleTokenBtn: document.getElementById("toggle-token-btn"),
  saveTokenBtn: document.getElementById("save-token-btn"),
  syncDbsBtn: document.getElementById("sync-dbs-btn"),
  dbList: document.getElementById("db-list"),
  newDbInput: document.getElementById("new-db-input"),
  addDbBtn: document.getElementById("add-db-btn"),
  settingsStatus: document.getElementById("settings-status"),
};

const TYPE_ICONS = {
  url: "🔗",
  rich_text: "≡",
  select: "◉",
  status: "◎",
  multi_select: "☰",
  date: "◫",
  checkbox: "☑",
  number: "#",
};

function closeAllMenus(except = null) {
  for (const m of document.querySelectorAll(".notion-menu")) {
    if (m !== except) m.classList.add("hidden");
  }
}

const t = (key, fallback = "") => chrome.i18n.getMessage(key) || fallback || key;

function applyI18n() {
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const msg = t(el.dataset.i18n);
    if (msg) el.textContent = msg;
  }
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) {
    const msg = t(el.dataset.i18nPlaceholder);
    if (msg) el.placeholder = msg;
  }
  for (const el of document.querySelectorAll("[data-i18n-title]")) {
    const msg = t(el.dataset.i18nTitle);
    if (msg) el.title = msg;
  }
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".prop-val") && !e.target.closest(".db-picker-wrap")) {
    closeAllMenus();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAllMenus();
  }
});

function switchTab(tab) {
  const isClip = tab === "clip";
  els.tabClip.classList.toggle("active", isClip);
  els.tabSettings.classList.toggle("active", !isClip);
  els.panelClip.classList.toggle("hidden", !isClip);
  els.panelSettings.classList.toggle("hidden", isClip);
}

function showStatus(el, type, html) {
  el.className = `status ${type}`;
  el.innerHTML = html;
  el.classList.remove("hidden");
}

function hideStatus(el) {
  el.classList.add("hidden");
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getActiveDb() {
  return state.databases.find((d) => d.id === state.activeDbId) || state.databases[0] || null;
}

function pillClass(color) {
  return `notion-pill pill-${color || "default"}`;
}

async function getCurrentTabInfo() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.tabId = tab?.id || null;
  state.tabTitle = tab?.title || "";
  state.tabUrl = tab?.url || "";
  state.selectionText = "";
  state.description = "";
  state.articleParagraphs = [];

  if (tab?.id && state.tabUrl && !state.tabUrl.startsWith("chrome://")) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const sel = window.getSelection ? window.getSelection().toString().trim() : "";
          const desc =
            document.querySelector('meta[name="description"]')?.content ||
            document.querySelector('meta[property="og:description"]')?.content ||
            "";
          const root =
            document.querySelector("article") ||
            document.querySelector("main") ||
            document.querySelector('[role="main"]') ||
            document.body;
          const blocks = [];
          const seen = new Set();
          if (root) {
            for (const el of root.querySelectorAll("h1, h2, h3, p, li, blockquote")) {
              if (el.closest("nav, header, footer, aside, script, style, noscript")) continue;
              const text = (el.innerText || "").replace(/\s+/g, " ").trim();
              if (text.length < 8 || seen.has(text)) continue;
              seen.add(text);
              const tag = el.tagName.toLowerCase();
              blocks.push({
                type: tag === "h1" || tag === "h2" || tag === "h3" ? "heading_2" : "paragraph",
                text,
              });
              if (blocks.length >= 60) break;
            }
          }
          return { sel, desc: desc.trim(), blocks };
        },
      });
      if (result) {
        state.selectionText = result.sel || "";
        state.description = result.desc || "";
        state.articleParagraphs = result.blocks || [];
      }
    } catch {
      // Restricted pages ignore scripting
    }
  }

  state.captureMode = state.selectionText ? "highlight" : "page";
}

function syncTitleForMode(mode) {
  const titleInput = els.titleWrap.querySelector(".notion-title-input");
  if (!titleInput || titleInput.dataset.userEdited === "true") return;
  if (mode === "highlight") {
    const hl = (els.highlightInput.value || state.selectionText || "").trim();
    titleInput.value = hl || state.tabTitle || "";
  } else {
    titleInput.value = state.tabTitle || "";
  }
}

function setCaptureMode(mode) {
  state.captureMode = mode;
  for (const btn of els.modeBtns) {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  }
  els.highlightBox.classList.toggle("hidden", mode !== "highlight");
  if (mode === "highlight" && state.selectionText && !els.highlightInput.value) {
    els.highlightInput.value = state.selectionText;
  }
  syncTitleForMode(mode);
  if (mode === "article") {
    els.articleHint.textContent =
      state.articleParagraphs.length > 0 ? `已提取 ${state.articleParagraphs.length} 段` : "无长正文";
    els.articleHint.classList.remove("hidden");
  } else {
    els.articleHint.classList.add("hidden");
  }
}

function mergeDatabases(existingList, freshList) {
  const defaultsMap = new Map(existingList.map((d) => [d.id, d.defaults || {}]));
  return freshList.map((db) => ({
    ...db,
    defaults: defaultsMap.get(db.id) || {},
  }));
}

function renderDbPickerMenu() {
  const active = getActiveDb();
  els.dbPickerLabel.textContent = active ? active.title : "选择数据库";
  els.dbMenu.innerHTML = "";

  for (const db of state.databases) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "notion-menu-item";
    const isSel = db.id === active?.id;
    btn.innerHTML = `<span>${escapeHtml(db.title)}</span>${isSel ? '<span class="notion-menu-check">✓</span>' : ""}`;
    btn.addEventListener("click", async () => {
      state.activeDbId = db.id;
      await chrome.storage.local.set({ activeDbId: state.activeDbId });
      closeAllMenus();
      renderDbPickerMenu();
      renderDynamicFields();
    });
    els.dbMenu.appendChild(btn);
  }
}

function renderClipPanel() {
  const ready = Boolean(state.notionToken && state.databases.length > 0);
  els.emptyTip.classList.toggle("hidden", ready);
  els.clipFormWrap.classList.toggle("hidden", !ready);
  if (!ready) return;

  renderDbPickerMenu();
  els.highlightInput.value = state.selectionText || "";
  setCaptureMode(state.captureMode);
  renderDynamicFields();
}

function renderNotionSelectControl(prop, initialVal, isMulti) {
  const wrap = document.createElement("div");
  wrap.className = "prop-val";
  const colorMap = new Map((prop.options || []).map((o) => [o.name, o.color]));
  let selected = isMulti
    ? new Set(Array.isArray(initialVal) ? initialVal : [])
    : initialVal || "";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "notion-select-trigger";

  const menu = document.createElement("div");
  menu.className = "notion-menu hidden";

  function syncTrigger() {
    trigger.innerHTML = "";
    if (isMulti) {
      if (selected.size === 0) {
        trigger.textContent = "空";
      } else {
        for (const val of selected) {
          const pill = document.createElement("span");
          pill.className = pillClass(colorMap.get(val));
          pill.textContent = val;
          trigger.appendChild(pill);
        }
      }
      wrap.dataset.value = JSON.stringify(Array.from(selected));
    } else {
      if (!selected) {
        trigger.textContent = "空";
      } else {
        const pill = document.createElement("span");
        pill.className = pillClass(colorMap.get(selected));
        pill.textContent = selected;
        trigger.appendChild(pill);
      }
      wrap.dataset.value = selected;
    }
  }

  function buildMenu() {
    menu.innerHTML = "";
    if (!isMulti) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "notion-menu-item";
      clearBtn.innerHTML = `<span style="color:var(--muted)">清空</span>${!selected ? '<span class="notion-menu-check">✓</span>' : ""}`;
      clearBtn.addEventListener("click", () => {
        selected = "";
        syncTrigger();
        buildMenu();
        menu.classList.add("hidden");
      });
      menu.appendChild(clearBtn);
    }

    for (const opt of prop.options || []) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "notion-menu-item";
      const isChecked = isMulti ? selected.has(opt.name) : selected === opt.name;
      item.innerHTML = `<span class="${pillClass(opt.color)}">${escapeHtml(opt.name)}</span>${isChecked ? '<span class="notion-menu-check">✓</span>' : ""}`;
      item.addEventListener("click", () => {
        if (isMulti) {
          if (selected.has(opt.name)) selected.delete(opt.name);
          else selected.add(opt.name);
          syncTrigger();
          buildMenu();
        } else {
          selected = opt.name;
          syncTrigger();
          buildMenu();
          menu.classList.add("hidden");
        }
      });
      menu.appendChild(item);
    }
  }

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = menu.classList.contains("hidden");
    closeAllMenus(menu);
    if (willOpen) menu.classList.remove("hidden");
    else menu.classList.add("hidden");
  });

  syncTrigger();
  buildMenu();
  wrap.appendChild(trigger);
  wrap.appendChild(menu);
  return wrap;
}

function renderDynamicFields() {
  const db = getActiveDb();
  els.titleWrap.innerHTML = "";
  els.dynamicFields.innerHTML = "";
  if (!db) return;

  const defaults = db.defaults || {};
  const nowLocal = toDatetimeLocalValue(new Date());

  for (const prop of db.properties || []) {
    if (prop.type === "title") {
      const titleInput = document.createElement("textarea");
      titleInput.rows = 2;
      titleInput.className = "notion-title-input";
      titleInput.placeholder = prop.name || "无标题";
      const initialHighlight = (els.highlightInput.value || state.selectionText || "").trim();
      titleInput.value =
        state.captureMode === "highlight" && initialHighlight
          ? initialHighlight
          : state.tabTitle || "";
      titleInput.dataset.propName = prop.name;
      titleInput.dataset.propType = "title";
      titleInput.dataset.userEdited = "false";
      titleInput.addEventListener("input", () => {
        titleInput.dataset.userEdited = "true";
      });
      els.titleWrap.appendChild(titleInput);
      continue;
    }

    const row = document.createElement("div");
    row.className = "prop-row";
    row.dataset.propName = prop.name;
    row.dataset.propType = prop.type;

    const key = document.createElement("div");
    key.className = "prop-key";
    key.innerHTML = `<span class="prop-icon">${TYPE_ICONS[prop.type] || "•"}</span><span>${escapeHtml(prop.name)}</span>`;
    row.appendChild(key);

    const defVal = defaults[prop.name];

    if (prop.type === "select" || prop.type === "status") {
      row.appendChild(renderNotionSelectControl(prop, defVal || "", false));
    } else if (prop.type === "multi_select") {
      row.appendChild(renderNotionSelectControl(prop, defVal || [], true));
    } else {
      const valWrap = document.createElement("div");
      valWrap.className = "prop-val";

      if (prop.type === "url") {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "prop-input dyn-input";
        input.placeholder = "空";
        input.value = state.tabUrl || "";
        valWrap.appendChild(input);
      } else if (prop.type === "rich_text") {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "prop-input dyn-input";
        input.placeholder = "空";
        const pname = prop.name.trim();
        if (/^(url|来源|source|link|链接)$/i.test(pname)) {
          input.value = state.tabUrl || "";
        } else if (/^(摘要|简介|描述|summary|description|desc)$/i.test(pname) && state.description) {
          input.value = state.description;
        } else {
          input.value = defVal || "";
        }
        valWrap.appendChild(input);
      } else if (prop.type === "date") {
        const group = document.createElement("div");
        group.className = "date-inline";
        const input = document.createElement("input");
        input.type = "datetime-local";
        input.className = "prop-input dyn-input";
        input.value = nowLocal;
        const nowBtn = document.createElement("button");
        nowBtn.type = "button";
        nowBtn.className = "mini-link";
        nowBtn.textContent = "此刻";
        nowBtn.addEventListener("click", () => {
          input.value = toDatetimeLocalValue(new Date());
        });
        group.appendChild(input);
        group.appendChild(nowBtn);
        valWrap.appendChild(group);
      } else if (prop.type === "checkbox") {
        const cbWrap = document.createElement("label");
        cbWrap.className = "notion-cb-wrap";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "notion-cb dyn-input";
        cb.checked = Boolean(defVal);
        cbWrap.appendChild(cb);
        valWrap.appendChild(cbWrap);
      } else if (prop.type === "number") {
        const input = document.createElement("input");
        input.type = "number";
        input.className = "prop-input dyn-input";
        input.placeholder = "空";
        input.value = defVal ?? "";
        valWrap.appendChild(input);
      }

      row.appendChild(valWrap);
    }

    els.dynamicFields.appendChild(row);
  }
}

function collectFieldValues() {
  const values = {};
  const titleInput = els.titleWrap.querySelector(".notion-title-input");
  if (titleInput) {
    values[titleInput.dataset.propName] = titleInput.value;
  }
  for (const row of els.dynamicFields.querySelectorAll(".prop-row")) {
    const name = row.dataset.propName;
    const type = row.dataset.propType;
    if (type === "multi_select") {
      try {
        values[name] = JSON.parse(row.querySelector(".prop-val")?.dataset.value || "[]");
      } catch {
        values[name] = [];
      }
    } else if (type === "select" || type === "status") {
      values[name] = row.querySelector(".prop-val")?.dataset.value || "";
    } else if (type === "checkbox") {
      values[name] = row.querySelector(".dyn-input")?.checked || false;
    } else {
      values[name] = row.querySelector(".dyn-input")?.value ?? "";
    }
  }
  return values;
}

function renderSettingsPanel() {
  els.tokenInput.value = state.notionToken || "";
  const tokenHint = document.getElementById("token-hint");
  if (tokenHint) {
    tokenHint.classList.toggle("hidden", Boolean(state.notionToken));
  }
  els.dbList.innerHTML = "";
  if (state.databases.length === 0) {
    els.dbList.innerHTML = `<div class="hint">${escapeHtml(t("noDbsHint", "No databases yet. Save your Token to auto-fetch."))}</div>`;
    return;
  }

  for (const db of state.databases) {
    const item = document.createElement("div");
    item.className = "db-item";

    const info = document.createElement("div");
    info.className = "db-item-info";
    const fieldCount = (db.properties || []).length;
    info.innerHTML = `<span class="db-item-title">${escapeHtml(db.title)}</span><span class="db-item-meta">${fieldCount}</span>`;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-link";
    delBtn.textContent = t("removeBtn", "Remove");
    delBtn.addEventListener("click", async () => {
      state.databases = state.databases.filter((d) => d.id !== db.id);
      if (state.activeDbId === db.id) {
        state.activeDbId = state.databases[0]?.id || "";
      }
      await chrome.storage.local.set({ databases: state.databases, activeDbId: state.activeDbId });
      renderSettingsPanel();
      renderClipPanel();
    });

    item.appendChild(info);
    item.appendChild(delBtn);
    els.dbList.appendChild(item);
  }
}

async function refreshAuthorizedDatabases(statusEl) {
  if (!state.notionToken) {
    showStatus(statusEl, "err", "请先填写并保存 Notion Token");
    return;
  }
  hideStatus(statusEl);
  try {
    const dbs = await listAuthorizedDatabases(state.notionToken);
    state.databases = mergeDatabases(state.databases, dbs);
    if (!state.databases.some((d) => d.id === state.activeDbId)) {
      state.activeDbId = state.databases[0]?.id || "";
    }
    await chrome.storage.local.set({
      notionToken: state.notionToken,
      databases: state.databases,
      activeDbId: state.activeDbId,
    });
    renderSettingsPanel();
    renderClipPanel();
    if (dbs.length === 0) {
      showStatus(statusEl, "err", "Token 有效，但暂未检测到已授权的数据库，请先在 Notion 数据库右上角「••• → Connections」添加你的集成。");
    } else {
      showStatus(statusEl, "ok", `已自动拉取 ${state.databases.length} 个数据库`);
    }
  } catch (err) {
    showStatus(statusEl, "err", `拉取失败：${escapeHtml(err.message)}`);
  }
}

async function handleSave() {
  const db = getActiveDb();
  if (!db || !state.notionToken || els.saveBtn.disabled) return;
  hideStatus(els.statusMsg);
  els.saveBtn.disabled = true;
  els.saveBtn.textContent = "保存中...";

  try {
    const fieldValues = collectFieldValues();
    const created = await createNotionPage({
      token: state.notionToken,
      dbId: db.id,
      schemaProps: db.properties || [],
      fieldValues,
      highlightText: state.captureMode === "highlight" ? els.highlightInput.value : "",
      pageUrl: state.tabUrl,
      noteText: els.noteInput.value,
      articleParagraphs: state.captureMode === "article" ? state.articleParagraphs : [],
      description: state.description,
    });
    const url = created.url || "";
    const linkHtml = url ? `<a href="${escapeHtml(url)}" target="_blank">在 Notion 中打开 ↗</a>` : "";
    showStatus(els.statusMsg, "ok", `已保存到「${escapeHtml(db.title)}」${linkHtml}`);
    els.noteInput.value = "";
  } catch (err) {
    showStatus(els.statusMsg, "err", `保存失败：${escapeHtml(err.message)}`);
  } finally {
    els.saveBtn.disabled = false;
    els.saveBtn.innerHTML = '保存到 Notion <span class="kbd">⌘↵</span>';
  }
}

// Event bindings
els.tabClip.addEventListener("click", () => switchTab("clip"));
els.tabSettings.addEventListener("click", () => switchTab("settings"));
els.goSettingsBtn.addEventListener("click", () => switchTab("settings"));

els.dbPickerBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const willOpen = els.dbMenu.classList.contains("hidden");
  closeAllMenus(els.dbMenu);
  if (willOpen) els.dbMenu.classList.remove("hidden");
  else els.dbMenu.classList.add("hidden");
});

for (const btn of els.modeBtns) {
  btn.addEventListener("click", () => setCaptureMode(btn.dataset.mode));
}

els.toggleTokenBtn.addEventListener("click", () => {
  const isPwd = els.tokenInput.type === "password";
  els.tokenInput.type = isPwd ? "text" : "password";
  els.toggleTokenBtn.textContent = isPwd ? "隐藏" : "显示";
});

els.saveTokenBtn.addEventListener("click", async () => {
  const token = els.tokenInput.value.trim();
  if (!token) {
    showStatus(els.settingsStatus, "err", "请输入 Notion Internal Token");
    return;
  }
  state.notionToken = token;
  els.saveTokenBtn.disabled = true;
  els.saveTokenBtn.textContent = "拉取中...";
  await refreshAuthorizedDatabases(els.settingsStatus);
  els.saveTokenBtn.disabled = false;
  els.saveTokenBtn.textContent = "保存并自动拉取全部数据库";
});

els.highlightInput.addEventListener("input", () => {
  if (state.captureMode === "highlight") {
    syncTitleForMode("highlight");
  }
});

els.clearHighlightBtn.addEventListener("click", () => {
  els.highlightInput.value = "";
  setCaptureMode("page");
});

els.refreshSchemaBtn.addEventListener("click", () => refreshAuthorizedDatabases(els.statusMsg));
els.syncDbsBtn.addEventListener("click", () => refreshAuthorizedDatabases(els.settingsStatus));

els.saveDefaultsBtn.addEventListener("click", async () => {
  const db = getActiveDb();
  if (!db) return;
  const current = collectFieldValues();
  const defaults = {};
  for (const prop of db.properties || []) {
    if (["select", "status", "multi_select", "checkbox"].includes(prop.type)) {
      defaults[prop.name] = current[prop.name];
    }
  }
  db.defaults = defaults;
  await chrome.storage.local.set({ databases: state.databases });
  showStatus(els.statusMsg, "ok", `已保存「${escapeHtml(db.title)}」的默认选项`);
});

els.saveBtn.addEventListener("click", handleSave);

document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !els.panelClip.classList.contains("hidden")) {
    e.preventDefault();
    handleSave();
  }
});

els.addDbBtn.addEventListener("click", async () => {
  const rawDb = els.newDbInput.value.trim();
  if (!state.notionToken) {
    showStatus(els.settingsStatus, "err", "请先填写并保存 Notion Token");
    return;
  }
  if (!rawDb) {
    showStatus(els.settingsStatus, "err", "请输入 Notion 数据库链接或 ID");
    return;
  }

  hideStatus(els.settingsStatus);
  els.addDbBtn.disabled = true;
  try {
    const schema = await fetchDatabaseSchema(state.notionToken, rawDb);
    const existing = state.databases.find((d) => d.id === schema.id);
    if (existing) {
      schema.defaults = existing.defaults || {};
      state.databases = state.databases.map((d) => (d.id === schema.id ? schema : d));
    } else {
      state.databases.push(schema);
    }
    state.activeDbId = schema.id;
    await chrome.storage.local.set({ databases: state.databases, activeDbId: state.activeDbId });
    els.newDbInput.value = "";
    renderSettingsPanel();
    renderClipPanel();
    showStatus(els.settingsStatus, "ok", `已添加「${escapeHtml(schema.title)}」`);
  } catch (err) {
    showStatus(els.settingsStatus, "err", `读取失败：${escapeHtml(err.message)}`);
  } finally {
    els.addDbBtn.disabled = false;
  }
});

(async function init() {
  applyI18n();
  const store = await chrome.storage.local.get(["notionToken", "databases", "activeDbId"]);
  state.notionToken = store.notionToken || "";
  state.databases = store.databases || [];
  state.activeDbId = store.activeDbId || state.databases[0]?.id || "";
  await getCurrentTabInfo();
  renderSettingsPanel();
  renderClipPanel();
  if (!state.notionToken || state.databases.length === 0) {
    switchTab("settings");
  }
})();
