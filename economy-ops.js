(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const BADGE_CATEGORIES = ['streak', 'learning', 'pyq', 'revision', 'duels', 'habit', 'collection'];
  const BADGE_METRICS = [
    'lessons_completed', 'perfect_lessons', 'questions_answered', 'longest_streak',
    'trophies_peak', 'pyq_attempted', 'revisions', 'notes_revised',
    'duels_played', 'duels_won', 'goal_days', 'chests_opened', 'flashcards_collected',
  ];

  // ==================== SEASONS ====================
  App.sections.seasons = async function renderSeasonsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading seasons...' }));

    const sb = App.ensureClient();
    const [seasonsRes, rulesRes] = await Promise.all([
      sb.from('seasons').select('*').order('starts_at', { ascending: false }),
      sb.from('season_reward_rules').select('*').order('rule_type', { ascending: true }).order('threshold', { ascending: true }),
    ]);
    if (seasonsRes.error) throw seasonsRes.error;
    const seasons = seasonsRes.data || [];
    const allRules = rulesRes.data || [];
    App.clear(workspace);

    function openSeasonEditor(season) {
      const nameIn = el('input', { type: 'text', value: season ? season.name : '', placeholder: 'Season 1: Monsoon Sprint' });
      const emojiIn = el('input', { type: 'text', value: season ? (season.emoji || '🏆') : '🏆' });
      const themeIn = el('input', { type: 'text', value: season ? (season.theme || '') : '', placeholder: 'emerald / gold' });
      const descIn = el('textarea', { value: season ? (season.description || '') : '', placeholder: 'Season description...' });
      const toLocal = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
      const startsIn = el('input', { type: 'datetime-local', value: toLocal(season && season.starts_at) });
      const endsIn = el('input', { type: 'datetime-local', value: toLocal(season && season.ends_at) });
      const threshIn = el('input', { type: 'number', value: String(season ? (season.reset_threshold ?? 500) : 500) });
      const pctIn = el('input', { type: 'number', min: 0, max: 100, value: String(season ? (season.reset_percent ?? 50) : 50) });

      const saveBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: season ? 'Update Season' : 'Create Season',
        onclick: async () => {
          if (!nameIn.value.trim() || !startsIn.value || !endsIn.value) {
            return App.toast('Name, Start date, and End date are required.', 'error');
          }
          const payload = {
            name: nameIn.value.trim(),
            emoji: emojiIn.value.trim() || '🏆',
            theme: themeIn.value.trim() || null,
            description: descIn.value.trim() || null,
            starts_at: new Date(startsIn.value).toISOString(),
            ends_at: new Date(endsIn.value).toISOString(),
            reset_threshold: Math.max(0, Number(threshIn.value) || 0),
            reset_percent: Math.min(100, Math.max(0, Number(pctIn.value) || 0)),
          };
          saveBtn.disabled = true;
          try {
            const res = season
              ? await sb.from('seasons').update(payload).eq('id', season.id)
              : await sb.from('seasons').insert([{ ...payload, status: 'upcoming' }]);
            if (res.error) throw res.error;
            App.closeModal();
            App.toast(season ? 'Season updated!' : 'Season created!', 'success');
            await renderSeasonsSection(workspace, topbarActions);
          } catch (err) {
            App.toast(err.message || 'Season save failed.', 'error');
            saveBtn.disabled = false;
          }
        },
      });

      App.openModal(season ? `Edit Season — ${season.name}` : 'Create Season', el('div', { class: 'stack-sm' }, [
        el('div', { class: 'grid-3' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Name *' }), nameIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Emoji' }), emojiIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Theme' }), themeIn]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Description' }), descIn]),
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Starts At *' }), startsIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Ends At *' }), endsIn]),
        ]),
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Reset Threshold (Trophies)' }), threshIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Reset Percent (0-100)' }), pctIn]),
        ]),
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        saveBtn,
      ]);
    }

    function openAddRuleModal(season) {
      const typeSel = el('select', {}, [
        el('option', { value: 'rank', text: 'Rank (Top N)' }),
        el('option', { value: 'level', text: 'Trophy Level' }),
      ]);
      const threshIn = el('input', { type: 'number', min: 1, value: '10' });
      const labelIn = el('input', { type: 'text', placeholder: 'Top 10 Finishers' });
      const gemsIn = el('input', { type: 'number', min: 0, value: '100' });
      const chestIn = el('input', { type: 'text', placeholder: 'Optional chest code (e.g. gold)' });
      const badgeIn = el('input', { type: 'text', placeholder: 'Optional badge code' });

      const addBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Add Reward Rule',
        onclick: async () => {
          if (!labelIn.value.trim()) return App.toast('Label is required.', 'error');
          const { error } = await sb.from('season_reward_rules').insert([{
            season_id: season.id,
            rule_type: typeSel.value,
            threshold: Math.max(0, Number(threshIn.value) || 0),
            label: labelIn.value.trim(),
            reward_gems: Math.max(0, Number(gemsIn.value) || 0),
            chest_code: chestIn.value.trim() || null,
            badge_code: badgeIn.value.trim() || null,
          }]);
          if (error) return App.toast(error.message, 'error');
          App.closeModal();
          App.toast('Reward rule added!', 'success');
          await renderSeasonsSection(workspace, topbarActions);
        },
      });

      App.openModal(`Add Reward Rule — ${season.name}`, el('div', { class: 'stack-sm' }, [
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Rule Type' }), typeSel]),
          el('label', { class: 'field' }, [el('span', { text: 'Threshold' }), threshIn]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Label *' }), labelIn]),
        el('div', { class: 'grid-3' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Reward Gems' }), gemsIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Chest Code' }), chestIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Badge Code' }), badgeIn]),
        ]),
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        addBtn,
      ]);
    }

    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: '＋ New Season',
      onclick: () => openSeasonEditor(null),
    }));

    if (!seasons.length) {
      workspace.appendChild(el('div', { class: 'card muted', text: 'No seasons created yet. Click "+ New Season" to create one.' }));
      return;
    }

    const list = el('div', { class: 'stack-md' }, seasons.map((s) => {
      const rules = allRules.filter((r) => r.season_id === s.id);
      const status = String(s.status || 'upcoming').toLowerCase();
      return el('div', { class: 'card stack-md' }, [
        el('div', { class: 'row-between' }, [
          el('div', {}, [
            el('div', { class: 'row' }, [
              el('strong', { text: `${s.emoji || '🏆'} ${s.name}` }),
              el('span', { class: `badge ${status === 'active' ? 'badge-live' : status === 'ended' ? 'badge-retired' : 'badge-draft'}`, text: status }),
            ]),
            el('div', { class: 'muted xs', text: `${s.starts_at ? new Date(s.starts_at).toLocaleString() : '—'} → ${s.ends_at ? new Date(s.ends_at).toLocaleString() : '—'} · Reset: >${s.reset_threshold ?? 500} kept at ${s.reset_percent ?? 50}%` }),
          ]),
          el('div', { class: 'row' }, [
            el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', onclick: () => openSeasonEditor(s) }),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '+ Rule', onclick: () => openAddRuleModal(s) }),
            status === 'upcoming' ? el('button', {
              type: 'button',
              class: 'btn btn-primary btn-sm',
              text: '▶ Start Season',
              onclick: async () => {
                if (!window.confirm(`Start season "${s.name}" now?`)) return;
                const { error } = await sb.rpc('admin_start_season', { p_season_id: s.id });
                if (error) return App.toast(error.message, 'error');
                App.toast('Season started!', 'success');
                await renderSeasonsSection(workspace, topbarActions);
              },
            }) : null,
            status === 'active' ? el('button', {
              type: 'button',
              class: 'btn btn-danger btn-sm',
              text: '⏹ End Season',
              onclick: async () => {
                if (!window.confirm(`End "${s.name}" and apply trophy resets/rewards?`)) return;
                const { error } = await sb.rpc('admin_end_season', { p_season_id: s.id });
                if (error) return App.toast(error.message, 'error');
                App.toast('Season ended & rewards queued!', 'success');
                await renderSeasonsSection(workspace, topbarActions);
              },
            }) : null,
          ]),
        ]),
        rules.length ? el('div', { class: 'table-wrap' }, el('table', {}, [
          el('thead', {}, el('tr', {}, [
            el('th', { text: 'Rule' }), el('th', { text: 'Threshold' }), el('th', { text: 'Gems' }), el('th', { text: 'Chest / Badge' }), el('th', { text: '' }),
          ])),
          el('tbody', {}, rules.map((r) => el('tr', {}, [
            el('td', { text: `${r.label || r.rule_type} (${r.rule_type})` }),
            el('td', { text: r.threshold }),
            el('td', { text: `${r.reward_gems || 0} 💎` }),
            el('td', { text: [r.chest_code, r.badge_code].filter(Boolean).join(' · ') || '—' }),
            el('td', {}, el('button', {
              type: 'button',
              class: 'btn btn-danger-soft btn-sm',
              text: 'Remove',
              onclick: async () => {
                const { error } = await sb.from('season_reward_rules').delete().eq('id', r.id);
                if (error) return App.toast(error.message, 'error');
                App.toast('Rule removed.', 'success');
                await renderSeasonsSection(workspace, topbarActions);
              },
            })),
          ]))),
        ])) : el('div', { class: 'muted xs', text: 'No reward rules attached yet.' }),
      ]);
    }));

    workspace.appendChild(list);
  };

  // ==================== ECONOMY & UNLOCKABLES ====================
  App.sections.economy = async function renderEconomySection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    let activeTab = 'app_config';

    const tabsBar = el('div', { class: 'tabs' });
    const contentHost = el('div', { class: 'stack-md' });
    const tabDefs = [
      ['app_config', 'App Config'],
      ['chest_types', 'Chest Types'],
      ['trophy_levels', 'Trophy Levels'],
      ['unlockables', 'Unlockables (Locks)'],
    ];

    async function loadTab(tabKey) {
      activeTab = tabKey;
      Array.from(tabsBar.children).forEach((b) => b.classList.toggle('active', b.dataset.tab === tabKey));
      App.clear(contentHost);
      contentHost.appendChild(el('div', { class: 'card muted', text: `Loading ${tabKey}...` }));
      const sb = App.ensureClient();

      try {
        if (tabKey === 'app_config') {
          const { data, error } = await sb.from('app_config').select('*').order('key', { ascending: true });
          if (error) throw error;
          App.clear(contentHost);
          const rows = data || [];
          const table = el('table', {}, [
            el('thead', {}, el('tr', {}, [el('th', { text: 'Key' }), el('th', { text: 'Value' }), el('th', { text: 'Description' }), el('th', { text: 'Save' })])),
            el('tbody', {}, rows.map((row) => {
              const valIn = el('input', { type: 'number', step: 'any', value: String(row.value ?? 0) });
              const descIn = el('input', { type: 'text', value: row.description || '' });
              return el('tr', {}, [
                el('td', { class: 'mono', text: row.key }),
                el('td', {}, valIn),
                el('td', {}, descIn),
                el('td', {}, el('button', {
                  type: 'button',
                  class: 'btn btn-primary btn-sm',
                  text: 'Save',
                  onclick: async () => {
                    const num = Number(valIn.value);
                    if (Number.isNaN(num)) return App.toast('Enter a valid number.', 'error');
                    const { error: uErr } = await sb.from('app_config').update({ value: num, description: descIn.value.trim() || null }).eq('key', row.key);
                    if (uErr) return App.toast(uErr.message, 'error');
                    App.toast(`Saved ${row.key}`, 'success');
                  },
                })),
              ]);
            })),
          ]);
          contentHost.appendChild(el('div', { class: 'table-wrap' }, table));
        } else if (tabKey === 'chest_types') {
          const { data, error } = await sb.from('chest_types').select('*');
          if (error) throw error;
          App.clear(contentHost);
          (data || []).forEach((c) => {
            const pkCol = c.code ? 'code' : (c.chest_type ? 'chest_type' : 'id');
            const pkVal = c[pkCol];
            const nameIn = el('input', { type: 'text', value: c.name || '' });
            const emojiIn = el('input', { type: 'text', value: c.emoji || '🎁' });
            const minIn = el('input', { type: 'number', value: String(c.gems_min ?? 0) });
            const maxIn = el('input', { type: 'number', value: String(c.gems_max ?? 0) });
            const fcIn = el('input', { type: 'number', value: String(c.flashcards ?? 0) });
            const secIn = el('input', { type: 'number', value: String(c.unlock_seconds ?? 0) });
            const actCb = el('input', { type: 'checkbox', checked: c.is_active !== false });
            contentHost.appendChild(el('div', { class: 'card stack-sm' }, [
              el('div', { class: 'row-between' }, [
                el('strong', { text: `${c.emoji || '🎁'} ${c.name || pkVal} (${pkVal})` }),
                el('button', {
                  type: 'button',
                  class: 'btn btn-primary btn-sm',
                  text: 'Save Chest',
                  onclick: async () => {
                    const { error: uErr } = await sb.from('chest_types').update({
                      name: nameIn.value.trim(),
                      emoji: emojiIn.value.trim() || '🎁',
                      gems_min: Number(minIn.value) || 0,
                      gems_max: Number(maxIn.value) || 0,
                      flashcards: Number(fcIn.value) || 0,
                      unlock_seconds: Number(secIn.value) || 0,
                      is_active: actCb.checked,
                    }).eq(pkCol, pkVal);
                    if (uErr) return App.toast(uErr.message, 'error');
                    App.toast(`Updated chest ${pkVal}`, 'success');
                  },
                }),
              ]),
              el('div', { class: 'grid-3' }, [
                el('label', { class: 'field' }, [el('span', { text: 'Name' }), nameIn]),
                el('label', { class: 'field' }, [el('span', { text: 'Emoji' }), emojiIn]),
                el('label', { class: 'field' }, [el('span', { text: 'Flashcards' }), fcIn]),
                el('label', { class: 'field' }, [el('span', { text: 'Min Gems' }), minIn]),
                el('label', { class: 'field' }, [el('span', { text: 'Max Gems' }), maxIn]),
                el('label', { class: 'field' }, [el('span', { text: 'Unlock Seconds' }), secIn]),
              ]),
              el('label', { class: 'checkbox-row' }, [actCb, el('span', { text: 'Active' })]),
            ]));
          });
        } else if (tabKey === 'trophy_levels') {
          const { data, error } = await sb.from('trophy_levels').select('*').order('min_trophies', { ascending: true });
          if (error) throw error;
          App.clear(contentHost);
          const table = el('table', {}, [
            el('thead', {}, el('tr', {}, [
              el('th', { text: 'Lvl' }), el('th', { text: 'Emoji' }), el('th', { text: 'Name' }), el('th', { text: 'Min Trophies' }), el('th', { text: 'Reward Gems' }), el('th', { text: 'Chest' }), el('th', { text: '' }),
            ])),
            el('tbody', {}, (data || []).map((lvl) => {
              const pkCol = lvl.level !== undefined && lvl.level !== null ? 'level' : 'id';
              const pkVal = lvl[pkCol];
              const emojiIn = el('input', { type: 'text', value: lvl.emoji || '', style: { width: '64px' } });
              const nameIn = el('input', { type: 'text', value: lvl.name || '' });
              const minIn = el('input', { type: 'number', value: String(lvl.min_trophies ?? 0), style: { width: '100px' } });
              const gemsIn = el('input', { type: 'number', value: String(lvl.reward_gems ?? 0), style: { width: '90px' } });
              const chestIn = el('input', { type: 'text', value: lvl.reward_chest || '', style: { width: '110px' } });
              return el('tr', {}, [
                el('td', { text: lvl.level ?? '—' }),
                el('td', {}, emojiIn),
                el('td', {}, nameIn),
                el('td', {}, minIn),
                el('td', {}, gemsIn),
                el('td', {}, chestIn),
                el('td', {}, el('button', {
                  type: 'button',
                  class: 'btn btn-primary btn-sm',
                  text: 'Save',
                  onclick: async () => {
                    const { error: uErr } = await sb.from('trophy_levels').update({
                      emoji: emojiIn.value.trim(),
                      name: nameIn.value.trim(),
                      min_trophies: Number(minIn.value) || 0,
                      reward_gems: Number(gemsIn.value) || 0,
                      reward_chest: chestIn.value.trim() || null,
                    }).eq(pkCol, pkVal);
                    if (uErr) return App.toast(uErr.message, 'error');
                    App.toast(`Saved trophy level ${pkVal}`, 'success');
                  },
                })),
              ]);
            })),
          ]);
          contentHost.appendChild(el('div', { class: 'table-wrap' }, table));
        } else if (tabKey === 'unlockables') {
          const { data, error } = await sb.from('unlockables').select('*');
          if (error) throw error;
          App.clear(contentHost);
          const rows = data || [];
          const kindIn = el('select', {}, [
            el('option', { value: 'pyq', text: 'pyq (e.g. upsc_cms:2025)' }),
            el('option', { value: 'chapter', text: 'chapter (chapter UUID)' }),
            el('option', { value: 'revision_note', text: 'revision_note (note UUID)' }),
          ]);
          const refIn = el('input', { type: 'text', placeholder: 'e.g. upsc_cms:2025 or UUID' });
          const costIn = el('input', { type: 'number', min: 0, value: '50' });
          const premCb = el('input', { type: 'checkbox' });

          contentHost.appendChild(el('div', { class: 'card stack-sm' }, [
            el('h3', { class: 'card-title', text: 'Add Unlockable Lock' }),
            el('div', { class: 'grid-3' }, [
              el('label', { class: 'field' }, [el('span', { text: 'Kind' }), kindIn]),
              el('label', { class: 'field' }, [el('span', { text: 'Ref *' }), refIn]),
              el('label', { class: 'field' }, [el('span', { text: 'Gem Cost' }), costIn]),
            ]),
            el('div', { class: 'row-between' }, [
              el('label', { class: 'checkbox-row' }, [premCb, el('span', { text: 'Premium Only' })]),
              el('button', {
                type: 'button',
                class: 'btn btn-primary btn-sm',
                text: '＋ Add Lock',
                onclick: async () => {
                  if (!refIn.value.trim()) return App.toast('Ref is required.', 'error');
                  const { error: iErr } = await sb.from('unlockables').insert([{
                    kind: kindIn.value,
                    ref: refIn.value.trim(),
                    gem_cost: Math.max(0, Number(costIn.value) || 0),
                    premium_only: premCb.checked,
                  }]);
                  if (iErr) return App.toast(iErr.message, 'error');
                  App.toast('Unlockable added!', 'success');
                  loadTab('unlockables');
                },
              }),
            ]),
          ]));

          const table = el('table', {}, [
            el('thead', {}, el('tr', {}, [el('th', { text: 'Kind' }), el('th', { text: 'Ref' }), el('th', { text: 'Gem Cost' }), el('th', { text: 'Premium Only' }), el('th', { text: '' })])),
            el('tbody', {}, rows.map((u) => el('tr', {}, [
              el('td', { text: u.kind || '—' }),
              el('td', { class: 'mono', text: u.ref || '—' }),
              el('td', { text: `${u.gem_cost ?? 0} 💎` }),
              el('td', { text: u.premium_only ? 'Yes' : 'No' }),
              el('td', {}, el('button', {
                type: 'button',
                class: 'btn btn-danger-soft btn-sm',
                text: 'Delete',
                onclick: async () => {
                  const q = u.id ? sb.from('unlockables').delete().eq('id', u.id) : sb.from('unlockables').delete().eq('kind', u.kind).eq('ref', u.ref);
                  const { error: dErr } = await q;
                  if (dErr) return App.toast(dErr.message, 'error');
                  App.toast('Lock removed.', 'success');
                  loadTab('unlockables');
                },
              })),
            ]))),
          ]);
          contentHost.appendChild(el('div', { class: 'table-wrap' }, table));
        }
      } catch (err) {
        App.clear(contentHost);
        contentHost.appendChild(el('div', { class: 'alert alert-danger', text: err.message || 'Failed to load table. Run supabase/pyq_session_and_admin_rls_fix.sql if RLS blocked access.' }));
      }
    }

    tabDefs.forEach(([key, label]) => {
      tabsBar.appendChild(el('button', {
        type: 'button',
        class: `tab-btn ${key === activeTab ? 'active' : ''}`,
        'data-tab': key,
        text: label,
        onclick: () => loadTab(key),
      }));
    });

    workspace.appendChild(tabsBar);
    workspace.appendChild(contentHost);
    await loadTab(activeTab);
  };

  // ==================== BADGES ====================
  App.sections.badges = async function renderBadgesSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading badges...' }));

    const sb = App.ensureClient();
    const { data, error } = await sb.from('badges').select('*').order('category', { ascending: true }).order('threshold', { ascending: true });
    if (error) throw error;
    const badges = data || [];
    App.clear(workspace);

    function openEditBadge(b) {
      const pkCol = b.code ? 'code' : 'id';
      const pkVal = b[pkCol];
      const usePrefixed = (b.active === undefined && b.is_active !== undefined) || (b.secret === undefined && b.is_secret !== undefined);

      const nameIn = el('input', { type: 'text', value: b.name || '' });
      const emojiIn = el('input', { type: 'text', value: b.emoji || '🏅' });
      const descIn = el('textarea', { value: b.description || '' });
      const catSel = el('select', {}, BADGE_CATEGORIES.map((c) => el('option', { value: c, text: c, selected: c === (b.category || 'learning') })));
      const rarSel = el('select', {}, ['common', 'rare', 'epic', 'legendary'].map((r) => el('option', { value: r, text: r, selected: r === (b.rarity || 'common') })));
      const metSel = el('select', {}, BADGE_METRICS.map((m) => el('option', { value: m, text: m, selected: m === (b.metric || '') })));
      const threshIn = el('input', { type: 'number', min: 1, value: String(b.threshold ?? 1) });
      const gemsIn = el('input', { type: 'number', min: 0, value: String(b.reward_gems ?? 0) });
      const actCb = el('input', { type: 'checkbox', checked: b.active ?? b.is_active ?? true });
      const secCb = el('input', { type: 'checkbox', checked: b.secret ?? b.is_secret ?? false });

      const saveBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: 'Save Badge',
        onclick: async () => {
          const base = {
            name: nameIn.value.trim(),
            emoji: emojiIn.value.trim() || '🏅',
            description: descIn.value.trim() || null,
            category: catSel.value,
            rarity: rarSel.value,
            metric: metSel.value,
            threshold: Math.max(1, Number(threshIn.value) || 1),
            reward_gems: Math.max(0, Number(gemsIn.value) || 0),
          };
          const primary = usePrefixed ? { ...base, is_active: actCb.checked, is_secret: secCb.checked } : { ...base, active: actCb.checked, secret: secCb.checked };
          const alt = usePrefixed ? { ...base, active: actCb.checked, secret: secCb.checked } : { ...base, is_active: actCb.checked, is_secret: secCb.checked };
          let res = await sb.from('badges').update(primary).eq(pkCol, pkVal);
          if (res.error && /(active|secret)/i.test(res.error.message || '')) {
            res = await sb.from('badges').update(alt).eq(pkCol, pkVal);
          }
          if (res.error) return App.toast(res.error.message, 'error');
          App.closeModal();
          App.toast(`Updated badge ${pkVal}`, 'success');
          await renderBadgesSection(workspace, topbarActions);
        },
      });

      App.openModal(`Edit Badge — ${b.name || pkVal}`, el('div', { class: 'stack-sm' }, [
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Name' }), nameIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Emoji' }), emojiIn]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Description' }), descIn]),
        el('div', { class: 'grid-3' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Category' }), catSel]),
          el('label', { class: 'field' }, [el('span', { text: 'Rarity' }), rarSel]),
          el('label', { class: 'field' }, [el('span', { text: 'Metric' }), metSel]),
        ]),
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Threshold' }), threshIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Reward Gems' }), gemsIn]),
        ]),
        el('div', { class: 'row' }, [
          el('label', { class: 'checkbox-row' }, [actCb, el('span', { text: 'Active' })]),
          el('label', { class: 'checkbox-row' }, [secCb, el('span', { text: 'Secret' })]),
        ]),
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        saveBtn,
      ]);
    }

    const table = el('table', {}, [
      el('thead', {}, el('tr', {}, [
        el('th', { text: 'Badge' }), el('th', { text: 'Category' }), el('th', { text: 'Rule' }), el('th', { text: 'Reward' }), el('th', { text: 'Status' }), el('th', { text: '' }),
      ])),
      el('tbody', {}, badges.map((b) => {
        const active = b.active ?? b.is_active ?? true;
        return el('tr', {}, [
          el('td', {}, [
            el('strong', { text: `${b.emoji || '🏅'} ${b.name || b.code}` }),
            b.description ? el('div', { class: 'muted xs', text: b.description }) : null,
          ]),
          el('td', { text: `${b.category || '—'} · ${b.rarity || 'common'}` }),
          el('td', { class: 'mono xs', text: `${b.metric || '—'} >= ${b.threshold ?? 1}` }),
          el('td', { text: `${b.reward_gems ?? 0} 💎` }),
          el('td', {}, el('span', { class: `badge ${active ? 'badge-live' : 'badge-retired'}`, text: active ? 'Active' : 'Inactive' })),
          el('td', {}, el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', onclick: () => openEditBadge(b) })),
        ]);
      })),
    ]);
    workspace.appendChild(el('div', { class: 'table-wrap' }, table));
  };

  // ==================== USERS & GRANTS ====================
  App.sections.users = async function renderUsersSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    const sb = App.ensureClient();

    const searchIn = el('input', { type: 'search', placeholder: 'Search username (leave blank for latest 50)...' });
    const searchBtn = el('button', { type: 'button', class: 'btn btn-primary', text: 'Search' });
    const resultHost = el('div', { class: 'stack-sm' });

    async function runSearch() {
      App.clear(resultHost);
      resultHost.appendChild(el('div', { class: 'card muted', text: 'Loading users...' }));
      let q = sb.from('profiles').select('id, username, display_name, gems, trophies, is_premium, premium_until, role').order('username', { ascending: true }).limit(50);
      const term = searchIn.value.trim();
      if (term) q = q.ilike('username', `%${term}%`);
      const { data, error } = await q;
      if (error) {
        App.clear(resultHost);
        resultHost.appendChild(el('div', { class: 'alert alert-danger', text: error.message }));
        return;
      }
      App.clear(resultHost);
      const users = data || [];
      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'User' }), el('th', { text: 'Gems / Trophies' }), el('th', { text: 'Plan' }), el('th', { text: 'Admin Actions' }),
        ])),
        el('tbody', {}, users.map((u) => el('tr', {}, [
          el('td', {}, [
            el('strong', { text: u.display_name || u.username || 'User' }),
            el('div', { class: 'muted xs mono', text: `@${u.username || '—'} · ${u.role || 'student'}` }),
          ]),
          el('td', { text: `${u.gems ?? 0} 💎 · ${u.trophies ?? 0} 🏆` }),
          el('td', {}, el('span', { class: `badge ${u.is_premium ? 'badge-live' : 'badge-neutral'}`, text: u.is_premium ? 'Premium' : 'Free' })),
          el('td', {}, el('div', { class: 'row' }, [
            el('button', {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              text: '+ Gems',
              onclick: async () => {
                const amt = Number(window.prompt(`Grant gems to @${u.username} (can be negative to deduct):`, '100'));
                if (!amt || Number.isNaN(amt)) return;
                const note = window.prompt('Optional note:', 'Admin grant') || null;
                const { error: rErr } = await sb.rpc('admin_grant_gems', { p_user: u.id, p_amount: amt, p_note: note });
                if (rErr) return App.toast(rErr.message, 'error');
                App.toast(`Granted ${amt} gems to @${u.username}`, 'success');
                runSearch();
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              text: '+ Chest',
              onclick: async () => {
                const code = window.prompt(`Chest type code for @${u.username} (e.g. wood, silver, gold):`, 'gold');
                if (!code || !code.trim()) return;
                const { error: rErr } = await sb.rpc('admin_grant_chest', { p_user: u.id, p_type: code.trim() });
                if (rErr) return App.toast(rErr.message, 'error');
                App.toast(`Granted ${code.trim()} chest to @${u.username}`, 'success');
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm',
              text: 'Premium',
              onclick: async () => {
                const days = window.prompt(`Grant Premium days to @${u.username} (enter 0 to revoke):`, '30');
                if (days === null) return;
                const num = Number(days);
                if (Number.isNaN(num)) return;
                const until = num > 0 ? new Date(Date.now() + num * 86400000).toISOString() : null;
                const { error: rErr } = await sb.rpc('admin_set_premium', { p_user: u.id, p_until: until });
                if (rErr) return App.toast(rErr.message, 'error');
                App.toast(until ? `Premium set for ${num} days.` : 'Premium revoked.', 'success');
                runSearch();
              },
            }),
          ])),
        ]))),
      ]);
      resultHost.appendChild(el('div', { class: 'table-wrap' }, table));
    }

    searchBtn.addEventListener('click', runSearch);
    searchIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });

    workspace.appendChild(el('div', { class: 'card stack-md' }, [
      el('div', { class: 'row' }, [
        el('div', { style: { flex: '1', minWidth: '220px' } }, searchIn),
        searchBtn,
      ]),
      resultHost,
    ]));
    await runSearch();
  };

  // ==================== CONTENT HEALTH ====================
  App.sections.health = async function renderHealthSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Computing content health...' }));

    await App.loadTaxonomy();
    const sb = App.ensureClient();
    const [qRes, nRes] = await Promise.all([
      sb.from('questions').select('id, source_type, status, exam, exam_year').limit(5000),
      sb.from('revision_notes').select('id, subject_id, is_published').limit(2000),
    ]);
    if (qRes.error) throw qRes.error;
    const questions = qRes.data || [];
    const notes = nRes.data || [];
    App.clear(workspace);

    let liveTotal = 0;
    let livePyq = 0;
    let livePyt = 0;
    const byExamYear = new Map();
    questions.forEach((q) => {
      const isLive = String(q.status || '').toLowerCase() === 'live';
      const src = String(q.source_type || 'original').toLowerCase();
      if (isLive) liveTotal++;
      if (src === 'pyq') {
        if (isLive) livePyq++;
        const key = `${(q.exam || 'unspecified').toLowerCase()}|${q.exam_year || ''}`;
        const cur = byExamYear.get(key) || { exam: q.exam || 'unspecified', year: q.exam_year || '—', live: 0, total: 0 };
        cur.total++;
        if (isLive) cur.live++;
        byExamYear.set(key, cur);
      } else if (src === 'pyt' && isLive) {
        livePyt++;
      }
    });

    const duelPool = livePyq + livePyt;
    const publishedNotes = notes.filter((n) => n.is_published).length;

    const kpiGrid = el('div', { class: 'grid-4' }, [
      el('div', { class: 'stat-card' }, [el('div', { class: 'stat-label', text: 'Live Questions' }), el('div', { class: 'stat-value', text: `${liveTotal} / ${questions.length}` })]),
      el('div', { class: 'stat-card' }, [el('div', { class: 'stat-label', text: 'Duel Pool (Live PYQ+PYT)' }), el('div', { class: 'stat-value', text: String(duelPool) })]),
      el('div', { class: 'stat-card' }, [el('div', { class: 'stat-label', text: 'Published Notes' }), el('div', { class: 'stat-value', text: `${publishedNotes} / ${notes.length}` })]),
      el('div', { class: 'stat-card' }, [el('div', { class: 'stat-label', text: 'PYQ Papers' }), el('div', { class: 'stat-value', text: String(byExamYear.size) })]),
    ]);

    const poolAlert = duelPool < 10
      ? el('div', { class: 'alert alert-danger', text: `Critical: Only ${duelPool} live PYQ/PYT questions. Duels need at least 10 live PYQ/PYT questions.` })
      : duelPool < 50
        ? el('div', { class: 'alert alert-warning', text: `Recommended: Add more live PYQ/PYT questions (currently ${duelPool}; 50+ recommended for varied duels).` })
        : el('div', { class: 'alert alert-success', text: `Healthy duel pool: ${duelPool} live PYQ/PYT questions available.` });

    const pyqTable = el('table', {}, [
      el('thead', {}, el('tr', {}, [el('th', { text: 'Exam' }), el('th', { text: 'Year' }), el('th', { text: 'Live' }), el('th', { text: 'Total' })])),
      el('tbody', {}, Array.from(byExamYear.values())
        .sort((a, b) => String(b.year).localeCompare(String(a.year)))
        .map((r) => el('tr', {}, [
          el('td', { text: String(r.exam).toUpperCase() }),
          el('td', { text: String(r.year) }),
          el('td', { text: String(r.live) }),
          el('td', { text: String(r.total) }),
        ]))),
    ]);

    workspace.appendChild(el('div', { class: 'stack-md' }, [
      kpiGrid,
      poolAlert,
      el('div', { class: 'card stack-sm' }, [
        el('h3', { class: 'card-title', text: 'PYQ Coverage by Exam & Year' }),
        el('div', { class: 'table-wrap' }, pyqTable),
      ]),
    ]));
  };
})();
