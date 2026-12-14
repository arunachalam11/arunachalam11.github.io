(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const CSV_HEADERS = [
    'source_type', 'exam', 'exam_year', 'exam_session', 'exam_question_no',
    'subject_slug', 'chapter_slug', 'lesson_title', 'stem',
    'option_a', 'option_b', 'option_c', 'option_d', 'correct_option',
    'explanation', 'difficulty', 'tags', 'image_url', 'reference',
  ];

  const state = {
    questions: [],
    selectedIds: new Set(),
    sessionToggledIds: new Set(),
    editingId: null,
    editingVerifiedAt: null,
    editingVerifiedBy: null,
    page: 0,
    pageSize: 250,
    totalFilteredCount: 0,
    verificationCounts: { all: null, unverified: null, verified: null },
    verificationSchemaMissing: false,
    flashcardsCatalog: [],
    flashcardsById: new Map(),
    questionFlashcardsByQId: new Map(),
    formLinkedFlashcardIds: [],
    flashcardLinksSchemaMissing: false,
    filters: { sourceType: '', exam: '', year: '', subjectId: '', status: '', verified: 'all', sortBy: 'newest', search: '', tagSearch: '' },
    sticky: { sourceType: 'pyq', exam: 'upsc_cms', examYear: String(new Date().getFullYear()), examSession: '', subjectId: '', chapterId: '', lessonId: '', nextQNo: '' },
  };

  function formatQuestionCode(num) {
    const n = Number(num);
    if (!Number.isFinite(n) || n <= 0) return 'Q-PENDING';
    return `Q-${String(Math.trunc(n)).padStart(4, '0')}`;
  }

  function formatFlashcardCode(num) {
    const n = Number(num);
    if (!Number.isFinite(n) || n <= 0) return 'FC-PENDING';
    return `FC-${String(Math.trunc(n)).padStart(4, '0')}`;
  }

  const PYQ_EXAM_PREFIX = { neet_pg: '01', inicet: '02', upsc_cms: '03' };

  function normalizeExamKey(exam) {
    const clean = String(exam || '')
      .trim()
      .toLowerCase()
      .replace(/[\s\-.]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (clean === 'neetpg') return 'neet_pg';
    if (clean === 'ini_cet') return 'inicet';
    if (clean === 'upsccms' || clean === 'cms') return 'upsc_cms';
    return clean;
  }

  function formatPyqCode(exam, examYear, examQuestionNo) {
    const prefix = PYQ_EXAM_PREFIX[normalizeExamKey(exam)];
    const yr = Number(examYear);
    const qNo = Number(examQuestionNo);
    if (
      !prefix ||
      !Number.isInteger(yr) || yr < 2000 || yr > 2099 ||
      !Number.isInteger(qNo) || qNo < 1 || qNo > 9999
    ) {
      return null;
    }
    const yy = String(yr % 100).padStart(2, '0');
    const qqqq = String(qNo).padStart(4, '0');
    return `${prefix}${yy}${qqqq}`;
  }

  function getQuestionPyqCode(q) {
    if (!q) return null;
    const existing = String(q.pyq_code || '').trim();
    if (/^[0-9]{8}$/.test(existing)) return existing;
    const src = String(q.source_type || '').trim().toLowerCase();
    const isPyq = src === 'pyq' || (!src && !q.lesson_id);
    if (!isPyq) return null;
    return formatPyqCode(q.exam, q.exam_year, q.exam_question_no);
  }

  function buildPyqUniquenessKey(q) {
    if (!q) return '';
    const src = String(q.source_type || '').trim().toLowerCase();
    const isPyq = src === 'pyq' || (!src && !q.lesson_id);
    if (!isPyq && !String(q.pyq_code || '').trim()) return '';
    const code = getQuestionPyqCode(q);
    if (!code) return '';
    const normExam = normalizeExamKey(q.exam);
    const isSinglePaper = normExam === 'neet_pg' || (!normExam && code.startsWith('01'));
    if (isSinglePaper) return code;
    const sess = String(q.exam_session || '').trim().toLowerCase();
    return `${code}|${sess}`;
  }

  function isFlashcardLinksSchemaError(err) {
    if (!err) return false;
    const msg = `${err.code || ''} ${err.message || ''} ${err.details || ''}`;
    return /question_flashcards|admin_set_question_flashcards|flashcard_number|42P01|PGRST205|PGRST204|42703/i.test(msg);
  }

  const STATUS_PRIORITY = { live: 0, reviewed: 1, draft: 2, retired: 3 };

  function normalizeDupText(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildDupKey(q, mode = 'stem_and_options') {
    if (mode === 'pyq_paper_no') {
      return buildPyqUniquenessKey(q);
    }
    const stemNorm = normalizeDupText(q.stem);
    if (!stemNorm) return '';
    if (mode === 'stem_only') return stemNorm;
    return [
      stemNorm,
      normalizeDupText(q.option_a),
      normalizeDupText(q.option_b),
      normalizeDupText(q.option_c),
      normalizeDupText(q.option_d),
    ].join('|');
  }

  function rankQuestionKeep(a, b) {
    const pa = STATUS_PRIORITY[a.status] ?? 4;
    const pb = STATUS_PRIORITY[b.status] ?? 4;
    if (pa !== pb) return pa - pb;
    const va = a.is_verified ? 1 : 0;
    const vb = b.is_verified ? 1 : 0;
    if (va !== vb) return vb - va;
    const la = a.lesson_id ? 1 : 0;
    const lb = b.lesson_id ? 1 : 0;
    if (la !== lb) return lb - la;
    const ia = (a.image_url || '').trim() ? 1 : 0;
    const ib = (b.image_url || '').trim() ? 1 : 0;
    if (ia !== ib) return ib - ia;
    const ea = (a.explanation || '').trim().length;
    const eb = (b.explanation || '').trim().length;
    if (ea !== eb) return eb - ea;
    const ya = a.exam_year ? 1 : 0;
    const yb = b.exam_year ? 1 : 0;
    if (ya !== yb) return yb - ya;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  }

  async function fetchAllQuestionsForDedup() {
    const sb = App.ensureClient();
    const pageSize = 1000;
    const all = [];
    for (let from = 0; ; from += pageSize) {
      let { data, error } = await sb
        .from('questions')
        .select('id, question_number, pyq_code, stem, option_a, option_b, option_c, option_d, correct_option, explanation, status, source_type, exam, exam_year, exam_session, exam_question_no, subject_id, chapter_id, lesson_id, image_url, is_verified, created_at')
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error && /pyq_code|is_verified|42703|PGRST204/i.test(`${error.code || ''} ${error.message || ''}`)) {
        ({ data, error } = await sb
          .from('questions')
          .select('id, question_number, stem, option_a, option_b, option_c, option_d, correct_option, explanation, status, source_type, exam, exam_year, exam_session, exam_question_no, subject_id, chapter_id, lesson_id, image_url, created_at')
          .order('created_at', { ascending: true })
          .range(from, from + pageSize - 1));
      }
      if (error) throw error;
      const rows = data || [];
      all.push(...rows);
      if (rows.length < pageSize) break;
    }
    return all;
  }

  function groupDuplicateQuestions(rows, mode = 'stem_and_options') {
    const buckets = new Map();
    rows.forEach((q) => {
      const key = buildDupKey(q, mode);
      if (!key) return;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(q);
    });
    const groups = [];
    buckets.forEach((items, key) => {
      if (items.length > 1) {
        const sorted = [...items].sort(rankQuestionKeep);
        groups.push({
          key,
          keepId: sorted[0].id,
          items: sorted,
          removeIds: new Set(sorted.slice(1).map((x) => x.id)),
        });
      }
    });
    groups.sort((a, b) => b.items.length - a.items.length);
    return groups;
  }

  function isVerificationSchemaError(err) {
    if (!err) return false;
    const msg = `${err.code || ''} ${err.message || ''} ${err.details || ''}`;
    return /is_verified|verified_at|verified_by|admin_set_questions_verified|PGRST204|42703/i.test(msg);
  }

  function applyCommonMetadataFilters(query) {
    let q = query;
    if (state.filters.sourceType) q = q.eq('source_type', state.filters.sourceType);
    if (state.filters.exam) q = q.eq('exam', state.filters.exam);
    if (state.filters.year && /^\d{4}$/.test(state.filters.year)) q = q.eq('exam_year', Number(state.filters.year));
    if (state.filters.subjectId) q = q.eq('subject_id', state.filters.subjectId);
    if (state.filters.status) q = q.eq('status', state.filters.status);
    return q;
  }

  async function fetchVerificationCounts() {
    const sb = App.ensureClient();
    if (state.verificationSchemaMissing) {
      state.verificationCounts = { all: null, unverified: null, verified: null };
      return;
    }
    try {
      const allQ = applyCommonMetadataFilters(sb.from('questions').select('id', { count: 'exact', head: true }));
      const unvQ = applyCommonMetadataFilters(
        sb.from('questions').select('id', { count: 'exact', head: true }).or('is_verified.is.false,is_verified.is.null'),
      );
      const verQ = applyCommonMetadataFilters(
        sb.from('questions').select('id', { count: 'exact', head: true }).eq('is_verified', true),
      );
      const [allRes, unvRes, verRes] = await Promise.all([allQ, unvQ, verQ]);
      if (isVerificationSchemaError(unvRes.error) || isVerificationSchemaError(verRes.error)) {
        state.verificationSchemaMissing = true;
        state.verificationCounts = { all: allRes.error ? null : (allRes.count ?? null), unverified: null, verified: null };
        return;
      }
      state.verificationCounts = {
        all: allRes.error ? null : (allRes.count ?? 0),
        unverified: unvRes.error ? null : (unvRes.count ?? 0),
        verified: verRes.error ? null : (verRes.count ?? 0),
      };
    } catch (_) {
      // Non-fatal count refresh failure
    }
  }

  async function fetchFlashcardsCatalog() {
    const sb = App.ensureClient();
    try {
      let res = await sb
        .from('flashcards')
        .select('id, flashcard_number, front, back, subject_id, rarity, image_url')
        .order('flashcard_number', { ascending: true })
        .limit(1000);
      if (res.error && /flashcard_number|42703|PGRST204/i.test(`${res.error.code || ''} ${res.error.message || ''}`)) {
        res = await sb
          .from('flashcards')
          .select('id, front, back, subject_id, rarity, image_url')
          .order('created_at', { ascending: true })
          .limit(1000);
      }
      if (res.error) return [];
      const rows = res.data || [];
      state.flashcardsCatalog = rows;
      state.flashcardsById = new Map(rows.map((fc) => [fc.id, fc]));
      return rows;
    } catch (_) {
      return [];
    }
  }

  async function fetchLinksForLoadedQuestions(questionIds) {
    const ids = (questionIds || []).filter(Boolean);
    if (!ids.length) {
      state.questionFlashcardsByQId = new Map();
      return;
    }
    const sb = App.ensureClient();
    const map = new Map();
    const chunkSize = 200;
    try {
      for (let i = 0; i < ids.length; i += chunkSize) {
        const slice = ids.slice(i, i + chunkSize);
        const { data, error } = await sb
          .from('question_flashcards')
          .select('question_id, flashcard_id, position')
          .in('question_id', slice)
          .order('position', { ascending: true });
        if (error) {
          if (isFlashcardLinksSchemaError(error)) {
            state.flashcardLinksSchemaMissing = true;
            state.questionFlashcardsByQId = new Map();
            return;
          }
          return;
        }
        state.flashcardLinksSchemaMissing = false;
        (data || []).forEach((row) => {
          if (!map.has(row.question_id)) map.set(row.question_id, []);
          map.get(row.question_id).push(row.flashcard_id);
        });
      }
      state.questionFlashcardsByQId = map;
    } catch (_) {
      // Non-fatal
    }
  }

  async function saveQuestionFlashcards(questionId, flashcardIds) {
    if (!questionId) return;
    const sb = App.ensureClient();
    const cleanIds = Array.from(new Set((flashcardIds || []).filter(Boolean)));
    const rpcRes = await sb.rpc('admin_set_question_flashcards', {
      p_question_id: questionId,
      p_flashcard_ids: cleanIds,
    });
    if (!rpcRes.error) {
      state.flashcardLinksSchemaMissing = false;
      state.questionFlashcardsByQId.set(questionId, cleanIds);
      return;
    }
    if (!isFlashcardLinksSchemaError(rpcRes.error)) {
      throw rpcRes.error;
    }
    // Fallback to direct table writes if RPC isn't found
    const delRes = await sb.from('question_flashcards').delete().eq('question_id', questionId);
    if (delRes.error) {
      if (isFlashcardLinksSchemaError(delRes.error)) {
        state.flashcardLinksSchemaMissing = true;
        throw new Error('Run supabase/question_flashcard_ids_and_duel_links.sql in Supabase SQL Editor to attach flashcards to questions.');
      }
      throw delRes.error;
    }
    if (cleanIds.length > 0) {
      const rows = cleanIds.map((fid, idx) => ({
        question_id: questionId,
        flashcard_id: fid,
        position: idx + 1,
      }));
      const insRes = await sb.from('question_flashcards').insert(rows);
      if (insRes.error) throw insRes.error;
    }
    state.flashcardLinksSchemaMissing = false;
    state.questionFlashcardsByQId.set(questionId, cleanIds);
  }

  async function fetchQuestions() {
    const sb = App.ensureClient();
    const hasTagOrSearch = Boolean(state.filters.tagSearch || state.filters.search);
    const buildQuery = (includeVerificationFilter) => {
      let q = applyCommonMetadataFilters(sb.from('questions').select('*', { count: 'exact' }));
      if (includeVerificationFilter && !state.verificationSchemaMissing) {
        if (state.filters.verified === 'unverified') {
          q = q.or('is_verified.is.false,is_verified.is.null');
        } else if (state.filters.verified === 'verified') {
          q = q.eq('is_verified', true);
        }
      }
      if (includeVerificationFilter && !state.verificationSchemaMissing && state.filters.sortBy === 'unverified_first') {
        q = q.order('is_verified', { ascending: true }).order('created_at', { ascending: false });
      } else if (state.filters.sortBy === 'exam_qno') {
        q = q
          .order('exam_year', { ascending: false, nullsFirst: false })
          .order('exam_question_no', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false });
      } else {
        q = q.order('created_at', { ascending: false });
      }
      if (hasTagOrSearch) {
        return q.range(0, 999);
      }
      const from = state.page * state.pageSize;
      const to = from + state.pageSize - 1;
      return q.range(from, to);
    };

    let res = await buildQuery(true);
    if (res.error && isVerificationSchemaError(res.error)) {
      state.verificationSchemaMissing = true;
      res = await buildQuery(false);
    } else if (!res.error && state.verificationSchemaMissing) {
      state.verificationSchemaMissing = false;
    }
    if (res.error) throw res.error;
    state.questions = res.data || [];
    state.totalFilteredCount = typeof res.count === 'number' ? res.count : state.questions.length;
    await Promise.all([
      fetchVerificationCounts(),
      fetchLinksForLoadedQuestions(state.questions.map((q) => q.id)),
    ]);
    return state.questions;
  }

  async function saveQuestionPayload(payload, editingId) {
    const sb = App.ensureClient();
    const runWrite = async (body) => {
      if (editingId) {
        return sb.from('questions').update(body).eq('id', editingId).select();
      }
      return sb.from('questions').insert([body]).select();
    };
    let currentBody = { ...payload };
    let res = await runWrite(currentBody);
    if (res.error && /chapter_id/i.test(res.error.message || '')) {
      delete currentBody.chapter_id;
      res = await runWrite(currentBody);
    }
    if (res.error && isVerificationSchemaError(res.error)) {
      state.verificationSchemaMissing = true;
      delete currentBody.is_verified;
      delete currentBody.verified_at;
      delete currentBody.verified_by;
      res = await runWrite(currentBody);
    }
    if (res.error) throw res.error;
    return (res.data || [])[0];
  }

  async function persistQuestionsVerified(questionIds, nextVerified) {
    const sb = App.ensureClient();
    const ids = Array.isArray(questionIds) ? questionIds.filter(Boolean) : [questionIds].filter(Boolean);
    if (!ids.length) return { verifiedAt: null, verifiedBy: null };
    const nowIso = nextVerified ? new Date().toISOString() : null;
    const verifiedBy = nextVerified && App.user ? App.user.id : null;

    let res = await sb
      .from('questions')
      .update({
        is_verified: Boolean(nextVerified),
        verified_at: nowIso,
        verified_by: verifiedBy,
      })
      .in('id', ids)
      .select('id, is_verified, verified_at, verified_by');

    if (res.error) {
      if (isVerificationSchemaError(res.error)) {
        state.verificationSchemaMissing = true;
        throw new Error('Run supabase/question_verification_flag.sql in Supabase SQL Editor first to enable Verified toggles.');
      }
      const rpcRes = await sb.rpc('admin_set_questions_verified', {
        p_question_ids: ids,
        p_is_verified: Boolean(nextVerified),
      });
      if (rpcRes.error) {
        if (isVerificationSchemaError(rpcRes.error)) {
          state.verificationSchemaMissing = true;
          throw new Error('Run supabase/question_verification_flag.sql in Supabase SQL Editor first to enable Verified toggles.');
        }
        throw res.error;
      }
      return {
        verifiedAt: (rpcRes.data && rpcRes.data.verified_at) || nowIso,
        verifiedBy: (rpcRes.data && rpcRes.data.verified_by) || verifiedBy,
      };
    }

    return { verifiedAt: nowIso, verifiedBy };
  }

  function buildVerifySwitch(isVerified, onClick, options = {}) {
    const active = Boolean(isVerified);
    return el('button', {
      type: 'button',
      role: 'switch',
      'aria-checked': active ? 'true' : 'false',
      disabled: Boolean(options.disabled),
      title: options.title || (active ? 'Verified — click to mark Not Verified' : 'Not Verified — click to mark Verified'),
      class: `verify-toggle ${active ? 'is-verified' : 'is-unverified'}`,
      onclick: onClick,
    }, [
      el('span', { class: 'verify-switch-track' }, el('span', { class: 'verify-switch-thumb' })),
      el('span', { text: options.busy ? 'Saving...' : (active ? 'Verified' : 'Not Verified') }),
    ]);
  }

  function buildOptionList(selectEl, items, getVal, getLabel, placeholder, selected) {
    App.clear(selectEl);
    if (placeholder !== null) {
      selectEl.appendChild(el('option', { value: '', text: placeholder }));
    }
    items.forEach((item) => {
      const opt = el('option', { value: getVal(item), text: getLabel(item) });
      if (String(getVal(item)) === String(selected || '')) opt.selected = true;
      selectEl.appendChild(opt);
    });
  }

  function openQuickCreateTaxonomyModal(kind, parentSubjectId, onCreated) {
    const nameInput = el('input', { type: 'text', placeholder: kind === 'subject' ? 'e.g. Anatomy' : 'e.g. Cell Injury' });
    const slugInput = el('input', { type: 'text', placeholder: 'auto-generated-slug' });
    const iconInput = kind === 'subject' ? el('input', { type: 'text', placeholder: '🩺', value: '🩺' }) : null;
    nameInput.addEventListener('input', () => {
      if (!slugInput.dataset.touched) slugInput.value = App.slugify(nameInput.value);
    });
    slugInput.addEventListener('input', () => { slugInput.dataset.touched = '1'; });

    const body = el('div', { class: 'stack-sm' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Name' }), nameInput]),
      el('label', { class: 'field' }, [el('span', { text: 'Slug' }), slugInput]),
      iconInput ? el('label', { class: 'field' }, [el('span', { text: 'Icon Emoji' }), iconInput]) : null,
    ]);

    const saveBtn = el('button', {
      class: 'btn btn-primary',
      type: 'button',
      text: kind === 'subject' ? 'Create Subject' : 'Create Chapter',
      onclick: async () => {
        const name = nameInput.value.trim();
        const slug = slugInput.value.trim() || App.slugify(name);
        if (!name) return App.toast('Name is required.', 'error');
        saveBtn.disabled = true;
        try {
          const sb = App.ensureClient();
          const table = kind === 'subject' ? 'subjects' : 'chapters';
          const row = kind === 'subject'
            ? { name, slug, icon: iconInput.value.trim() || '📘', position: App.taxonomy.subjects.length + 1, is_published: true }
            : { subject_id: parentSubjectId, name, slug, position: App.taxonomy.chapters.length + 1, is_published: true };
          const { data, error } = await sb.from(table).insert([row]).select();
          if (error) throw error;
          await App.loadTaxonomy(true);
          App.closeModal();
          App.toast(`Created ${kind}: ${name}`, 'success');
          if (onCreated) onCreated((data || [])[0]);
        } catch (err) {
          App.toast(err.message || 'Failed to create item.', 'error');
        } finally {
          saveBtn.disabled = false;
        }
      },
    });

    App.openModal(kind === 'subject' ? 'New Subject' : 'New Chapter', body, [
      el('button', { class: 'btn btn-outline', type: 'button', text: 'Cancel', onclick: App.closeModal }),
      saveBtn,
    ]);
  }

  function openDuplicateCleanerModal(onCleaned, initialMode = 'stem_and_options') {
    let matchMode = initialMode || 'stem_and_options';
    let includeRetired = false;
    let allQuestions = [];
    let groups = [];
    let isBusy = false;

    const subjectById = new Map(App.taxonomy.subjects.map((s) => [s.id, s]));
    const modeSelect = el('select', {}, [
      el('option', { value: 'pyq_paper_no', text: 'Same Paper & Q# — 8-Digit PYQ Code (e.g. 01240220)' }),
      el('option', { value: 'stem_and_options', text: 'Exact Normalized Stem + Options (Safest)' }),
      el('option', { value: 'stem_only', text: 'Same Normalized Stem (Catches minor option edits)' }),
    ]);
    modeSelect.value = matchMode;
    const retiredToggle = el('input', { type: 'checkbox', checked: false });
    const summaryBox = el('div', { class: 'stack-sm' });
    const groupsContainer = el('div', { class: 'stack-md' });
    const rescanBtn = el('button', { type: 'button', class: 'btn btn-outline', text: '🔄 Rescan' });
    const retireBtn = el('button', { type: 'button', class: 'btn btn-outline', text: 'Retire Selected', disabled: true });
    const deleteBtn = el('button', { type: 'button', class: 'btn btn-danger', text: '🧹 Eliminate Duplicates', disabled: true });

    function selectedCount() {
      return groups.reduce((acc, g) => acc + g.removeIds.size, 0);
    }

    function updateActionButtons() {
      const n = selectedCount();
      const disabled = isBusy || n === 0;
      retireBtn.disabled = disabled;
      deleteBtn.disabled = disabled;
      rescanBtn.disabled = isBusy;
      deleteBtn.textContent = n > 0 ? `🧹 Eliminate ${n} Duplicate${n === 1 ? '' : 's'}` : '🧹 Eliminate Duplicates';
      retireBtn.textContent = n > 0 ? `Retire ${n} Instead` : 'Retire Selected';
    }

    function formatMeta(q) {
      const subj = subjectById.get(q.subject_id);
      return [
        (q.source_type || 'original').toUpperCase(),
        q.exam ? `${q.exam.toUpperCase()} ${q.exam_year || ''}`.trim() : null,
        q.exam_question_no ? `#${q.exam_question_no}` : null,
        subj ? subj.name : null,
        `Ans: ${q.correct_option || '?'}`,
        q.lesson_id ? 'In Lesson' : null,
        (q.image_url || '').trim() ? 'Has Image' : null,
        q.created_at ? `Added ${String(q.created_at).slice(0, 10)}` : null,
      ].filter(Boolean).join(' · ');
    }

    function renderGroups() {
      App.clear(summaryBox);
      App.clear(groupsContainer);

      const pool = includeRetired ? allQuestions : allQuestions.filter((q) => q.status !== 'retired');
      groups = groupDuplicateQuestions(pool, matchMode);
      const dupTotal = selectedCount();

      if (allQuestions.length === 0) {
        summaryBox.appendChild(el('div', { class: 'alert alert-warning', text: 'Question bank is empty.' }));
        updateActionButtons();
        return;
      }

      if (groups.length === 0) {
        summaryBox.appendChild(el('div', {
          class: 'alert alert-success',
          text: `Scanned ${pool.length} question(s) across the entire bank — 0 duplicates found!`,
        }));
        updateActionButtons();
        return;
      }

      summaryBox.appendChild(el('div', {
        class: 'alert alert-warning',
        text: `Scanned ${pool.length} question(s): found ${groups.length} duplicate group(s) with ${dupTotal} extra copy(ies) marked for elimination. The best copy (live / richest metadata / oldest) is marked KEEP.`,
      }));

      const displayLimit = 60;
      if (groups.length > displayLimit) {
        groupsContainer.appendChild(el('div', {
          class: 'muted xs',
          text: `Showing first ${displayLimit} of ${groups.length} duplicate groups below. "Eliminate" applies to all ${dupTotal} selected copies across all groups.`,
        }));
      }

      groups.slice(0, displayLimit).forEach((grp, gIdx) => {
        const card = el('div', { class: 'mcq-card stack-sm' }, [
          el('div', { class: 'row-between' }, [
            el('strong', { text: `Group #${gIdx + 1} · ${grp.items.length} copies` }),
            el('span', { class: 'badge badge-danger', text: `${grp.removeIds.size} to remove` }),
          ]),
          el('div', { class: 'stem-cell', text: grp.items[0].stem || '' }),
        ]);

        grp.items.forEach((item) => {
          const isKeep = item.id === grp.keepId;
          const isChecked = grp.removeIds.has(item.id);
          const toggleCb = el('input', {
            type: 'checkbox',
            checked: isChecked,
            disabled: isKeep,
            onchange: () => {
              if (toggleCb.checked) grp.removeIds.add(item.id);
              else grp.removeIds.delete(item.id);
              updateActionButtons();
            },
          });

          const makeKeepBtn = isKeep
            ? null
            : el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: 'Keep This Copy',
                onclick: () => {
                  const prevKeep = grp.keepId;
                  grp.keepId = item.id;
                  grp.removeIds.delete(item.id);
                  grp.removeIds.add(prevKeep);
                  renderGroups();
                },
              });

          card.appendChild(el('div', {
            class: 'row-between',
            style: {
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: isKeep ? 'var(--success-soft)' : 'var(--surface)',
            },
          }, [
            el('label', { class: 'checkbox-row', style: { flex: '1', minWidth: '220px' } }, [
              toggleCb,
              el('div', { class: 'stack-xs' }, [
                el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, [
                  el('span', { class: `badge ${isKeep ? 'badge-live' : 'badge-danger'}`, text: isKeep ? 'KEEP' : 'REMOVE' }),
                  Number(item.question_number) > 0
                    ? el('span', { class: 'badge badge-info mono', text: formatQuestionCode(item.question_number) })
                    : null,
                  getQuestionPyqCode(item)
                    ? el('span', { class: 'badge badge-pyq mono', text: `PYQ ${getQuestionPyqCode(item)}` })
                    : null,
                  el('span', { class: `badge badge-${item.status || 'draft'}`, text: item.status || 'draft' }),
                ]),
                el('div', { class: 'muted xs', text: formatMeta(item) }),
                (matchMode === 'stem_only' || matchMode === 'pyq_paper_no')
                  ? el('div', { class: 'muted xs', text: `${(item.stem || '').slice(0, 90)} | A: ${item.option_a} | B: ${item.option_b}` })
                  : null,
              ]),
            ]),
            makeKeepBtn,
          ]));
        });

        groupsContainer.appendChild(card);
      });

      updateActionButtons();
    }

    async function runScan() {
      isBusy = true;
      updateActionButtons();
      App.clear(summaryBox);
      App.clear(groupsContainer);
      summaryBox.appendChild(el('div', { class: 'muted', text: 'Scanning full question bank for duplicates...' }));
      try {
        allQuestions = await fetchAllQuestionsForDedup();
        isBusy = false;
        renderGroups();
      } catch (err) {
        isBusy = false;
        App.clear(summaryBox);
        summaryBox.appendChild(el('div', { class: 'alert alert-danger', text: err.message || 'Scan failed.' }));
        updateActionButtons();
      }
    }

    async function executeElimination(retireOnly) {
      const mappings = groups
        .map((g) => ({ keep_id: g.keepId, remove_ids: Array.from(g.removeIds) }))
        .filter((m) => m.remove_ids.length > 0);
      const removeIds = mappings.flatMap((m) => m.remove_ids);
      if (!removeIds.length) return;

      const confirmMsg = retireOnly
        ? `Mark ${removeIds.length} duplicate question(s) as Retired (hidden from students)?`
        : `Permanently eliminate ${removeIds.length} duplicate question(s) while keeping the best copy of each?\n\nAny student bookmarks/attempts will be preserved on the kept copy when the SQL deduplication RPC is installed (or FK-linked copies safely retired).`;
      if (!window.confirm(confirmMsg)) return;

      isBusy = true;
      updateActionButtons();
      const sb = App.ensureClient();
      try {
        if (retireOnly) {
          for (let i = 0; i < removeIds.length; i += 100) {
            const chunk = removeIds.slice(i, i + 100);
            const { error } = await sb.from('questions').update({
              status: 'retired',
              reviewed_by: App.user.id,
              reviewed_at: new Date().toISOString(),
            }).in('id', chunk);
            if (error) throw error;
          }
          App.toast(`Retired ${removeIds.length} duplicate question(s).`, 'success');
        } else {
          let usedRpc = false;
          try {
            const { data: rpcData, error: rpcErr } = await sb.rpc('admin_deduplicate_questions', {
              p_dry_run: false,
              p_match_mode: matchMode,
              p_mappings: mappings,
              p_retire_on_fk_error: true,
            });
            if (!rpcErr && rpcData) {
              usedRpc = true;
              const delN = rpcData.deleted_count || 0;
              const retN = rpcData.retired_count || 0;
              const refN = rpcData.reassigned_refs || 0;
              App.toast(
                `Eliminated ${delN} duplicate(s)${retN ? `, retired ${retN} FK-locked` : ''}${refN ? ` (migrated ${refN} refs)` : ''}.`,
                'success',
              );
            } else if (rpcErr && !/admin_deduplicate_questions|42883|PGRST202/i.test(rpcErr.message || rpcErr.code || '')) {
              throw rpcErr;
            }
          } catch (rpcCatch) {
            if (!/admin_deduplicate_questions|42883|PGRST202|404/i.test(rpcCatch.message || rpcCatch.code || '')) {
              throw rpcCatch;
            }
          }

          if (!usedRpc) {
            let deletedCount = 0;
            let retiredCount = 0;
            for (let i = 0; i < removeIds.length; i += 50) {
              const chunk = removeIds.slice(i, i + 50);
              const { error } = await sb.from('questions').delete().in('id', chunk);
              if (!error) {
                deletedCount += chunk.length;
              } else {
                // Row-by-row fallback so FK-protected rows retire cleanly instead of blocking all deletions
                for (const id of chunk) {
                  const rowRes = await sb.from('questions').delete().eq('id', id);
                  if (!rowRes.error) {
                    deletedCount += 1;
                  } else {
                    const retRes = await sb.from('questions').update({ status: 'retired' }).eq('id', id);
                    if (!retRes.error) retiredCount += 1;
                  }
                }
              }
            }
            App.toast(
              `Eliminated ${deletedCount} duplicate(s)${retiredCount ? `, retired ${retiredCount} linked to student history` : ''}.`,
              'success',
            );
          }
        }
        await runScan();
        if (onCleaned) await onCleaned();
      } catch (err) {
        App.toast(err.message || 'Duplicate cleanup failed.', 'error');
      } finally {
        isBusy = false;
        updateActionButtons();
      }
    }

    modeSelect.addEventListener('change', () => {
      matchMode = modeSelect.value;
      renderGroups();
    });
    retiredToggle.addEventListener('change', () => {
      includeRetired = retiredToggle.checked;
      renderGroups();
    });
    rescanBtn.addEventListener('click', runScan);
    retireBtn.addEventListener('click', () => executeElimination(true));
    deleteBtn.addEventListener('click', () => executeElimination(false));

    const body = el('div', { class: 'stack-md' }, [
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Duplicate Match Rule' }), modeSelect]),
        el('label', { class: 'checkbox-row', style: { alignSelf: 'end' } }, [
          retiredToggle,
          el('span', { text: 'Include already Retired questions' }),
        ]),
      ]),
      summaryBox,
      groupsContainer,
    ]);

    App.openModal('Find & Eliminate Duplicate Questions', body, [
      el('button', { class: 'btn btn-outline', type: 'button', text: 'Close', onclick: App.closeModal }),
      rescanBtn,
      retireBtn,
      deleteBtn,
    ]);

    runScan();
  }

  const FALLBACK_CANONICAL_SUBJECTS = [
    { slug: 'anatomy', name: 'Anatomy', icon: '🦴', position: 1, aliases: ['anat'] },
    { slug: 'physiology', name: 'Physiology', icon: '🫀', position: 2, aliases: ['physio'] },
    { slug: 'biochemistry', name: 'Biochemistry', icon: '🧬', position: 3, aliases: ['biochem'] },
    { slug: 'pathology', name: 'Pathology', icon: '🔬', position: 4, aliases: ['patho'] },
    { slug: 'pharmacology', name: 'Pharmacology', icon: '💊', position: 5, aliases: ['pharma'] },
    { slug: 'microbiology', name: 'Microbiology', icon: '🦠', position: 6, aliases: ['micro'] },
    { slug: 'forensic-medicine', name: 'Forensic Medicine', icon: '⚖️', position: 7, aliases: ['fmt', 'forensic', 'forensic_medicine', 'forensic-medicine-and-toxicology'] },
    { slug: 'community-medicine', name: 'Community Medicine', icon: '🏥', position: 8, aliases: ['psm', 'community_medicine', 'preventive-and-social-medicine', 'social-and-preventive-medicine', 'spm'] },
    { slug: 'medicine', name: 'General Medicine', icon: '🩺', position: 9, aliases: ['general-medicine', 'general_medicine', 'internal-medicine', 'gen-med'] },
    { slug: 'surgery', name: 'General Surgery', icon: '🔪', position: 10, aliases: ['general-surgery', 'general_surgery', 'gen-surg'] },
    { slug: 'obgyn', name: 'Obstetrics & Gynaecology', icon: '🤰', position: 11, aliases: ['obg', 'ob-gyn', 'ob_gyn', 'obs-gyne', 'obs-gyn', 'obg-gynae', 'obstetrics-and-gynaecology', 'obstetrics-gynaecology', 'obstetrics-and-gynecology', 'obstetrics-gynecology', 'obstetrics', 'gynaecology', 'gynecology'] },
    { slug: 'pediatrics', name: 'Pediatrics', icon: '👶', position: 12, aliases: ['paediatrics', 'peds', 'paeds'] },
    { slug: 'ophthalmology', name: 'Ophthalmology', icon: '👁️', position: 13, aliases: ['ophtha', 'ophthal'] },
    { slug: 'ent', name: 'ENT', icon: '👂', position: 14, aliases: ['otorhinolaryngology', 'otolaryngology', 'ear-nose-throat', 'e-n-t'] },
    { slug: 'orthopedics', name: 'Orthopedics', icon: '🦿', position: 15, aliases: ['orthopaedics', 'ortho', 'orthopedic', 'orthopaedic'] },
    { slug: 'dermatology', name: 'Dermatology', icon: '🩹', position: 16, aliases: ['derm', 'derma', 'dermatology-and-venereology', 'skin', 'skin-and-vd'] },
    { slug: 'psychiatry', name: 'Psychiatry', icon: '🧠', position: 17, aliases: ['psych'] },
    { slug: 'anesthesia', name: 'Anesthesia', icon: '💉', position: 18, aliases: ['anaesthesia', 'anesthesiology', 'anaesthesiology', 'anesth', 'anaesth'] },
    { slug: 'radiology', name: 'Radiology', icon: '🩻', position: 19, aliases: ['radiodiagnosis', 'radio', 'radio-diagnosis', 'radiodiagnosis-and-imaging'] },
  ];

  function normSubjSlug(v) {
    return String(v || '').trim().toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[_\s/]+/g, '-')
      .replace(/[^a-z0-9-]+/g, '')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function resolveSubjectSafe(rawValue) {
    if (typeof App.resolveSubjectForImport === 'function') {
      const res = App.resolveSubjectForImport(rawValue);
      if (res && (res.subject || res.canonical)) return res;
    }
    const raw = String(rawValue || '').trim().toLowerCase();
    const norm = normSubjSlug(raw);
    if (!raw && !norm) return { subject: null, needsCreate: false, canonical: null };
    const subjects = (App.taxonomy && App.taxonomy.subjects) || [];
    const direct = subjects.find((s) => {
      const sl = String(s.slug || '').trim().toLowerCase();
      const nm = String(s.name || '').trim().toLowerCase();
      return sl === raw || normSubjSlug(sl) === norm || nm === raw || normSubjSlug(nm) === norm;
    });
    if (direct) return { subject: direct, needsCreate: false, canonical: null };

    const canonical = FALLBACK_CANONICAL_SUBJECTS.find((c) => (
      c.slug === raw || c.slug === norm || c.name.toLowerCase() === raw || normSubjSlug(c.name) === norm ||
      (c.aliases || []).some((a) => a === raw || normSubjSlug(a) === norm)
    )) || null;
    if (!canonical) return { subject: null, needsCreate: false, canonical: null };

    const keySet = new Set([canonical.slug, normSubjSlug(canonical.name), ...(canonical.aliases || []).map(normSubjSlug)]);
    const viaAlias = subjects.find((s) => keySet.has(normSubjSlug(s.slug)) || keySet.has(normSubjSlug(s.name)));
    if (viaAlias) return { subject: viaAlias, needsCreate: false, canonical };
    return { subject: null, needsCreate: true, canonical };
  }

  async function ensureSubjectSafe(canonical) {
    if (typeof App.ensureCanonicalSubjectInDb === 'function') {
      return App.ensureCanonicalSubjectInDb(canonical);
    }
    const sb = App.ensureClient();
    const row = {
      name: canonical.name,
      slug: canonical.slug,
      icon: canonical.icon || '📘',
      position: canonical.position || 1,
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
    await App.loadTaxonomy(true);
    const refreshed = resolveSubjectSafe(canonical.slug);
    if (refreshed.subject) return refreshed.subject;
    throw (res.error || new Error(`Failed to create subject '${canonical.name}'`));
  }

  async function syncAllCanonicalSubjects() {
    await App.loadTaxonomy(true);
    const created = [];
    for (const canonical of FALLBACK_CANONICAL_SUBJECTS) {
      const resolved = resolveSubjectSafe(canonical.slug);
      if (resolved.needsCreate && resolved.canonical) {
        await ensureSubjectSafe(resolved.canonical);
        created.push(canonical.name);
      }
    }
    await App.loadTaxonomy(true);
    return created;
  }

  function openCsvImportModal(onImported) {
    let parsedValid = [];
    let existingSignatures = new Set();
    let existingPyqKeys = new Set();
    let existingStemsLoaded = false;

    const statusSelect = el('select', {}, [
      el('option', { value: 'draft', text: 'Import as Draft (review before publishing)' }),
      el('option', { value: 'live', text: 'Import directly as Live' }),
    ]);
    const skipDuplicatesCb = el('input', { type: 'checkbox', checked: true });
    const fileInput = el('input', { type: 'file', accept: '.csv,text/csv', class: 'hidden' });
    const pasteArea = el('textarea', { placeholder: 'Or paste CSV text directly here (header row + data rows)...' });
    const subjectSyncBanner = el('div', { class: 'stack-xs' });
    const previewBox = el('div', { class: 'stack-sm' });
    const importBtn = el('button', { class: 'btn btn-primary', type: 'button', text: 'Import Valid Rows', disabled: true });

    function renderSubjectSyncStatus() {
      App.clear(subjectSyncBanner);
      const missing = FALLBACK_CANONICAL_SUBJECTS.filter((c) => resolveSubjectSafe(c.slug).needsCreate);
      if (missing.length === 0) {
        subjectSyncBanner.appendChild(el('div', {
          class: 'alert alert-success',
          text: `Subjects ready: all 19 NEET PG subjects matched in Supabase (${App.taxonomy.subjects.length} total).`,
        }));
      } else {
        const syncBtn = el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: `Sync ${missing.length} Missing Subject(s) Now`,
          onclick: async () => {
            syncBtn.disabled = true;
            syncBtn.textContent = 'Syncing...';
            try {
              const created = await syncAllCanonicalSubjects();
              renderSubjectSyncStatus();
              if (pasteArea.value.trim()) validateCsv(pasteArea.value);
              App.toast(created.length ? `Created ${created.length} subject(s) in Supabase!` : 'All 19 subjects already synced.', 'success');
            } catch (err) {
              App.toast(err.message || 'Could not sync missing subjects. Check admin RLS on subjects table.', 'error');
              syncBtn.disabled = false;
              syncBtn.textContent = `Sync ${missing.length} Missing Subject(s) Now`;
            }
          },
        });
        subjectSyncBanner.appendChild(el('div', { class: 'alert alert-warning row-between' }, [
          el('span', {
            text: `${19 - missing.length}/19 NEET PG subjects found in Supabase. Missing (${missing.length}: ${missing.map((m) => m.name).join(', ')}) will be auto-created on import.`,
          }),
          syncBtn,
        ]));
      }
    }

    renderSubjectSyncStatus();

    fetchAllQuestionsForDedup()
      .then((all) => {
        const activeRows = all.filter((q) => q.status !== 'retired');
        existingSignatures = new Set(
          activeRows.map((q) => buildDupKey(q, 'stem_and_options')).filter(Boolean),
        );
        existingPyqKeys = new Set(
          activeRows.map((q) => buildPyqUniquenessKey(q)).filter(Boolean),
        );
        existingStemsLoaded = true;
        if (pasteArea.value.trim()) validateCsv(pasteArea.value);
      })
      .catch(() => {});

    function validateCsv(text) {
      App.clear(previewBox);
      parsedValid = [];
      importBtn.disabled = true;
      const matrix = App.parseCsvMatrix(text.trim());
      if (matrix.length < 2) {
        previewBox.appendChild(el('div', { class: 'alert alert-warning', text: 'Paste or upload a CSV with a header row and at least 1 question row.' }));
        return;
      }
      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const missing = CSV_HEADERS.filter((h) => !headers.includes(h));
      if (missing.length) {
        previewBox.appendChild(el('div', { class: 'alert alert-danger', text: `Missing required columns: ${missing.join(', ')}` }));
        return;
      }
      const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
      const seenInCsv = new Set();
      const seenPyqInCsv = new Set();
      const skipDups = skipDuplicatesCb.checked;
      const rows = [];
      const pendingCreateCanonicals = new Map();

      for (let i = 1; i < matrix.length; i++) {
        const cols = matrix[i];
        if (cols.every((c) => !c.trim())) continue;
        const cell = (k) => (cols[idx[k]] || '').trim();
        const errs = [];
        const sourceType = (cell('source_type') || 'original').toLowerCase();
        if (!['original', 'pyq', 'pyt'].includes(sourceType)) errs.push(`Invalid source_type '${sourceType}'`);
        const rawExamCell = cell('exam');
        const exam = normalizeExamKey(rawExamCell) || null;
        if (exam && !['neet_pg', 'inicet', 'upsc_cms'].includes(exam)) errs.push(`Invalid exam '${rawExamCell}'`);
        if (sourceType === 'pyq' && !exam) errs.push('exam required for pyq');
        const yearRaw = cell('exam_year');
        const examYear = yearRaw ? Number(yearRaw) : null;
        if (yearRaw && (!Number.isInteger(examYear) || examYear < 2000 || examYear > 2100)) errs.push('Invalid exam_year');
        if (sourceType === 'pyq' && !examYear) errs.push('exam_year required for pyq');
        const qNoRaw = cell('exam_question_no');
        const examQuestionNo = qNoRaw ? Number(qNoRaw) : null;
        if (qNoRaw && (!Number.isInteger(examQuestionNo) || examQuestionNo < 1 || examQuestionNo > 9999)) errs.push('exam_question_no must be 1–9999');
        if (sourceType === 'pyq' && !qNoRaw) errs.push('exam_question_no required for pyq');
        const rawSubjSlug = cell('subject_slug');
        const resolvedSubj = resolveSubjectSafe(rawSubjSlug);
        const subj = resolvedSubj.subject;
        const autoCreateCanonical = resolvedSubj.needsCreate ? resolvedSubj.canonical : null;
        if (!subj && !autoCreateCanonical) errs.push(`Unknown subject_slug '${rawSubjSlug}'`);
        if (autoCreateCanonical) pendingCreateCanonicals.set(autoCreateCanonical.slug, autoCreateCanonical);
        const chapSlug = cell('chapter_slug');
        const chapNorm = chapSlug ? App.slugify(chapSlug) : '';
        const prefixedChapSlug = subj && chapSlug ? `${String(subj.slug || '').toLowerCase()}-${chapSlug.toLowerCase()}` : '';
        const chap = chapSlug && subj
          ? App.taxonomy.chapters.find((c) => {
              if (c.subject_id !== subj.id) return false;
              const cs = String(c.slug || '').toLowerCase();
              return cs === chapSlug.toLowerCase() || cs === prefixedChapSlug || App.slugify(c.name || '') === chapNorm;
            })
          : null;
        if (chapSlug && !chap) errs.push(`Chapter '${chapSlug}' not found`);
        const lessonTitle = cell('lesson_title');
        const lesson = lessonTitle && subj
          ? App.taxonomy.lessons.find((l) => {
              const inScope = chap ? l.chapter_id === chap.id : App.taxonomy.chapters.some((c) => c.id === l.chapter_id && c.subject_id === subj.id);
              return inScope && l.title.toLowerCase() === lessonTitle.toLowerCase();
            })
          : null;
        if (lessonTitle && !lesson) errs.push(`Lesson '${lessonTitle}' not found`);
        const stem = cell('stem');
        const optionA = cell('option_a');
        const optionB = cell('option_b');
        const optionC = cell('option_c');
        const optionD = cell('option_d');
        const correctOption = cell('correct_option').toUpperCase();
        const explanation = cell('explanation');
        const difficulty = Number(cell('difficulty') || '2');
        const imageUrl = cell('image_url') || null;
        if (!stem) errs.push('stem required');
        if (!optionA || !optionB || !optionC || !optionD) errs.push('all 4 options required');
        if (!['A', 'B', 'C', 'D'].includes(correctOption)) errs.push('correct_option must be A-D');
        if (!explanation) errs.push('explanation required');
        if (![1, 2, 3].includes(difficulty)) errs.push('difficulty must be 1, 2, or 3');
        if (imageUrl && !App.isSafeHttpUrl(imageUrl)) errs.push('image_url must start with https://');

        const pyqCode = sourceType === 'pyq' ? formatPyqCode(exam, examYear, examQuestionNo) : null;
        const pyqUniqKey = sourceType === 'pyq'
          ? buildPyqUniquenessKey({
              source_type: sourceType,
              exam,
              exam_year: examYear,
              exam_session: cell('exam_session') || null,
              exam_question_no: examQuestionNo,
              pyq_code: pyqCode,
            })
          : '';
        const sig = buildDupKey({ stem, option_a: optionA, option_b: optionB, option_c: optionC, option_d: optionD }, 'stem_and_options');
        let duplicateReason = '';
        if (errs.length === 0) {
          if (pyqUniqKey) {
            if (existingStemsLoaded && existingPyqKeys.has(pyqUniqKey)) {
              duplicateReason = `PYQ ${pyqCode} already in Bank`;
            } else if (seenPyqInCsv.has(pyqUniqKey)) {
              duplicateReason = `Duplicate PYQ ${pyqCode} in CSV`;
            }
            seenPyqInCsv.add(pyqUniqKey);
          }
          if (!duplicateReason && sig) {
            if (existingStemsLoaded && existingSignatures.has(sig)) {
              duplicateReason = 'Already in Question Bank';
            } else if (seenInCsv.has(sig)) {
              duplicateReason = 'Duplicate in CSV';
            }
            seenInCsv.add(sig);
          }
        }

        const isSkippedDuplicate = Boolean(duplicateReason && skipDups);
        if (duplicateReason && !skipDups && /^PYQ /.test(duplicateReason)) {
          errs.push(duplicateReason);
        }
        const payload = (errs.length === 0 && !isSkippedDuplicate) ? {
          subject_id: subj ? subj.id : null,
          _autoCreateSubject: autoCreateCanonical || null,
          chapter_id: chap ? chap.id : (lesson ? lesson.chapter_id : null),
          lesson_id: lesson ? lesson.id : null,
          source_type: sourceType,
          exam,
          exam_year: examYear,
          exam_session: cell('exam_session') || null,
          exam_question_no: examQuestionNo,
          stem,
          option_a: optionA,
          option_b: optionB,
          option_c: optionC,
          option_d: optionD,
          correct_option: correctOption,
          explanation,
          difficulty,
          tags: cell('tags').split(';').map((t) => t.trim()).filter(Boolean),
          image_url: imageUrl,
          reference: cell('reference') || null,
          status: statusSelect.value,
          is_verified: false,
        } : null;

        if (payload) parsedValid.push(payload);
        rows.push({
          rowNum: i + 1,
          sourceType,
          exam,
          examYear,
          examQuestionNo,
          pyqCode,
          stem,
          errs,
          duplicateReason,
          isSkippedDuplicate,
          autoCreateSubjectName: autoCreateCanonical ? autoCreateCanonical.name : '',
        });
      }

      const errorRows = rows.filter((r) => r.errs.length > 0);
      const errorCount = errorRows.length;
      const dupSkippedCount = rows.filter((r) => r.isSkippedDuplicate).length;
      previewBox.appendChild(el('div', {
        class: `alert ${errorCount ? 'alert-warning' : 'alert-success'}`,
        text: `Validated ${rows.length} rows: ${parsedValid.length} ready to import${dupSkippedCount ? `, ${dupSkippedCount} duplicate(s) auto-skipped` : ''}, ${errorCount} with errors.`,
      }));

      if (pendingCreateCanonicals.size > 0) {
        const names = Array.from(pendingCreateCanonicals.values()).map((c) => c.name).join(', ');
        previewBox.appendChild(el('div', {
          class: 'alert alert-warning',
          text: `Will auto-create ${pendingCreateCanonicals.size} missing NEET PG subject(s) in Supabase before importing: ${names}.`,
        }));
      }

      if (errorCount > 0) {
        const reasonCounts = new Map();
        errorRows.forEach((r) => {
          r.errs.forEach((msg) => reasonCounts.set(msg, (reasonCounts.get(msg) || 0) + 1));
        });
        const summary = Array.from(reasonCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([msg, count]) => `${msg} (${count})`)
          .join(' · ');
        previewBox.appendChild(el('div', {
          class: 'alert alert-danger',
          text: `Error breakdown: ${summary}`,
        }));
      }

      // Show errored rows first so admins immediately see why any rows failed
      const previewRows = errorCount > 0
        ? [...errorRows.slice(0, 40), ...rows.filter((r) => r.errs.length === 0).slice(0, 15)]
        : rows.slice(0, 40);

      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'Row' }),
          el('th', { text: 'Type' }),
          el('th', { text: 'Stem' }),
          el('th', { text: 'Status' }),
        ])),
        el('tbody', {}, previewRows.map((r) => el('tr', {}, [
          el('td', { text: r.rowNum }),
          el('td', {}, [
            el('div', { text: `${r.sourceType}${r.exam ? ` · ${r.exam} ${r.examYear || ''}${r.examQuestionNo ? ` #${r.examQuestionNo}` : ''}` : ''}` }),
            r.pyqCode ? el('span', { class: 'badge badge-pyq mono', text: `PYQ ${r.pyqCode}`, style: { marginTop: '4px' } }) : null,
          ]),
          el('td', { class: 'stem-cell', text: r.stem.slice(0, 90) || '(empty)' }),
          el('td', {}, r.errs.length
            ? el('span', { class: 'badge badge-danger', text: r.errs.join('; ') })
            : r.isSkippedDuplicate
              ? el('span', { class: 'badge badge-draft', text: `Skipped (${r.duplicateReason})` })
              : r.autoCreateSubjectName
                ? el('span', { class: 'badge badge-live', text: `Valid (+${r.autoCreateSubjectName})` })
                : el('span', { class: 'badge badge-live', text: 'Valid' })),
        ]))),
      ]);
      previewBox.appendChild(el('div', { class: 'table-wrap' }, table));
      importBtn.disabled = parsedValid.length === 0;
      importBtn.textContent = `Import ${parsedValid.length} Valid Question${parsedValid.length === 1 ? '' : 's'}`;
    }

    const dropzone = el('div', { class: 'dropzone' }, [
      el('div', { text: '📄 Drop a .csv file here or click to choose' }),
      el('div', { class: 'muted xs', text: 'Uses the exact 19-column NEET PG Prep CSV schema · v2.4 Subject Resolver Active' }),
    ]);
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      const f = e.dataTransfer.files[0];
      if (f) f.text().then((txt) => { pasteArea.value = txt; validateCsv(txt); });
    });
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      if (f) f.text().then((txt) => { pasteArea.value = txt; validateCsv(txt); });
    });
    pasteArea.addEventListener('input', () => validateCsv(pasteArea.value));
    statusSelect.addEventListener('change', () => { if (pasteArea.value.trim()) validateCsv(pasteArea.value); });
    skipDuplicatesCb.addEventListener('change', () => { if (pasteArea.value.trim()) validateCsv(pasteArea.value); });

    const templateBtn = el('button', {
      class: 'btn btn-outline btn-sm',
      type: 'button',
      text: '⬇️ Download 19-Col Template CSV',
      onclick: () => {
        const sampleSubj = (App.taxonomy.subjects[0] && App.taxonomy.subjects[0].slug) || 'pathology';
        const sampleRows = [
          CSV_HEADERS,
          ['pyq', 'upsc_cms', '2025', '', '1', sampleSubj, '', '', 'Example PYQ stem?', 'Option A', 'Option B', 'Option C', 'Option D', 'A', 'Clear explanation here.', '2', 'high-yield;pyq', '', 'Harrison 21st ed.'],
          ['original', '', '', '', '', sampleSubj, '', '', 'Example original question?', 'Option A', 'Option B', 'Option C', 'Option D', 'B', 'Explanation for B.', '1', 'basics', '', 'Robbins'],
        ];
        const csv = sampleRows.map((r) => r.map(App.escapeCsvCell).join(',')).join('\r\n') + '\r\n';
        App.downloadText('neetpg_questions_template.csv', csv);
      },
    });

    importBtn.addEventListener('click', async () => {
      if (!parsedValid.length) return;
      importBtn.disabled = true;
      try {
        const sb = App.ensureClient();
        const ensuredBySlug = new Map();
        for (const row of parsedValid) {
          if (!row.subject_id && row._autoCreateSubject) {
            const slug = row._autoCreateSubject.slug;
            if (!ensuredBySlug.has(slug)) {
              const created = await ensureSubjectSafe(row._autoCreateSubject);
              ensuredBySlug.set(slug, created.id);
            }
          }
        }
        const batchSize = 50;
        let inserted = 0;
        for (let i = 0; i < parsedValid.length; i += batchSize) {
          const chunk = parsedValid.slice(i, i + batchSize).map((row) => {
            const { _autoCreateSubject, ...cleanRow } = row;
            const resolvedSubjectId = cleanRow.subject_id || (_autoCreateSubject ? ensuredBySlug.get(_autoCreateSubject.slug) : null);
            return { ...cleanRow, subject_id: resolvedSubjectId, status: statusSelect.value };
          });
          let chunkPayload = chunk;
          let res = await sb.from('questions').insert(chunkPayload);
          if (res.error && /chapter_id/i.test(res.error.message || '')) {
            chunkPayload = chunkPayload.map(({ chapter_id, ...rest }) => rest);
            res = await sb.from('questions').insert(chunkPayload);
          }
          if (res.error && isVerificationSchemaError(res.error)) {
            state.verificationSchemaMissing = true;
            chunkPayload = chunkPayload.map(({ is_verified, ...rest }) => rest);
            res = await sb.from('questions').insert(chunkPayload);
          }
          if (res.error) throw res.error;
          inserted += chunk.length;
        }
        App.closeModal();
        App.toast(`Imported ${inserted} questions successfully!`, 'success');
        if (onImported) onImported();
      } catch (err) {
        App.toast(err.message || 'CSV import failed.', 'error');
        importBtn.disabled = false;
      }
    });

    const body = el('div', { class: 'stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('label', { class: 'field', style: { flex: '1', minWidth: '220px' } }, [el('span', { text: 'Initial Status' }), statusSelect]),
        templateBtn,
      ]),
      subjectSyncBanner,
      el('label', { class: 'checkbox-row' }, [
        skipDuplicatesCb,
        el('span', { text: 'Auto-skip duplicates (already in Question Bank or repeated in CSV)' }),
      ]),
      fileInput,
      dropzone,
      pasteArea,
      previewBox,
    ]);

    App.openModal('Bulk CSV Import — Questions (v2.4)', body, [
      el('button', { class: 'btn btn-outline', type: 'button', text: 'Close', onclick: App.closeModal }),
      importBtn,
    ]);
  }

  App.sections.questions = async function renderQuestionsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading subjects & questions...' }));

    await App.loadTaxonomy(true);
    await Promise.all([fetchQuestions(), fetchFlashcardsCatalog()]);
    App.clear(workspace);

    const subjectById = new Map(App.taxonomy.subjects.map((s) => [s.id, s]));

    const refreshBankAfterClean = async () => {
      state.selectedIds.clear();
      state.sessionToggledIds.clear();
      await fetchQuestions();
      renderQuestionList();
    };

    // Topbar quick actions
    topbarActions.appendChild(el('button', {
      class: 'btn btn-outline',
      type: 'button',
      text: '🧹 Deduplicate PYQs',
      onclick: () => openDuplicateCleanerModal(refreshBankAfterClean, 'pyq_paper_no'),
    }));
    topbarActions.appendChild(el('button', {
      class: 'btn btn-outline',
      type: 'button',
      text: '🧹 Eliminate Duplicates',
      onclick: () => openDuplicateCleanerModal(refreshBankAfterClean, 'stem_and_options'),
    }));
    topbarActions.appendChild(el('button', {
      class: 'btn btn-outline',
      type: 'button',
      text: '📄 Bulk CSV Import',
      onclick: () => openCsvImportModal(() => renderQuestionsSection(workspace, topbarActions)),
    }));
    topbarActions.appendChild(el('button', {
      class: 'btn btn-primary',
      type: 'button',
      text: '＋ New Question',
      onclick: () => {
        state.editingId = null;
        fillForm(null);
        stemInput.focus();
      },
    }));

    // ---------- LEFT: Fast Entry / Edit Form ----------
    const formTitle = el('h3', { class: 'card-title', text: 'Quick Add Question' });
    const qCodeBadge = el('span', { class: 'badge badge-info mono hidden', text: '' });
    const pyqCodeBadge = el('span', { class: 'badge badge-pyq mono hidden', text: '' });
    const sourceSel = el('select', {}, [
      el('option', { value: 'original', text: 'Original (Lesson)' }),
      el('option', { value: 'pyq', text: 'PYQ (Previous Year Paper)' }),
      el('option', { value: 'pyt', text: 'PYT (Previous Year Topic)' }),
    ]);
    const examSel = el('select', {}, [
      el('option', { value: '', text: '— Select Exam —' }),
      el('option', { value: 'neet_pg', text: 'NEET PG (01)' }),
      el('option', { value: 'inicet', text: 'INI-CET (02)' }),
      el('option', { value: 'upsc_cms', text: 'UPSC CMS (03)' }),
    ]);
    const yearInput = el('input', { type: 'number', min: 2000, max: 2099, placeholder: '2025' });
    const sessionInput = el('input', { type: 'text', placeholder: 'Optional (e.g. Paper 1)' });
    const qNoInput = el('input', { type: 'number', min: 1, max: 9999, placeholder: '1' });
    const statusSel = el('select', {}, [
      el('option', { value: 'live', text: 'Live (visible immediately)' }),
      el('option', { value: 'draft', text: 'Draft' }),
      el('option', { value: 'reviewed', text: 'Reviewed' }),
      el('option', { value: 'retired', text: 'Retired' }),
    ]);

    const subjectSel = el('select');
    const chapterSel = el('select');
    const lessonSel = el('select');

    const stemInput = el('textarea', { placeholder: 'Type the clinical vignette or question stem...' });
    const optA = el('input', { type: 'text', placeholder: 'Option A' });
    const optB = el('input', { type: 'text', placeholder: 'Option B' });
    const optC = el('input', { type: 'text', placeholder: 'Option C' });
    const optD = el('input', { type: 'text', placeholder: 'Option D' });

    let chosenCorrect = 'A';
    const correctPills = ['A', 'B', 'C', 'D'].map((letter) => el('button', {
      type: 'button',
      class: `pill-btn ${letter === 'A' ? 'active' : ''}`,
      text: `Option ${letter}`,
      onclick: () => setCorrect(letter),
    }));
    function setCorrect(letter) {
      chosenCorrect = letter;
      correctPills.forEach((b, i) => b.classList.toggle('active', ['A', 'B', 'C', 'D'][i] === letter));
    }

    let formVerified = false;
    const formVerifyHost = el('div');
    function renderFormVerifySwitch() {
      App.clear(formVerifyHost);
      formVerifyHost.appendChild(buildVerifySwitch(
        formVerified,
        () => {
          formVerified = !formVerified;
          renderFormVerifySwitch();
        },
        { title: formVerified ? 'Verified — click to mark Not Verified' : 'Not Verified by default — click to mark Verified' },
      ));
    }
    renderFormVerifySwitch();

    const diffSel = el('select', {}, [
      el('option', { value: '1', text: '1 — Easy' }),
      el('option', { value: '2', text: '2 — Medium', selected: true }),
      el('option', { value: '3', text: '3 — Hard' }),
    ]);
    const explInput = el('textarea', { placeholder: 'High-yield explanation & key takeaway...' });
    const tagsInput = el('input', { type: 'text', placeholder: 'high-yield; 1st-year; university-exam' });
    const QUICK_TAG_PRESETS = ['1st-year', '2nd-year', '3rd-year', 'final-year', 'university-exam', 'high-yield'];
    const quickTagPresetRow = el('div', { class: 'pill-group' }, QUICK_TAG_PRESETS.map((tagName) =>
      el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        text: `+ #${tagName}`,
        onclick: () => {
          const existing = tagsInput.value.split(/[;,]/).map((t) => t.trim()).filter(Boolean);
          if (!existing.some((t) => t.toLowerCase() === tagName)) {
            existing.push(tagName);
            tagsInput.value = existing.join('; ');
          }
        },
      })
    ));
    const refInput = el('input', { type: 'text', placeholder: 'Harrison 21st ed. / Robbins' });
    const imgUrlInput = el('input', { type: 'url', placeholder: 'https://... (or upload image)' });
    const imgFileInput = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    const uploadImgBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '🖼️ Upload Image',
      onclick: () => imgFileInput.click(),
    });
    imgFileInput.addEventListener('change', async () => {
      const f = imgFileInput.files[0];
      if (!f) return;
      uploadImgBtn.disabled = true;
      uploadImgBtn.textContent = 'Uploading...';
      try {
        const url = await App.uploadToBucket('question-images', 'questions', f);
        imgUrlInput.value = url;
        App.toast('Question image uploaded!', 'success');
      } catch (err) {
        App.toast(err.message || 'Image upload failed.', 'error');
      } finally {
        uploadImgBtn.disabled = false;
        uploadImgBtn.textContent = '🖼️ Upload Image';
        imgFileInput.value = '';
      }
    });

    const pyqPreviewHint = el('div', { class: 'muted xs hidden' });
    const examMetaRow = el('div', { class: 'stack-xs' }, [
      el('div', { class: 'grid-4' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Exam' }), examSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Year' }), yearInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Question # (1–9999)' }), qNoInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Session (opt)' }), sessionInput]),
      ]),
      pyqPreviewHint,
    ]);

    function updateLivePyqPreview() {
      const isPyq = sourceSel.value === 'pyq';
      const code = isPyq ? formatPyqCode(examSel.value, yearInput.value, qNoInput.value) : null;
      if (code) {
        pyqCodeBadge.textContent = `PYQ ${code}`;
        pyqCodeBadge.classList.remove('hidden');
        pyqPreviewHint.textContent = `Unique 8-digit PYQ code: ${code}`;
        pyqPreviewHint.classList.remove('hidden');
      } else if (isPyq) {
        pyqCodeBadge.classList.add('hidden');
        pyqPreviewHint.textContent = 'Select Exam, Year (2000–2099), and Question # (1–9999) to assign the unique 8-digit PYQ code.';
        pyqPreviewHint.classList.remove('hidden');
      } else {
        pyqCodeBadge.classList.add('hidden');
        pyqPreviewHint.classList.add('hidden');
      }
    }

    function syncSourceVisibility() {
      const isExam = sourceSel.value === 'pyq' || sourceSel.value === 'pyt';
      examMetaRow.classList.toggle('hidden', !isExam);
      updateLivePyqPreview();
    }
    sourceSel.addEventListener('change', syncSourceVisibility);
    [examSel, yearInput, qNoInput].forEach((node) => {
      node.addEventListener('input', updateLivePyqPreview);
      node.addEventListener('change', updateLivePyqPreview);
    });

    function syncChapterAndLesson(selectedChap, selectedLesson) {
      const chaps = App.taxonomy.chapters.filter((c) => c.subject_id === subjectSel.value);
      buildOptionList(chapterSel, chaps, (c) => c.id, (c) => c.name, '— None (optional for PYQ) —', selectedChap);
      const lessons = chapterSel.value
        ? App.taxonomy.lessons.filter((l) => l.chapter_id === chapterSel.value)
        : [];
      buildOptionList(lessonSel, lessons, (l) => l.id, (l) => l.title, '— None —', selectedLesson);
    }

    subjectSel.addEventListener('change', () => syncChapterAndLesson('', ''));
    chapterSel.addEventListener('change', () => {
      const lessons = chapterSel.value
        ? App.taxonomy.lessons.filter((l) => l.chapter_id === chapterSel.value)
        : [];
      buildOptionList(lessonSel, lessons, (l) => l.id, (l) => l.title, '— None —', '');
    });

    // ---------- Revision Flashcards Picker (shown in Duel Review Explanations) ----------
    const fcCountBadge = el('span', { class: 'badge badge-neutral', text: '0 linked' });
    const linkedFcHost = el('div', { class: 'stack-xs' });
    const fcSearchIn = el('input', {
      type: 'search',
      placeholder: 'Search flashcards by FC-0001 or keyword to attach...',
    });
    const fcResultsHost = el('div', { class: 'stack-xs' });

    function renderLinkedFlashcards() {
      App.clear(linkedFcHost);
      const ids = state.formLinkedFlashcardIds;
      fcCountBadge.textContent = `${ids.length} linked`;
      if (!ids.length) {
        linkedFcHost.appendChild(el('div', {
          class: 'muted xs',
          text: 'No revision flashcards attached yet. Search below or quick-create a flashcard to show inside Duel question explanations.',
        }));
        return;
      }
      ids.forEach((fid, idx) => {
        const fc = state.flashcardsById.get(fid);
        const code = fc && Number(fc.flashcard_number) > 0 ? formatFlashcardCode(fc.flashcard_number) : 'FC';
        const subjName = fc && fc.subject_id && subjectById.get(fc.subject_id) ? subjectById.get(fc.subject_id).name : '';
        linkedFcHost.appendChild(el('div', {
          class: 'row-between',
          style: {
            padding: '8px 10px',
            borderRadius: '10px',
            border: '1px solid var(--border-color, rgba(148,163,184,0.3))',
            gap: '8px',
          },
        }, [
          el('div', { style: { flex: '1', minWidth: '0' } }, [
            el('div', { class: 'row', style: { gap: '6px', alignItems: 'center' } }, [
              el('span', { class: 'badge badge-info mono', text: code }),
              subjName ? el('span', { class: 'muted xs', text: subjName }) : null,
            ]),
            el('div', {
              class: 'xs',
              style: { marginTop: '4px', fontWeight: '600' },
              text: fc ? (fc.front || '').slice(0, 95) : fid,
            }),
          ]),
          el('div', { class: 'row', style: { gap: '4px' } }, [
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm',
              text: '↑',
              disabled: idx === 0,
              title: 'Move up',
              onclick: () => {
                if (idx <= 0) return;
                const copy = [...state.formLinkedFlashcardIds];
                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                state.formLinkedFlashcardIds = copy;
                renderLinkedFlashcards();
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm',
              text: '↓',
              disabled: idx === ids.length - 1,
              title: 'Move down',
              onclick: () => {
                if (idx >= ids.length - 1) return;
                const copy = [...state.formLinkedFlashcardIds];
                [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                state.formLinkedFlashcardIds = copy;
                renderLinkedFlashcards();
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-danger-soft btn-sm',
              text: '✕',
              title: 'Unlink flashcard',
              onclick: () => {
                state.formLinkedFlashcardIds = state.formLinkedFlashcardIds.filter((x) => x !== fid);
                renderLinkedFlashcards();
                renderFcPickerResults();
              },
            }),
          ]),
        ]));
      });
    }

    function renderFcPickerResults() {
      App.clear(fcResultsHost);
      const q = fcSearchIn.value.trim().toLowerCase();
      const linkedSet = new Set(state.formLinkedFlashcardIds);
      const selectedSubjId = subjectSel.value;

      const available = state.flashcardsCatalog.filter((fc) => !linkedSet.has(fc.id));
      let matches = available;
      if (q) {
        matches = available.filter((fc) => {
          const code = Number(fc.flashcard_number) > 0 ? formatFlashcardCode(fc.flashcard_number).toLowerCase() : '';
          const numStr = fc.flashcard_number != null ? String(fc.flashcard_number) : '';
          return code.includes(q) ||
            numStr === q ||
            (fc.front || '').toLowerCase().includes(q) ||
            (fc.back || '').toLowerCase().includes(q) ||
            (fc.id || '').toLowerCase().includes(q);
        });
      } else if (selectedSubjId) {
        // Show cards from same subject first when search box is empty
        matches = [
          ...available.filter((fc) => fc.subject_id === selectedSubjId),
          ...available.filter((fc) => fc.subject_id !== selectedSubjId),
        ];
      }

      const shown = matches.slice(0, 6);
      if (!shown.length) {
        if (q || state.flashcardsCatalog.length === 0) {
          fcResultsHost.appendChild(el('div', {
            class: 'muted xs',
            text: state.flashcardsCatalog.length === 0
              ? 'No flashcards exist yet. Click "+ Quick Create" above to add one.'
              : 'No matching flashcards found.',
          }));
        }
        return;
      }

      shown.forEach((fc) => {
        const code = Number(fc.flashcard_number) > 0 ? formatFlashcardCode(fc.flashcard_number) : 'FC';
        const subj = fc.subject_id ? subjectById.get(fc.subject_id) : null;
        fcResultsHost.appendChild(el('div', {
          class: 'row-between',
          style: {
            padding: '6px 10px',
            borderRadius: '8px',
            background: 'rgba(148,163,184,0.08)',
            gap: '8px',
          },
        }, [
          el('div', { style: { flex: '1', minWidth: '0' } }, [
            el('div', { class: 'xs' }, [
              el('strong', { class: 'mono', text: `${code} ` }),
              subj ? el('span', { class: 'muted', text: `· ${subj.name} ` }) : null,
              el('span', { text: (fc.front || '').slice(0, 80) }),
            ]),
          ]),
          el('button', {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            text: '+ Attach',
            onclick: () => {
              if (!state.formLinkedFlashcardIds.includes(fc.id)) {
                state.formLinkedFlashcardIds = [...state.formLinkedFlashcardIds, fc.id];
                renderLinkedFlashcards();
                renderFcPickerResults();
              }
            },
          }),
        ]));
      });
    }

    fcSearchIn.addEventListener('input', renderFcPickerResults);
    subjectSel.addEventListener('change', renderFcPickerResults);

    function openQuickCreateFlashcardModal() {
      const mSubjSel = el('select');
      buildOptionList(mSubjSel, App.taxonomy.subjects, (s) => s.id, (s) => `${s.icon || '📘'} ${s.name}`, null, subjectSel.value);
      const mRaritySel = el('select', {}, ['common', 'rare', 'epic', 'legendary'].map((r) =>
        el('option', { value: r, text: r.toUpperCase() })
      ));
      const mFrontIn = el('textarea', { placeholder: 'Front question / recall trigger...' });
      const mBackIn = el('textarea', { placeholder: 'Back high-yield answer...' });
      const mImgIn = el('input', { type: 'url', placeholder: 'https://... (optional)' });

      const createBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Create & Attach',
        onclick: async () => {
          if (!mSubjSel.value) return App.toast('Subject is required.', 'error');
          if (!mFrontIn.value.trim() || !mBackIn.value.trim()) {
            return App.toast('Front and Back are required.', 'error');
          }
          createBtn.disabled = true;
          createBtn.textContent = 'Creating...';
          try {
            const sb = App.ensureClient();
            const payload = {
              subject_id: mSubjSel.value,
              chapter_id: null,
              front: mFrontIn.value.trim(),
              back: mBackIn.value.trim(),
              rarity: mRaritySel.value,
              tags: [],
              image_url: mImgIn.value.trim() || null,
              is_published: true,
            };
            let res = await sb.from('flashcards').insert([payload]).select();
            if (res.error && /is_published/i.test(res.error.message || '')) {
              const { is_published, ...rest } = payload;
              res = await sb.from('flashcards').insert([{ ...rest, published: is_published }]).select();
            }
            if (res.error) throw res.error;
            const created = (res.data || [])[0];
            if (created) {
              state.flashcardsCatalog.push(created);
              state.flashcardsById.set(created.id, created);
              if (!state.formLinkedFlashcardIds.includes(created.id)) {
                state.formLinkedFlashcardIds = [...state.formLinkedFlashcardIds, created.id];
              }
            }
            App.closeModal();
            renderLinkedFlashcards();
            renderFcPickerResults();
            const code = created && Number(created.flashcard_number) > 0 ? formatFlashcardCode(created.flashcard_number) : 'Flashcard';
            App.toast(`${code} created & attached to this question!`, 'success');
          } catch (err) {
            App.toast(err.message || 'Could not create flashcard.', 'error');
            createBtn.disabled = false;
            createBtn.textContent = 'Create & Attach';
          }
        },
      });

      App.openModal('Quick Create Revision Flashcard', el('div', { class: 'stack-sm' }, [
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Subject *' }), mSubjSel]),
          el('label', { class: 'field' }, [el('span', { text: 'Rarity' }), mRaritySel]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Front *' }), mFrontIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Back *' }), mBackIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Image URL (optional)' }), mImgIn]),
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        createBtn,
      ]);
    }

    const revisionFlashcardsBox = el('div', {
      class: 'stack-sm',
      style: {
        padding: '12px',
        borderRadius: '12px',
        border: '1px dashed var(--border-color, rgba(148,163,184,0.45))',
      },
    }, [
      el('div', { class: 'row-between', style: { gap: '8px', flexWrap: 'wrap' } }, [
        el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, [
          el('span', { style: { fontWeight: '600', fontSize: '13px' }, text: '🃏 Revision Flashcards (Duel Explanations)' }),
          fcCountBadge,
        ]),
        el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: '+ Quick Create',
          onclick: openQuickCreateFlashcardModal,
        }),
      ]),
      linkedFcHost,
      fcSearchIn,
      fcResultsHost,
    ]);

    function fillForm(q) {
      buildOptionList(subjectSel, App.taxonomy.subjects, (s) => s.id, (s) => `${s.icon || '📘'} ${s.name}`, '— Select Subject —', q ? q.subject_id : state.sticky.subjectId);
      if (q) {
        state.editingId = q.id;
        state.editingVerifiedAt = q.verified_at || null;
        state.editingVerifiedBy = q.verified_by || null;
        formVerified = Boolean(q.is_verified);
        formTitle.textContent = 'Edit Question';
        if (Number(q.question_number) > 0) {
          qCodeBadge.textContent = formatQuestionCode(q.question_number);
          qCodeBadge.title = q.id;
          qCodeBadge.classList.remove('hidden');
        } else {
          qCodeBadge.classList.add('hidden');
        }
        sourceSel.value = q.source_type || 'original';
        examSel.value = q.exam ? normalizeExamKey(q.exam) : '';
        yearInput.value = q.exam_year || '';
        sessionInput.value = q.exam_session || '';
        qNoInput.value = q.exam_question_no || '';
        statusSel.value = q.status || 'draft';
        syncChapterAndLesson(q.chapter_id || '', q.lesson_id || '');
        stemInput.value = q.stem || '';
        optA.value = q.option_a || '';
        optB.value = q.option_b || '';
        optC.value = q.option_c || '';
        optD.value = q.option_d || '';
        setCorrect((q.correct_option || 'A').toUpperCase());
        diffSel.value = String(q.difficulty || 2);
        explInput.value = q.explanation || '';
        tagsInput.value = Array.isArray(q.tags) ? q.tags.join('; ') : '';
        refInput.value = q.reference || '';
        imgUrlInput.value = q.image_url || '';
        state.formLinkedFlashcardIds = [...(state.questionFlashcardsByQId.get(q.id) || [])];
      } else {
        state.editingId = null;
        state.editingVerifiedAt = null;
        state.editingVerifiedBy = null;
        formVerified = false;
        formTitle.textContent = 'Quick Add Question';
        qCodeBadge.classList.add('hidden');
        sourceSel.value = state.sticky.sourceType;
        examSel.value = state.sticky.exam;
        yearInput.value = state.sticky.examYear;
        sessionInput.value = state.sticky.examSession;
        qNoInput.value = state.sticky.nextQNo;
        statusSel.value = 'live';
        syncChapterAndLesson(state.sticky.chapterId, state.sticky.lessonId);
        stemInput.value = '';
        optA.value = '';
        optB.value = '';
        optC.value = '';
        optD.value = '';
        setCorrect('A');
        diffSel.value = '2';
        explInput.value = '';
        tagsInput.value = '';
        refInput.value = '';
        imgUrlInput.value = '';
        state.formLinkedFlashcardIds = [];
      }
      renderFormVerifySwitch();
      syncSourceVisibility();
      renderLinkedFlashcards();
      renderFcPickerResults();
    }

    async function handleSave(addAnother) {
      const sourceType = sourceSel.value;
      const subjectId = subjectSel.value;
      const exam = normalizeExamKey(examSel.value) || null;
      const examYear = yearInput.value ? Number(yearInput.value) : null;
      const examQuestionNo = qNoInput.value ? Number(qNoInput.value) : null;
      const stem = stemInput.value.trim();
      const explanation = explInput.value.trim();

      if (!subjectId) return App.toast('Please select a Subject.', 'error');
      if (sourceType === 'pyq' && (!exam || !examYear || !examQuestionNo)) {
        return App.toast('PYQ questions require Exam, Year, and Question # (1–9999).', 'error');
      }
      if (examQuestionNo !== null && (!Number.isInteger(examQuestionNo) || examQuestionNo < 1 || examQuestionNo > 9999)) {
        return App.toast('Question # must be an integer between 1 and 9999.', 'error');
      }
      if (!stem || !optA.value.trim() || !optB.value.trim() || !optC.value.trim() || !optD.value.trim()) {
        return App.toast('Stem and all 4 options (A–D) are required.', 'error');
      }
      if (!explanation) return App.toast('Explanation is required.', 'error');
      const imgUrl = imgUrlInput.value.trim() || null;
      if (imgUrl && !App.isSafeHttpUrl(imgUrl)) return App.toast('Image URL must start with https://', 'error');

      const nowIso = new Date().toISOString();
      const payload = {
        subject_id: subjectId,
        chapter_id: chapterSel.value || null,
        lesson_id: lessonSel.value || null,
        source_type: sourceType,
        exam: sourceType === 'original' ? null : exam,
        exam_year: sourceType === 'original' ? null : examYear,
        exam_session: sourceType === 'original' ? null : (sessionInput.value.trim() || null),
        exam_question_no: sourceType === 'original' ? null : examQuestionNo,
        stem,
        option_a: optA.value.trim(),
        option_b: optB.value.trim(),
        option_c: optC.value.trim(),
        option_d: optD.value.trim(),
        correct_option: chosenCorrect,
        explanation,
        difficulty: Number(diffSel.value) || 2,
        tags: tagsInput.value.split(/[;,]/).map((t) => t.trim()).filter(Boolean),
        image_url: imgUrl,
        reference: refInput.value.trim() || null,
        status: statusSel.value,
        is_verified: Boolean(formVerified),
        verified_at: formVerified ? (state.editingVerifiedAt || nowIso) : null,
        verified_by: formVerified ? (state.editingVerifiedBy || (App.user ? App.user.id : null)) : null,
      };

      saveBtn.disabled = true;
      saveNextBtn.disabled = true;
      try {
        if (sourceType === 'pyq' && exam && examYear && examQuestionNo && statusSel.value !== 'retired') {
          const candidateCode = formatPyqCode(exam, examYear, examQuestionNo);
          const candidateKey = buildPyqUniquenessKey({
            source_type: sourceType,
            exam,
            exam_year: examYear,
            exam_session: sessionInput.value.trim() || null,
            exam_question_no: examQuestionNo,
            pyq_code: candidateCode,
          });
          const localPyqDup = candidateKey
            ? state.questions.find((q) => q.id !== state.editingId && q.status !== 'retired' && buildPyqUniquenessKey(q) === candidateKey)
            : null;
          if (localPyqDup) {
            return App.toast(
              `PYQ ${candidateCode} already exists (${formatQuestionCode(localPyqDup.question_number)}). Use Deduplicate PYQs or edit that question.`,
              'error',
            );
          }
          try {
            const sb = App.ensureClient();
            const { data: conflict } = await sb.rpc('admin_find_pyq_code_conflict', {
              p_exam: exam,
              p_exam_year: examYear,
              p_exam_question_no: examQuestionNo,
              p_exclude_id: state.editingId || null,
            });
            if (conflict && conflict.conflict) {
              const sameSession = exam === 'neet_pg' ||
                String(conflict.existing_session || '').trim().toLowerCase() === String(sessionInput.value || '').trim().toLowerCase();
              if (sameSession) {
                return App.toast(
                  `PYQ ${conflict.pyq_code || candidateCode} already exists (${conflict.existing_question_code || conflict.existing_id}).`,
                  'error',
                );
              }
            }
          } catch (_) {
            // Fall through if RPC is not installed yet; Postgres unique index will enforce if present
          }
        }
        if (!state.editingId) {
          const stemNorm = normalizeDupText(stem);
          const localDup = state.questions.find((q) => q.status !== 'retired' && normalizeDupText(q.stem) === stemNorm);
          let dupMatch = localDup;
          if (!dupMatch && stemNorm.length >= 12) {
            const snippet = stem.trim().slice(0, 60).replace(/[%_]/g, '');
            const sb = App.ensureClient();
            const { data: candidates } = await sb
              .from('questions')
              .select('id, stem, status')
              .neq('status', 'retired')
              .ilike('stem', `%${snippet}%`)
              .limit(10);
            dupMatch = (candidates || []).find((q) => normalizeDupText(q.stem) === stemNorm) || null;
          }
          if (dupMatch) {
            const proceed = window.confirm(
              `Duplicate detected: an active (${dupMatch.status}) question with this exact stem already exists in the bank.\n\nSave anyway?`,
            );
            if (!proceed) return;
          }
        }
        const savedRow = await saveQuestionPayload(payload, state.editingId);
        if (savedRow && savedRow.id && (state.editingId || state.formLinkedFlashcardIds.length > 0)) {
          try {
            await saveQuestionFlashcards(savedRow.id, state.formLinkedFlashcardIds);
          } catch (linkErr) {
            App.toast(linkErr.message || 'Question saved, but flashcard links could not be updated.', 'error');
          }
        }
        // Save sticky metadata for lightning-fast batch entry
        state.sticky = {
          sourceType,
          exam: exam || '',
          examYear: examYear ? String(examYear) : '',
          examSession: sessionInput.value.trim(),
          subjectId,
          chapterId: chapterSel.value || '',
          lessonId: lessonSel.value || '',
          nextQNo: examQuestionNo ? String(examQuestionNo + 1) : '',
        };
        const savedCode = savedRow && Number(savedRow.question_number) > 0 ? ` (${formatQuestionCode(savedRow.question_number)})` : '';
        const savedPyq = savedRow && getQuestionPyqCode(savedRow) ? ` [PYQ ${getQuestionPyqCode(savedRow)}]` : '';
        App.toast(state.editingId ? `Question updated${savedCode}${savedPyq}!` : `Question saved${savedCode}${savedPyq}!`, 'success');
        await fetchQuestions();
        renderQuestionList();
        if (addAnother || !state.editingId) {
          fillForm(null);
          stemInput.focus();
        } else {
          if (savedRow && Number(savedRow.question_number) > 0) {
            qCodeBadge.textContent = formatQuestionCode(savedRow.question_number);
            qCodeBadge.classList.remove('hidden');
          }
          updateLivePyqPreview();
        }
      } catch (err) {
        const msg = /questions_pyq_code_active_uidx|pyq_code|23505/i.test(`${err.code || ''} ${err.message || ''}`)
          ? 'Duplicate 8-digit PYQ code: a question with this Exam, Year & Q# already exists.'
          : (err.message || 'Could not save question.');
        App.toast(msg, 'error');
      } finally {
        saveBtn.disabled = false;
        saveNextBtn.disabled = false;
      }
    }

    const saveBtn = el('button', { type: 'button', class: 'btn btn-outline', text: 'Save', onclick: () => handleSave(false) });
    const saveNextBtn = el('button', { type: 'button', class: 'btn btn-primary', text: 'Save & Add Next (Ctrl+Enter)', onclick: () => handleSave(true) });

    const formCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, [
          formTitle,
          qCodeBadge,
          pyqCodeBadge,
        ]),
        el('div', { class: 'row' }, [
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: '+ Subject',
            onclick: () => openQuickCreateTaxonomyModal('subject', null, (created) => {
              state.sticky.subjectId = created ? created.id : state.sticky.subjectId;
              fillForm(null);
            }),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: '+ Chapter',
            onclick: () => {
              if (!subjectSel.value) return App.toast('Select a subject first.', 'error');
              openQuickCreateTaxonomyModal('chapter', subjectSel.value, (created) => {
                syncChapterAndLesson(created ? created.id : '', '');
              });
            },
          }),
        ]),
      ]),
      el('div', { class: 'grid-3' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Source Type' }), sourceSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Subject *' }), subjectSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Status' }), statusSel]),
      ]),
      examMetaRow,
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Chapter (optional)' }), chapterSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Lesson (optional)' }), lessonSel]),
      ]),
      el('label', { class: 'field' }, [el('span', { text: 'Question Stem *' }), stemInput]),
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Option A *' }), optA]),
        el('label', { class: 'field' }, [el('span', { text: 'Option B *' }), optB]),
        el('label', { class: 'field' }, [el('span', { text: 'Option C *' }), optC]),
        el('label', { class: 'field' }, [el('span', { text: 'Option D *' }), optD]),
      ]),
      el('div', { class: 'row-between' }, [
        el('div', { class: 'stack-xs' }, [
          el('span', { class: 'muted xs', text: 'Correct Option *' }),
          el('div', { class: 'pill-group' }, correctPills),
        ]),
        el('label', { class: 'field', style: { minWidth: '160px' } }, [el('span', { text: 'Difficulty' }), diffSel]),
      ]),
      el('label', { class: 'field' }, [el('span', { text: 'Explanation *' }), explInput]),
      revisionFlashcardsBox,
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Tags (semicolon or comma)' }), tagsInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Reference' }), refInput]),
      ]),
      el('div', { class: 'stack-xs' }, [
        el('span', { class: 'muted xs', text: 'Quick MBBS Year & University Tags:' }),
        quickTagPresetRow,
      ]),
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { flex: '1', minWidth: '200px' } }, [el('span', { text: 'Image URL (optional)' }), imgUrlInput]),
        imgFileInput,
        uploadImgBtn,
      ]),
      el('div', { class: 'row-between' }, [
        el('div', { class: 'row' }, [
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Reset Form', onclick: () => fillForm(null) }),
          formVerifyHost,
        ]),
        el('div', { class: 'row' }, [saveBtn, saveNextBtn]),
      ]),
    ]);

    formCard.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave(true);
      }
    });

    // ---------- RIGHT: Filterable Bank & Bulk Actions ----------
    const fSource = el('select', {}, [
      el('option', { value: '', text: 'All Types' }),
      el('option', { value: 'original', text: 'Original' }),
      el('option', { value: 'pyq', text: 'PYQ' }),
      el('option', { value: 'pyt', text: 'PYT' }),
    ]);
    const fExam = el('select', {}, [
      el('option', { value: '', text: 'All Exams' }),
      el('option', { value: 'neet_pg', text: 'NEET PG' }),
      el('option', { value: 'inicet', text: 'INI-CET' }),
      el('option', { value: 'upsc_cms', text: 'UPSC CMS' }),
    ]);
    const fStatus = el('select', {}, [
      el('option', { value: '', text: 'All Statuses' }),
      el('option', { value: 'draft', text: 'Draft' }),
      el('option', { value: 'reviewed', text: 'Reviewed' }),
      el('option', { value: 'live', text: 'Live' }),
      el('option', { value: 'retired', text: 'Retired' }),
    ]);
    const fSubject = el('select', {});
    buildOptionList(fSubject, App.taxonomy.subjects, (s) => s.id, (s) => s.name, 'All Subjects', state.filters.subjectId);
    const fYear = el('input', { type: 'number', placeholder: 'Year', style: { width: '92px' } });
    const fVerified = el('select', {}, [
      el('option', { value: 'all', text: 'All Verification' }),
      el('option', { value: 'unverified', text: 'Not Verified Only' }),
      el('option', { value: 'verified', text: 'Verified Only' }),
    ]);
    fVerified.value = state.filters.verified || 'all';
    const fSort = el('select', {}, [
      el('option', { value: 'newest', text: 'Sort: Newest First' }),
      el('option', { value: 'unverified_first', text: 'Sort: Unverified First' }),
      el('option', { value: 'exam_qno', text: 'Sort: Exam Year & Q#' }),
    ]);
    fSort.value = state.filters.sortBy || 'newest';
    const fSearch = el('input', { type: 'search', placeholder: 'Search PYQ 01240001, Q-0012, Q#, stem, or UUID...' });
    const fTagSearch = el('input', { type: 'search', placeholder: 'Filter by tag (e.g. high-yield, 1st-year, university-exam)...' });
    const verifyBarHost = el('div', { class: 'verify-filter-bar' });
    const schemaWarningHost = el('div');
    const tagChipsBar = el('div', { class: 'pill-group' });
    const listWrap = el('div', { class: 'stack-sm' });
    const bulkBar = el('div', { class: 'row hidden' });

    function renderVerifyBar() {
      App.clear(schemaWarningHost);
      if (state.verificationSchemaMissing) {
        schemaWarningHost.appendChild(el('div', {
          class: 'alert alert-warning',
          text: 'Verification tracking column not found in Supabase yet. Run supabase/question_verification_flag.sql in your Supabase Dashboard SQL Editor to persist Verified / Not Verified toggles.',
        }));
      }

      App.clear(verifyBarHost);
      const counts = state.verificationCounts || {};
      const fmtCount = (n) => (typeof n === 'number' ? ` (${n})` : '');
      const pills = [
        ['all', `All${fmtCount(counts.all)}`],
        ['unverified', `⏳ Unverified${fmtCount(counts.unverified)}`],
        ['verified', `✅ Verified${fmtCount(counts.verified)}`],
      ];
      const pillGroup = el('div', { class: 'pill-group' }, pills.map(([val, label]) =>
        el('button', {
          type: 'button',
          class: `pill-btn ${state.filters.verified === val ? 'active' : ''}`,
          text: label,
          onclick: () => {
            state.filters.verified = val;
            fVerified.value = val;
            applyFilters();
          },
        }),
      ));
      const refreshBtn = el('button', {
        type: 'button',
        class: 'btn btn-ghost btn-sm',
        text: '↻ Refresh Queue',
        onclick: () => applyFilters(),
      });
      verifyBarHost.appendChild(pillGroup);
      verifyBarHost.appendChild(refreshBtn);
    }

    async function applyFilters(resetPage = true) {
      state.filters.sourceType = fSource.value;
      state.filters.exam = fExam.value;
      state.filters.subjectId = fSubject.value;
      state.filters.status = fStatus.value;
      state.filters.verified = fVerified.value;
      state.filters.sortBy = fSort.value;
      state.filters.year = fYear.value.trim();
      if (resetPage) state.page = 0;
      state.selectedIds.clear();
      state.sessionToggledIds.clear();
      try {
        await fetchQuestions();
        renderQuestionList();
      } catch (err) {
        App.toast(err.message || 'Filter failed.', 'error');
      }
    }

    [fSource, fExam, fSubject, fStatus, fVerified, fSort].forEach((sel) => sel.addEventListener('change', () => applyFilters(true)));
    fYear.addEventListener('change', () => applyFilters(true));
    fSearch.addEventListener('input', () => {
      state.filters.search = fSearch.value.trim().toLowerCase();
      renderQuestionList();
    });
    let tagFetchTimer = null;
    fTagSearch.addEventListener('input', () => {
      state.filters.tagSearch = fTagSearch.value.trim().toLowerCase();
      renderQuestionList();
      clearTimeout(tagFetchTimer);
      tagFetchTimer = setTimeout(async () => {
        try {
          if (state.filters.tagSearch && state.questions.length <= 250) {
            await fetchQuestions();
            renderQuestionList();
          }
        } catch (_) {
          // Non-fatal; local filtering already ran
        }
      }, 260);
    });

    async function bulkUpdateStatus(nextStatus) {
      const ids = Array.from(state.selectedIds);
      if (!ids.length) return;
      try {
        const sb = App.ensureClient();
        const { error } = await sb.from('questions').update({
          status: nextStatus,
          reviewed_by: App.user.id,
          reviewed_at: new Date().toISOString(),
        }).in('id', ids);
        if (error) throw error;
        state.selectedIds.clear();
        App.toast(`Updated ${ids.length} question(s) to ${nextStatus}.`, 'success');
        await fetchQuestions();
        renderQuestionList();
      } catch (err) {
        App.toast(err.message || 'Bulk update failed.', 'error');
      }
    }

    async function bulkUpdateVerified(nextVerified) {
      const ids = Array.from(state.selectedIds);
      if (!ids.length) return;
      try {
        await persistQuestionsVerified(ids, nextVerified);
        state.selectedIds.clear();
        App.toast(`Marked ${ids.length} question(s) as ${nextVerified ? 'Verified' : 'Not Verified'}.`, 'success');
        await fetchQuestions();
        renderQuestionList();
      } catch (err) {
        App.toast(err.message || 'Bulk verification update failed.', 'error');
      }
    }

    function updateBulkBar() {
      App.clear(bulkBar);
      const n = state.selectedIds.size;
      bulkBar.classList.toggle('hidden', n === 0);
      if (!n) return;
      bulkBar.appendChild(el('span', { class: 'badge badge-info', text: `${n} selected` }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '✅ Mark Verified', onclick: () => bulkUpdateVerified(true) }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-outline', text: '⏳ Mark Unverified', onclick: () => bulkUpdateVerified(false) }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Publish Live', onclick: () => bulkUpdateStatus('live') }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-outline', text: 'Mark Reviewed', onclick: () => bulkUpdateStatus('reviewed') }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-danger-soft', text: 'Retire', onclick: () => bulkUpdateStatus('retired') }));
    }

    function renderTagChips() {
      App.clear(tagChipsBar);
      const counts = new Map();
      state.questions.forEach((q) => {
        if (!Array.isArray(q.tags)) return;
        q.tags.forEach((t) => {
          const clean = String(t || '').trim();
          if (!clean) return;
          const key = clean.toLowerCase();
          const prev = counts.get(key) || { label: clean, count: 0 };
          prev.count += 1;
          counts.set(key, prev);
        });
      });
      const topTags = Array.from(counts.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 12);

      if (!topTags.length) return;
      if (state.filters.tagSearch) {
        tagChipsBar.appendChild(el('button', {
          type: 'button',
          class: 'pill-btn',
          text: '✕ Clear tag filter',
          onclick: () => {
            fTagSearch.value = '';
            state.filters.tagSearch = '';
            renderQuestionList();
          },
        }));
      }
      topTags.forEach(([key, info]) => {
        const isActive = state.filters.tagSearch === key;
        tagChipsBar.appendChild(el('button', {
          type: 'button',
          class: `pill-btn ${isActive ? 'active' : ''}`,
          text: `#${info.label} (${info.count})`,
          onclick: async () => {
            const next = isActive ? '' : info.label;
            fTagSearch.value = next;
            state.filters.tagSearch = next.toLowerCase();
            if (next && state.questions.length <= 250) {
              try { await fetchQuestions(); } catch (_) {}
            }
            renderQuestionList();
          },
        }));
      });
    }

    function renderQuestionList() {
      App.clear(listWrap);
      renderVerifyBar();
      updateBulkBar();
      renderTagChips();
      const term = state.filters.search;
      const tagTerms = state.filters.tagSearch
        .split(/[,;]+/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const filtered = state.questions.filter((q) => {
        if (state.filters.verified === 'unverified' && q.is_verified === true && !state.sessionToggledIds.has(q.id)) {
          return false;
        }
        if (state.filters.verified === 'verified' && !q.is_verified && !state.sessionToggledIds.has(q.id)) {
          return false;
        }
        const tagsArr = Array.isArray(q.tags) ? q.tags.map((t) => String(t || '').toLowerCase()) : [];
        if (tagTerms.length > 0) {
          const allTagsMatched = tagTerms.every((tt) => tagsArr.some((qt) => qt.includes(tt)));
          if (!allTagsMatched) return false;
        }
        if (!term) return true;
        const qCode = Number(q.question_number) > 0 ? formatQuestionCode(q.question_number).toLowerCase() : '';
        const pyqCode = (getQuestionPyqCode(q) || '').toLowerCase();
        const qNum = q.question_number != null ? String(q.question_number) : '';
        const examQNo = q.exam_question_no != null ? String(q.exam_question_no) : '';
        return (pyqCode && (`pyq ${pyqCode}`.includes(term) || pyqCode.includes(term))) ||
          qCode.includes(term) ||
          qNum === term ||
          examQNo === term ||
          (q.id || '').toLowerCase().includes(term) ||
          (q.stem || '').toLowerCase().includes(term) ||
          (q.explanation || '').toLowerCase().includes(term) ||
          (q.reference || '').toLowerCase().includes(term) ||
          tagsArr.some((qt) => qt.includes(term));
      });

      const hasSearch = Boolean(state.filters.tagSearch || state.filters.search);
      const totalPages = Math.max(1, Math.ceil((state.totalFilteredCount || filtered.length) / state.pageSize));
      const rangeStart = hasSearch ? 1 : (state.page * state.pageSize + 1);
      const rangeEnd = hasSearch ? filtered.length : (state.page * state.pageSize + filtered.length);
      const summaryText = hasSearch
        ? `Showing ${filtered.length} matching question(s) (scanned up to 1000)`
        : filtered.length > 0
          ? `Showing ${rangeStart}–${rangeEnd} of ${state.totalFilteredCount || filtered.length} question(s)`
          : 'Showing 0 question(s)';

      const paginationControls = (!hasSearch && totalPages > 1)
        ? el('div', { class: 'row' }, [
            el('button', {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              text: '← Prev',
              disabled: state.page <= 0,
              onclick: () => {
                if (state.page > 0) {
                  state.page -= 1;
                  applyFilters(false);
                }
              },
            }),
            el('span', { class: 'muted xs', text: `Page ${state.page + 1} / ${totalPages}` }),
            el('button', {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              text: 'Next →',
              disabled: state.page + 1 >= totalPages,
              onclick: () => {
                if (state.page + 1 < totalPages) {
                  state.page += 1;
                  applyFilters(false);
                }
              },
            }),
          ])
        : null;

      listWrap.appendChild(el('div', { class: 'row-between' }, [
        el('div', { class: 'muted xs', text: summaryText }),
        paginationControls,
      ]));
      if (!filtered.length) {
        listWrap.appendChild(el('div', {
          class: 'card muted',
          text: state.filters.verified === 'unverified'
            ? 'All questions matching your current filters are verified!'
            : 'No questions match the current filters.',
        }));
        return;
      }

      const selectAllCb = el('input', {
        type: 'checkbox',
        checked: filtered.length > 0 && filtered.every((q) => state.selectedIds.has(q.id)),
        onchange: () => {
          if (selectAllCb.checked) filtered.forEach((q) => state.selectedIds.add(q.id));
          else filtered.forEach((q) => state.selectedIds.delete(q.id));
          renderQuestionList();
        },
      });

      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', {}, selectAllCb),
          el('th', { text: 'Question' }),
          el('th', { text: 'Verified' }),
          el('th', { text: 'Status' }),
          el('th', { text: 'Actions' }),
        ])),
        el('tbody', {}, filtered.map((q) => {
          const subj = subjectById.get(q.subject_id);
          const meta = [
            (q.source_type || 'original').toUpperCase(),
            q.exam ? `${q.exam.toUpperCase()} ${q.exam_year || ''}`.trim() : null,
            q.exam_question_no ? `#${q.exam_question_no}` : null,
            subj ? subj.name : null,
            `Ans: ${q.correct_option}`,
          ].filter(Boolean).join(' · ');

          const cb = el('input', {
            type: 'checkbox',
            checked: state.selectedIds.has(q.id),
            onchange: () => {
              if (cb.checked) state.selectedIds.add(q.id);
              else state.selectedIds.delete(q.id);
              updateBulkBar();
            },
          });

          const rowTags = Array.isArray(q.tags) ? q.tags.filter(Boolean) : [];
          const tagBadgesNode = rowTags.length
            ? el('div', { class: 'row', style: { marginTop: '6px', gap: '4px' } }, rowTags.slice(0, 6).map((tag) =>
                el('button', {
                  type: 'button',
                  class: 'badge badge-neutral',
                  style: { cursor: 'pointer', textTransform: 'none' },
                  text: `#${tag}`,
                  onclick: async () => {
                    fTagSearch.value = tag;
                    state.filters.tagSearch = String(tag).toLowerCase();
                    if (state.questions.length <= 250) {
                      try { await fetchQuestions(); } catch (_) {}
                    }
                    renderQuestionList();
                  },
                })
              ))
            : null;

          const verifyCellHost = el('div', { class: 'stack-xs' });
          let toggling = false;
          function renderRowVerifyCell() {
            App.clear(verifyCellHost);
            const verified = Boolean(q.is_verified);
            const verifiedDate = verified && q.verified_at ? String(q.verified_at).slice(0, 10) : '';
            verifyCellHost.appendChild(buildVerifySwitch(
              verified,
              async () => {
                if (toggling) return;
                const prevVerified = Boolean(q.is_verified);
                const prevAt = q.verified_at || null;
                const prevBy = q.verified_by || null;
                const nextVerified = !prevVerified;

                toggling = true;
                q.is_verified = nextVerified;
                state.sessionToggledIds.add(q.id);
                renderRowVerifyCell();
                try {
                  const savedMeta = await persistQuestionsVerified([q.id], nextVerified);
                  q.verified_at = savedMeta.verifiedAt;
                  q.verified_by = savedMeta.verifiedBy;
                  if (state.editingId === q.id) {
                    formVerified = nextVerified;
                    state.editingVerifiedAt = q.verified_at;
                    state.editingVerifiedBy = q.verified_by;
                    renderFormVerifySwitch();
                  }
                  await fetchVerificationCounts();
                  renderVerifyBar();
                  App.toast(nextVerified ? 'Marked as Verified!' : 'Marked as Not Verified.', 'success');
                } catch (err) {
                  q.is_verified = prevVerified;
                  q.verified_at = prevAt;
                  q.verified_by = prevBy;
                  App.toast(err.message || 'Could not update verification status.', 'error');
                } finally {
                  toggling = false;
                  renderRowVerifyCell();
                }
              },
              {
                busy: toggling,
                title: verified
                  ? `Verified${verifiedDate ? ` on ${verifiedDate}` : ''} — click to unverify`
                  : 'Not Verified — click to mark Verified',
              },
            ));
            if (verifiedDate) {
              verifyCellHost.appendChild(el('span', { class: 'muted xs', text: `On ${verifiedDate}` }));
            }
          }
          renderRowVerifyCell();

          const qCode = Number(q.question_number) > 0 ? formatQuestionCode(q.question_number) : null;
          const pyqCode = getQuestionPyqCode(q);
          const linkedFcIds = state.questionFlashcardsByQId.get(q.id) || [];

          return el('tr', {}, [
            el('td', {}, cb),
            el('td', { class: 'stem-cell' }, [
              el('div', { class: 'row', style: { gap: '6px', marginBottom: '4px', flexWrap: 'wrap' } }, [
                qCode ? el('span', { class: 'badge badge-info mono', text: qCode, title: q.id }) : null,
                pyqCode ? el('span', { class: 'badge badge-pyq mono', text: `PYQ ${pyqCode}`, title: 'Unique 8-digit PYQ code' }) : null,
                linkedFcIds.length > 0
                  ? el('span', { class: 'badge badge-live', text: `🃏 ${linkedFcIds.length} card${linkedFcIds.length > 1 ? 's' : ''}` })
                  : null,
              ]),
              el('div', { text: (q.stem || '').slice(0, 140) + ((q.stem || '').length > 140 ? '…' : '') }),
              el('div', { class: 'muted xs', style: { marginTop: '4px' }, text: meta }),
              tagBadgesNode,
            ]),
            el('td', {}, verifyCellHost),
            el('td', {}, el('span', { class: `badge badge-${q.status || 'draft'}`, text: q.status || 'draft' })),
            el('td', {}, el('div', { class: 'row' }, [
              el('button', {
                type: 'button',
                class: 'btn btn-outline btn-sm',
                text: 'Edit',
                onclick: () => {
                  fillForm(q);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                },
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-danger-soft btn-sm',
                text: 'Del',
                onclick: async () => {
                  if (!window.confirm('Delete this question permanently?')) return;
                  const sb = App.ensureClient();
                  const { error } = await sb.from('questions').delete().eq('id', q.id);
                  if (error) return App.toast(error.message, 'error');
                  App.toast('Question deleted.', 'success');
                  await fetchQuestions();
                  renderQuestionList();
                },
              }),
            ])),
          ]);
        })),
      ]);

      listWrap.appendChild(el('div', { class: 'table-wrap' }, table));
    }

    const bankCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('h3', { class: 'card-title', text: 'Question Bank' }),
        el('div', { class: 'row' }, [
          el('button', {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            text: '🧹 Deduplicate PYQs',
            onclick: () => openDuplicateCleanerModal(refreshBankAfterClean, 'pyq_paper_no'),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            text: '🧹 Find & Eliminate Duplicates',
            onclick: () => openDuplicateCleanerModal(refreshBankAfterClean, 'stem_and_options'),
          }),
        ]),
      ]),
      schemaWarningHost,
      verifyBarHost,
      el('div', { class: 'row' }, [fSource, fExam, fSubject, fYear, fStatus, fVerified, fSort]),
      el('div', { class: 'grid-2' }, [fSearch, fTagSearch]),
      tagChipsBar,
      bulkBar,
      listWrap,
    ]);

    workspace.appendChild(el('div', { class: 'split-pane' }, [formCard, bankCard]));
    fillForm(null);
    renderQuestionList();
  };
})();
