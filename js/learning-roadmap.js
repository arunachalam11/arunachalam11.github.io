(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const ACTIVITY_TYPES = [
    { key: 'rich_text_image', label: '1. Images with Rich Text', icon: '📖' },
    { key: 'match_pairs', label: '2. Match the Following', icon: '🔗' },
    { key: 'spot_diagnosis', label: '3. Spot Diagnosis', icon: '🩻' },
    { key: 'complete_pathway', label: '4. Complete the Pathway', icon: '🧬' },
    { key: 'flashcard', label: '5. Flashcards', icon: '🃏' },
    { key: 'true_false', label: '6. True or False', icon: '✅' },
    { key: 'mnemonic', label: '7. Mnemonics', icon: '💡' },
  ];

  const LESSON_KINDS = [
    { key: 'standard', label: 'Standard Lesson' },
    { key: 'revision_checkpoint', label: 'Spaced Repetition Checkpoint' },
    { key: 'boss_challenge', label: 'Boss Challenge' },
  ];

  let selectedSubjectKey = 'physiology';
  let selectedUnitId = null;
  let selectedChapterId = null;
  let selectedLessonId = null;
  let editingActivityId = null;

  async function uploadLearnMedia(file) {
    if (!file) throw new Error('Select an image file first.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller.');
    const sb = App.ensureClient();
    const ext = (file.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'png';
    const path = `media/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from('learn-media').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'image/png',
    });
    if (error) throw new Error(`Upload failed (${error.message}). Make sure supabase/gamified_learning_roadmap.sql created the 'learn-media' bucket.`);
    const { data } = sb.storage.from('learn-media').getPublicUrl(path);
    return data?.publicUrl || '';
  }

  function makeImageField(labelText, getVal, setVal) {
    const urlInput = el('input', {
      type: 'url',
      placeholder: 'https://... or upload below',
      value: getVal() || '',
      oninput: (e) => setVal(e.target.value.trim()),
    });
    const fileInput = el('input', {
      type: 'file',
      accept: 'image/*',
      style: { display: 'none' },
      onchange: async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try {
          App.toast('Uploading to learn-media...');
          const pubUrl = await uploadLearnMedia(f);
          urlInput.value = pubUrl;
          setVal(pubUrl);
          App.toast('Image uploaded!', 'success');
        } catch (err) {
          App.toast(err.message || 'Upload failed.', 'error');
        } finally {
          fileInput.value = '';
        }
      },
    });

    return el('div', { class: 'field' }, [
      el('span', { text: labelText }),
      el('div', { class: 'row gap-sm' }, [
        urlInput,
        el('button', {
          type: 'button',
          class: 'btn btn-outline',
          text: 'Upload',
          onclick: () => fileInput.click(),
        }),
        fileInput,
      ]),
    ]);
  }

  function defaultPayloadFor(type) {
    switch (type) {
      case 'rich_text_image':
        return {
          display_mode: 'scroll',
          blocks: [
            { type: 'heading', level: 2, text: 'Core Concept Overview' },
            { type: 'rich_text', text: 'Write **bold**, *italic*, __underline__, and H_{2}O / Ca^{2+} medical notes here.' },
            { type: 'callout', variant: 'pearl', title: 'Clinical Pearl', text: 'High-yield exam takeaway.' },
          ],
        };
      case 'match_pairs':
        return {
          prompt: 'Match each clinical finding to its underlying mechanism',
          pairs: [
            { id: 'p1', left_type: 'text', left_text: '', left_image_url: null, right_type: 'text', right_text: '', right_image_url: null, explanation: '' },
            { id: 'p2', left_type: 'text', left_text: '', left_image_url: null, right_type: 'text', right_text: '', right_image_url: null, explanation: '' },
            { id: 'p3', left_type: 'text', left_text: '', left_image_url: null, right_type: 'text', right_text: '', right_image_url: null, explanation: '' },
          ],
        };
      case 'spot_diagnosis':
        return {
          clinical_history: '',
          stem: 'Identify the primary finding or diagnosis.',
          images: [{ url: '', caption: '', annotations: [] }],
          options: ['', '', '', ''],
          correct_index: 0,
          hint: '',
          short_explanation: '',
          detailed_explanation: '',
          characteristic_findings: [''],
          reference_text: '',
        };
      case 'complete_pathway':
        return {
          mode: 'fill_blanks',
          title: 'Complete the Pathway',
          steps: [
            { id: 's1', text: 'Step 1', is_blank: false },
            { id: 's2', text: 'Missing Enzyme / Step', is_blank: true },
            { id: 's3', text: 'Final Outcome', is_blank: false },
          ],
          distractors: ['Distractor A', 'Distractor B'],
          rationale: '',
        };
      case 'flashcard':
        return {
          front: '',
          back: '',
          hint: '',
          pearl: '',
          image_url: '',
          rarity: 'common',
          sync_to_arena: true,
        };
      case 'true_false':
        return {
          statement: '',
          image_url: '',
          correct_answer: true,
          explanation: '',
          exam_trap: '',
        };
      case 'mnemonic':
        return {
          title: 'High-Yield Mnemonic',
          phrase: '',
          memory_hook: '',
          image_url: '',
          items: [
            { token: 'A', meaning: '', detail: '' },
            { token: 'B', meaning: '', detail: '' },
          ],
          self_check_prompt: '',
        };
      default:
        return {};
    }
  }

  App.sections.roadmap = async function renderRoadmapSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading 19-subject curriculum & roadmap builder...' }));

    const sb = App.ensureClient();
    await App.loadTaxonomy(true);

    const [unitsRes, actsRes] = await Promise.all([
      sb.from('units').select('*').order('position', { ascending: true }),
      sb.from('learning_activities').select('*').order('position', { ascending: true }).limit(5000),
    ]);

    if (unitsRes.error || actsRes.error) {
      App.clear(workspace);
      const errMsg = unitsRes.error?.message || actsRes.error?.message || 'Unknown schema error';
      workspace.appendChild(App.buildFeatureRolloutCard({ focus: 'learn' }));
      workspace.appendChild(el('div', {
        class: 'alert alert-danger',
        text: `Learning Roadmap tables not ready (${errMsg}). Run supabase/gamified_learning_roadmap.sql in Supabase SQL Editor first.`,
      }));
      return;
    }

    const units = unitsRes.data || [];
    const activities = actsRes.data || [];
    const chapters = App.taxonomy.chapters || [];
    const lessons = App.taxonomy.lessons || [];

    const resolvedSel = App.resolveSubjectForImport(selectedSubjectKey);
    const activeSubject = resolvedSel.subject;
    const activeCanonical = resolvedSel.canonical || App.CANONICAL_SUBJECTS[0];

    const syncAllBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline',
      text: '🌐 Sync All 19 Subjects',
      onclick: async () => {
        try {
          syncAllBtn.disabled = true;
          syncAllBtn.textContent = 'Syncing...';
          for (const canon of App.CANONICAL_SUBJECTS) {
            await App.ensureCanonicalSubjectInDb(canon);
          }
          await App.loadTaxonomy(true);
          App.toast('All 19 NEET PG subjects verified in database!', 'success');
          await renderRoadmapSection(workspace, topbarActions);
        } catch (err) {
          App.toast(err.message || 'Could not sync subjects.', 'error');
        } finally {
          syncAllBtn.disabled = false;
        }
      },
    });

    const syncChaptersBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: '📚 Sync All 203 Chapters',
      onclick: async () => {
        try {
          syncChaptersBtn.disabled = true;
          syncAllBtn.disabled = true;
          const res = await App.syncCanonicalChapters(null, (msg) => {
            syncChaptersBtn.textContent = msg;
          });
          await renderRoadmapSection(workspace, topbarActions);
          App.toast(
            `Synced ${res.subjectsProcessed} subjects: +${res.unitsCreated} unit(s), +${res.chaptersCreated} chapter(s) created.`,
            'success',
          );
        } catch (err) {
          App.toast(err.message || 'Could not sync chapters.', 'error');
        } finally {
          syncChaptersBtn.disabled = false;
          syncAllBtn.disabled = false;
          syncChaptersBtn.textContent = '📚 Sync All 203 Chapters';
        }
      },
    });

    topbarActions.appendChild(syncAllBtn);
    topbarActions.appendChild(syncChaptersBtn);
    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-outline',
      text: '↻ Refresh',
      onclick: () => renderRoadmapSection(workspace, topbarActions),
    }));

    App.clear(workspace);

    // 0. App Visibility & Testing Toggle (Live vs Coming Soon)
    workspace.appendChild(App.buildFeatureRolloutCard({ focus: 'learn' }));

    // 1. 19-Subject Strip Card
    const subjectSelect = el('select', {
      onchange: (e) => {
        selectedSubjectKey = e.target.value;
        selectedUnitId = null;
        selectedChapterId = null;
        selectedLessonId = null;
        editingActivityId = null;
        renderRoadmapSection(workspace, topbarActions);
      },
    }, App.CANONICAL_SUBJECTS.map((c) => {
      const m = App.resolveSubjectForImport(c.slug).subject;
      return el('option', {
        value: c.slug,
        selected: c.slug === activeCanonical.slug,
        text: `${c.position}. ${c.name}${m ? '' : ' (Not synced to DB yet)'}`,
      });
    }));

    const subjectCard = el('div', { class: 'card stack-sm' }, [
      el('div', { class: 'row-between wrap gap-sm' }, [
        el('div', {}, [
          el('h3', { class: 'card-title', text: `${activeCanonical.icon} ${activeCanonical.name} Roadmap` }),
          el('div', {
            class: 'muted xs',
            text: activeSubject
              ? `DB ID: ${activeSubject.id} · Units -> Chapters -> Lessons -> 7 Activity Types`
              : 'This subject row is not in your subjects table yet. Click "Create Subject Row" to start authoring.',
          }),
        ]),
        el('div', { class: 'row gap-sm wrap' }, [
          subjectSelect,
          el('button', {
            type: 'button',
            class: 'btn btn-outline',
            text: `↻ Sync ${activeCanonical.name} Chapters`,
            onclick: async (ev) => {
              const btn = ev.currentTarget;
              try {
                btn.disabled = true;
                btn.textContent = 'Syncing...';
                const res = await App.syncCanonicalChapters(activeCanonical.slug);
                await renderRoadmapSection(workspace, topbarActions);
                App.toast(
                  `${activeCanonical.name}: +${res.chaptersCreated} chapter(s) added, ${res.chaptersUpdated} updated.`,
                  'success',
                );
              } catch (err) {
                App.toast(err.message || 'Failed to sync chapters.', 'error');
              } finally {
                btn.disabled = false;
              }
            },
          }),
          !activeSubject ? el('button', {
            type: 'button',
            class: 'btn btn-primary',
            text: '+ Create Subject Row',
            onclick: async () => {
              try {
                await App.ensureCanonicalSubjectInDb(activeCanonical);
                App.toast(`Created ${activeCanonical.name}!`, 'success');
                await renderRoadmapSection(workspace, topbarActions);
              } catch (err) {
                App.toast(err.message || 'Failed to create subject.', 'error');
              }
            },
          }) : null,
        ].filter(Boolean)),
      ]),
    ]);
    workspace.appendChild(subjectCard);

    if (!activeSubject) return;

    // Filter hierarchy for selected subject
    const subjUnits = units.filter((u) => u.subject_id === activeSubject.id);
    const subjChapters = chapters.filter((c) => c.subject_id === activeSubject.id);
    const ungroupedChapters = subjChapters.filter((c) => !c.unit_id);

    if (selectedUnitId && selectedUnitId !== '__ungrouped__' && !subjUnits.some((u) => u.id === selectedUnitId)) {
      selectedUnitId = null;
    }
    if (selectedUnitId === '__ungrouped__' && ungroupedChapters.length === 0) {
      selectedUnitId = null;
    }
    if (!selectedUnitId) {
      if (subjUnits.length > 0) selectedUnitId = subjUnits[0].id;
      else if (ungroupedChapters.length > 0) selectedUnitId = '__ungrouped__';
    }

    const unitChapters = selectedUnitId === '__ungrouped__'
      ? ungroupedChapters
      : selectedUnitId
        ? subjChapters.filter((c) => c.unit_id === selectedUnitId)
        : ungroupedChapters;

    if (selectedChapterId && !unitChapters.some((c) => c.id === selectedChapterId)) selectedChapterId = null;
    if (!selectedChapterId && unitChapters.length > 0) selectedChapterId = unitChapters[0].id;

    const chapLessons = selectedChapterId ? lessons.filter((l) => l.chapter_id === selectedChapterId) : [];
    if (selectedLessonId && !chapLessons.some((l) => l.id === selectedLessonId)) selectedLessonId = null;
    if (!selectedLessonId && chapLessons.length > 0) selectedLessonId = chapLessons[0].id;

    const lessonActivities = selectedLessonId ? activities.filter((a) => a.lesson_id === selectedLessonId) : [];

    // 2. Three-column hierarchy grid: Units | Chapters | Lessons
    const hierarchyGrid = el('div', { class: 'roadmap-columns' });

    // --- Column A: Units (with Sequential Lock toggle) ---
    hierarchyGrid.appendChild(el('div', { class: 'card stack-sm' }, [
      el('div', { class: 'row-between' }, [
        el('strong', { text: `Units (${subjUnits.length})` }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '+ Add Unit',
          onclick: () => openUnitModal(activeSubject, null, subjUnits.length + 1, () => renderRoadmapSection(workspace, topbarActions)),
        }),
      ]),
      (subjUnits.length === 0 && ungroupedChapters.length === 0)
        ? el('div', { class: 'muted xs', text: 'No units yet. Add Unit 1 or click Sync Chapters above to populate the syllabus.' })
        : el('div', { class: 'stack-xs' }, [
            ...subjUnits.map((u) => {
            const active = u.id === selectedUnitId;
            return el('div', {
              class: `roadmap-node-card ${active ? 'active' : ''}`,
              onclick: () => {
                selectedUnitId = u.id;
                selectedChapterId = null;
                selectedLessonId = null;
                editingActivityId = null;
                renderRoadmapSection(workspace, topbarActions);
              },
            }, [
              el('div', { class: 'row-between gap-sm' }, [
                el('strong', { text: `${u.position}. ${u.title}` }),
                el('span', {
                  class: `badge ${u.is_published ? 'badge-success' : 'badge-muted'}`,
                  text: u.is_published ? 'Live' : 'Draft',
                }),
              ]),
              el('div', { class: 'row-between gap-xs', style: { marginTop: '6px' } }, [
                el('button', {
                  type: 'button',
                  class: 'btn btn-ghost btn-sm',
                  text: u.sequential_lock ? '🔒 Sequential Lock' : '🔓 Free Access',
                  onclick: async (ev) => {
                    ev.stopPropagation();
                    const { error } = await sb.from('units').update({ sequential_lock: !u.sequential_lock }).eq('id', u.id);
                    if (error) App.toast(error.message, 'error');
                    else {
                      App.toast(`Unit set to ${!u.sequential_lock ? 'Sequential Lock' : 'Free Access'}`, 'success');
                      await renderRoadmapSection(workspace, topbarActions);
                    }
                  },
                }),
                el('div', { class: 'row gap-xs' }, [
                  el('button', {
                    type: 'button',
                    class: 'btn btn-ghost btn-sm',
                    text: 'Edit',
                    onclick: (ev) => {
                      ev.stopPropagation();
                      openUnitModal(activeSubject, u, u.position, () => renderRoadmapSection(workspace, topbarActions));
                    },
                  }),
                  el('button', {
                    type: 'button',
                    class: 'btn btn-ghost btn-sm text-danger',
                    text: '✕',
                    onclick: async (ev) => {
                      ev.stopPropagation();
                      if (!confirm(`Delete unit "${u.title}"? Chapters will become ungrouped.`)) return;
                      const { error } = await sb.from('units').delete().eq('id', u.id);
                      if (error) App.toast(error.message, 'error');
                      else await renderRoadmapSection(workspace, topbarActions);
                    },
                  }),
                ]),
              ]),
            ]);
          }),
          ungroupedChapters.length > 0 ? el('div', {
            class: `roadmap-node-card ${selectedUnitId === '__ungrouped__' ? 'active' : ''}`,
            onclick: () => {
              selectedUnitId = '__ungrouped__';
              selectedChapterId = null;
              selectedLessonId = null;
              editingActivityId = null;
              renderRoadmapSection(workspace, topbarActions);
            },
          }, [
            el('div', { class: 'row-between gap-sm' }, [
              el('strong', { text: `Ungrouped Chapters (${ungroupedChapters.length})` }),
              el('span', { class: 'badge badge-muted', text: 'Direct' }),
            ]),
          ]) : null,
        ].filter(Boolean)),
    ]));

    // --- Column B: Chapters ---
    hierarchyGrid.appendChild(el('div', { class: 'card stack-sm' }, [
      el('div', { class: 'row-between' }, [
        el('strong', { text: `Chapters (${unitChapters.length})` }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '+ Add Chapter',
          onclick: () => openChapterModal(
            activeSubject,
            selectedUnitId === '__ungrouped__' ? null : selectedUnitId,
            null,
            unitChapters.length + 1,
            () => renderRoadmapSection(workspace, topbarActions),
          ),
        }),
      ]),
      unitChapters.length === 0
        ? el('div', { class: 'muted xs', text: 'No chapters in this unit yet.' })
        : el('div', { class: 'stack-xs' }, unitChapters.map((c) => {
            const active = c.id === selectedChapterId;
            return el('div', {
              class: `roadmap-node-card ${active ? 'active' : ''}`,
              onclick: () => {
                selectedChapterId = c.id;
                selectedLessonId = null;
                editingActivityId = null;
                renderRoadmapSection(workspace, topbarActions);
              },
            }, [
              el('div', { class: 'row-between gap-sm' }, [
                el('strong', { text: `${c.position}. ${c.name}` }),
                el('span', {
                  class: `badge ${c.is_published ? 'badge-success' : 'badge-muted'}`,
                  text: c.is_published ? 'Live' : 'Draft',
                }),
              ]),
              el('div', { class: 'row-end gap-xs', style: { marginTop: '6px' } }, [
                el('button', {
                  type: 'button',
                  class: 'btn btn-ghost btn-sm',
                  text: 'Edit',
                  onclick: (ev) => {
                    ev.stopPropagation();
                    openChapterModal(activeSubject, selectedUnitId, c, c.position, () => renderRoadmapSection(workspace, topbarActions));
                  },
                }),
                el('button', {
                  type: 'button',
                  class: 'btn btn-ghost btn-sm text-danger',
                  text: '✕',
                  onclick: async (ev) => {
                    ev.stopPropagation();
                    if (!confirm(`Delete chapter "${c.name}" and its lessons?`)) return;
                    const { error } = await sb.from('chapters').delete().eq('id', c.id);
                    if (error) App.toast(error.message, 'error');
                    else await renderRoadmapSection(workspace, topbarActions);
                  },
                }),
              ]),
            ]);
          })),
    ]));

    // --- Column C: Lessons ---
    hierarchyGrid.appendChild(el('div', { class: 'card stack-sm' }, [
      el('div', { class: 'row-between' }, [
        el('strong', { text: `Lessons (${chapLessons.length})` }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          disabled: !selectedChapterId,
          text: '+ Add Lesson',
          onclick: () => openLessonModal(selectedChapterId, null, chapLessons.length + 1, () => renderRoadmapSection(workspace, topbarActions)),
        }),
      ]),
      !selectedChapterId
        ? el('div', { class: 'muted xs', text: 'Select or create a chapter first.' })
        : chapLessons.length === 0
          ? el('div', { class: 'muted xs', text: 'No lessons in this chapter yet.' })
          : el('div', { class: 'stack-xs' }, chapLessons.map((l) => {
              const active = l.id === selectedLessonId;
              const actCount = activities.filter((a) => a.lesson_id === l.id).length;
              const kindBadge = l.lesson_kind === 'boss_challenge'
                ? '👑 Boss'
                : l.lesson_kind === 'revision_checkpoint'
                  ? '🔁 SRS'
                  : '📘 Lesson';
              return el('div', {
                class: `roadmap-node-card ${active ? 'active' : ''}`,
                onclick: () => {
                  selectedLessonId = l.id;
                  editingActivityId = null;
                  renderRoadmapSection(workspace, topbarActions);
                },
              }, [
                el('div', { class: 'row-between gap-sm' }, [
                  el('strong', { text: `${l.position}. ${l.title}` }),
                  el('span', {
                    class: `badge ${l.is_published ? 'badge-success' : 'badge-muted'}`,
                    text: l.is_published ? 'Live' : 'Draft',
                  }),
                ]),
                el('div', { class: 'row-between gap-xs muted xs', style: { marginTop: '4px' } }, [
                  el('span', { text: `${kindBadge} · ${actCount} activities · +${l.xp_reward ?? 25} XP` }),
                  el('div', { class: 'row gap-xs' }, [
                    el('button', {
                      type: 'button',
                      class: 'btn btn-ghost btn-sm',
                      text: 'Edit',
                      onclick: (ev) => {
                        ev.stopPropagation();
                        openLessonModal(selectedChapterId, l, l.position, () => renderRoadmapSection(workspace, topbarActions));
                      },
                    }),
                    el('button', {
                      type: 'button',
                      class: 'btn btn-ghost btn-sm text-danger',
                      text: '✕',
                      onclick: async (ev) => {
                        ev.stopPropagation();
                        if (!confirm(`Delete lesson "${l.title}"?`)) return;
                        const { error } = await sb.from('lessons').delete().eq('id', l.id);
                        if (error) App.toast(error.message, 'error');
                        else await renderRoadmapSection(workspace, topbarActions);
                      },
                    }),
                  ]),
                ]),
              ]);
            })),
    ]));

    workspace.appendChild(hierarchyGrid);

    // 3. 7-Activity Studio Panel for Selected Lesson
    const selectedLesson = chapLessons.find((l) => l.id === selectedLessonId);
    if (!selectedLesson) {
      workspace.appendChild(el('div', {
        class: 'card muted',
        text: 'Select a lesson above to author and reorder its interactive activities across the 7 supported formats.',
      }));
      return;
    }

    const activityStudio = el('div', { class: 'card stack-md' });
    const createBar = el('div', { class: 'row wrap gap-xs' }, ACTIVITY_TYPES.map((t) =>
      el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: `${t.icon} + ${t.label.replace(/^\d+\.\s*/, '')}`,
        onclick: async () => {
          try {
            const payload = defaultPayloadFor(t.key);
            const { data, error } = await sb.from('learning_activities').insert({
              lesson_id: selectedLesson.id,
              activity_type: t.key,
              title: t.label.replace(/^\d+\.\s*/, ''),
              position: lessonActivities.length + 1,
              estimated_seconds: t.key === 'rich_text_image' ? 60 : 45,
              xp_reward: 10,
              counts_for_mastery: t.key !== 'rich_text_image',
              payload,
              is_published: true,
            }).select().single();
            if (error) throw error;
            editingActivityId = data.id;
            App.toast(`Added ${t.label}`, 'success');
            await renderRoadmapSection(workspace, topbarActions);
          } catch (err) {
            App.toast(err.message || 'Could not create activity.', 'error');
          }
        },
      })
    ));

    activityStudio.appendChild(el('div', { class: 'row-between wrap gap-sm' }, [
      el('div', {}, [
        el('h3', { class: 'card-title', text: `Activities in "${selectedLesson.title}" (${lessonActivities.length})` }),
        el('div', { class: 'muted xs', text: 'Add any of the 7 unified medical learning formats below, edit content, and preview mobile layout.' }),
      ]),
      el('div', { class: 'row gap-xs' }, [
        el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: '⬇ Export JSON',
          onclick: () => App.downloadText(
            `${App.slugify(selectedLesson.title)}-activities.json`,
            JSON.stringify(lessonActivities, null, 2),
            'application/json'
          ),
        }),
      ]),
    ]));
    activityStudio.appendChild(createBar);

    const splitGrid = el('div', { class: 'roadmap-studio-split' });

    // Left: Activity list
    const listCol = el('div', { class: 'stack-xs' });
    if (lessonActivities.length === 0) {
      listCol.appendChild(el('div', { class: 'muted xs', text: 'No activities yet. Click one of the 7 activity buttons above to add your first block.' }));
    } else {
      lessonActivities.forEach((act, idx) => {
        const meta = ACTIVITY_TYPES.find((t) => t.key === act.activity_type) || { icon: '📘', label: act.activity_type };
        const isEditing = act.id === editingActivityId;
        listCol.appendChild(el('div', {
          class: `roadmap-node-card ${isEditing ? 'active' : ''}`,
          onclick: () => {
            editingActivityId = act.id;
            renderRoadmapSection(workspace, topbarActions);
          },
        }, [
          el('div', { class: 'row-between gap-xs' }, [
            el('strong', { text: `${idx + 1}. ${meta.icon} ${act.title || meta.label}` }),
            el('span', { class: `badge ${act.is_published ? 'badge-success' : 'badge-muted'}`, text: act.is_published ? 'Live' : 'Draft' }),
          ]),
          el('div', { class: 'row-between gap-xs muted xs', style: { marginTop: '4px' } }, [
            el('span', { text: `${meta.label} · ${act.estimated_seconds}s` }),
            el('div', { class: 'row gap-xs' }, [
              idx > 0 ? el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: '↑',
                onclick: async (ev) => {
                  ev.stopPropagation();
                  const prev = lessonActivities[idx - 1];
                  await sb.from('learning_activities').update({ position: prev.position }).eq('id', act.id);
                  await sb.from('learning_activities').update({ position: act.position }).eq('id', prev.id);
                  await renderRoadmapSection(workspace, topbarActions);
                },
              }) : null,
              idx < lessonActivities.length - 1 ? el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: '↓',
                onclick: async (ev) => {
                  ev.stopPropagation();
                  const next = lessonActivities[idx + 1];
                  await sb.from('learning_activities').update({ position: next.position }).eq('id', act.id);
                  await sb.from('learning_activities').update({ position: act.position }).eq('id', next.id);
                  await renderRoadmapSection(workspace, topbarActions);
                },
              }) : null,
              el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm text-danger',
                text: '✕',
                onclick: async (ev) => {
                  ev.stopPropagation();
                  if (!confirm(`Delete activity "${act.title}"?`)) return;
                  const { error } = await sb.from('learning_activities').delete().eq('id', act.id);
                  if (error) App.toast(error.message, 'error');
                  else {
                    if (editingActivityId === act.id) editingActivityId = null;
                    await renderRoadmapSection(workspace, topbarActions);
                  }
                },
              }),
            ].filter(Boolean)),
          ]),
        ]));
      });
    }

    // Right: Selected Activity Editor
    const editorCol = el('div', { class: 'stack-md' });
    const activeAct = lessonActivities.find((a) => a.id === editingActivityId) || lessonActivities[0] || null;
    if (activeAct) {
      editingActivityId = activeAct.id;
      buildActivityEditorPanel(editorCol, activeAct, async () => {
        await renderRoadmapSection(workspace, topbarActions);
      });
    } else {
      editorCol.appendChild(el('div', { class: 'muted xs', text: 'Select an activity on the left to edit its structured fields.' }));
    }

    splitGrid.appendChild(listCol);
    splitGrid.appendChild(editorCol);
    activityStudio.appendChild(splitGrid);
    workspace.appendChild(activityStudio);
  };

  function openUnitModal(subject, existing, defaultPos, onSaved) {
    const sb = App.ensureClient();
    const titleInp = el('input', { type: 'text', value: existing?.title || '', placeholder: 'e.g. Unit 1: Cardiovascular Physiology' });
    const descInp = el('textarea', { rows: 2, placeholder: 'Optional unit overview' }, []);
    descInp.value = existing?.description || '';
    const posInp = el('input', { type: 'number', min: 1, value: String(existing?.position || defaultPos) });
    const seqCb = el('input', { type: 'checkbox', checked: existing ? !!existing.sequential_lock : true });
    const pubCb = el('input', { type: 'checkbox', checked: existing ? !!existing.is_published : true });

    const body = el('div', { class: 'stack-sm' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Unit Title' }), titleInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Description' }), descInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Display Order' }), posInp]),
      el('label', { class: 'checkbox-line' }, [seqCb, el('span', { text: 'Sequential Lock (students complete lessons in order)' })]),
      el('label', { class: 'checkbox-line' }, [pubCb, el('span', { text: 'Published (visible in app)' })]),
    ]);

    App.openModal(existing ? 'Edit Unit' : 'Create Unit', body, [
      el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
      el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Save Unit',
        onclick: async () => {
          const title = titleInp.value.trim();
          if (!title) { App.toast('Unit title is required.', 'error'); return; }
          const row = {
            subject_id: subject.id,
            slug: existing?.slug || App.slugify(`${subject.slug}-${title}`),
            title,
            description: descInp.value.trim(),
            position: Math.max(1, Number(posInp.value) || 1),
            sequential_lock: seqCb.checked,
            is_published: pubCb.checked,
          };
          const res = existing
            ? await sb.from('units').update(row).eq('id', existing.id)
            : await sb.from('units').insert(row);
          if (res.error) App.toast(res.error.message, 'error');
          else {
            App.closeModal();
            App.toast('Unit saved!', 'success');
            await onSaved();
          }
        },
      }),
    ]);
  }

  function openChapterModal(subject, unitId, existing, defaultPos, onSaved) {
    const sb = App.ensureClient();
    const nameInp = el('input', { type: 'text', value: existing?.name || '', placeholder: 'e.g. Cardiac Cycle & ECG' });
    const descInp = el('textarea', { rows: 2, placeholder: 'Optional chapter summary' });
    descInp.value = existing?.description || '';
    const posInp = el('input', { type: 'number', min: 1, value: String(existing?.position || defaultPos) });
    const pubCb = el('input', { type: 'checkbox', checked: existing ? !!existing.is_published : true });

    const body = el('div', { class: 'stack-sm' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Chapter Name' }), nameInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Description' }), descInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Order' }), posInp]),
      el('label', { class: 'checkbox-line' }, [pubCb, el('span', { text: 'Published' })]),
    ]);

    App.openModal(existing ? 'Edit Chapter' : 'Create Chapter', body, [
      el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
      el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Save Chapter',
        onclick: async () => {
          const name = nameInp.value.trim();
          if (!name) { App.toast('Chapter name required.', 'error'); return; }
          const row = {
            subject_id: subject.id,
            unit_id: unitId || null,
            slug: existing?.slug || App.slugify(name),
            name,
            description: descInp.value.trim(),
            position: Math.max(1, Number(posInp.value) || 1),
            is_published: pubCb.checked,
          };
          const res = existing
            ? await sb.from('chapters').update(row).eq('id', existing.id)
            : await sb.from('chapters').insert(row);
          if (res.error) App.toast(res.error.message, 'error');
          else {
            App.closeModal();
            App.toast('Chapter saved!', 'success');
            await onSaved();
          }
        },
      }),
    ]);
  }

  function openLessonModal(chapterId, existing, defaultPos, onSaved) {
    const sb = App.ensureClient();
    const titleInp = el('input', { type: 'text', value: existing?.title || '', placeholder: 'e.g. Frank-Starling Law' });
    const descInp = el('textarea', { rows: 2, placeholder: 'Brief learning objective' });
    descInp.value = existing?.description || '';
    const kindSel = el('select', {}, LESSON_KINDS.map((k) =>
      el('option', { value: k.key, selected: (existing?.lesson_kind || 'standard') === k.key, text: k.label })
    ));
    const secInp = el('input', { type: 'number', min: 15, value: String(existing?.estimated_seconds || 90) });
    const xpInp = el('input', { type: 'number', min: 5, value: String(existing?.xp_reward || 25) });
    const passInp = el('input', { type: 'number', min: 0, max: 100, value: String(existing?.pass_score_percent ?? 75) });
    const posInp = el('input', { type: 'number', min: 1, value: String(existing?.position || defaultPos) });
    const pubCb = el('input', { type: 'checkbox', checked: existing ? !!existing.is_published : true });

    const body = el('div', { class: 'stack-sm' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Lesson Title' }), titleInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Description' }), descInp]),
      el('div', { class: 'form-grid' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Node Type' }), kindSel]),
        el('label', { class: 'field' }, [el('span', { text: 'Order' }), posInp]),
        el('label', { class: 'field' }, [el('span', { text: 'Est. Seconds' }), secInp]),
        el('label', { class: 'field' }, [el('span', { text: 'XP Reward' }), xpInp]),
        el('label', { class: 'field' }, [el('span', { text: 'Boss/Pass %' }), passInp]),
      ]),
      el('label', { class: 'checkbox-line' }, [pubCb, el('span', { text: 'Published' })]),
    ]);

    App.openModal(existing ? 'Edit Lesson' : 'Create Lesson', body, [
      el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
      el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Save Lesson',
        onclick: async () => {
          const title = titleInp.value.trim();
          if (!title) { App.toast('Lesson title required.', 'error'); return; }
          const row = {
            chapter_id: chapterId,
            title,
            description: descInp.value.trim(),
            lesson_kind: kindSel.value,
            estimated_seconds: Math.max(5, Number(secInp.value) || 60),
            xp_reward: Math.max(0, Number(xpInp.value) || 25),
            pass_score_percent: Math.min(100, Math.max(0, Number(passInp.value) || 75)),
            position: Math.max(1, Number(posInp.value) || 1),
            is_published: pubCb.checked,
          };
          const res = existing
            ? await sb.from('lessons').update(row).eq('id', existing.id)
            : await sb.from('lessons').insert(row);
          if (res.error) App.toast(res.error.message, 'error');
          else {
            App.closeModal();
            App.toast('Lesson saved!', 'success');
            await onSaved();
          }
        },
      }),
    ]);
  }

  function buildActivityEditorPanel(mount, act, onReload) {
    App.clear(mount);
    const sb = App.ensureClient();
    const payload = JSON.parse(JSON.stringify(act.payload || defaultPayloadFor(act.activity_type)));

    const titleInp = el('input', { type: 'text', value: act.title || '' });
    const secInp = el('input', { type: 'number', min: 5, value: String(act.estimated_seconds || 45) });
    const xpInp = el('input', { type: 'number', min: 0, value: String(act.xp_reward || 10) });
    const pubCb = el('input', { type: 'checkbox', checked: !!act.is_published });
    const masteryCb = el('input', {
      type: 'checkbox',
      checked: act.activity_type === 'rich_text_image' ? false : !!act.counts_for_mastery,
      disabled: act.activity_type === 'rich_text_image',
    });

    const dynamicContainer = el('div', { class: 'stack-sm' });
    const redrawDynamic = () => {
      App.clear(dynamicContainer);
      renderPayloadForm(dynamicContainer, act.activity_type, payload, redrawDynamic);
    };
    redrawDynamic();

    mount.appendChild(el('div', { class: 'row-between wrap gap-sm' }, [
      el('strong', { text: `Editing: ${act.activity_type}` }),
      el('div', { class: 'row gap-xs' }, [
        el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: '📱 Preview',
          onclick: () => openPreviewModal(titleInp.value.trim(), act.activity_type, payload),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '💾 Save Activity',
          onclick: async () => {
            const { error } = await sb.from('learning_activities').update({
              title: titleInp.value.trim() || 'Activity',
              estimated_seconds: Math.max(5, Number(secInp.value) || 45),
              xp_reward: Math.max(0, Number(xpInp.value) || 10),
              counts_for_mastery: act.activity_type === 'rich_text_image' ? false : masteryCb.checked,
              is_published: pubCb.checked,
              payload,
            }).eq('id', act.id);
            if (error) App.toast(error.message, 'error');
            else {
              App.toast('Activity saved!', 'success');
              await onReload();
            }
          },
        }),
      ]),
    ]));

    mount.appendChild(el('div', { class: 'form-grid' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Activity Title' }), titleInp]),
      el('label', { class: 'field' }, [el('span', { text: 'Duration (sec)' }), secInp]),
      el('label', { class: 'field' }, [el('span', { text: 'XP Reward' }), xpInp]),
    ]));
    mount.appendChild(el('div', { class: 'row wrap gap-md' }, [
      el('label', { class: 'checkbox-line' }, [pubCb, el('span', { text: 'Published' })]),
      el('label', { class: 'checkbox-line' }, [masteryCb, el('span', { text: 'Counts toward recall mastery' })]),
    ]));
    mount.appendChild(dynamicContainer);
  }

  function renderPayloadForm(mount, type, payload, redraw) {
    if (type === 'rich_text_image') {
      const modeSel = el('select', {
        onchange: (e) => { payload.display_mode = e.target.value; },
      }, [
        el('option', { value: 'scroll', selected: payload.display_mode !== 'cards', text: 'Vertical Scroll Mode' }),
        el('option', { value: 'cards', selected: payload.display_mode === 'cards', text: 'Swipeable Cards Mode' }),
      ]);
      mount.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Display Layout' }), modeSel]));
      payload.blocks = Array.isArray(payload.blocks) ? payload.blocks : [];

      payload.blocks.forEach((b, idx) => {
        const blockCard = el('div', { class: 'subcard stack-xs' }, [
          el('div', { class: 'row-between' }, [
            el('strong', { text: `Block ${idx + 1} · ${b.type}` }),
            el('div', { class: 'row gap-xs' }, [
              idx > 0 ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '↑', onclick: () => { [payload.blocks[idx - 1], payload.blocks[idx]] = [payload.blocks[idx], payload.blocks[idx - 1]]; redraw(); } }) : null,
              idx < payload.blocks.length - 1 ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '↓', onclick: () => { [payload.blocks[idx + 1], payload.blocks[idx]] = [payload.blocks[idx], payload.blocks[idx + 1]]; redraw(); } }) : null,
              el('button', { type: 'button', class: 'btn btn-ghost btn-sm text-danger', text: '✕', onclick: () => { payload.blocks.splice(idx, 1); redraw(); } }),
            ].filter(Boolean)),
          ]),
        ]);

        if (b.type === 'heading') {
          blockCard.appendChild(el('input', { type: 'text', value: b.text || '', placeholder: 'Heading text', oninput: (e) => { b.text = e.target.value; } }));
        } else if (b.type === 'rich_text') {
          const ta = el('textarea', { rows: 3, placeholder: 'Use **bold**, *italic*, __underline__, _{sub}, ^{sup}', oninput: (e) => { b.text = e.target.value; } });
          ta.value = b.text || '';
          blockCard.appendChild(ta);
        } else if (b.type === 'list') {
          const ta = el('textarea', { rows: 3, placeholder: 'One bullet item per line', oninput: (e) => { b.items = e.target.value.split(/\r?\n/).filter((x) => x.trim()); } });
          ta.value = (b.items || []).join('\n');
          blockCard.appendChild(ta);
          blockCard.appendChild(el('label', { class: 'checkbox-line' }, [
            el('input', { type: 'checkbox', checked: !!b.ordered, onchange: (e) => { b.ordered = e.target.checked; } }),
            el('span', { text: 'Numbered list' }),
          ]));
        } else if (b.type === 'image') {
          blockCard.appendChild(makeImageField('Image URL', () => b.url, (v) => { b.url = v; }));
          blockCard.appendChild(el('input', { type: 'text', value: b.caption || '', placeholder: 'Image caption', oninput: (e) => { b.caption = e.target.value; } }));
        } else if (b.type === 'table') {
          blockCard.appendChild(el('input', { type: 'text', value: b.title || '', placeholder: 'Table title', oninput: (e) => { b.title = e.target.value; } }));
          blockCard.appendChild(el('input', { type: 'text', value: (b.headers || []).join(' | '), placeholder: 'Headers separated by |', oninput: (e) => { b.headers = e.target.value.split('|').map((s) => s.trim()); } }));
          const rowsTa = el('textarea', { rows: 3, placeholder: 'Rows (one row per line, columns separated by |)', oninput: (e) => { b.rows = e.target.value.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split('|').map((c) => c.trim())); } });
          rowsTa.value = (b.rows || []).map((r) => r.join(' | ')).join('\n');
          blockCard.appendChild(rowsTa);
        } else if (b.type === 'formula') {
          blockCard.appendChild(el('input', { type: 'text', value: b.title || '', placeholder: 'Formula name', oninput: (e) => { b.title = e.target.value; } }));
          blockCard.appendChild(el('input', { type: 'text', value: b.equation || '', placeholder: 'e.g. CO = HR x SV or H_{2}O + CO_{2}', oninput: (e) => { b.equation = e.target.value; } }));
          blockCard.appendChild(el('input', { type: 'text', value: b.note || '', placeholder: 'Clinical note', oninput: (e) => { b.note = e.target.value; } }));
        } else if (b.type === 'flow') {
          blockCard.appendChild(el('input', { type: 'text', value: b.title || '', placeholder: 'Flowchart title', oninput: (e) => { b.title = e.target.value; } }));
          const stepsTa = el('textarea', { rows: 3, placeholder: 'One step per line', oninput: (e) => { b.steps = e.target.value.split(/\r?\n/).filter((s) => s.trim()); } });
          stepsTa.value = (b.steps || []).join('\n');
          blockCard.appendChild(stepsTa);
        } else if (b.type === 'callout') {
          blockCard.appendChild(el('select', { onchange: (e) => { b.variant = e.target.value; } }, [
            el('option', { value: 'high_yield', selected: b.variant === 'high_yield', text: 'High-Yield Fact' }),
            el('option', { value: 'pearl', selected: b.variant === 'pearl', text: 'Clinical Pearl' }),
            el('option', { value: 'tip', selected: b.variant === 'tip', text: 'Exam Tip' }),
            el('option', { value: 'warning', selected: b.variant === 'warning', text: 'Warning / Trap' }),
          ]));
          blockCard.appendChild(el('input', { type: 'text', value: b.title || '', placeholder: 'Callout title', oninput: (e) => { b.title = e.target.value; } }));
          const cTa = el('textarea', { rows: 2, placeholder: 'Callout message', oninput: (e) => { b.text = e.target.value; } });
          cTa.value = b.text || '';
          blockCard.appendChild(cTa);
        } else if (b.type === 'expandable') {
          blockCard.appendChild(el('input', { type: 'text', value: b.title || '', placeholder: 'Expandable heading', oninput: (e) => { b.title = e.target.value; } }));
          const eTa = el('textarea', { rows: 3, placeholder: 'Detailed explanation inside collapsible drawer', oninput: (e) => { b.body = e.target.value; } });
          eTa.value = b.body || '';
          blockCard.appendChild(eTa);
        }

        mount.appendChild(blockCard);
      });

      const blockTemplates = [
        ['+ Heading', { type: 'heading', level: 2, text: '' }],
        ['+ Rich Text', { type: 'rich_text', text: '' }],
        ['+ List', { type: 'list', ordered: false, items: ['Point 1', 'Point 2'] }],
        ['+ Image', { type: 'image', url: '', caption: '' }],
        ['+ Table', { type: 'table', title: 'Comparison', headers: ['Feature', 'Condition A', 'Condition B'], rows: [['Pathology', '', '']] }],
        ['+ Formula', { type: 'formula', title: 'Key Equation', equation: '', note: '' }],
        ['+ Flow', { type: 'flow', title: 'Sequence', steps: ['Step 1', 'Step 2'] }],
        ['+ Callout', { type: 'callout', variant: 'pearl', title: 'Clinical Pearl', text: '' }],
        ['+ Expandable', { type: 'expandable', title: 'Detailed Mechanism', body: '' }],
      ];
      mount.appendChild(el('div', { class: 'row wrap gap-xs' }, blockTemplates.map(([lbl, tmpl]) =>
        el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: lbl,
          onclick: () => { payload.blocks.push(JSON.parse(JSON.stringify(tmpl))); redraw(); },
        })
      )));
    } else if (type === 'match_pairs') {
      mount.appendChild(el('label', { class: 'field' }, [
        el('span', { text: 'Prompt' }),
        el('input', { type: 'text', value: payload.prompt || '', oninput: (e) => { payload.prompt = e.target.value; } }),
      ]));
      payload.pairs = Array.isArray(payload.pairs) ? payload.pairs : [];
      payload.pairs.forEach((p, idx) => {
        mount.appendChild(el('div', { class: 'subcard stack-xs' }, [
          el('div', { class: 'row-between' }, [
            el('strong', { text: `Pair ${idx + 1}` }),
            payload.pairs.length > 2 ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm text-danger', text: 'Remove', onclick: () => { payload.pairs.splice(idx, 1); redraw(); } }) : null,
          ].filter(Boolean)),
          el('div', { class: 'form-grid' }, [
            el('select', { onchange: (e) => { p.left_type = e.target.value; redraw(); } }, [
              el('option', { value: 'text', selected: p.left_type !== 'image', text: 'Left: Text' }),
              el('option', { value: 'image', selected: p.left_type === 'image', text: 'Left: Image' }),
            ]),
            el('select', { onchange: (e) => { p.right_type = e.target.value; redraw(); } }, [
              el('option', { value: 'text', selected: p.right_type !== 'image', text: 'Right: Text' }),
              el('option', { value: 'image', selected: p.right_type === 'image', text: 'Right: Image' }),
            ]),
          ]),
          el('input', { type: 'text', value: p.left_text || '', placeholder: 'Left label / text', oninput: (e) => { p.left_text = e.target.value; } }),
          p.left_type === 'image' ? makeImageField('Left Image', () => p.left_image_url, (v) => { p.left_image_url = v; }) : null,
          el('input', { type: 'text', value: p.right_text || '', placeholder: 'Right match text', oninput: (e) => { p.right_text = e.target.value; } }),
          p.right_type === 'image' ? makeImageField('Right Image', () => p.right_image_url, (v) => { p.right_image_url = v; }) : null,
          el('input', { type: 'text', value: p.explanation || '', placeholder: 'Explanation shown after matching', oninput: (e) => { p.explanation = e.target.value; } }),
        ].filter(Boolean)));
      });
      if (payload.pairs.length < 8) {
        mount.appendChild(el('button', {
          type: 'button',
          class: 'btn btn-outline btn-sm',
          text: '+ Add Match Pair',
          onclick: () => {
            payload.pairs.push({ id: `p_${Date.now() % 10000}`, left_type: 'text', left_text: '', right_type: 'text', right_text: '', explanation: '' });
            redraw();
          },
        }));
      }
    } else if (type === 'spot_diagnosis') {
      const histTa = el('textarea', { rows: 2, placeholder: 'Optional clinical vignette/history', oninput: (e) => { payload.clinical_history = e.target.value; } });
      histTa.value = payload.clinical_history || '';
      mount.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Clinical History (optional)' }), histTa]));
      mount.appendChild(el('label', { class: 'field' }, [
        el('span', { text: 'Question Stem' }),
        el('input', { type: 'text', value: payload.stem || '', oninput: (e) => { payload.stem = e.target.value; } }),
      ]));

      payload.images = Array.isArray(payload.images) && payload.images.length ? payload.images : [{ url: '', caption: '', annotations: [] }];
      const primaryImg = payload.images[0];
      mount.appendChild(makeImageField('Primary Medical Image', () => primaryImg.url, (v) => { primaryImg.url = v; redraw(); }));
      mount.appendChild(el('input', { type: 'text', value: primaryImg.caption || '', placeholder: 'Image caption', oninput: (e) => { primaryImg.caption = e.target.value; } }));

      // Interactive Click-to-Place Annotation Editor for Spot Diagnosis
      mount.appendChild(buildSpotAnnotator(primaryImg, redraw));

      payload.options = Array.isArray(payload.options) ? payload.options : ['', '', '', ''];
      mount.appendChild(el('strong', { text: 'Options (Select correct answer)' }));
      payload.options.forEach((opt, i) => {
        mount.appendChild(el('div', { class: 'row gap-sm' }, [
          el('input', {
            type: 'radio',
            name: 'spot_correct_opt',
            checked: Number(payload.correct_index) === i,
            onchange: () => { payload.correct_index = i; },
          }),
          el('input', {
            type: 'text',
            value: opt,
            placeholder: `Option ${String.fromCharCode(65 + i)}`,
            oninput: (e) => { payload.options[i] = e.target.value; },
          }),
        ]));
      });

      mount.appendChild(el('input', { type: 'text', value: payload.hint || '', placeholder: 'Optional clue / hint', oninput: (e) => { payload.hint = e.target.value; } }));
      mount.appendChild(el('input', { type: 'text', value: payload.short_explanation || '', placeholder: 'Short post-answer verdict', oninput: (e) => { payload.short_explanation = e.target.value; } }));
      const detTa = el('textarea', { rows: 3, placeholder: 'Detailed explanation', oninput: (e) => { payload.detailed_explanation = e.target.value; } });
      detTa.value = payload.detailed_explanation || '';
      mount.appendChild(detTa);
      const findTa = el('textarea', { rows: 2, placeholder: 'Characteristic findings (one per line)', oninput: (e) => { payload.characteristic_findings = e.target.value.split(/\r?\n/).filter((x) => x.trim()); } });
      findTa.value = (payload.characteristic_findings || []).join('\n');
      mount.appendChild(findTa);
      mount.appendChild(el('input', { type: 'text', value: payload.reference_text || '', placeholder: 'Textbook reference (e.g. Robbins 10e)', oninput: (e) => { payload.reference_text = e.target.value; } }));
    } else if (type === 'complete_pathway') {
      mount.appendChild(el('label', { class: 'field' }, [
        el('span', { text: 'Mode' }),
        el('select', { onchange: (e) => { payload.mode = e.target.value; redraw(); } }, [
          el('option', { value: 'fill_blanks', selected: payload.mode !== 'order_steps', text: 'Fill-in-Blank Nodes' }),
          el('option', { value: 'order_steps', selected: payload.mode === 'order_steps', text: 'Order Scrambled Steps' }),
        ]),
      ]));
      mount.appendChild(el('label', { class: 'field' }, [
        el('span', { text: 'Pathway Title' }),
        el('input', { type: 'text', value: payload.title || '', oninput: (e) => { payload.title = e.target.value; } }),
      ]));
      payload.steps = Array.isArray(payload.steps) ? payload.steps : [];
      payload.steps.forEach((s, idx) => {
        mount.appendChild(el('div', { class: 'row gap-xs' }, [
          el('span', { class: 'muted xs', text: `${idx + 1}.` }),
          el('input', { type: 'text', value: s.text || '', placeholder: 'Step text', oninput: (e) => { s.text = e.target.value; } }),
          payload.mode !== 'order_steps' ? el('label', { class: 'checkbox-line' }, [
            el('input', { type: 'checkbox', checked: !!s.is_blank, onchange: (e) => { s.is_blank = e.target.checked; } }),
            el('span', { text: 'Blank' }),
          ]) : null,
          payload.steps.length > 2 ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm text-danger', text: '✕', onclick: () => { payload.steps.splice(idx, 1); redraw(); } }) : null,
        ].filter(Boolean)));
      });
      mount.appendChild(el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: '+ Add Step',
        onclick: () => { payload.steps.push({ id: `s_${Date.now() % 10000}`, text: '', is_blank: false }); redraw(); },
      }));
      if (payload.mode !== 'order_steps') {
        mount.appendChild(el('label', { class: 'field' }, [
          el('span', { text: 'Distractors (comma-separated)' }),
          el('input', { type: 'text', value: (payload.distractors || []).join(', '), oninput: (e) => { payload.distractors = e.target.value.split(',').map((x) => x.trim()).filter(Boolean); } }),
        ]));
      }
      const ratTa = el('textarea', { rows: 2, placeholder: 'Pathway rationale shown after check', oninput: (e) => { payload.rationale = e.target.value; } });
      ratTa.value = payload.rationale || '';
      mount.appendChild(ratTa);
    } else if (type === 'flashcard') {
      const fTa = el('textarea', { rows: 2, placeholder: 'Front prompt', oninput: (e) => { payload.front = e.target.value; } });
      fTa.value = payload.front || '';
      const bTa = el('textarea', { rows: 3, placeholder: 'Back answer', oninput: (e) => { payload.back = e.target.value; } });
      bTa.value = payload.back || '';
      mount.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Front' }), fTa]));
      mount.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Back' }), bTa]));
      mount.appendChild(el('input', { type: 'text', value: payload.hint || '', placeholder: 'Optional hint', oninput: (e) => { payload.hint = e.target.value; } }));
      mount.appendChild(el('input', { type: 'text', value: payload.pearl || '', placeholder: 'Clinical pearl', oninput: (e) => { payload.pearl = e.target.value; } }));
      mount.appendChild(makeImageField('Optional Card Image', () => payload.image_url, (v) => { payload.image_url = v; }));
      mount.appendChild(el('div', { class: 'row gap-md' }, [
        el('select', { onchange: (e) => { payload.rarity = e.target.value; } }, ['common', 'rare', 'epic', 'legendary'].map((r) =>
          el('option', { value: r, selected: payload.rarity === r, text: r })
        )),
        el('label', { class: 'checkbox-line' }, [
          el('input', { type: 'checkbox', checked: !!payload.sync_to_arena, onchange: (e) => { payload.sync_to_arena = e.target.checked; } }),
          el('span', { text: 'Allow sync to Arena Flashcards' }),
        ]),
      ]));
    } else if (type === 'true_false') {
      const stTa = el('textarea', { rows: 2, placeholder: 'Assertion statement', oninput: (e) => { payload.statement = e.target.value; } });
      stTa.value = payload.statement || '';
      mount.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Statement' }), stTa]));
      mount.appendChild(makeImageField('Optional Visual', () => payload.image_url, (v) => { payload.image_url = v; }));
      mount.appendChild(el('select', { onchange: (e) => { payload.correct_answer = e.target.value === 'true'; } }, [
        el('option', { value: 'true', selected: payload.correct_answer !== false, text: 'Correct Answer: TRUE' }),
        el('option', { value: 'false', selected: payload.correct_answer === false, text: 'Correct Answer: FALSE' }),
      ]));
      const exTa = el('textarea', { rows: 2, placeholder: 'Explanation', oninput: (e) => { payload.explanation = e.target.value; } });
      exTa.value = payload.explanation || '';
      mount.appendChild(exTa);
      mount.appendChild(el('input', { type: 'text', value: payload.exam_trap || '', placeholder: 'Exam Trap / Common Confusion', oninput: (e) => { payload.exam_trap = e.target.value; } }));
    } else if (type === 'mnemonic') {
      mount.appendChild(el('input', { type: 'text', value: payload.title || '', placeholder: 'Mnemonic title', oninput: (e) => { payload.title = e.target.value; } }));
      mount.appendChild(el('input', { type: 'text', value: payload.phrase || '', placeholder: 'Mnemonic phrase', oninput: (e) => { payload.phrase = e.target.value; } }));
      const hookTa = el('textarea', { rows: 2, placeholder: 'Memory hook / story', oninput: (e) => { payload.memory_hook = e.target.value; } });
      hookTa.value = payload.memory_hook || '';
      mount.appendChild(hookTa);
      mount.appendChild(makeImageField('Optional Visual Aid', () => payload.image_url, (v) => { payload.image_url = v; }));
      payload.items = Array.isArray(payload.items) ? payload.items : [];
      payload.items.forEach((it, idx) => {
        mount.appendChild(el('div', { class: 'row gap-xs' }, [
          el('input', { type: 'text', value: it.token || '', placeholder: 'Key', style: { width: '70px' }, oninput: (e) => { it.token = e.target.value; } }),
          el('input', { type: 'text', value: it.meaning || '', placeholder: 'Meaning', oninput: (e) => { it.meaning = e.target.value; } }),
          el('input', { type: 'text', value: it.detail || '', placeholder: 'Optional note', oninput: (e) => { it.detail = e.target.value; } }),
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm text-danger', text: '✕', onclick: () => { payload.items.splice(idx, 1); redraw(); } }),
        ]));
      });
      mount.appendChild(el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: '+ Add Mnemonic Letter/Token',
        onclick: () => { payload.items.push({ token: '', meaning: '', detail: '' }); redraw(); },
      }));
      mount.appendChild(el('input', { type: 'text', value: payload.self_check_prompt || '', placeholder: 'Self-check recall question', oninput: (e) => { payload.self_check_prompt = e.target.value; } }));
    }
  }

  function buildSpotAnnotator(imageObj, redraw) {
    imageObj.annotations = Array.isArray(imageObj.annotations) ? imageObj.annotations : [];
    let toolKind = 'circle';
    let labelText = '';

    const wrap = el('div', { class: 'subcard stack-xs' }, [
      el('div', { class: 'row-between wrap gap-xs' }, [
        el('strong', { text: `Post-Answer Image Annotations (${imageObj.annotations.length})` }),
        imageObj.annotations.length > 0 ? el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm text-danger',
          text: 'Clear Markers',
          onclick: () => { imageObj.annotations = []; redraw(); },
        }) : null,
      ].filter(Boolean)),
      el('div', { class: 'row wrap gap-xs' }, [
        el('select', { onchange: (e) => { toolKind = e.target.value; } }, [
          el('option', { value: 'circle', text: 'Circle Marker' }),
          el('option', { value: 'box', text: 'Box Highlight' }),
          el('option', { value: 'pin', text: 'Pin Dot' }),
        ]),
        el('input', {
          type: 'text',
          placeholder: 'Marker label (e.g. Kerley B line)',
          oninput: (e) => { labelText = e.target.value; },
        }),
      ]),
    ]);

    if (App.isSafeHttpUrl(imageObj.url)) {
      const stage = el('div', { class: 'spot-annotator-stage' });
      const img = el('img', { src: imageObj.url, alt: 'Click to place annotation marker' });
      stage.appendChild(img);

      imageObj.annotations.forEach((a) => {
        const marker = el('div', {
          class: `spot-marker spot-marker-${a.kind || 'circle'}`,
          style: {
            left: `${(a.x || 0.5) * 100}%`,
            top: `${(a.y || 0.5) * 100}%`,
          },
          title: a.label || a.kind,
        });
        if (a.label) {
          marker.appendChild(el('span', { class: 'spot-marker-label', text: a.label }));
        }
        stage.appendChild(marker);
      });

      stage.addEventListener('click', (ev) => {
        const rect = stage.getBoundingClientRect();
        const x = Math.max(0.02, Math.min(0.98, (ev.clientX - rect.left) / rect.width));
        const y = Math.max(0.02, Math.min(0.98, (ev.clientY - rect.top) / rect.height));
        imageObj.annotations.push({
          kind: toolKind,
          x: Number(x.toFixed(3)),
          y: Number(y.toFixed(3)),
          radius: 0.09,
          label: labelText.trim() || null,
        });
        redraw();
      });

      wrap.appendChild(el('div', { class: 'muted xs', text: 'Click anywhere on the image below to place a post-answer marker:' }));
      wrap.appendChild(stage);
    } else {
      wrap.appendChild(el('div', { class: 'muted xs', text: 'Upload or enter an image URL above to enable visual click-to-annotate markers.' }));
    }

    return wrap;
  }

  function openPreviewModal(title, type, payload) {
    const phone = el('div', { class: 'mobile-preview-frame stack-sm' }, [
      el('div', { class: 'badge badge-muted', text: type }),
      el('h4', { text: title || 'Activity Preview' }),
      el('pre', { class: 'mono xs', style: { whiteSpace: 'pre-wrap' }, text: JSON.stringify(payload, null, 2) }),
    ]);
    App.openModal('Mobile Activity Preview', phone, [
      el('button', { type: 'button', class: 'btn btn-primary', text: 'Close', onclick: App.closeModal }),
    ]);
  }
})();
