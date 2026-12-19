// =========================================================================
// MOTOR DE TIERRAMINOKI WIKI
// Lee automáticamente menu.json y los archivos Markdown de la carpeta docs/
// =========================================================================

let SITE_CONFIG = {
  serverName: "TierraMinoki",
  subtitle: "100% Gratis · Cross-Play",
  serverIp: "TierraMinoki.rialonz.com",
  bedrockPort: "25582",
  discordInvite: ""
};

let NAV_TREE = [];
const PAGES = {};
const flatPages = [];
const pageCache = {};
const openGroups = new Set();

// Referencias del DOM
const sidebarNav = document.getElementById("sidebarNav");
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const breadcrumbEl = document.getElementById("breadcrumb");
const pageEmojiEl = document.getElementById("pageEmoji");
const pageTitleEl = document.getElementById("pageTitle");
const pageLeadEl = document.getElementById("pageLead");
const pageBodyEl = document.getElementById("pageBody");
const pageFooterEl = document.getElementById("pageFooter");
const toastEl = document.getElementById("toast");

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2300);
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg || `Copiado: ${text}`);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast(successMsg || `Copiado: ${text}`);
    return true;
  }
}

// Genera el bloque interactivo de conexión cuando escribes {{CONNECT_CARDS}} en un .md
function renderConnectCards() {
  return `
<div class="connect-grid">
  <div class="connect-card">
    <span class="connect-badge java">☕ Minecraft Java (PC)</span>
    <div class="connect-field">
      <span class="connect-value">${SITE_CONFIG.serverIp}</span>
      <button class="mini-copy-btn" data-copy="${SITE_CONFIG.serverIp}">Copiar</button>
    </div>
    <div class="connect-hint">No necesitas escribir puerto. Solo pega la dirección y entra directo.</div>
  </div>

  <div class="connect-card">
    <span class="connect-badge bedrock">📱 Bedrock / iPhone / Android / PC</span>
    <div class="connect-field">
      <span class="connect-value">${SITE_CONFIG.serverIp}</span>
      <button class="mini-copy-btn" data-copy="${SITE_CONFIG.serverIp}">Copiar IP</button>
    </div>
    <div class="connect-field">
      <span class="connect-value">Puerto: ${SITE_CONFIG.bedrockPort}</span>
      <button class="mini-copy-btn" data-copy="${SITE_CONFIG.bedrockPort}">Copiar puerto</button>
    </div>
    <div class="connect-hint">Borra el puerto <code>19132</code> por defecto y pon <code>${SITE_CONFIG.bedrockPort}</code>.</div>
  </div>
</div>`;
}

// Convierte bloques especiales dentro de Markdown (callouts :::info y tarjetas :::cards)
function preprocessMarkdown(md) {
  let text = md.replace(/\r\n/g, "\n");

  // Reemplazar variables globales
  text = text
    .replaceAll("{{IP}}", SITE_CONFIG.serverIp)
    .replaceAll("{{PORT}}", SITE_CONFIG.bedrockPort)
    .replaceAll("{{SERVER_NAME}}", SITE_CONFIG.serverName)
    .replaceAll("{{CONNECT_CARDS}}", renderConnectCards());

  // Bloques de aviso: :::info / :::success / :::warn / :::danger
  const calloutIcons = { info: "💡", success: "✅", warn: "⚠️", danger: "🔒" };
  text = text.replace(/^:::(info|success|warn|danger)(?: ([^\n]+))?\n([\s\S]*?)^:::\s*$/gm, (_, type, customIcon, content) => {
    const icon = (customIcon || calloutIcons[type] || "ℹ️").trim();
    const innerHtml = parseMarkdownRaw(content.trim());
    return `\n<div class="callout ${type}"><span class="callout-icon">${icon}</span><div class="callout-content">${innerHtml}</div></div>\n`;
  });

  // Bloques de tarjetas estilo GitBook:
  // :::cards
  // 😊 | Título | Descripción corta | #id-pagina
  // :::
  text = text.replace(/^:::cards\n([\s\S]*?)^:::\s*$/gm, (_, block) => {
    const rows = block.trim().split("\n").filter(Boolean);
    const cardsHtml = rows.map(line => {
      const parts = line.split("|").map(s => s.trim());
      const emoji = parts[0] || "📄";
      const title = parts[1] || "Ver sección";
      const desc = parts[2] || "";
      const href = parts[3] || "#bienvenida";
      return `
  <a class="link-card" href="${href}">
    <span class="link-card-left">
      <span class="link-card-icon">${emoji}</span>
      <span>
        <span class="link-card-title">${title}</span>
        ${desc ? `<span class="link-card-desc">${desc}</span>` : ""}
      </span>
    </span>
    <svg class="link-card-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
  </a>`;
    }).join("");
    return `\n<div class="link-card-list">${cardsHtml}\n</div>\n`;
  });

  return text;
}

function parseMarkdownRaw(md) {
  if (window.marked && typeof window.marked.parse === "function") {
    return window.marked.parse(md, { gfm: true, breaks: false });
  }
  // Respaldo simple en caso de que el CDN no cargue
  return md
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\x60([^\x60]+)\x60/g, "<code>$1</code>")
    .replace(/\n\n+/g, "</p><p>");
}

function registerNavNodes(nodes, parentSection) {
  nodes.forEach(node => {
    const section = parentSection || node.label;
    PAGES[node.id] = {
      id: node.id,
      section,
      emoji: node.emoji || "📄",
      title: node.title || node.label,
      lead: node.lead || "",
      file: node.file,
      keywords: node.keywords || ""
    };
    flatPages.push(node.id);
    if (node.defaultOpen) openGroups.add(node.id);
    if (Array.isArray(node.children) && node.children.length > 0) {
      registerNavNodes(node.children, node.label);
    }
  });
}

function getCurrentPageId() {
  const hash = window.location.hash.replace(/^#/, "").trim();
  if (PAGES[hash]) return hash;
  return flatPages[0] || "bienvenida";
}

function ensureParentOpen(pageId) {
  NAV_TREE.forEach(group => {
    if (group.id === pageId && group.children) openGroups.add(group.id);
    if (group.children && group.children.some(c => c.id === pageId)) openGroups.add(group.id);
  });
}

function renderSidebar(activeId) {
  const chevronSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;

  sidebarNav.innerHTML = NAV_TREE.map(group => {
    const hasChildren = Array.isArray(group.children) && group.children.length > 0;
    const isOpen = openGroups.has(group.id);
    const isActive = group.id === activeId;

    return `
      <div class="nav-group ${isOpen ? "open" : ""}" data-group="${group.id}">
        <div class="nav-item-row ${isActive ? "active" : ""}">
          <button class="nav-link" data-page="${group.id}">
            <span class="nav-emoji">${group.emoji || "📄"}</span>
            <span class="nav-label">${group.label}</span>
          </button>
          ${hasChildren ? `<button class="nav-chevron-btn" data-toggle="${group.id}" aria-label="Desplegar ${group.label}">${chevronSvg}</button>` : ""}
        </div>
        ${hasChildren ? `
          <div class="nav-children">
            ${group.children.map(child => `
              <div class="nav-item-row ${child.id === activeId ? "active" : ""}">
                <button class="nav-link" data-page="${child.id}">
                  <span class="nav-emoji">${child.emoji || "📄"}</span>
                  <span class="nav-label">${child.label}</span>
                </button>
              </div>
            `).join("")}
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}

async function loadMarkdownFile(filePath) {
  if (pageCache[filePath]) return pageCache[filePath];
  const res = await fetch(filePath, { cache: "no-cache" });
  if (!res.ok) throw new Error(`No se encontró ${filePath}`);
  const text = await res.text();
  pageCache[filePath] = text;
  return text;
}

async function renderPage(pageId) {
  const page = PAGES[pageId] || PAGES[flatPages[0]];
  if (!page) return;

  ensureParentOpen(page.id);
  renderSidebar(page.id);

  document.title = `${page.title} — ${SITE_CONFIG.serverName}`;
  breadcrumbEl.textContent = page.section;
  pageEmojiEl.textContent = page.emoji;
  pageTitleEl.textContent = page.title;
  pageLeadEl.textContent = page.lead;
  pageLeadEl.style.display = page.lead ? "block" : "none";
  pageBodyEl.innerHTML = `<div class="loading-state">Cargando contenido...</div>`;

  try {
    const rawMd = await loadMarkdownFile(page.file);
    const processed = preprocessMarkdown(rawMd);
    pageBodyEl.innerHTML = parseMarkdownRaw(processed);

    // Envolver tablas automáticamente para que se vean bien en celular
    pageBodyEl.querySelectorAll("table").forEach(table => {
      if (!table.parentElement.classList.contains("table-wrap")) {
        const wrapper = document.createElement("div");
        wrapper.className = "table-wrap";
        table.parentNode.insertBefore(wrapper, table);
        wrapper.appendChild(table);
      }
    });
  } catch (err) {
    pageBodyEl.innerHTML = `
      <div class="callout danger">
        <span class="callout-icon">⚠️</span>
        <div class="callout-content">
          <p><strong>No se pudo cargar <code>${page.file}</code>.</strong></p>
          <p>Si abriste <code>index.html</code> directo desde tu PC (<code>file://</code>), el navegador bloquea archivos externos por seguridad. Súbelo a GitHub Pages o ábrelo con un servidor local y funcionará normal.</p>
        </div>
      </div>
    `;
  }

  // Paginación Anterior / Siguiente
  const idx = flatPages.indexOf(page.id);
  const prevId = idx > 0 ? flatPages[idx - 1] : null;
  const nextId = idx < flatPages.length - 1 ? flatPages[idx + 1] : null;

  let footerHtml = "";
  if (prevId && PAGES[prevId]) {
    footerHtml += `
      <a class="pager-card prev" href="#${prevId}">
        <span class="pager-dir">← Anterior</span>
        <span class="pager-title">${PAGES[prevId].emoji} ${PAGES[prevId].title}</span>
      </a>
    `;
  }
  if (nextId && PAGES[nextId]) {
    footerHtml += `
      <a class="pager-card next" href="#${nextId}">
        <span class="pager-dir">Siguiente →</span>
        <span class="pager-title">${PAGES[nextId].emoji} ${PAGES[nextId].title}</span>
      </a>
    `;
  }
  pageFooterEl.innerHTML = footerHtml;

  // Botones de copiar IP / puerto dentro del contenido
  pageBodyEl.querySelectorAll("[data-copy]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const val = btn.getAttribute("data-copy");
      await copyText(val, `Copiado: ${val}`);
      const prevLabel = btn.textContent;
      btn.textContent = "¡Copiado!";
      btn.classList.add("copied");
      setTimeout(() => {
        btn.textContent = prevLabel;
        btn.classList.remove("copied");
      }, 1500);
    });
  });

  window.scrollTo({ top: 0, behavior: "instant" });
  closeMobileMenu();
}

// Eventos del menú lateral
sidebarNav.addEventListener("click", (e) => {
  const toggleBtn = e.target.closest("[data-toggle]");
  if (toggleBtn) {
    const gid = toggleBtn.getAttribute("data-toggle");
    if (openGroups.has(gid)) openGroups.delete(gid);
    else openGroups.add(gid);
    renderSidebar(getCurrentPageId());
    return;
  }

  const pageBtn = e.target.closest("[data-page]");
  if (pageBtn) {
    const pid = pageBtn.getAttribute("data-page");
    window.location.hash = pid;
  }
});

// Copiar link de la sección actual
document.getElementById("copyPageBtn").addEventListener("click", async () => {
  await copyText(window.location.href, "Enlace de esta sección copiado");
  const label = document.getElementById("copyPageLabel");
  label.textContent = "¡Copiado!";
  setTimeout(() => { label.textContent = "Copiar link"; }, 1600);
});

// Menú móvil
function openMobileMenu() {
  sidebar.classList.add("open");
  sidebarOverlay.classList.add("visible");
}
function closeMobileMenu() {
  sidebar.classList.remove("open");
  sidebarOverlay.classList.remove("visible");
}
document.getElementById("mobileMenuBtn").addEventListener("click", openMobileMenu);
sidebarOverlay.addEventListener("click", closeMobileMenu);

// Buscador rápido (Ctrl + K)
const searchModal = document.getElementById("searchModal");
const searchInput = document.getElementById("searchInput");
const searchResults = document.getElementById("searchResults");

function openSearch() {
  searchModal.classList.add("open");
  searchInput.value = "";
  renderSearchResults("");
  setTimeout(() => searchInput.focus(), 20);
}
function closeSearch() {
  searchModal.classList.remove("open");
}

function renderSearchResults(query) {
  const q = query.trim().toLowerCase();
  const matches = flatPages
    .map(id => PAGES[id])
    .filter(p => {
      if (!q) return true;
      const cachedBody = pageCache[p.file] || "";
      const haystack = `${p.title} ${p.lead} ${p.section} ${p.keywords} ${cachedBody}`.toLowerCase();
      return haystack.includes(q);
    });

  if (matches.length === 0) {
    searchResults.innerHTML = `<div class="search-empty">No se encontraron secciones para "${query}".</div>`;
    return;
  }

  searchResults.innerHTML = matches.map(p => `
    <button class="search-result-item" data-search-page="${p.id}">
      <span style="font-size:1.15rem">${p.emoji}</span>
      <span>
        <strong style="display:block;font-size:0.92rem;color:#fff">${p.title}</strong>
        <span style="display:block;font-size:0.78rem;color:#8b92a1">${p.section}</span>
      </span>
    </button>
  `).join("");
}

document.getElementById("openSearchBtn").addEventListener("click", openSearch);
document.getElementById("mobileSearchBtn").addEventListener("click", openSearch);
searchModal.addEventListener("click", (e) => {
  if (e.target === searchModal) closeSearch();
  const item = e.target.closest("[data-search-page]");
  if (item) {
    window.location.hash = item.getAttribute("data-search-page");
    closeSearch();
  }
});
searchInput.addEventListener("input", () => renderSearchResults(searchInput.value));

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (searchModal.classList.contains("open")) closeSearch();
    else openSearch();
  } else if (e.key === "Escape" && searchModal.classList.contains("open")) {
    closeSearch();
  }
});

// Estado del servidor en vivo (API gratuita de mcsrvstat.us)
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const statusPlayers = document.getElementById("statusPlayers");

document.getElementById("serverStatusPill").addEventListener("click", () => {
  copyText(SITE_CONFIG.serverIp, `IP copiada: ${SITE_CONFIG.serverIp}`);
});

async function fetchServerStatus() {
  try {
    const res = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(SITE_CONFIG.serverIp)}`);
    if (!res.ok) throw new Error("HTTP error");
    const data = await res.json();
    if (data && data.online) {
      const online = data.players?.online ?? 0;
      const max = data.players?.max ?? 100;
      statusDot.className = "status-dot online";
      statusText.textContent = "Servidor en línea";
      statusPlayers.textContent = `${online}/${max}`;
    } else {
      statusDot.className = "status-dot offline";
      statusText.textContent = "Fuera de línea";
      statusPlayers.textContent = "0";
    }
  } catch {
    statusDot.className = "status-dot";
    statusText.textContent = SITE_CONFIG.serverIp;
    statusPlayers.textContent = "IP";
  }
}

// Arranque principal: carga menu.json y dibuja la wiki
async function initApp() {
  try {
    const res = await fetch("menu.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("No se pudo leer menu.json");
    const data = await res.json();

    if (data.config) SITE_CONFIG = { ...SITE_CONFIG, ...data.config };
    NAV_TREE = data.nav || [];
    registerNavNodes(NAV_TREE, null);

    // Aplicar marca y Discord desde menu.json
    document.getElementById("sidebarBrandName").textContent = SITE_CONFIG.serverName;
    document.getElementById("mobileBrandName").textContent = SITE_CONFIG.serverName;
    document.getElementById("sidebarBrandSub").textContent = SITE_CONFIG.subtitle;

    const discordBtn = document.getElementById("discordLinkBtn");
    if (SITE_CONFIG.discordInvite && !SITE_CONFIG.discordInvite.includes("TU-INVITACION")) {
      discordBtn.href = SITE_CONFIG.discordInvite;
    } else {
      discordBtn.href = "#staff";
      discordBtn.removeAttribute("target");
      discordBtn.addEventListener("click", () => {
        showToast("Cambia discordInvite dentro de menu.json por tu link real");
      });
    }

    window.addEventListener("hashchange", () => renderPage(getCurrentPageId()));
    await renderPage(getCurrentPageId());
    fetchServerStatus();
    setInterval(fetchServerStatus, 60000);
  } catch (err) {
    pageTitleEl.textContent = "Error al cargar la guía";
    pageBodyEl.innerHTML = `
      <div class="callout danger">
        <span class="callout-icon">⚠️</span>
        <div class="callout-content">
          <p><strong>No se pudo leer <code>menu.json</code>.</strong></p>
          <p>Verifica que <code>menu.json</code> esté en la raíz de tu repositorio y que no tenga una coma de más. Recuerda que esta versión modular funciona en GitHub Pages o un servidor local (no con doble clic directo en <code>file://</code>).</p>
        </div>
      </div>
    `;
  }
}

initApp();
