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

  App.CANONICAL_SUBJECTS = [
    { slug: 'anatomy', name: 'Anatomy', icon: '🦴', position: 1, aliases: ['anat'] },
    { slug: 'physiology', name: 'Physiology', icon: '🫀', position: 2, aliases: ['physio'] },
    { slug: 'biochemistry', name: 'Biochemistry', icon: '🧬', position: 3, aliases: ['biochem'] },
    { slug: 'pathology', name: 'Pathology', icon: '🔬', position: 4, aliases: ['patho'] },
    { slug: 'pharmacology', name: 'Pharmacology', icon: '💊', position: 5, aliases: ['pharma'] },
    { slug: 'microbiology', name: 'Microbiology', icon: '🦠', position: 6, aliases: ['micro'] },
    { slug: 'forensic-medicine', name: 'Forensic Medicine', icon: '⚖️', position: 7, aliases: ['fmt', 'forensic', 'forensic_medicine', 'forensic-medicine-and-toxicology'] },
    { slug: 'community-medicine', name: 'Community Medicine', icon: '🏥', position: 8, aliases: ['psm', 'community_medicine', 'preventive-and-social-medicine', 'preventive_and_social_medicine', 'social-and-preventive-medicine', 'spm'] },
    { slug: 'medicine', name: 'General Medicine', icon: '🩺', position: 9, aliases: ['general-medicine', 'general_medicine', 'internal-medicine', 'internal_medicine', 'gen-med'] },
    { slug: 'surgery', name: 'General Surgery', icon: '🔪', position: 10, aliases: ['general-surgery', 'general_surgery', 'gen-surg'] },
    { slug: 'obgyn', name: 'Obstetrics & Gynaecology', icon: '🤰', position: 11, aliases: ['obg', 'ob-gyn', 'ob_gyn', 'obs-gyne', 'obs_gyne', 'obs-gyn', 'obs-and-gyne', 'obg-gynae', 'obstetrics-and-gynaecology', 'obstetrics-gynaecology', 'obstetrics-and-gynecology', 'obstetrics-gynecology', 'obstetrics_and_gynaecology', 'obstetrics', 'gynaecology', 'gynecology'] },
    { slug: 'pediatrics', name: 'Pediatrics', icon: '👶', position: 12, aliases: ['paediatrics', 'peds', 'paeds', 'pediatric', 'paediatric'] },
    { slug: 'ophthalmology', name: 'Ophthalmology', icon: '👁️', position: 13, aliases: ['ophtha', 'ophthal'] },
    { slug: 'ent', name: 'ENT', icon: '👂', position: 14, aliases: ['otorhinolaryngology', 'otolaryngology', 'ear-nose-throat', 'e-n-t'] },
    { slug: 'orthopedics', name: 'Orthopedics', icon: '🦿', position: 15, aliases: ['orthopaedics', 'ortho', 'orthopedic', 'orthopaedic'] },
    { slug: 'dermatology', name: 'Dermatology', icon: '🩹', position: 16, aliases: ['derm', 'derma', 'dermatology-and-venereology', 'skin', 'skin-and-vd'] },
    { slug: 'psychiatry', name: 'Psychiatry', icon: '🧠', position: 17, aliases: ['psych'] },
    { slug: 'anesthesia', name: 'Anesthesia', icon: '💉', position: 18, aliases: ['anaesthesia', 'anesthesiology', 'anaesthesiology', 'anesth', 'anaesth'] },
    { slug: 'radiology', name: 'Radiology', icon: '🩻', position: 19, aliases: ['radiodiagnosis', 'radio', 'radio-diagnosis', 'radiodiagnosis-and-imaging'] },
  ];

  function normalizeSubjKey(val) {
    return String(val || '')
      .trim()
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[_\s/]+/g, '-')
      .replace(/[^a-z0-9-]+/g, '')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function findCanonicalSubject(rawValue) {
    const raw = String(rawValue || '').trim().toLowerCase();
    const norm = normalizeSubjKey(raw);
    if (!raw && !norm) return null;
    return App.CANONICAL_SUBJECTS.find((c) => {
      if (c.slug === raw || c.slug === norm || c.name.toLowerCase() === raw || normalizeSubjKey(c.name) === norm) {
        return true;
      }
      return (c.aliases || []).some((a) => a === raw || normalizeSubjKey(a) === norm);
    }) || null;
  }

  App.resolveSubjectForImport = function (rawValue) {
    const raw = String(rawValue || '').trim().toLowerCase();
    const norm = normalizeSubjKey(raw);
    if (!raw && !norm) return { subject: null, needsCreate: false, canonical: null };

    const subjects = App.taxonomy.subjects || [];
    const direct = subjects.find((s) => {
      const sSlug = String(s.slug || '').trim().toLowerCase();
      const sName = String(s.name || '').trim().toLowerCase();
      return sSlug === raw || normalizeSubjKey(sSlug) === norm || sName === raw || normalizeSubjKey(sName) === norm;
    });
    if (direct) return { subject: direct, needsCreate: false, canonical: findCanonicalSubject(raw) };

    const canonical = findCanonicalSubject(raw);
    if (!canonical) return { subject: null, needsCreate: false, canonical: null };

    const keySet = new Set([
      canonical.slug,
      normalizeSubjKey(canonical.name),
      ...(canonical.aliases || []).map(normalizeSubjKey),
    ]);
    const viaAlias = subjects.find((s) => (
      keySet.has(normalizeSubjKey(s.slug)) || keySet.has(normalizeSubjKey(s.name))
    ));
    if (viaAlias) return { subject: viaAlias, needsCreate: false, canonical };

    return { subject: null, needsCreate: true, canonical };
  };

  App.ensureCanonicalSubjectInDb = async function (canonical) {
    const existing = App.resolveSubjectForImport(canonical.slug);
    if (existing.subject) return existing.subject;

    const sb = App.ensureClient();
    const row = {
      name: canonical.name,
      slug: canonical.slug,
      icon: canonical.icon || '📘',
      position: canonical.position || (App.taxonomy.subjects.length + 1),
      is_published: true,
    };
    let res = await sb.from('subjects').insert([row]).select();
    if (res.error && /is_published/i.test(res.error.message || '')) {
      const { is_published, ...fallbackRow } = row;
      res = await sb.from('subjects').insert([fallbackRow]).select();
    }
    if (!res.error && res.data && res.data[0]) {
      App.taxonomy.subjects.push(res.data[0]);
      return res.data[0];
    }
    // On conflict (already created concurrently or by alias), re-fetch taxonomy and resolve
    await App.loadTaxonomy(true);
    const refreshed = App.resolveSubjectForImport(canonical.slug);
    if (refreshed.subject) return refreshed.subject;
    throw (res.error || new Error(`Failed to create subject '${canonical.name}'`));
  };

  App.uploadToBucket = async function (bucket, folder, file, contentTypeOverride) {
    const sb = App.ensureClient();
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const rand = Math.random().toString(36).slice(2, 10);
    const path = `${folder}/${Date.now()}_${rand}.${ext}`;
    const inferredType = ext === 'pdf' ? 'application/pdf' : 'image/png';
    const { error } = await sb.storage.from(bucket).upload(path, file, {
      upsert: true,
      contentType: contentTypeOverride || file.type || inferredType,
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

  const preloadedImageUrls = new Set();
  const inFlightImagePreloads = new Map();

  // Background single-image preloader with in-flight and completed URL deduplication
  App.preloadImage = function (rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!App.isSafeHttpUrl(url)) return false;
    if (preloadedImageUrls.has(url) || inFlightImagePreloads.has(url)) return false;
    const img = new Image();
    img.decoding = 'async';
    inFlightImagePreloads.set(url, img);
    img.onload = () => {
      inFlightImagePreloads.delete(url);
      preloadedImageUrls.add(url);
    };
    img.onerror = () => {
      inFlightImagePreloads.delete(url);
    };
    img.src = url;
    return true;
  };

  // Graceful image error + retry handler without altering existing layout design
  App.attachImageErrorFallback = function (img, options = {}) {
    if (!img) return img;
    const errorMessage = options.message || 'Unable to load image';
    let fallbackEl = null;

    img.addEventListener('load', () => {
      if (fallbackEl && fallbackEl.parentNode) {
        fallbackEl.parentNode.removeChild(fallbackEl);
      }
      img.style.display = '';
      if (options.clearMinHeightOnLoad) {
        img.style.minHeight = '';
      }
    });

    img.addEventListener('error', () => {
      if (!img.parentNode) return;
      img.style.display = 'none';
      if (!fallbackEl) {
        const retryBtn = App.el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          text: 'Retry',
          onclick: (e) => {
            e.stopPropagation();
            if (fallbackEl && fallbackEl.parentNode) {
              fallbackEl.parentNode.removeChild(fallbackEl);
            }
            img.style.display = '';
            if (typeof options.onRetry === 'function') {
              options.onRetry();
            } else {
              const currentSrc = img.getAttribute('src') || '';
              img.removeAttribute('src');
              img.setAttribute('src', currentSrc);
            }
          },
        });
        fallbackEl = App.el(
          'div',
          {
            class: 'stack-xs',
            style: {
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: options.fallbackMinHeight || '120px',
              padding: '12px',
              textAlign: 'center',
            },
          },
          [App.el('span', { class: 'muted xs', text: errorMessage }), retryBtn]
        );
      }
      if (!fallbackEl.parentNode) {
        img.parentNode.insertBefore(fallbackEl, img.nextSibling);
      }
    });
    return img;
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
            const img = App.el('img', {
              src: match[3].trim(),
              alt: match[2] || 'Image',
              loading: 'lazy',
              decoding: 'async',
              style: { minHeight: '140px' },
            });
            App.attachImageErrorFallback(img, {
              fallbackMinHeight: '140px',
              clearMinHeightOnLoad: true,
            });
            parent.appendChild(img);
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

  function coerceComingSoonFlag(raw, fallback = true) {
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0;
    const s = String(raw).trim().replace(/^"+|"+$/g, '').toLowerCase();
    if (['0', '0.0', 'false', 'f', 'no', 'n', 'off', 'live'].includes(s)) return false;
    if (['1', '1.0', 'true', 't', 'yes', 'y', 'on', 'coming_soon'].includes(s)) return true;
    return fallback;
  }

  App.buildFeatureRolloutCard = function (options = {}) {
    const el = (...a) => App.el(...a);
    let state = {
      loading: true,
      saving: false,
      learnComingSoon: true,
      revisionComingSoon: true,
      schemaWarning: '',
    };

    const card = el('div', {
      class: 'card stack-sm',
      style: { borderLeft: '4px solid var(--primary)' },
    });

    async function fetchFlags() {
      const sb = App.ensureClient();
      state.loading = true;
      state.schemaWarning = '';
      render();
      try {
        const rpcRes = await sb.rpc('get_feature_flags');
        if (!rpcRes.error && rpcRes.data) {
          state.learnComingSoon = coerceComingSoonFlag(rpcRes.data.learn_coming_soon, true);
          state.revisionComingSoon = coerceComingSoonFlag(rpcRes.data.revision_coming_soon, true);
          state.loading = false;
          render();
          return;
        }
        // Fallback if SQL RPC hasn't been installed yet: inspect app_config directly
        const cfgRes = await sb
          .from('app_config')
          .select('key, value')
          .in('key', ['learn_tab_coming_soon', 'revision_tab_coming_soon']);
        if (!cfgRes.error && Array.isArray(cfgRes.data)) {
          const byKey = new Map(cfgRes.data.map((r) => [r.key, r.value]));
          state.learnComingSoon = byKey.has('learn_tab_coming_soon')
            ? coerceComingSoonFlag(byKey.get('learn_tab_coming_soon'), true)
            : true;
          state.revisionComingSoon = byKey.has('revision_tab_coming_soon')
            ? coerceComingSoonFlag(byKey.get('revision_tab_coming_soon'), true)
            : true;
        }
        if (rpcRes.error) {
          state.schemaWarning =
            'Run supabase/learn_revision_rollout_flags.sql in Supabase SQL Editor so the Android app can read Live/Coming Soon toggles.';
        }
      } catch (err) {
        state.schemaWarning = err.message || 'Could not load rollout flags.';
      } finally {
        state.loading = false;
        render();
      }
    }

    async function saveFlags(nextLearnComingSoon, nextRevisionComingSoon, label) {
      if (state.saving) return;
      const sb = App.ensureClient();
      state.saving = true;
      render();
      try {
        const rpcRes = await sb.rpc('admin_set_learn_revision_flags', {
          p_learn_coming_soon: nextLearnComingSoon,
          p_revision_coming_soon: nextRevisionComingSoon,
        });
        if (rpcRes.error) {
          throw rpcRes.error;
        }
        if (rpcRes.data) {
          state.learnComingSoon = coerceComingSoonFlag(rpcRes.data.learn_coming_soon, nextLearnComingSoon);
          state.revisionComingSoon = coerceComingSoonFlag(rpcRes.data.revision_coming_soon, nextRevisionComingSoon);
        } else {
          state.learnComingSoon = nextLearnComingSoon;
          state.revisionComingSoon = nextRevisionComingSoon;
        }
        state.schemaWarning = '';
        App.toast(`${label} Saved! Pull to refresh or switch tabs in the app to test.`, 'success');
        if (typeof options.onChanged === 'function') {
          options.onChanged({
            learnComingSoon: state.learnComingSoon,
            revisionComingSoon: state.revisionComingSoon,
          });
        }
      } catch (err) {
        const msg = err?.message || 'Could not update rollout flags.';
        state.schemaWarning = /admin_set_learn_revision_flags|PGRST202/i.test(msg)
          ? 'Run supabase/learn_revision_rollout_flags.sql in Supabase SQL Editor first to enable Admin Studio toggling.'
          : msg;
        App.toast(state.schemaWarning, 'error');
      } finally {
        state.saving = false;
        render();
      }
    }

    function buildTargetControl(title, emoji, isComingSoon, onSetComingSoon) {
      return el('div', {
        style: {
          padding: '12px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          background: 'var(--surface-alt)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        },
      }, [
        el('div', { class: 'row-between' }, [
          el('strong', { text: `${emoji} ${title}`, style: { fontSize: '13px' } }),
          el('span', {
            class: `badge ${isComingSoon ? 'badge-warning' : 'badge-live'}`,
            text: state.loading ? 'Loading...' : (isComingSoon ? 'Coming Soon' : 'Live in App'),
          }),
        ]),
        el('div', { class: 'pill-group' }, [
          el('button', {
            type: 'button',
            class: `pill-btn ${isComingSoon ? 'active' : ''}`,
            disabled: state.loading || state.saving,
            text: '🟡 Coming Soon',
            onclick: () => onSetComingSoon(true),
          }),
          el('button', {
            type: 'button',
            class: `pill-btn ${!isComingSoon ? 'active' : ''}`,
            disabled: state.loading || state.saving,
            text: '🟢 Live (Test)',
            onclick: () => onSetComingSoon(false),
          }),
        ]),
      ]);
    }

    function render() {
      App.clear(card);
      card.appendChild(el('div', { class: 'row-between wrap gap-sm' }, [
        el('div', {}, [
          el('h3', { class: 'card-title', text: '🚀 App Visibility & Testing Toggle (Learn & Revision)' }),
          el('div', {
            class: 'muted xs',
            text: 'Switch Learn & Revision between Coming Soon and Live anytime to test published lessons, roadmaps, notes, and day plans in the app.',
          }),
        ]),
        el('div', { class: 'row gap-xs' }, [
          el('button', {
            type: 'button',
            class: 'btn btn-primary btn-sm',
            disabled: state.loading || state.saving,
            text: state.saving ? 'Saving...' : '🟢 Make Both Live',
            onclick: () => saveFlags(false, false, 'Learn & Revision are now LIVE.'),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            disabled: state.loading || state.saving,
            text: '🟡 Both Coming Soon',
            onclick: () => saveFlags(true, true, 'Learn & Revision set to Coming Soon.'),
          }),
        ]),
      ]));

      if (state.schemaWarning) {
        card.appendChild(el('div', { class: 'alert alert-warning', text: state.schemaWarning }));
      }

      card.appendChild(el('div', { class: 'grid-2' }, [
        buildTargetControl(
          'Learn Tab (Roadmap & 7 Activities)',
          '📚',
          state.learnComingSoon,
          (val) => saveFlags(val, state.revisionComingSoon, `Learn tab is now ${val ? 'Coming Soon' : 'LIVE'}.`)
        ),
        buildTargetControl(
          'Revision Tab (Notes & Day Plans)',
          '📝',
          state.revisionComingSoon,
          (val) => saveFlags(state.learnComingSoon, val, `Revision tab is now ${val ? 'Coming Soon' : 'LIVE'}.`)
        ),
      ]));
    }

    render();
    fetchFlags();
    return card;
  };
})();
