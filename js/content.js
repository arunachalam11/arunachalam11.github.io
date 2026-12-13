(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const RARITIES = ['common', 'rare', 'epic', 'legendary'];
  const FC_CSV_HEADERS = ['subject_slug', 'front', 'back', 'rarity', 'tags', 'image_url'];

  const PLAN_TIERS = [
    { days: 25, title: '25 Day Revision', badge: 'Sprint' },
    { days: 50, title: '50 Day Revision', badge: 'Fast Track' },
    { days: 100, title: '100 Day Revision', badge: 'Comprehensive' },
    { days: 200, title: '200 Day Revision', badge: 'Mastery' },
  ];
  const MAX_QUICK_MCQS = 10;
  const MAX_PDF_BYTES = 25 * 1024 * 1024;
  const DAY_MCQ_CSV_HEADERS = ['stem', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option', 'explanation'];

  function buildDayMcqSampleCsv() {
    const rows = [
      DAY_MCQ_CSV_HEADERS,
      [
        'Which enzyme deficiency causes classic galactosemia in neonates?',
        'Galactokinase',
        'Galactose-1-phosphate uridylyltransferase',
        'UDP-galactose 4-epimerase',
        'Aldolase B',
        'B',
        'GALT deficiency causes accumulation of galactose-1-phosphate leading to jaundice, hepatomegaly, cataracts, and E. coli sepsis.',
      ],
      [
        'Auer rods on peripheral blood smear are characteristic of which leukemia?',
        'Acute lymphoblastic leukemia',
        'Chronic myeloid leukemia',
        'Acute myeloid leukemia (M3/APL)',
        'Chronic lymphocytic leukemia',
        'C',
        'Auer rods are azurophilic crystalline granules seen in myeloblasts and promyelocytes, especially in AML M3 with t(15;17).',
      ],
      [
        'Drug of choice for anaphylactic shock in an adult patient is:',
        'Intramuscular adrenaline (1:1000)',
        'Intravenous hydrocortisone',
        'Intravenous chlorpheniramine',
        'Nebulized salbutamol',
        'A',
        'IM epinephrine (0.3-0.5 mg of 1:1000 into anterolateral thigh) is first-line life-saving therapy.',
      ],
    ];
    return rows.map((r) => r.map(App.escapeCsvCell).join(',')).join('\r\n');
  }

  function normalizeCorrectOption(raw) {
    const v = String(raw || '').trim().toUpperCase();
    if (v === 'A' || v === 'B' || v === 'C' || v === 'D') return v;
    if (v === '1') return 'A';
    if (v === '2') return 'B';
    if (v === '3') return 'C';
    if (v === '4') return 'D';
    return '';
  }

  // ==================== REVISION PLANS & NOTES ====================
  let revisionActiveSubtab = 'plans';
  let selectedPlanDays = 25;
  let selectedDayNumber = 1;

  App.sections.revision = async function renderRevisionSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);

    const tabsBar = el('div', { class: 'tabs' }, [
      el('button', {
        type: 'button',
        class: `tab-btn ${revisionActiveSubtab === 'plans' ? 'active' : ''}`,
        text: '📅 Day Plans (25 / 50 / 100 / 200 Days)',
        onclick: () => {
          revisionActiveSubtab = 'plans';
          renderRevisionSection(workspace, topbarActions);
        },
      }),
      el('button', {
        type: 'button',
        class: `tab-btn ${revisionActiveSubtab === 'notes' ? 'active' : ''}`,
        text: '📝 Subject Markdown Notes',
        onclick: () => {
          revisionActiveSubtab = 'notes';
          renderRevisionSection(workspace, topbarActions);
        },
      }),
    ]);

    const bodyMount = el('div', { class: 'stack-lg' });
    workspace.appendChild(App.buildFeatureRolloutCard({ focus: 'revision' }));
    workspace.appendChild(tabsBar);
    workspace.appendChild(bodyMount);

    if (revisionActiveSubtab === 'plans') {
      await renderRevisionDayPlansTab(bodyMount, topbarActions);
    } else {
      await renderSubjectMarkdownNotesTab(bodyMount, topbarActions);
    }
  };

  async function renderRevisionDayPlansTab(mount, topbarActions) {
    App.clear(mount);
    App.clear(topbarActions);
    mount.appendChild(el('div', { class: 'card muted', text: 'Loading 25 / 50 / 100 / 200-Day revision plans...' }));

    const sb = App.ensureClient();
    const [daysRes, mcqRowsRes] = await Promise.all([
      sb.from('revision_plan_days').select('*').order('plan_days', { ascending: true }).order('day_number', { ascending: true }).limit(1000),
      sb.from('revision_day_mcqs').select('day_id').limit(5000),
    ]);

    if (daysRes.error) {
      App.clear(mount);
      mount.appendChild(el('div', {
        class: 'alert alert-danger',
        text: `Could not load revision_plan_days (${daysRes.error.message}). Make sure you have run supabase/revision_day_plans.sql in Supabase SQL Editor.`,
      }));
      return;
    }

    const allDays = daysRes.data || [];
    const daysMapByPlan = new Map();
    PLAN_TIERS.forEach((t) => daysMapByPlan.set(t.days, new Map()));
    allDays.forEach((d) => {
      if (!daysMapByPlan.has(d.plan_days)) daysMapByPlan.set(d.plan_days, new Map());
      daysMapByPlan.get(d.plan_days).set(d.day_number, d);
    });

    const mcqCountByDayId = new Map();
    if (!mcqRowsRes.error && Array.isArray(mcqRowsRes.data)) {
      mcqRowsRes.data.forEach((row) => {
        if (row && row.day_id) {
          mcqCountByDayId.set(row.day_id, (mcqCountByDayId.get(row.day_id) || 0) + 1);
        }
      });
    }

    if (selectedDayNumber > selectedPlanDays) selectedDayNumber = 1;

    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-outline',
      text: '↻ Refresh Plans',
      onclick: () => renderRevisionDayPlansTab(mount, topbarActions),
    }));

    App.clear(mount);

    // 1. Plan selector card (25 / 50 / 100 / 200 Days)
    const planButtonsRow = el('div', { class: 'pill-group' });
    const planSummaryText = el('div', { class: 'muted xs' });

    // 2. Day list (left pane)
    const daySearchInput = el('input', { type: 'search', placeholder: 'Jump to Day # or topic...' });
    const dayListWrap = el('div', { class: 'day-list-scroll' });

    // 3. Day editor (right pane)
    const editorHeading = el('h3', { class: 'card-title' });
    const editorSub = el('div', { class: 'muted xs', text: 'Upload a PDF for students to read, followed by up to 10 Quick Revision MCQs.' });
    const titleInput = el('input', { type: 'text', placeholder: 'e.g. Day 1: General Pathology High-Yield' });
    const subtitleInput = el('input', { type: 'text', placeholder: 'Topics covered today (optional)' });
    const pubCb = el('input', { type: 'checkbox', checked: true });

    const pdfFileInput = el('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden' });
    const pdfUrlInput = el('input', { type: 'url', placeholder: 'https://.../revision-pdfs/...' });
    const pdfNameInput = el('input', { type: 'text', placeholder: 'Display file name (auto-filled on upload)' });
    const pdfStatusRow = el('div', { class: 'row-between' });
    const pdfDropzone = el('div', { class: 'dropzone' }, [
      el('div', { text: '📄 Click or drop a PDF here (max 25 MB)' }),
      el('div', { class: 'muted xs', text: 'Uploads directly to Supabase Storage bucket: revision-pdfs' }),
    ]);

    let mcqDrafts = [];
    let isUploadingPdf = false;
    let isSavingDay = false;
    let loadMcqToken = 0;

    const mcqsHeaderCount = el('strong', { text: `Quick Revision MCQs (0 / ${MAX_QUICK_MCQS})` });
    const addMcqBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '＋ Add MCQ',
    });
    const bulkCsvMcqBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '📄 Bulk CSV Import',
    });
    const sampleCsvMcqBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      text: '⬇️ Sample CSV',
      onclick: () => {
        App.downloadText('revision_day_mcqs_template.csv', buildDayMcqSampleCsv());
        App.toast('Downloaded revision_day_mcqs_template.csv', 'success');
      },
    });
    const mcqsListWrap = el('div', { class: 'stack-sm' });

    function refreshPdfStatusRow() {
      App.clear(pdfStatusRow);
      const url = pdfUrlInput.value.trim();
      const name = pdfNameInput.value.trim();
      if (!url) {
        pdfStatusRow.appendChild(el('span', { class: 'muted xs', text: 'No PDF attached yet for this day.' }));
        return;
      }
      const left = el('div', { class: 'row' }, [
        el('span', { class: 'badge badge-live', text: 'PDF Attached' }),
        el('span', { class: 'xs', text: name || 'revision.pdf' }),
      ]);
      const actions = el('div', { class: 'row' });
      if (App.isSafeHttpUrl(url)) {
        actions.appendChild(el('a', {
          href: url,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: 'btn btn-outline btn-sm',
          text: 'Open PDF ↗',
        }));
      }
      actions.appendChild(el('button', {
        type: 'button',
        class: 'btn btn-danger-soft btn-sm',
        text: 'Clear PDF',
        onclick: () => {
          pdfUrlInput.value = '';
          pdfNameInput.value = '';
          refreshPdfStatusRow();
        },
      }));
      pdfStatusRow.appendChild(left);
      pdfStatusRow.appendChild(actions);
    }

    async function handlePdfUpload(file) {
      if (!file || isUploadingPdf) return;
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
      if (!isPdf) return App.toast('Please select a .pdf file.', 'error');
      if (file.size > MAX_PDF_BYTES) return App.toast('PDF exceeds 25 MB limit.', 'error');

      isUploadingPdf = true;
      pdfDropzone.firstChild.textContent = `Uploading ${file.name}...`;
      try {
        const folder = `plan_${selectedPlanDays}/day_${selectedDayNumber}`;
        const publicUrl = await App.uploadToBucket('revision-pdfs', folder, file, 'application/pdf');
        pdfUrlInput.value = publicUrl;
        pdfNameInput.value = file.name;
        refreshPdfStatusRow();
        App.toast(`Uploaded ${file.name}! Click "Save Day & MCQs" to publish.`, 'success');
      } catch (err) {
        App.toast(err.message || 'PDF upload failed. Ensure revision-pdfs bucket exists.', 'error');
      } finally {
        isUploadingPdf = false;
        pdfDropzone.firstChild.textContent = '📄 Click or drop a PDF here (max 25 MB)';
        pdfFileInput.value = '';
      }
    }

    pdfDropzone.addEventListener('click', () => pdfFileInput.click());
    pdfFileInput.addEventListener('change', () => {
      if (pdfFileInput.files && pdfFileInput.files[0]) handlePdfUpload(pdfFileInput.files[0]);
    });
    pdfDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      pdfDropzone.classList.add('dragover');
    });
    pdfDropzone.addEventListener('dragleave', () => pdfDropzone.classList.remove('dragover'));
    pdfDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      pdfDropzone.classList.remove('dragover');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handlePdfUpload(f);
    });
    pdfUrlInput.addEventListener('input', refreshPdfStatusRow);

    function renderMcqCards() {
      App.clear(mcqsListWrap);
      mcqsHeaderCount.textContent = `Quick Revision MCQs (${mcqDrafts.length} / ${MAX_QUICK_MCQS})`;
      addMcqBtn.disabled = mcqDrafts.length >= MAX_QUICK_MCQS;

      if (!mcqDrafts.length) {
        mcqsListWrap.appendChild(el('div', {
          class: 'muted xs',
          text: 'No quick revision MCQs yet. Click "＋ Add MCQ" to create up to 10 questions shown right after reading the PDF.',
        }));
        return;
      }

      mcqDrafts.forEach((draft, idx) => {
        const stemEl = el('textarea', {
          placeholder: `Question ${idx + 1} stem...`,
          value: draft.stem,
          oninput: (e) => { draft.stem = e.target.value; },
        });
        const optA = el('input', { type: 'text', placeholder: 'Option A *', value: draft.option_a, oninput: (e) => { draft.option_a = e.target.value; } });
        const optB = el('input', { type: 'text', placeholder: 'Option B *', value: draft.option_b, oninput: (e) => { draft.option_b = e.target.value; } });
        const optC = el('input', { type: 'text', placeholder: 'Option C *', value: draft.option_c, oninput: (e) => { draft.option_c = e.target.value; } });
        const optD = el('input', { type: 'text', placeholder: 'Option D *', value: draft.option_d, oninput: (e) => { draft.option_d = e.target.value; } });
        const corrSel = el('select', {
          onchange: (e) => { draft.correct_option = e.target.value; },
        }, ['A', 'B', 'C', 'D'].map((k) => {
          const o = el('option', { value: k, text: `Correct: ${k}` });
          if ((draft.correct_option || 'A').toUpperCase() === k) o.selected = true;
          return o;
        }));
        const expEl = el('textarea', {
          placeholder: 'Concise clinical explanation (optional)...',
          value: draft.explanation,
          style: { minHeight: '64px' },
          oninput: (e) => { draft.explanation = e.target.value; },
        });

        mcqsListWrap.appendChild(el('div', { class: 'mcq-card stack-sm' }, [
          el('div', { class: 'row-between' }, [
            el('div', { class: 'row' }, [
              el('span', { class: 'badge badge-info', text: `Q${idx + 1}` }),
              el('div', { style: { width: '132px' } }, corrSel),
            ]),
            el('button', {
              type: 'button',
              class: 'btn btn-danger-soft btn-sm',
              text: 'Remove',
              onclick: () => {
                mcqDrafts.splice(idx, 1);
                renderMcqCards();
              },
            }),
          ]),
          stemEl,
          el('div', { class: 'grid-2' }, [optA, optB, optC, optD]),
          expEl,
        ]));
      });
    }

    addMcqBtn.addEventListener('click', () => {
      if (mcqDrafts.length >= MAX_QUICK_MCQS) return;
      mcqDrafts.push({
        stem: '',
        option_a: '',
        option_b: '',
        option_c: '',
        option_d: '',
        correct_option: 'A',
        explanation: '',
      });
      renderMcqCards();
    });

    function openDayMcqCsvModal() {
      let validRows = [];
      const pasteArea = el('textarea', {
        placeholder: 'stem,option_a,option_b,option_c,option_d,correct_option,explanation\n"Question stem...","Option A","Option B","Option C","Option D",B,"Short clinical explanation"',
      });
      const fileInput = el('input', { type: 'file', accept: '.csv,text/csv,text/plain', class: 'hidden' });
      const modeSel = el('select', {}, [
        el('option', { value: 'replace', text: `Replace current MCQs (max ${MAX_QUICK_MCQS})` }),
        el('option', { value: 'append', text: `Append to current MCQs (max ${MAX_QUICK_MCQS} total)` }),
      ]);
      const preview = el('div', { class: 'stack-sm' });
      const importBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Import & Save MCQs',
        disabled: true,
      });

      function validateCsv(text) {
        App.clear(preview);
        validRows = [];
        importBtn.disabled = true;
        const matrix = App.parseCsvMatrix((text || '').trim());
        if (matrix.length < 2) {
          if ((text || '').trim()) {
            preview.appendChild(el('div', {
              class: 'alert alert-warning',
              text: 'Include a header row and at least 1 MCQ row.',
            }));
          }
          return;
        }

        const headers = matrix[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
        const findCol = (...aliases) => aliases.map((a) => headers.indexOf(a)).find((idx) => idx >= 0) ?? -1;
        const colMap = {
          stem: findCol('stem', 'question', 'question_stem'),
          option_a: findCol('option_a', 'a', 'opt_a'),
          option_b: findCol('option_b', 'b', 'opt_b'),
          option_c: findCol('option_c', 'c', 'opt_c'),
          option_d: findCol('option_d', 'd', 'opt_d'),
          correct_option: findCol('correct_option', 'correct', 'answer', 'correct_answer'),
          explanation: findCol('explanation', 'exp', 'rationale'),
        };

        const missingCols = ['stem', 'option_a', 'option_b', 'option_c', 'option_d'].filter((k) => colMap[k] < 0);
        if (missingCols.length) {
          preview.appendChild(el('div', {
            class: 'alert alert-danger',
            text: `Missing required columns: ${missingCols.join(', ')}. Expected: ${DAY_MCQ_CSV_HEADERS.join(', ')}`,
          }));
          return;
        }

        const rowErrors = [];
        for (let i = 1; i < matrix.length; i++) {
          const cols = matrix[i];
          if (!cols || cols.every((c) => !String(c || '').trim())) continue;
          const cell = (k) => (colMap[k] >= 0 ? String(cols[colMap[k]] || '').trim() : '');
          const stem = cell('stem');
          const optionA = cell('option_a');
          const optionB = cell('option_b');
          const optionC = cell('option_c');
          const optionD = cell('option_d');
          const rawCorr = cell('correct_option');
          const correctOption = rawCorr ? normalizeCorrectOption(rawCorr) : 'A';
          const explanation = cell('explanation');

          if (!stem || !optionA || !optionB || !optionC || !optionD) {
            rowErrors.push(`Row ${i + 1}: stem and options A–D are all required.`);
          } else if (!correctOption) {
            rowErrors.push(`Row ${i + 1}: invalid correct_option "${rawCorr}" (use A, B, C, or D).`);
          } else {
            validRows.push({
              stem,
              option_a: optionA,
              option_b: optionB,
              option_c: optionC,
              option_d: optionD,
              correct_option: correctOption,
              explanation,
            });
          }
        }

        const existingCount = modeSel.value === 'append'
          ? mcqDrafts.filter((m) => m.stem.trim() || m.option_a.trim()).length
          : 0;
        const availableSlots = Math.max(0, MAX_QUICK_MCQS - existingCount);
        const appliedCount = Math.min(validRows.length, availableSlots);
        const trimmedCount = Math.max(0, validRows.length - appliedCount);

        preview.appendChild(el('div', {
          class: `alert ${rowErrors.length || trimmedCount ? 'alert-warning' : 'alert-success'}`,
          text: `Ready: ${appliedCount} MCQ(s) will be imported` +
            `${trimmedCount ? ` (${trimmedCount} extra skipped — max ${MAX_QUICK_MCQS} per day)` : ''}` +
            `${rowErrors.length ? ` · ${rowErrors.length} invalid row(s)` : ''}.`,
        }));
        rowErrors.slice(0, 4).forEach((errText) => {
          preview.appendChild(el('div', { class: 'muted xs', text: `• ${errText}` }));
        });
        importBtn.disabled = appliedCount === 0;
      }

      const dropzone = el('div', { class: 'dropzone' }, [
        el('div', { text: `📄 Click or drop a Quick Revision MCQs .csv file (up to ${MAX_QUICK_MCQS} MCQs)` }),
        el('div', { class: 'muted xs', text: `Columns: ${DAY_MCQ_CSV_HEADERS.join(', ')}` }),
      ]);
      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        const f = fileInput.files && fileInput.files[0];
        if (f) f.text().then((t) => { pasteArea.value = t; validateCsv(t); });
      });
      pasteArea.addEventListener('input', () => validateCsv(pasteArea.value));
      modeSel.addEventListener('change', () => validateCsv(pasteArea.value));

      const tmplBtn = el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: '⬇️ Download Sample Template',
        onclick: () => {
          App.downloadText('revision_day_mcqs_template.csv', buildDayMcqSampleCsv());
          App.toast('Downloaded revision_day_mcqs_template.csv', 'success');
        },
      });

      importBtn.addEventListener('click', async () => {
        if (!validRows.length) return;
        const base = modeSel.value === 'append'
          ? mcqDrafts.filter((m) => m.stem.trim() || m.option_a.trim())
          : [];
        mcqDrafts = base.concat(validRows).slice(0, MAX_QUICK_MCQS);
        renderMcqCards();
        App.closeModal();
        await persistDayAndMcqs();
      });

      App.openModal(`Bulk CSV Import — Day ${selectedDayNumber} Quick MCQs`, el('div', { class: 'stack-md' }, [
        el('div', { class: 'row-between' }, [
          el('span', { class: 'muted xs', text: `Upload or paste up to ${MAX_QUICK_MCQS} MCQs` }),
          tmplBtn,
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Import Mode' }), modeSel]),
        fileInput,
        dropzone,
        pasteArea,
        preview,
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Close', onclick: App.closeModal }),
        importBtn,
      ]);
    }

    bulkCsvMcqBtn.addEventListener('click', openDayMcqCsvModal);

    async function loadSelectedDayIntoEditor() {
      const token = ++loadMcqToken;
      const planMap = daysMapByPlan.get(selectedPlanDays) || new Map();
      const existing = planMap.get(selectedDayNumber) || null;

      editorHeading.textContent = `${selectedPlanDays} Day Revision · Day ${selectedDayNumber}`;
      titleInput.value = existing ? (existing.title || `Day ${selectedDayNumber} Revision`) : `Day ${selectedDayNumber} Revision`;
      subtitleInput.value = existing ? (existing.subtitle || '') : '';
      pubCb.checked = existing ? Boolean(existing.is_published) : true;
      pdfUrlInput.value = existing ? (existing.pdf_url || '') : '';
      pdfNameInput.value = existing ? (existing.pdf_name || '') : '';
      refreshPdfStatusRow();

      mcqDrafts = [];
      if (existing && existing.id) {
        App.clear(mcqsListWrap);
        mcqsListWrap.appendChild(el('div', { class: 'muted xs', text: 'Loading existing MCQs...' }));
        const { data: mcqsData, error: mcqsErr } = await sb
          .from('revision_day_mcqs')
          .select('*')
          .eq('day_id', existing.id)
          .order('position', { ascending: true });
        if (token !== loadMcqToken) return;
        if (mcqsErr) {
          App.toast(mcqsErr.message || 'Could not load MCQs for this day.', 'error');
        } else {
          mcqDrafts = (mcqsData || []).slice(0, MAX_QUICK_MCQS).map((m) => ({
            stem: m.stem || '',
            option_a: m.option_a || '',
            option_b: m.option_b || '',
            option_c: m.option_c || '',
            option_d: m.option_d || '',
            correct_option: (m.correct_option || 'A').toUpperCase(),
            explanation: m.explanation || '',
          }));
        }
      }
      if (token === loadMcqToken) renderMcqCards();
    }

    async function persistDayAndMcqs() {
      if (isSavingDay || isUploadingPdf) return;
      const cleanUrl = pdfUrlInput.value.trim();
      if (cleanUrl && !App.isSafeHttpUrl(cleanUrl)) {
        return App.toast('PDF URL must start with https:// or http://', 'error');
      }

      const nonBlankMcqs = mcqDrafts.filter((m) =>
        m.stem.trim() || m.option_a.trim() || m.option_b.trim() || m.option_c.trim() || m.option_d.trim()
      );
      for (let i = 0; i < nonBlankMcqs.length; i++) {
        const m = nonBlankMcqs[i];
        if (!m.stem.trim() || !m.option_a.trim() || !m.option_b.trim() || !m.option_c.trim() || !m.option_d.trim()) {
          return App.toast(`Question ${i + 1} requires a stem and all 4 options (A–D).`, 'error');
        }
      }

      isSavingDay = true;
      saveDayBtn.disabled = true;
      saveDayBtn.textContent = 'Saving...';
      try {
        const dayPayload = {
          plan_days: selectedPlanDays,
          day_number: selectedDayNumber,
          title: titleInput.value.trim() || `Day ${selectedDayNumber} Revision`,
          subtitle: subtitleInput.value.trim() || null,
          pdf_url: cleanUrl || null,
          pdf_name: pdfNameInput.value.trim() || (cleanUrl ? `${selectedPlanDays}day_day${selectedDayNumber}.pdf` : null),
          is_published: pubCb.checked,
        };

        const { data: savedDay, error: dayErr } = await sb
          .from('revision_plan_days')
          .upsert(dayPayload, { onConflict: 'plan_days,day_number' })
          .select()
          .single();
        if (dayErr) throw dayErr;

        const { error: delErr } = await sb.from('revision_day_mcqs').delete().eq('day_id', savedDay.id);
        if (delErr) throw delErr;

        const rowsToInsert = nonBlankMcqs.slice(0, MAX_QUICK_MCQS).map((m, idx) => ({
          day_id: savedDay.id,
          position: idx + 1,
          stem: m.stem.trim(),
          option_a: m.option_a.trim(),
          option_b: m.option_b.trim(),
          option_c: m.option_c.trim(),
          option_d: m.option_d.trim(),
          correct_option: ['A', 'B', 'C', 'D'].includes((m.correct_option || '').toUpperCase())
            ? m.correct_option.toUpperCase()
            : 'A',
          explanation: (m.explanation || '').trim(),
        }));

        if (rowsToInsert.length > 0) {
          const { error: insErr } = await sb.from('revision_day_mcqs').insert(rowsToInsert);
          if (insErr) throw insErr;
        }

        daysMapByPlan.get(selectedPlanDays).set(selectedDayNumber, savedDay);
        mcqCountByDayId.set(savedDay.id, rowsToInsert.length);
        renderPlanButtons();
        renderDayList();
        App.toast(`Saved ${selectedPlanDays}-Day · Day ${selectedDayNumber} (${rowsToInsert.length} MCQs)!`, 'success');
      } catch (err) {
        App.toast(err.message || 'Could not save day.', 'error');
      } finally {
        isSavingDay = false;
        saveDayBtn.disabled = false;
        saveDayBtn.textContent = 'Save Day & MCQs';
      }
    }

    const saveDayBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary btn-lg',
      text: 'Save Day & MCQs',
      onclick: persistDayAndMcqs,
    });

    function renderPlanButtons() {
      App.clear(planButtonsRow);
      PLAN_TIERS.forEach((tier) => {
        const pMap = daysMapByPlan.get(tier.days) || new Map();
        let ready = 0;
        pMap.forEach((d) => {
          if (d.pdf_url || (mcqCountByDayId.get(d.id) || 0) > 0) ready++;
        });
        planButtonsRow.appendChild(el('button', {
          type: 'button',
          class: `pill-btn ${selectedPlanDays === tier.days ? 'active' : ''}`,
          text: `${tier.title} (${ready}/${tier.days})`,
          onclick: () => {
            selectedPlanDays = tier.days;
            if (selectedDayNumber > selectedPlanDays) selectedDayNumber = 1;
            renderPlanButtons();
            renderDayList();
            loadSelectedDayIntoEditor();
          },
        }));
      });
      const activeMap = daysMapByPlan.get(selectedPlanDays) || new Map();
      let readyCount = 0;
      activeMap.forEach((d) => {
        if (d.pdf_url || (mcqCountByDayId.get(d.id) || 0) > 0) readyCount++;
      });
      planSummaryText.textContent = `${readyCount} of ${selectedPlanDays} days configured · Select any day on the left to upload its PDF and author up to 10 Quick Revision MCQs.`;
    }

    function renderDayList() {
      App.clear(dayListWrap);
      const q = daySearchInput.value.trim().toLowerCase();
      const planMap = daysMapByPlan.get(selectedPlanDays) || new Map();

      for (let dayNum = 1; dayNum <= selectedPlanDays; dayNum++) {
        const dto = planMap.get(dayNum);
        if (q) {
          const matches =
            `day ${dayNum}`.includes(q) ||
            String(dayNum) === q ||
            (dto && (dto.title || '').toLowerCase().includes(q)) ||
            (dto && (dto.subtitle || '').toLowerCase().includes(q));
          if (!matches) continue;
        }

        const hasPdf = Boolean(dto && dto.pdf_url);
        const mcqCount = dto && dto.id ? (mcqCountByDayId.get(dto.id) || 0) : 0;

        dayListWrap.appendChild(el('button', {
          type: 'button',
          class: `day-row ${dayNum === selectedDayNumber ? 'active' : ''}`,
          onclick: () => {
            selectedDayNumber = dayNum;
            renderDayList();
            loadSelectedDayIntoEditor();
          },
        }, [
          el('div', { class: 'row', style: { flex: '1', minWidth: '0', flexWrap: 'nowrap' } }, [
            el('div', { class: 'day-num-pill', text: String(dayNum) }),
            el('div', { class: 'stack-xs', style: { minWidth: '0', flex: '1', gap: '2px' } }, [
              el('strong', {
                text: (dto && dto.title) ? dto.title : `Day ${dayNum}`,
                style: { fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
              }),
              el('div', { class: 'row', style: { gap: '6px' } }, [
                el('span', { class: `badge ${hasPdf ? 'badge-live' : 'badge-neutral'}`, text: hasPdf ? 'PDF' : 'No PDF' }),
                el('span', { class: `badge ${mcqCount > 0 ? 'badge-info' : 'badge-neutral'}`, text: `${mcqCount}/10 MCQs` }),
                dto && !dto.is_published ? el('span', { class: 'badge badge-draft', text: 'Draft' }) : null,
              ]),
            ]),
          ]),
        ]));
      }
    }

    daySearchInput.addEventListener('input', renderDayList);

    const planHeaderCard = el('div', { class: 'card stack-sm' }, [
      el('h3', { class: 'card-title', text: 'Select Revision Schedule' }),
      planButtonsRow,
      planSummaryText,
    ]);

    const daysListCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('h3', { class: 'card-title', text: 'Days' }),
        el('span', { class: 'muted xs', text: 'Tap a day to edit' }),
      ]),
      daySearchInput,
      dayListWrap,
    ]);

    const editorCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('div', { class: 'stack-xs' }, [editorHeading, editorSub]),
        saveDayBtn,
      ]),
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Day Title' }), titleInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Subtitle / Topics (optional)' }), subtitleInput]),
      ]),
      el('label', { class: 'checkbox-row' }, [pubCb, el('span', { text: 'Published (visible to students)' })]),
      el('div', { class: 'stack-sm' }, [
        el('strong', { text: 'Day Revision PDF' }),
        pdfFileInput,
        pdfDropzone,
        pdfStatusRow,
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'PDF URL' }), pdfUrlInput]),
          el('label', { class: 'field' }, [el('span', { text: 'PDF Display Name' }), pdfNameInput]),
        ]),
      ]),
      el('div', { class: 'stack-sm' }, [
        el('div', { class: 'row-between', style: { flexWrap: 'wrap', gap: '8px' } }, [
          mcqsHeaderCount,
          el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, [
            sampleCsvMcqBtn,
            bulkCsvMcqBtn,
            addMcqBtn,
          ]),
        ]),
        mcqsListWrap,
      ]),
    ]);

    mount.appendChild(planHeaderCard);
    mount.appendChild(el('div', { class: 'split-pane' }, [daysListCard, editorCard]));

    renderPlanButtons();
    renderDayList();
    await loadSelectedDayIntoEditor();
  }

  async function renderSubjectMarkdownNotesTab(mount, topbarActions) {
    App.clear(mount);
    App.clear(topbarActions);
    mount.appendChild(el('div', { class: 'card muted', text: 'Loading subject revision notes...' }));

    await App.loadTaxonomy();
    const sb = App.ensureClient();
    const { data, error } = await sb
      .from('revision_notes')
      .select('*')
      .order('position', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    const notes = data || [];
    const subjById = new Map(App.taxonomy.subjects.map((s) => [s.id, s]));

    App.clear(mount);
    let editingId = null;

    const formTitle = el('h3', { class: 'card-title', text: 'New Revision Note' });
    const subjSel = el('select');
    const chapSel = el('select');
    const titleInput = el('input', { type: 'text', placeholder: 'High-Yield Note Title' });
    const summaryInput = el('input', { type: 'text', placeholder: 'Short 1-line summary (optional)' });
    const estInput = el('input', { type: 'number', min: 1, value: '5' });
    const posInput = el('input', { type: 'number', min: 0, value: '1' });
    const pubCb = el('input', { type: 'checkbox', checked: true });
    const mdArea = el('textarea', { class: 'tall', placeholder: '# Key Concepts\n- Bullet 1\n- **Bold clinical pearl**' });
    const previewBox = el('div', { class: 'md-preview' });

    const imgFileInput = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    const insertImgBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '🖼️ Upload & Insert Image',
      onclick: () => imgFileInput.click(),
    });

    imgFileInput.addEventListener('change', async () => {
      const f = imgFileInput.files[0];
      if (!f) return;
      insertImgBtn.disabled = true;
      insertImgBtn.textContent = 'Uploading...';
      try {
        const url = await App.uploadToBucket('revision-assets', 'notes', f);
        const start = mdArea.selectionStart ?? mdArea.value.length;
        const end = mdArea.selectionEnd ?? start;
        const alt = (f.name.replace(/\.[^.]+$/, '') || 'Diagram').replace(/[\[\]()\r\n]+/g, ' ').trim();
        const snippet = `\n![${alt}](${url})\n`;
        mdArea.value = mdArea.value.slice(0, start) + snippet + mdArea.value.slice(end);
        App.renderSafeMarkdown(previewBox, mdArea.value);
        App.toast('Image uploaded and inserted!', 'success');
      } catch (err) {
        App.toast(err.message || 'Upload failed.', 'error');
      } finally {
        insertImgBtn.disabled = false;
        insertImgBtn.textContent = '🖼️ Upload & Insert Image';
        imgFileInput.value = '';
      }
    });

    mdArea.addEventListener('input', () => App.renderSafeMarkdown(previewBox, mdArea.value));

    function populateSubjects(selectedSubj, selectedChap) {
      App.clear(subjSel);
      subjSel.appendChild(el('option', { value: '', text: '— Select Subject —' }));
      App.taxonomy.subjects.forEach((s) => {
        const o = el('option', { value: s.id, text: `${s.icon || '📘'} ${s.name}` });
        if (s.id === selectedSubj) o.selected = true;
        subjSel.appendChild(o);
      });
      populateChapters(selectedChap);
    }

    function populateChapters(selectedChap) {
      App.clear(chapSel);
      chapSel.appendChild(el('option', { value: '', text: '— None (Subject-level) —' }));
      App.taxonomy.chapters.filter((c) => c.subject_id === subjSel.value).forEach((c) => {
        const o = el('option', { value: c.id, text: c.name });
        if (c.id === selectedChap) o.selected = true;
        chapSel.appendChild(o);
      });
    }
    subjSel.addEventListener('change', () => populateChapters(''));

    function loadNoteIntoForm(note) {
      if (note) {
        editingId = note.id;
        formTitle.textContent = 'Edit Revision Note';
        populateSubjects(note.subject_id || '', note.chapter_id || '');
        titleInput.value = note.title || '';
        summaryInput.value = note.summary || '';
        estInput.value = String(note.est_minutes ?? 5);
        posInput.value = String(note.position ?? 1);
        pubCb.checked = Boolean(note.is_published);
        mdArea.value = note.content_md || '';
      } else {
        editingId = null;
        formTitle.textContent = 'New Revision Note';
        populateSubjects((App.taxonomy.subjects[0] && App.taxonomy.subjects[0].id) || '', '');
        titleInput.value = '';
        summaryInput.value = '';
        estInput.value = '5';
        posInput.value = '1';
        pubCb.checked = true;
        mdArea.value = '';
      }
      App.renderSafeMarkdown(previewBox, mdArea.value);
    }

    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: '＋ New Note',
      onclick: () => { loadNoteIntoForm(null); titleInput.focus(); },
    }));

    const saveBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: 'Save Revision Note',
      onclick: async () => {
        if (!subjSel.value) return App.toast('Subject is required.', 'error');
        if (!titleInput.value.trim()) return App.toast('Title is required.', 'error');
        if (!mdArea.value.trim()) return App.toast('Markdown content is required.', 'error');
        const payload = {
          subject_id: subjSel.value,
          chapter_id: chapSel.value || null,
          title: titleInput.value.trim(),
          summary: summaryInput.value.trim() || null,
          est_minutes: Math.max(1, Number(estInput.value) || 5),
          position: Math.max(0, Number(posInput.value) || 0),
          is_published: pubCb.checked,
          content_md: mdArea.value,
        };
        saveBtn.disabled = true;
        try {
          const res = editingId
            ? await sb.from('revision_notes').update(payload).eq('id', editingId)
            : await sb.from('revision_notes').insert([payload]);
          if (res.error) throw res.error;
          App.toast(editingId ? 'Revision note updated!' : 'Revision note created!', 'success');
          await renderSubjectMarkdownNotesTab(mount, topbarActions);
        } catch (err) {
          App.toast(err.message || 'Could not save revision note.', 'error');
          saveBtn.disabled = false;
        }
      },
    });

    const editorCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        formTitle,
        el('div', { class: 'row' }, [imgFileInput, insertImgBtn]),
      ]),
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Subject *' }), subjSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Chapter' }), chapSel]),
      ]),
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Title *' }), titleInput]),
        el('label', { class: 'field' }, [el('span', { text: 'Summary' }), summaryInput]),
      ]),
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { width: '130px' } }, [el('span', { text: 'Est. Minutes' }), estInput]),
        el('label', { class: 'field', style: { width: '110px' } }, [el('span', { text: 'Position' }), posInput]),
        el('label', { class: 'checkbox-row', style: { marginTop: '18px' } }, [pubCb, el('span', { text: 'Published' })]),
      ]),
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Markdown Content *' }), mdArea]),
        el('div', { class: 'field' }, [el('span', { text: 'Live Preview' }), previewBox]),
      ]),
      el('div', { class: 'row-between' }, [
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Clear', onclick: () => loadNoteIntoForm(null) }),
        saveBtn,
      ]),
    ]);

    const filterSubj = el('select');
    filterSubj.appendChild(el('option', { value: '', text: 'All Subjects' }));
    App.taxonomy.subjects.forEach((s) => filterSubj.appendChild(el('option', { value: s.id, text: s.name })));
    const listWrap = el('div', { class: 'stack-sm' });

    function renderNotesTable() {
      App.clear(listWrap);
      const filtered = filterSubj.value ? notes.filter((n) => n.subject_id === filterSubj.value) : notes;
      if (!filtered.length) {
        listWrap.appendChild(el('div', { class: 'muted', text: 'No revision notes found.' }));
        return;
      }
      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'Title' }),
          el('th', { text: 'Subject' }),
          el('th', { text: 'Status' }),
          el('th', { text: 'Actions' }),
        ])),
        el('tbody', {}, filtered.map((n) => {
          const s = subjById.get(n.subject_id);
          return el('tr', {}, [
            el('td', {}, [
              el('strong', { text: n.title }),
              n.summary ? el('div', { class: 'muted xs', text: n.summary }) : null,
            ]),
            el('td', { text: s ? s.name : '—' }),
            el('td', {}, el('span', { class: `badge ${n.is_published ? 'badge-live' : 'badge-draft'}`, text: n.is_published ? 'Published' : 'Draft' })),
            el('td', {}, el('div', { class: 'row' }, [
              el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', onclick: () => { loadNoteIntoForm(n); window.scrollTo({ top: 0, behavior: 'smooth' }); } }),
              el('button', {
                type: 'button',
                class: 'btn btn-danger-soft btn-sm',
                text: 'Del',
                onclick: async () => {
                  if (!window.confirm(`Delete "${n.title}"?`)) return;
                  const res = await sb.from('revision_notes').delete().eq('id', n.id);
                  if (res.error) return App.toast(res.error.message, 'error');
                  App.toast('Note deleted.', 'success');
                  await renderSubjectMarkdownNotesTab(mount, topbarActions);
                },
              }),
            ])),
          ]);
        })),
      ]);
      listWrap.appendChild(el('div', { class: 'table-wrap' }, table));
    }
    filterSubj.addEventListener('change', renderNotesTable);

    const listCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('h3', { class: 'card-title', text: `All Revision Notes (${notes.length})` }),
        el('div', { style: { minWidth: '200px' } }, filterSubj),
      ]),
      listWrap,
    ]);

    mount.appendChild(editorCard);
    mount.appendChild(listCard);
    loadNoteIntoForm(null);
    renderNotesTable();
  }

  // ==================== FLASHCARDS ====================
  function openFlashcardCsvModal(onImported) {
    let validRows = [];
    const pasteArea = el('textarea', { placeholder: 'subject_slug,front,back,rarity,tags,image_url\npathology,"Question front","Answer back",common,high-yield,' });
    const fileInput = el('input', { type: 'file', accept: '.csv,text/csv', class: 'hidden' });
    const preview = el('div', { class: 'stack-sm' });
    const importBtn = el('button', { type: 'button', class: 'btn btn-primary', text: 'Import Valid Flashcards', disabled: true });

    function validate(text) {
      App.clear(preview);
      validRows = [];
      importBtn.disabled = true;
      const matrix = App.parseCsvMatrix(text.trim());
      if (matrix.length < 2) return;
      const headers = matrix[0].map((h) => h.trim().toLowerCase());
      const missing = FC_CSV_HEADERS.filter((h) => !headers.includes(h));
      if (missing.length) {
        preview.appendChild(el('div', { class: 'alert alert-danger', text: `Missing columns: ${missing.join(', ')}` }));
        return;
      }
      const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
      let errCount = 0;

      for (let i = 1; i < matrix.length; i++) {
        const cols = matrix[i];
        if (cols.every((c) => !c.trim())) continue;
        const cell = (k) => (cols[idx[k]] || '').trim();
        const resolvedSubj = App.resolveSubjectForImport(cell('subject_slug'));
        const subj = resolvedSubj.subject;
        const front = cell('front');
        const back = cell('back');
        const rarity = (cell('rarity') || 'common').toLowerCase();
        const imageUrl = cell('image_url') || null;
        if (!subj || !front || !back || !RARITIES.includes(rarity) || (imageUrl && !App.isSafeHttpUrl(imageUrl))) {
          errCount++;
        } else {
          validRows.push({
            subject_id: subj.id,
            chapter_id: null,
            front,
            back,
            rarity,
            tags: cell('tags').split(';').map((t) => t.trim()).filter(Boolean),
            image_url: imageUrl,
            is_published: true,
          });
        }
      }
      preview.appendChild(el('div', {
        class: `alert ${errCount ? 'alert-warning' : 'alert-success'}`,
        text: `Ready: ${validRows.length} valid flashcards${errCount ? ` · ${errCount} skipped due to errors` : ''}.`,
      }));
      importBtn.disabled = validRows.length === 0;
    }

    const dropzone = el('div', { class: 'dropzone' }, [
      el('div', { text: '📄 Click or drop a Flashcards .csv file' }),
      el('div', { class: 'muted xs', text: 'Columns: subject_slug,front,back,rarity,tags,image_url' }),
    ]);
    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      if (f) f.text().then((t) => { pasteArea.value = t; validate(t); });
    });
    pasteArea.addEventListener('input', () => validate(pasteArea.value));

    importBtn.addEventListener('click', async () => {
      importBtn.disabled = true;
      try {
        const sb = App.ensureClient();
        const chunkSize = 200;
        let usePublishedFallback = false;
        for (let i = 0; i < validRows.length; i += chunkSize) {
          const batch = validRows.slice(i, i + chunkSize);
          const payload = usePublishedFallback
            ? batch.map(({ is_published, ...rest }) => ({ ...rest, published: is_published }))
            : batch;
          let res = await sb.from('flashcards').insert(payload);
          if (res.error && !usePublishedFallback && /is_published/i.test(res.error.message || '')) {
            usePublishedFallback = true;
            res = await sb.from('flashcards').insert(
              batch.map(({ is_published, ...rest }) => ({ ...rest, published: is_published })),
            );
          }
          if (res.error) throw res.error;
        }
        App.closeModal();
        App.toast(`Imported ${validRows.length} flashcards!`, 'success');
        if (onImported) onImported();
      } catch (err) {
        const msg = err && err.message ? err.message : 'Import failed.';
        const friendly = /permission denied for sequence/i.test(msg)
          ? `${msg} — Run the updated supabase/question_flashcard_ids_and_duel_links.sql in Supabase SQL Editor to grant sequence permissions.`
          : msg;
        App.toast(friendly, 'error');
        importBtn.disabled = false;
      }
    });

    const tmplBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '⬇️ Download Template',
      onclick: () => {
        const slug = (App.taxonomy.subjects[0] && App.taxonomy.subjects[0].slug) || 'pathology';
        const rows = [
          FC_CSV_HEADERS,
          [slug, 'Hallmark of reversible cell injury?', 'Cellular swelling (Na+/K+ ATPase failure).', 'common', 'cell-injury;high-yield', ''],
        ];
        App.downloadText('flashcards_template.csv', rows.map((r) => r.map(App.escapeCsvCell).join(',')).join('\r\n'));
      },
    });

    App.openModal('Bulk CSV Import — Flashcards', el('div', { class: 'stack-md' }, [
      el('div', { class: 'row-between' }, [el('span', { class: 'muted xs', text: 'Upload or paste CSV' }), tmplBtn]),
      fileInput, dropzone, pasteArea, preview,
    ]), [
      el('button', { type: 'button', class: 'btn btn-outline', text: 'Close', onclick: App.closeModal }),
      importBtn,
    ]);
  }

  function formatFlashcardCode(num) {
    const n = Number(num);
    if (!Number.isFinite(n) || n <= 0) return 'FC-PENDING';
    return `FC-${String(Math.trunc(n)).padStart(4, '0')}`;
  }

  App.sections.flashcards = async function renderFlashcardsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading flashcards...' }));

    await App.loadTaxonomy();
    const sb = App.ensureClient();
    const { data, error } = await sb.from('flashcards').select('*').order('created_at', { ascending: false }).limit(600);
    if (error) throw error;
    const cards = data || [];
    const subjById = new Map(App.taxonomy.subjects.map((s) => [s.id, s]));

    App.clear(workspace);
    let editingId = null;

    const formTitle = el('h3', { class: 'card-title', text: 'Add Flashcard' });
    const subjSel = el('select');
    App.taxonomy.subjects.forEach((s) => subjSel.appendChild(el('option', { value: s.id, text: `${s.icon || '📘'} ${s.name}` })));
    const raritySel = el('select', {}, RARITIES.map((r) => el('option', { value: r, text: r.toUpperCase() })));
    const frontArea = el('textarea', { placeholder: 'Front prompt / clinical clue...' });
    const backArea = el('textarea', { placeholder: 'Back answer / pearl...' });
    const tagsInput = el('input', { type: 'text', placeholder: 'high-yield; triad' });
    const imgUrlInput = el('input', { type: 'url', placeholder: 'https://... (optional)' });
    const pubCb = el('input', { type: 'checkbox', checked: true });
    const imgFileInput = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    const uploadBtn = el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: '🖼️ Upload Image', onclick: () => imgFileInput.click() });

    imgFileInput.addEventListener('change', async () => {
      const f = imgFileInput.files[0];
      if (!f) return;
      uploadBtn.disabled = true;
      try {
        imgUrlInput.value = await App.uploadToBucket('flashcard-images', 'cards', f);
        App.toast('Flashcard image uploaded!', 'success');
      } catch (err) {
        App.toast(err.message || 'Image upload failed.', 'error');
      } finally {
        uploadBtn.disabled = false;
        imgFileInput.value = '';
      }
    });

    function fillCardForm(card) {
      if (card) {
        editingId = card.id;
        const codeLabel = Number(card.flashcard_number) > 0 ? ` · ${formatFlashcardCode(card.flashcard_number)}` : '';
        formTitle.textContent = `Edit Flashcard${codeLabel}`;
        if (card.subject_id) subjSel.value = card.subject_id;
        raritySel.value = RARITIES.includes((card.rarity || '').toLowerCase()) ? card.rarity.toLowerCase() : 'common';
        frontArea.value = card.front || '';
        backArea.value = card.back || '';
        tagsInput.value = Array.isArray(card.tags) ? card.tags.join('; ') : '';
        imgUrlInput.value = card.image_url || '';
        pubCb.checked = card.is_published ?? card.published ?? true;
      } else {
        editingId = null;
        formTitle.textContent = 'Add Flashcard';
        frontArea.value = '';
        backArea.value = '';
        tagsInput.value = '';
        imgUrlInput.value = '';
        pubCb.checked = true;
      }
    }

    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-outline',
      text: '📄 Bulk CSV Import',
      onclick: () => openFlashcardCsvModal(() => renderFlashcardsSection(workspace, topbarActions)),
    }));

    const saveBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: 'Save Flashcard',
      onclick: async () => {
        if (!subjSel.value) return App.toast('Subject is required.', 'error');
        if (!frontArea.value.trim() || !backArea.value.trim()) return App.toast('Front and Back are required.', 'error');
        const payload = {
          subject_id: subjSel.value,
          chapter_id: null,
          front: frontArea.value.trim(),
          back: backArea.value.trim(),
          rarity: raritySel.value,
          tags: tagsInput.value.split(/[;,]/).map((t) => t.trim()).filter(Boolean),
          image_url: imgUrlInput.value.trim() || null,
          is_published: pubCb.checked,
        };
        saveBtn.disabled = true;
        try {
          const run = (body) => (editingId
            ? sb.from('flashcards').update(body).eq('id', editingId)
            : sb.from('flashcards').insert([body]));
          let res = await run(payload);
          if (res.error && /is_published/i.test(res.error.message || '')) {
            const { is_published, ...rest } = payload;
            res = await run({ ...rest, published: is_published });
          }
          if (res.error) throw res.error;
          App.toast(editingId ? 'Flashcard updated!' : 'Flashcard created!', 'success');
          await renderFlashcardsSection(workspace, topbarActions);
        } catch (err) {
          const msg = err && err.message ? err.message : 'Could not save flashcard.';
          const friendly = /permission denied for sequence/i.test(msg)
            ? `${msg} — Run the updated supabase/question_flashcard_ids_and_duel_links.sql in Supabase SQL Editor.`
            : msg;
          App.toast(friendly, 'error');
          saveBtn.disabled = false;
        }
      },
    });

    const formCard = el('div', { class: 'card stack-md' }, [
      formTitle,
      el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Subject *' }), subjSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Rarity' }), raritySel]),
      ]),
      el('label', { class: 'field' }, [el('span', { text: 'Front *' }), frontArea]),
      el('label', { class: 'field' }, [el('span', { text: 'Back *' }), backArea]),
      el('label', { class: 'field' }, [el('span', { text: 'Tags' }), tagsInput]),
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { flex: '1', minWidth: '180px' } }, [el('span', { text: 'Image URL' }), imgUrlInput]),
        imgFileInput, uploadBtn,
      ]),
      el('div', { class: 'row-between' }, [
        el('label', { class: 'checkbox-row' }, [pubCb, el('span', { text: 'Published' })]),
        el('div', { class: 'row' }, [
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Reset', onclick: () => fillCardForm(null) }),
          saveBtn,
        ]),
      ]),
    ]);

    const fSearch = el('input', { type: 'search', placeholder: 'Search FC-0001, front, back, tag...' });
    const fRarity = el('select', {}, [el('option', { value: '', text: 'All Rarities' }), ...RARITIES.map((r) => el('option', { value: r, text: r.toUpperCase() }))]);
    const listWrap = el('div', { class: 'stack-sm' });

    function renderCardsTable() {
      App.clear(listWrap);
      const q = fSearch.value.trim().toLowerCase();
      const filtered = cards.filter((c) => {
        if (fRarity.value && (c.rarity || '').toLowerCase() !== fRarity.value) return false;
        if (!q) return true;
        const fcCode = Number(c.flashcard_number) > 0 ? formatFlashcardCode(c.flashcard_number).toLowerCase() : '';
        const fcNum = c.flashcard_number != null ? String(c.flashcard_number) : '';
        const subj = subjById.get(c.subject_id);
        const tagsStr = Array.isArray(c.tags) ? c.tags.join(' ').toLowerCase() : '';
        return fcCode.includes(q) ||
          fcNum === q ||
          (c.front || '').toLowerCase().includes(q) ||
          (c.back || '').toLowerCase().includes(q) ||
          (subj && subj.name.toLowerCase().includes(q)) ||
          tagsStr.includes(q) ||
          (c.id || '').toLowerCase().includes(q);
      });
      if (!filtered.length) {
        listWrap.appendChild(el('div', { class: 'muted', text: cards.length ? 'No flashcards match this filter.' : 'No flashcards yet.' }));
        return;
      }
      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'ID' }),
          el('th', { text: 'Front / Back' }),
          el('th', { text: 'Rarity' }),
          el('th', { text: 'Actions' }),
        ])),
        el('tbody', {}, filtered.map((c) => {
          const s = subjById.get(c.subject_id);
          const fcCode = Number(c.flashcard_number) > 0 ? formatFlashcardCode(c.flashcard_number) : '—';
          return el('tr', {}, [
            el('td', {}, el('span', { class: 'badge badge-neutral mono', text: fcCode, title: c.id })),
            el('td', { class: 'stem-cell' }, [
              el('strong', { text: (c.front || '').slice(0, 110) }),
              el('div', { class: 'muted xs', text: `${s ? s.name + ' · ' : ''}${(c.back || '').slice(0, 110)}` }),
            ]),
            el('td', {}, el('span', { class: 'badge badge-info', text: c.rarity || 'common' })),
            el('td', {}, el('div', { class: 'row' }, [
              el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', onclick: () => { fillCardForm(c); window.scrollTo({ top: 0, behavior: 'smooth' }); } }),
              el('button', {
                type: 'button',
                class: 'btn btn-danger-soft btn-sm',
                text: 'Del',
                onclick: async () => {
                  if (!window.confirm('Delete this flashcard?')) return;
                  const res = await sb.from('flashcards').delete().eq('id', c.id);
                  if (res.error) return App.toast(res.error.message, 'error');
                  App.toast('Flashcard deleted.', 'success');
                  await renderFlashcardsSection(workspace, topbarActions);
                },
              }),
            ])),
          ]);
        })),
      ]);
      listWrap.appendChild(el('div', { class: 'table-wrap' }, table));
    }
    fRarity.addEventListener('change', renderCardsTable);
    fSearch.addEventListener('input', renderCardsTable);

    const listCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between', style: { gap: '10px', flexWrap: 'wrap' } }, [
        el('h3', { class: 'card-title', text: `Flashcards (${cards.length})` }),
        el('div', { class: 'row', style: { flex: '1', justifyContent: 'flex-end', minWidth: '240px' } }, [
          el('div', { style: { flex: '1', maxWidth: '240px' } }, fSearch),
          el('div', { style: { minWidth: '140px' } }, fRarity),
        ]),
      ]),
      listWrap,
    ]);

    workspace.appendChild(el('div', { class: 'split-pane' }, [formCard, listCard]));
    renderCardsTable();
  };
})();
