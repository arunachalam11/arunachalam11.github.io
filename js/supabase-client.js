(function () {
  const URL_KEY = 'neetpg_admin_supabase_url';
  const ANON_KEY = 'neetpg_admin_supabase_key';
  const THEME_KEY = 'neetpg_admin_theme';

  const App = (window.AdminApp = {
    client: null,
    user: null,
    profile: null,
    taxonomy: { subjects: [], chapters: [], lessons: [] },
    sections: {},
  });

  App.getSavedConfig = function () {
    return {
      url: (localStorage.getItem(URL_KEY) || '').trim(),
      key: (localStorage.getItem(ANON_KEY) || '').trim(),
    };
  };

  App.saveConfig = function (url, key) {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanKey = key.trim();
    localStorage.setItem(URL_KEY, cleanUrl);
    localStorage.setItem(ANON_KEY, cleanKey);
    App.client = window.supabase.createClient(cleanUrl, cleanKey);
    return App.client;
  };

  App.ensureClient = function () {
    if (App.client) return App.client;
    const { url, key } = App.getSavedConfig();
    if (!url || !key) return null;
    App.client = window.supabase.createClient(url, key);
    return App.client;
  };

  App.verifyAdminProfile = async function (user) {
    const sb = App.ensureClient();
    if (!sb || !user) return null;
    const { data, error } = await sb
      .from('profiles')
      .select('id, username, display_name, role')
      .eq('id', user.id)
      .single();
    if (error) throw new Error(error.message || 'Could not load admin profile.');
    if (!data || String(data.role || '').toLowerCase() !== 'admin') {
      await sb.auth.signOut();
      throw new Error('Access denied: your account does not have the admin role.');
    }
    App.user = user;
    App.profile = data;
    return data;
  };

  App.loadTaxonomy = async function (force = false) {
    if (!force && App.taxonomy.subjects.length > 0) return App.taxonomy;
    const sb = App.ensureClient();
    const [subjRes, chapRes, lesRes] = await Promise.all([
      sb.from('subjects').select('*').order('position', { ascending: true }),
      sb.from('chapters').select('*').order('position', { ascending: true }),
      sb.from('lessons').select('*').order('position', { ascending: true }),
    ]);
    if (subjRes.error) throw subjRes.error;
    if (chapRes.error) throw chapRes.error;
    if (lesRes.error) throw lesRes.error;
    App.taxonomy = {
      subjects: subjRes.data || [],
      chapters: chapRes.data || [],
      lessons: lesRes.data || [],
    };
    return App.taxonomy;
  };

  App.uploadToBucket = async function (bucket, folder, file) {
    const sb = App.ensureClient();
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const rand = Math.random().toString(36).slice(2, 10);
    const path = `${folder}/${Date.now()}_${rand}.${ext}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, {
      upsert: true,
      contentType: file.type || 'image/png',
    });
    if (error) throw error;
    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  };

  // Safe DOM builder — always uses textContent for strings to avoid XSS
  App.el = function (tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'value') node.value = v;
      else if (k === 'checked') node.checked = Boolean(v);
      else if (k === 'disabled') node.disabled = Boolean(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, String(v));
    });
    const list = Array.isArray(children) ? children : [children];
    list.forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    });
    return node;
  };

  App.clear = function (node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  };

  App.toast = function (message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const item = App.el('div', {
      class: `toast ${type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : ''}`,
      text: message,
    });
    container.appendChild(item);
    setTimeout(() => item.remove(), 4200);
  };

  App.openModal = function (title, bodyNode, footerButtons = []) {
    const overlay = document.getElementById('modal-overlay');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    const footerEl = document.getElementById('modal-footer');
    titleEl.textContent = title;
    App.clear(bodyEl);
    if (bodyNode) bodyEl.appendChild(bodyNode);
    App.clear(footerEl);
    footerButtons.forEach((btn) => footerEl.appendChild(btn));
    overlay.classList.remove('hidden');
  };

  App.closeModal = function () {
    document.getElementById('modal-overlay').classList.add('hidden');
  };

  App.isSafeHttpUrl = function (url) {
    const clean = String(url || '').trim().toLowerCase();
    return clean.startsWith('https://') || clean.startsWith('http://');
  };

  App.slugify = function (text) {
    return String(text || '')
      .trim()
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now() % 100000}`;
  };

  App.downloadText = function (filename, content, mime = 'text/csv;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // RFC 4180 CSV parser (matches AdminQuestionCsv.kt)
  App.parseCsvMatrix = function (input) {
    const cleaned = String(input || '').replace(/^\uFEFF/, '');
    const rows = [];
    let currentRow = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inQuotes) {
        if (ch === '"') {
          if (cleaned[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (cleaned[i + 1] === '\n') i++;
        currentRow.push(cell);
        cell = '';
        rows.push(currentRow);
        currentRow = [];
      } else if (ch === '\n') {
        currentRow.push(cell);
        cell = '';
        rows.push(currentRow);
        currentRow = [];
      } else {
        cell += ch;
      }
    }
    if (cell.length > 0 || currentRow.length > 0) {
      currentRow.push(cell);
      rows.push(currentRow);
    }
    return rows;
  };

  App.escapeCsvCell = function (val) {
    const s = String(val ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  // Safe Markdown renderer using DOM nodes only (no raw innerHTML)
  App.renderSafeMarkdown = function (container, markdown) {
    App.clear(container);
    const lines = String(markdown || '').split(/\r?\n/);
    let ul = null;
    const flushList = () => {
      if (ul) {
        container.appendChild(ul);
        ul = null;
      }
    };
    const appendInline = (parent, text) => {
      const tokenRe = /(!\[([^\]]*)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`)/g;
      let last = 0;
      let match;
      while ((match = tokenRe.exec(text)) !== null) {
        if (match.index > last) {
          parent.appendChild(document.createTextNode(text.slice(last, match.index)));
        }
        if (match[2] !== undefined && match[3] !== undefined) {
          if (App.isSafeHttpUrl(match[3])) {
            parent.appendChild(App.el('img', { src: match[3].trim(), alt: match[2] || 'Image' }));
          } else {
            parent.appendChild(document.createTextNode(match[0]));
          }
        } else if (match[4] !== undefined) {
          parent.appendChild(App.el('strong', { text: match[4] }));
        } else if (match[5] !== undefined) {
          parent.appendChild(App.el('code', { class: 'mono', text: match[5] }));
        }
        last = tokenRe.lastIndex;
      }
      if (last < text.length) {
        parent.appendChild(document.createTextNode(text.slice(last)));
      }
    };

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        return;
      }
      if (/^#{1,3}\s+/.test(trimmed)) {
        flushList();
        const level = trimmed.match(/^(#{1,3})/)[1].length;
        const h = App.el(`h${level}`);
        appendInline(h, trimmed.replace(/^#{1,3}\s+/, ''));
        container.appendChild(h);
      } else if (/^[-*]\s+/.test(trimmed)) {
        if (!ul) ul = App.el('ul');
        const li = App.el('li');
        appendInline(li, trimmed.replace(/^[-*]\s+/, ''));
        ul.appendChild(li);
      } else {
        flushList();
        const p = App.el('p');
        appendInline(p, trimmed);
        container.appendChild(p);
      }
    });
    flushList();
    if (!container.firstChild) {
      container.appendChild(App.el('p', { class: 'muted', text: 'Markdown preview will appear here...' }));
    }
  };

  App.applySavedTheme = function () {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) btn.textContent = saved === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
  };

  App.toggleTheme = function () {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    App.applySavedTheme();
  };
})();
