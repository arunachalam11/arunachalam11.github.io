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
    editingId: null,
    filters: { sourceType: '', exam: '', year: '', subjectId: '', status: '', search: '' },
    sticky: { sourceType: 'pyq', exam: 'upsc_cms', examYear: String(new Date().getFullYear()), examSession: '', subjectId: '', chapterId: '', lessonId: '', nextQNo: '' },
  };

  async function fetchQuestions() {
    const sb = App.ensureClient();
    let q = sb.from('questions').select('*').order('created_at', { ascending: false }).limit(250);
    if (state.filters.sourceType) q = q.eq('source_type', state.filters.sourceType);
    if (state.filters.exam) q = q.eq('exam', state.filters.exam);
    if (state.filters.year && /^\d{4}$/.test(state.filters.year)) q = q.eq('exam_year', Number(state.filters.year));
    if (state.filters.subjectId) q = q.eq('subject_id', state.filters.subjectId);
    if (state.filters.status) q = q.eq('status', state.filters.status);
    const { data, error } = await q;
    if (error) throw error;
    state.questions = data || [];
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
    let res = await runWrite(payload);
    if (res.error && /chapter_id/i.test(res.error.message || '')) {
      const fallback = { ...payload };
      delete fallback.chapter_id;
      res = await runWrite(fallback);
    }
    if (res.error) throw res.error;
    return (res.data || [])[0];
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

  function openCsvImportModal(onImported) {
    let parsedValid = [];
    const statusSelect = el('select', {}, [
      el('option', { value: 'draft', text: 'Import as Draft (review before publishing)' }),
      el('option', { value: 'live', text: 'Import directly as Live' }),
    ]);
    const fileInput = el('input', { type: 'file', accept: '.csv,text/csv', class: 'hidden' });
    const pasteArea = el('textarea', { placeholder: 'Or paste CSV text directly here (header row + data rows)...' });
    const previewBox = el('div', { class: 'stack-sm' });
    const importBtn = el('button', { class: 'btn btn-primary', type: 'button', text: 'Import Valid Rows', disabled: true });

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
      const subjBySlug = new Map(App.taxonomy.subjects.map((s) => [s.slug.toLowerCase(), s]));
      const rows = [];

      for (let i = 1; i < matrix.length; i++) {
        const cols = matrix[i];
        if (cols.every((c) => !c.trim())) continue;
        const cell = (k) => (cols[idx[k]] || '').trim();
        const errs = [];
        const sourceType = (cell('source_type') || 'original').toLowerCase();
        if (!['original', 'pyq', 'pyt'].includes(sourceType)) errs.push(`Invalid source_type '${sourceType}'`);
        const exam = cell('exam').toLowerCase() || null;
        if (exam && !['neet_pg', 'inicet', 'upsc_cms'].includes(exam)) errs.push(`Invalid exam '${exam}'`);
        if (sourceType === 'pyq' && !exam) errs.push('exam required for pyq');
        const yearRaw = cell('exam_year');
        const examYear = yearRaw ? Number(yearRaw) : null;
        if (yearRaw && (!Number.isInteger(examYear) || examYear < 2000 || examYear > 2100)) errs.push('Invalid exam_year');
        if (sourceType === 'pyq' && !examYear) errs.push('exam_year required for pyq');
        const qNoRaw = cell('exam_question_no');
        const examQuestionNo = qNoRaw ? Number(qNoRaw) : null;
        if (qNoRaw && (!Number.isInteger(examQuestionNo) || examQuestionNo < 1)) errs.push('Invalid exam_question_no');
        const subj = subjBySlug.get(cell('subject_slug').toLowerCase());
        if (!subj) errs.push(`Unknown subject_slug '${cell('subject_slug')}'`);
        const chapSlug = cell('chapter_slug');
        const chap = chapSlug && subj
          ? App.taxonomy.chapters.find((c) => c.subject_id === subj.id && c.slug.toLowerCase() === chapSlug.toLowerCase())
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

        const payload = errs.length === 0 ? {
          subject_id: subj.id,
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
        } : null;

        if (payload) parsedValid.push(payload);
        rows.push({ rowNum: i + 1, sourceType, exam, examYear, stem, errs });
      }

      const errorCount = rows.filter((r) => r.errs.length > 0).length;
      previewBox.appendChild(el('div', {
        class: `alert ${errorCount ? 'alert-warning' : 'alert-success'}`,
        text: `Validated ${rows.length} rows: ${parsedValid.length} ready to import, ${errorCount} with errors.`,
      }));

      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'Row' }),
          el('th', { text: 'Type' }),
          el('th', { text: 'Stem' }),
          el('th', { text: 'Status' }),
        ])),
        el('tbody', {}, rows.slice(0, 40).map((r) => el('tr', {}, [
          el('td', { text: r.rowNum }),
          el('td', { text: `${r.sourceType}${r.exam ? ` · ${r.exam} ${r.examYear || ''}` : ''}` }),
          el('td', { class: 'stem-cell', text: r.stem.slice(0, 90) || '(empty)' }),
          el('td', {}, r.errs.length
            ? el('span', { class: 'badge badge-danger', text: r.errs.join('; ') })
            : el('span', { class: 'badge badge-live', text: 'Valid' })),
        ]))),
      ]);
      previewBox.appendChild(el('div', { class: 'table-wrap' }, table));
      importBtn.disabled = parsedValid.length === 0;
      importBtn.textContent = `Import ${parsedValid.length} Valid Question${parsedValid.length === 1 ? '' : 's'}`;
    }

    const dropzone = el('div', { class: 'dropzone' }, [
      el('div', { text: '📄 Drop a .csv file here or click to choose' }),
      el('div', { class: 'muted xs', text: 'Uses the exact 19-column NEET PG Prep CSV schema' }),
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
        const batchSize = 50;
        let inserted = 0;
        for (let i = 0; i < parsedValid.length; i += batchSize) {
          const chunk = parsedValid.slice(i, i + batchSize).map((row) => ({ ...row, status: statusSelect.value }));
          let res = await sb.from('questions').insert(chunk);
          if (res.error && /chapter_id/i.test(res.error.message || '')) {
            res = await sb.from('questions').insert(chunk.map(({ chapter_id, ...rest }) => rest));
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
      fileInput,
      dropzone,
      pasteArea,
      previewBox,
    ]);

    App.openModal('Bulk CSV Import — Questions', body, [
      el('button', { class: 'btn btn-outline', type: 'button', text: 'Close', onclick: App.closeModal }),
      importBtn,
    ]);
  }

  App.sections.questions = async function renderQuestionsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading subjects & questions...' }));

    await App.loadTaxonomy();
    await fetchQuestions();
    App.clear(workspace);

    const subjectById = new Map(App.taxonomy.subjects.map((s) => [s.id, s]));

    // Topbar quick actions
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
    const sourceSel = el('select', {}, [
      el('option', { value: 'original', text: 'Original (Lesson)' }),
      el('option', { value: 'pyq', text: 'PYQ (Previous Year Paper)' }),
      el('option', { value: 'pyt', text: 'PYT (Previous Year Topic)' }),
    ]);
    const examSel = el('select', {}, [
      el('option', { value: '', text: '— Select Exam —' }),
      el('option', { value: 'neet_pg', text: 'NEET PG' }),
      el('option', { value: 'inicet', text: 'INI-CET' }),
      el('option', { value: 'upsc_cms', text: 'UPSC CMS' }),
    ]);
    const yearInput = el('input', { type: 'number', min: 2000, max: 2100, placeholder: '2025' });
    const sessionInput = el('input', { type: 'text', placeholder: 'Optional (e.g. Paper 1)' });
    const qNoInput = el('input', { type: 'number', min: 1, placeholder: '1' });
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

    const diffSel = el('select', {}, [
      el('option', { value: '1', text: '1 — Easy' }),
      el('option', { value: '2', text: '2 — Medium', selected: true }),
      el('option', { value: '3', text: '3 — Hard' }),
    ]);
    const explInput = el('textarea', { placeholder: 'High-yield explanation & key takeaway...' });
    const tagsInput = el('input', { type: 'text', placeholder: 'high-yield; cardiology; pyq' });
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

    const examMetaRow = el('div', { class: 'grid-4' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Exam' }), examSel]),
      el('label', { class: 'field' }, [el('span', { text: 'Year' }), yearInput]),
      el('label', { class: 'field' }, [el('span', { text: 'Question #' }), qNoInput]),
      el('label', { class: 'field' }, [el('span', { text: 'Session (opt)' }), sessionInput]),
    ]);

    function syncSourceVisibility() {
      const isExam = sourceSel.value === 'pyq' || sourceSel.value === 'pyt';
      examMetaRow.classList.toggle('hidden', !isExam);
    }
    sourceSel.addEventListener('change', syncSourceVisibility);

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

    function fillForm(q) {
      buildOptionList(subjectSel, App.taxonomy.subjects, (s) => s.id, (s) => `${s.icon || '📘'} ${s.name}`, '— Select Subject —', q ? q.subject_id : state.sticky.subjectId);
      if (q) {
        state.editingId = q.id;
        formTitle.textContent = `Edit Question`;
        sourceSel.value = q.source_type || 'original';
        examSel.value = q.exam || '';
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
      } else {
        state.editingId = null;
        formTitle.textContent = 'Quick Add Question';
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
      }
      syncSourceVisibility();
    }

    async function handleSave(addAnother) {
      const sourceType = sourceSel.value;
      const subjectId = subjectSel.value;
      const exam = examSel.value || null;
      const examYear = yearInput.value ? Number(yearInput.value) : null;
      const examQuestionNo = qNoInput.value ? Number(qNoInput.value) : null;
      const stem = stemInput.value.trim();
      const explanation = explInput.value.trim();

      if (!subjectId) return App.toast('Please select a Subject.', 'error');
      if (sourceType === 'pyq' && (!exam || !examYear)) {
        return App.toast('PYQ questions require Exam and Year.', 'error');
      }
      if (!stem || !optA.value.trim() || !optB.value.trim() || !optC.value.trim() || !optD.value.trim()) {
        return App.toast('Stem and all 4 options (A–D) are required.', 'error');
      }
      if (!explanation) return App.toast('Explanation is required.', 'error');
      const imgUrl = imgUrlInput.value.trim() || null;
      if (imgUrl && !App.isSafeHttpUrl(imgUrl)) return App.toast('Image URL must start with https://', 'error');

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
      };

      saveBtn.disabled = true;
      saveNextBtn.disabled = true;
      try {
        await saveQuestionPayload(payload, state.editingId);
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
        App.toast(state.editingId ? 'Question updated!' : 'Question saved!', 'success');
        await fetchQuestions();
        renderQuestionList();
        if (addAnother || !state.editingId) {
          fillForm(null);
          stemInput.focus();
        }
      } catch (err) {
        App.toast(err.message || 'Could not save question.', 'error');
      } finally {
        saveBtn.disabled = false;
        saveNextBtn.disabled = false;
      }
    }

    const saveBtn = el('button', { type: 'button', class: 'btn btn-outline', text: 'Save', onclick: () => handleSave(false) });
    const saveNextBtn = el('button', { type: 'button', class: 'btn btn-primary', text: 'Save & Add Next (Ctrl+Enter)', onclick: () => handleSave(true) });

    const formCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        formTitle,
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
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Tags (semicolon or comma)' }), tagsInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Reference' }), refInput]),
      ]),
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { flex: '1', minWidth: '200px' } }, [el('span', { text: 'Image URL (optional)' }), imgUrlInput]),
        imgFileInput,
        uploadImgBtn,
      ]),
      el('div', { class: 'row-between' }, [
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Reset Form', onclick: () => fillForm(null) }),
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
    const fYear = el('input', { type: 'number', placeholder: 'Year', style: { width: '92px' } });
    const fSearch = el('input', { type: 'search', placeholder: 'Search stem or explanation...' });
    const listWrap = el('div', { class: 'stack-sm' });
    const bulkBar = el('div', { class: 'row hidden' });

    async function applyFilters() {
      state.filters.sourceType = fSource.value;
      state.filters.exam = fExam.value;
      state.filters.status = fStatus.value;
      state.filters.year = fYear.value.trim();
      state.selectedIds.clear();
      try {
        await fetchQuestions();
        renderQuestionList();
      } catch (err) {
        App.toast(err.message || 'Filter failed.', 'error');
      }
    }

    [fSource, fExam, fStatus].forEach((sel) => sel.addEventListener('change', applyFilters));
    fYear.addEventListener('change', applyFilters);
    fSearch.addEventListener('input', () => {
      state.filters.search = fSearch.value.trim().toLowerCase();
      renderQuestionList();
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

    function updateBulkBar() {
      App.clear(bulkBar);
      const n = state.selectedIds.size;
      bulkBar.classList.toggle('hidden', n === 0);
      if (!n) return;
      bulkBar.appendChild(el('span', { class: 'badge badge-info', text: `${n} selected` }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Publish Live', onclick: () => bulkUpdateStatus('live') }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-outline', text: 'Mark Reviewed', onclick: () => bulkUpdateStatus('reviewed') }));
      bulkBar.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-danger-soft', text: 'Retire', onclick: () => bulkUpdateStatus('retired') }));
    }

    function renderQuestionList() {
      App.clear(listWrap);
      updateBulkBar();
      const term = state.filters.search;
      const filtered = term
        ? state.questions.filter((q) => (q.stem || '').toLowerCase().includes(term) || (q.explanation || '').toLowerCase().includes(term))
        : state.questions;

      listWrap.appendChild(el('div', { class: 'muted xs', text: `Showing ${filtered.length} question(s) (latest 250 max)` }));
      if (!filtered.length) {
        listWrap.appendChild(el('div', { class: 'card muted', text: 'No questions match the current filters.' }));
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

          return el('tr', {}, [
            el('td', {}, cb),
            el('td', { class: 'stem-cell' }, [
              el('div', { text: (q.stem || '').slice(0, 140) + ((q.stem || '').length > 140 ? '…' : '') }),
              el('div', { class: 'muted xs', style: { marginTop: '4px' }, text: meta }),
            ]),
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
      el('h3', { class: 'card-title', text: 'Question Bank' }),
      el('div', { class: 'row' }, [fSource, fExam, fYear, fStatus]),
      fSearch,
      bulkBar,
      listWrap,
    ]);

    workspace.appendChild(el('div', { class: 'split-pane' }, [formCard, bankCard]));
    fillForm(null);
    renderQuestionList();
  };
})();
