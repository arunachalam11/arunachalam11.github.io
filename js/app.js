(function () {
  const App = window.AdminApp;

  const SECTION_META = {
    questions: ['Questions & PYQs', 'Fast entry (Ctrl+Enter), image upload, 19-col CSV import & bulk publishing'],
    roadmap: ['Learning Roadmap & 7-Activity Studio', '19 subjects, Units (Sequential Lock toggle), Chapters, Lessons & interactive activity builder'],
    revision: ['Revision Plans & Notes', '25 / 50 / 100 / 200-Day PDF + 10 Quick MCQs schedules & Subject Markdown notes'],
    flashcards: ['Flashcards', 'Spaced-repetition flashcards, image uploads & 6-col CSV import'],
    seasons: ['Seasons', 'Create/start/end ranked seasons and manage reward rules'],
    economy: ['Economy & Locks', 'Configure app_config, chest_types, trophy_levels, unlockables & subscription pricing'],
    subscriptions: ['Subscriptions & Pricing', 'Set NEET PG Plus subscription prices (INR), durations, badges & active plans'],
    promo_codes: ['Advertiser Promo Codes', 'Manage partner discount codes, Play Console offers, direct grants & conversion stats'],
    badges: ['Badges', 'Edit achievement thresholds, gem rewards, categories & visibility'],
    verifications: ['Student Verifications', 'Gemini OCR auto-validation, private ID inspection, Approve/Reject & Stage 1 unlock'],
    users: ['Users & Grants', 'Search students and grant gems, chests, or premium access'],
    health: ['Content Health', 'Live PYQ/PYT duel pool status and exam coverage overview'],
  };

  let currentSection = 'questions';

  function setDrawerOpen(open) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    sidebar.classList.toggle('open', open);
    backdrop.classList.toggle('hidden', !open);
  }

  function showAuthScreen(errorMessage) {
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    const errEl = document.getElementById('auth-error');
    if (errorMessage) {
      errEl.textContent = errorMessage;
      errEl.classList.remove('hidden');
    } else {
      errEl.classList.add('hidden');
    }
  }

  async function showAppShell() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    const label = document.getElementById('admin-user-label');
    if (label && App.profile) {
      label.textContent = `@${App.profile.username || App.user.email || 'admin'}`;
    }
    await navigateTo(currentSection);
  }

  async function navigateTo(sectionKey) {
    if (!App.sections[sectionKey]) return;
    currentSection = sectionKey;
    setDrawerOpen(false);

    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.section === sectionKey);
    });

    const [title, subtitle] = SECTION_META[sectionKey] || [sectionKey, ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;

    const workspace = document.getElementById('workspace');
    const topbarActions = document.getElementById('topbar-actions');
    try {
      await App.sections[sectionKey](workspace, topbarActions);
    } catch (err) {
      App.clear(workspace);
      workspace.appendChild(App.el('div', {
        class: 'alert alert-danger',
        text: err.message || 'Could not load this section. Check your Supabase connection and admin RLS policies.',
      }));
      App.toast(err.message || 'Section failed to load.', 'error');
    }
  }

  async function boot() {
    App.applySavedTheme();

    const cfg = App.getSavedConfig();
    const urlInput = document.getElementById('cfg-url');
    const keyInput = document.getElementById('cfg-key');
    const configBox = document.getElementById('project-config-box');
    if (cfg.url) urlInput.value = cfg.url;
    if (cfg.key) keyInput.value = cfg.key;
    if (cfg.url && cfg.key) configBox.open = false;

    // Navigation clicks
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.section));
    });

    // Mobile drawer controls
    document.getElementById('open-sidebar-btn').addEventListener('click', () => setDrawerOpen(true));
    document.getElementById('close-sidebar-btn').addEventListener('click', () => setDrawerOpen(false));
    document.getElementById('sidebar-backdrop').addEventListener('click', () => setDrawerOpen(false));

    // Theme toggle
    document.getElementById('theme-toggle-btn').addEventListener('click', App.toggleTheme);

    // Modal controls
    document.getElementById('modal-close-btn').addEventListener('click', App.closeModal);
    document.getElementById('modal-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') App.closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') App.closeModal();
    });

    // Sign out
    document.getElementById('sign-out-btn').addEventListener('click', async () => {
      const sb = App.ensureClient();
      if (sb) await sb.auth.signOut();
      App.user = null;
      App.profile = null;
      App.taxonomy = { subjects: [], chapters: [], lessons: [] };
      showAuthScreen('');
      App.toast('Signed out.');
    });

    // Sign in form
    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('auth-error');
      const submitBtn = document.getElementById('auth-submit-btn');
      errEl.classList.add('hidden');

      const url = urlInput.value.trim();
      const key = keyInput.value.trim();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;

      if (!App.isSafeHttpUrl(url) || !key) {
        errEl.textContent = 'Enter a valid Supabase Project URL (https://...) and Publishable / Anon Key.';
        errEl.classList.remove('hidden');
        configBox.open = true;
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
      try {
        const sb = App.saveConfig(url, key);
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await App.verifyAdminProfile(data.user);
        App.toast('Signed in as Admin!', 'success');
        await showAppShell();
      } catch (err) {
        errEl.textContent = err.message || 'Sign in failed.';
        errEl.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In to Admin Studio';
      }
    });

    // Attempt silent restore if already logged into Supabase in this browser
    const existingClient = App.ensureClient();
    if (existingClient) {
      try {
        const { data } = await existingClient.auth.getSession();
        if (data && data.session && data.session.user) {
          await App.verifyAdminProfile(data.session.user);
          await showAppShell();
          return;
        }
      } catch (_) {
        // Fall through to sign-in screen
      }
    }
    showAuthScreen('');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
