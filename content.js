(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const RARITIES = ['common', 'rare', 'epic', 'legendary'];
  const FC_CSV_HEADERS = ['subject_slug', 'front', 'back', 'rarity', 'tags', 'image_url'];

  // ==================== REVISION NOTES ====================
  App.sections.revision = async function renderRevisionSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading revision notes...' }));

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

    App.clear(workspace);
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
          await renderRevisionSection(workspace, topbarActions);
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
                  await renderRevisionSection(workspace, topbarActions);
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

    workspace.appendChild(el('div', { class: 'stack-lg' }, [editorCard, listCard]));
    loadNoteIntoForm(null);
    renderNotesTable();
  };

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
      const subjBySlug = new Map(App.taxonomy.subjects.map((s) => [s.slug.toLowerCase(), s]));
      const subjByName = new Map(App.taxonomy.subjects.map((s) => [s.name.toLowerCase(), s]));
      let errCount = 0;

      for (let i = 1; i < matrix.length; i++) {
        const cols = matrix[i];
        if (cols.every((c) => !c.trim())) continue;
        const cell = (k) => (cols[idx[k]] || '').trim();
        const subj = subjBySlug.get(cell('subject_slug').toLowerCase()) || subjByName.get(cell('subject_slug').toLowerCase());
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
        let res = await sb.from('flashcards').insert(validRows);
        if (res.error && /is_published/i.test(res.error.message || '')) {
          res = await sb.from('flashcards').insert(validRows.map(({ is_published, ...rest }) => ({ ...rest, published: is_published })));
        }
        if (res.error) throw res.error;
        App.closeModal();
        App.toast(`Imported ${validRows.length} flashcards!`, 'success');
        if (onImported) onImported();
      } catch (err) {
        App.toast(err.message || 'Import failed.', 'error');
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

  App.sections.flashcards = async function renderFlashcardsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading flashcards...' }));

    await App.loadTaxonomy();
    const sb = App.ensureClient();
    const { data, error } = await sb.from('flashcards').select('*').order('created_at', { ascending: false }).limit(400);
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
        formTitle.textContent = 'Edit Flashcard';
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
          App.toast(err.message || 'Could not save flashcard.', 'error');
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

    const fRarity = el('select', {}, [el('option', { value: '', text: 'All Rarities' }), ...RARITIES.map((r) => el('option', { value: r, text: r.toUpperCase() }))]);
    const listWrap = el('div', { class: 'stack-sm' });

    function renderCardsTable() {
      App.clear(listWrap);
      const filtered = fRarity.value ? cards.filter((c) => (c.rarity || '').toLowerCase() === fRarity.value) : cards;
      if (!filtered.length) {
        listWrap.appendChild(el('div', { class: 'muted', text: 'No flashcards yet.' }));
        return;
      }
      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'Front / Back' }),
          el('th', { text: 'Rarity' }),
          el('th', { text: 'Actions' }),
        ])),
        el('tbody', {}, filtered.map((c) => {
          const s = subjById.get(c.subject_id);
          return el('tr', {}, [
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

    const listCard = el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row-between' }, [
        el('h3', { class: 'card-title', text: `Flashcards (${cards.length})` }),
        el('div', { style: { minWidth: '160px' } }, fRarity),
      ]),
      listWrap,
    ]);

    workspace.appendChild(el('div', { class: 'split-pane' }, [formCard, listCard]));
    renderCardsTable();
  };
})();
