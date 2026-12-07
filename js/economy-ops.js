(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  async function notifySeasonPush(sb, seasonName, action) {
    if (!sb || !sb.functions) return;
    try {
      await sb.functions.invoke('send-push-notification', {
        body: {
          type: 'season_update',
          season_name: seasonName || 'Arena Season',
          action: action || 'updated',
        },
      });
    } catch (_) {
      // Non-blocking push dispatch
    }
  }

  const BADGE_CATEGORIES = ['streak', 'learning', 'pyq', 'revision', 'duels', 'habit', 'collection'];
  const BADGE_METRICS = [
    'lessons_completed', 'perfect_lessons', 'questions_answered', 'longest_streak',
    'trophies_peak', 'pyq_attempted', 'revisions', 'notes_revised',
    'duels_played', 'duels_won', 'goal_days', 'chests_opened', 'flashcards_collected',
  ];

  const TOURNAMENT_ROUND_SPECS = [
    { key: 'league', order: 1, title: 'League Stage', defaultDays: 7, mode: 'random_filtered', matchCount: 0 },
    { key: 'super16', order: 2, title: 'Super 16', defaultDays: 4, mode: 'admin_curated', matchCount: 8 },
    { key: 'quarters', order: 3, title: 'Quarterfinals', defaultDays: 4, mode: 'admin_curated', matchCount: 4 },
    { key: 'semis', order: 4, title: 'Semifinals', defaultDays: 2, mode: 'admin_curated', matchCount: 2 },
    { key: 'finals', order: 5, title: 'Grand Finals', defaultDays: 1, mode: 'admin_curated', matchCount: 1 },
  ];

  // ==================== SEASONS & 5-ROUND TOURNAMENTS ====================
  App.sections.seasons = async function renderSeasonsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading seasons & tournament brackets...' }));

    const sb = App.ensureClient();
    await App.loadTaxonomy();
    const [seasonsRes, rulesRes, roundsRes, matchesRes, participantsRes] = await Promise.all([
      sb.from('seasons').select('*').order('starts_at', { ascending: false }),
      sb.from('season_reward_rules').select('*').order('rule_type', { ascending: true }).order('threshold', { ascending: true }),
      sb.from('season_rounds').select('*').order('round_order', { ascending: true }),
      sb.from('season_matches').select('*').order('match_number', { ascending: true }),
      sb.from('season_participants').select('*').order('points', { ascending: false }),
    ]);
    if (seasonsRes.error) throw seasonsRes.error;
    const seasons = seasonsRes.data || [];
    const allRules = rulesRes.data || [];
    const tournamentSchemaMissing = Boolean(roundsRes.error && /does not exist|schema cache/i.test(roundsRes.error.message || ''));
    const allRounds = roundsRes.error ? [] : (roundsRes.data || []);
    const allMatches = matchesRes.error ? [] : (matchesRes.data || []);
    const allParticipants = participantsRes.error ? [] : (participantsRes.data || []);
    App.clear(workspace);

    if (tournamentSchemaMissing) {
      workspace.appendChild(el('div', {
        class: 'alert alert-warning',
        style: { marginBottom: '14px' },
        text: 'Run supabase/yearwise_duels_username_and_tournaments.sql in Supabase SQL Editor to enable 5-round schedules, curated 10-question match brackets, trophy qualification, and seasonal leaderboard payouts.',
      }));
    }

    const toLocalInput = (iso) => {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      const off = d.getTimezoneOffset();
      return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
    };

    function openSeasonEditor(season) {
      const nameIn = el('input', { type: 'text', value: season ? season.name : '', placeholder: 'Season 1: Monsoon Grand Prix' });
      const emojiIn = el('input', { type: 'text', value: season ? (season.emoji || '🏆') : '🏆' });
      const themeIn = el('input', { type: 'text', value: season ? (season.theme || '') : '', placeholder: 'emerald / gold' });
      const descIn = el('textarea', { value: season ? (season.description || '') : '', placeholder: '5-round tournament with League, Super 16, Quarters, Semis & Finals...' });

      const defaultStartIso = season && season.starts_at ? season.starts_at : new Date().toISOString();
      const startsIn = el('input', { type: 'datetime-local', value: toLocalInput(defaultStartIso) });

      const durations = (season && season.round_durations) || {};
      const dLeagueIn = el('input', { type: 'number', min: 1, value: String(durations.league ?? 7) });
      const dSup16In = el('input', { type: 'number', min: 1, value: String(durations.super16 ?? 4) });
      const dQfIn = el('input', { type: 'number', min: 1, value: String(durations.quarters ?? 4) });
      const dSfIn = el('input', { type: 'number', min: 1, value: String(durations.semis ?? 2) });
      const dFinalsIn = el('input', { type: 'number', min: 1, value: String(durations.finals ?? 1) });

      const minTrophiesIn = el('input', { type: 'number', min: 0, value: String(season ? (season.min_trophies ?? 0) : 200) });
      const entryFeeIn = el('input', { type: 'number', min: 0, value: String(season ? (season.entry_fee_inr ?? 0) : 0) });
      const playSkuIn = el('input', { type: 'text', value: season ? (season.play_product_id || '') : '', placeholder: 'season_entry_99 (optional)' });
      const prizePoolIn = el('input', { type: 'number', min: 0, value: String(season ? (season.prize_pool_inr ?? 0) : 5000) });

      const threshIn = el('input', { type: 'number', value: String(season ? (season.reset_threshold ?? 500) : 500) });
      const pctIn = el('input', { type: 'number', min: 0, max: 100, value: String(season ? (season.reset_percent ?? 50) : 50) });

      const lf = (season && season.league_filter) || {};
      const selectedSources = new Set(Array.isArray(lf.source_types) && lf.source_types.length ? lf.source_types : ['pyq', 'pyt', 'original']);
      const selectedExams = new Set(Array.isArray(lf.exams) ? lf.exams : []);
      const lfTagsIn = el('input', {
        type: 'text',
        value: Array.isArray(lf.tags) ? lf.tags.join('; ') : '',
        placeholder: 'high-yield; clinical (blank = all tags)',
      });
      const lfSubjectsIn = el('input', {
        type: 'text',
        value: Array.isArray(lf.subject_slugs) ? lf.subject_slugs.join('; ') : '',
        placeholder: 'anatomy; medicine (blank = all subjects)',
      });

      const sourceCheckboxes = ['pyq', 'pyt', 'original'].map((src) => {
        const cb = el('input', { type: 'checkbox', checked: selectedSources.has(src) });
        cb.addEventListener('change', () => {
          if (cb.checked) selectedSources.add(src);
          else selectedSources.delete(src);
        });
        return el('label', { class: 'checkbox-row' }, [cb, el('span', { text: src.toUpperCase() })]);
      });

      const examCheckboxes = ['neet_pg', 'inicet', 'upsc_cms'].map((ex) => {
        const cb = el('input', { type: 'checkbox', checked: selectedExams.has(ex) });
        cb.addEventListener('change', () => {
          if (cb.checked) selectedExams.add(ex);
          else selectedExams.delete(ex);
        });
        return el('label', { class: 'checkbox-row' }, [cb, el('span', { text: ex.toUpperCase().replace('_', ' ') })]);
      });

      const saveBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: season ? 'Update Season & 5 Rounds' : 'Create 5-Round Season',
        onclick: async () => {
          if (!nameIn.value.trim() || !startsIn.value) {
            return App.toast('Season Name and Start date are required.', 'error');
          }
          const dLeague = Math.max(1, Number(dLeagueIn.value) || 7);
          const dSup16 = Math.max(1, Number(dSup16In.value) || 4);
          const dQf = Math.max(1, Number(dQfIn.value) || 4);
          const dSf = Math.max(1, Number(dSfIn.value) || 2);
          const dFinals = Math.max(1, Number(dFinalsIn.value) || 1);
          const totalDays = dLeague + dSup16 + dQf + dSf + dFinals;

          const startDate = new Date(startsIn.value);
          const endDate = new Date(startDate.getTime() + totalDays * 86400000);
          const leagueFilter = {
            source_types: selectedSources.size ? Array.from(selectedSources) : ['pyq', 'pyt', 'original'],
            exams: Array.from(selectedExams),
            tags: lfTagsIn.value.split(/[;,]/).map((t) => t.trim()).filter(Boolean),
            subject_slugs: lfSubjectsIn.value.split(/[;,]/).map((t) => t.trim().toLowerCase()).filter(Boolean),
            questions_per_match: 10,
          };

          const basePayload = {
            name: nameIn.value.trim(),
            emoji: emojiIn.value.trim() || '🏆',
            theme: themeIn.value.trim() || null,
            description: descIn.value.trim() || null,
            starts_at: startDate.toISOString(),
            ends_at: endDate.toISOString(),
            reset_threshold: Math.max(0, Number(threshIn.value) || 0),
            reset_percent: Math.min(100, Math.max(0, Number(pctIn.value) || 0)),
          };

          const fullPayload = {
            ...basePayload,
            min_trophies: Math.max(0, Number(minTrophiesIn.value) || 0),
            entry_fee_inr: Math.max(0, Number(entryFeeIn.value) || 0),
            play_product_id: playSkuIn.value.trim() || null,
            prize_pool_inr: Math.max(0, Number(prizePoolIn.value) || 0),
            tournament_mode: true,
            league_filter: leagueFilter,
            round_durations: {
              league: dLeague,
              super16: dSup16,
              quarters: dQf,
              semis: dSf,
              finals: dFinals,
            },
          };

          saveBtn.disabled = true;
          try {
            let res = season
              ? await sb.from('seasons').update(fullPayload).eq('id', season.id).select().single()
              : await sb.from('seasons').insert([{ ...fullPayload, status: 'upcoming' }]).select().single();

            if (res.error && /column .* does not exist|schema cache/i.test(res.error.message || '')) {
              res = season
                ? await sb.from('seasons').update(basePayload).eq('id', season.id).select().single()
                : await sb.from('seasons').insert([{ ...basePayload, status: 'upcoming' }]).select().single();
            }
            if (res.error) throw res.error;

            const savedSeason = res.data;
            if (savedSeason && savedSeason.id && !tournamentSchemaMissing) {
              const genRes = await sb.rpc('admin_generate_season_rounds', {
                p_season_id: savedSeason.id,
                p_league_days: dLeague,
                p_super16_days: dSup16,
                p_quarters_days: dQf,
                p_semis_days: dSf,
                p_finals_days: dFinals,
              });
              if (genRes.error) {
                App.toast(`Season saved, but round generation noted: ${genRes.error.message}`, 'info');
              }
            }

            await notifySeasonPush(sb, fullPayload.name, season ? 'updated' : 'created');
            App.closeModal();
            App.toast(season ? 'Season updated!' : '5-Round Season created!', 'success');
            await renderSeasonsSection(workspace, topbarActions);
          } catch (err) {
            App.toast(err.message || 'Season save failed.', 'error');
            saveBtn.disabled = false;
          }
        },
      });

      App.openModal(season ? `Edit Season — ${season.name}` : 'Create 5-Round Season Tournament', el('div', { class: 'stack-md' }, [
        el('div', { class: 'grid-3' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Season Name *' }), nameIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Emoji' }), emojiIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Theme' }), themeIn]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Description' }), descIn]),
        el('div', { class: 'grid-4' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Starts At *' }), startsIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Min Trophies to Qualify 🏆' }), minTrophiesIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Entry Fee (₹ INR)' }), entryFeeIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Prize Pool (₹ INR)' }), prizePoolIn]),
        ]),
        el('div', { class: 'grid-3' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Play Billing SKU (if paid)' }), playSkuIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Trophy Reset Threshold' }), threshIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Reset Percent (0–100)' }), pctIn]),
        ]),
        el('div', { class: 'card stack-sm' }, [
          el('strong', { text: '5-Round Durations (10 Questions / Match)' }),
          el('div', { class: 'grid-4' }, [
            el('label', { class: 'field' }, [el('span', { text: '1. League (days)' }), dLeagueIn]),
            el('label', { class: 'field' }, [el('span', { text: '2. Super 16 (days)' }), dSup16In]),
            el('label', { class: 'field' }, [el('span', { text: '3. Quarterfinals (days)' }), dQfIn]),
            el('label', { class: 'field' }, [el('span', { text: '4. Semifinals (days)' }), dSfIn]),
          ]),
          el('div', { class: 'grid-2' }, [
            el('label', { class: 'field' }, [el('span', { text: '5. Finals (days)' }), dFinalsIn]),
            el('div', { class: 'hint', style: { alignSelf: 'end' }, text: 'Defaults: 7d League -> 4d Super 16 -> 4d Quarters -> 2d Semis -> 1d Finals. Match timings & 10 curated questions per KO match are configured in Rounds & Matches.' }),
          ]),
        ]),
        el('div', { class: 'card stack-sm' }, [
          el('strong', { text: 'League Round Random Question Filter (10 MCQs)' }),
          el('div', { class: 'row' }, sourceCheckboxes),
          el('div', { class: 'row' }, examCheckboxes),
          el('div', { class: 'grid-2' }, [
            el('label', { class: 'field' }, [el('span', { text: 'Subject Slugs (optional)' }), lfSubjectsIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Tags Filter (optional)' }), lfTagsIn]),
          ]),
        ]),
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        saveBtn,
      ]);
    }

    function openQuestionPickerModal(currentIds, onPicked) {
      const picked = new Set(Array.isArray(currentIds) ? currentIds : []);
      const searchIn = el('input', { type: 'search', placeholder: 'Search question stem...' });
      const tagIn = el('input', { type: 'search', placeholder: 'Search by tag (e.g. high-yield, 1st-year)...' });
      const subjSel = el('select', {}, [
        el('option', { value: '', text: 'All Subjects' }),
        ...App.taxonomy.subjects.map((s) => el('option', { value: s.id, text: s.name })),
      ]);
      const srcSel = el('select', {}, [
        el('option', { value: '', text: 'All Types' }),
        el('option', { value: 'pyq', text: 'PYQ' }),
        el('option', { value: 'pyt', text: 'PYT' }),
        el('option', { value: 'original', text: 'Original' }),
      ]);
      const countBadge = el('span', { class: 'badge badge-info', text: `${picked.size} / 10 selected` });
      const listBox = el('div', { class: 'picker-list-scroll' });
      let pool = [];

      function renderPickerRows() {
        App.clear(listBox);
        countBadge.textContent = `${picked.size} / 10 selected`;
        const term = searchIn.value.trim().toLowerCase();
        const tagTerm = tagIn.value.trim().toLowerCase().replace(/^#/, '');
        const subjId = subjSel.value;
        const src = srcSel.value;

        const filtered = pool.filter((q) => {
          if (subjId && q.subject_id !== subjId) return false;
          if (src && q.source_type !== src) return false;
          const qTags = Array.isArray(q.tags) ? q.tags.map((t) => String(t).toLowerCase()) : [];
          if (tagTerm && !qTags.some((t) => t.includes(tagTerm))) return false;
          if (term && !(q.stem || '').toLowerCase().includes(term) && !qTags.some((t) => t.includes(term))) return false;
          return true;
        });

        if (!filtered.length) {
          listBox.appendChild(el('div', { class: 'muted xs', text: 'No live questions match these filters.' }));
          return;
        }
        filtered.slice(0, 120).forEach((q) => {
          const isSelected = picked.has(q.id);
          const cb = el('input', { type: 'checkbox', checked: isSelected });
          cb.addEventListener('change', () => {
            if (cb.checked) {
              if (picked.size >= 10) {
                cb.checked = false;
                return App.toast('Each match uses exactly 10 questions. Uncheck one first.', 'error');
              }
              picked.add(q.id);
            } else {
              picked.delete(q.id);
            }
            countBadge.textContent = `${picked.size} / 10 selected`;
          });
          const qTagText = Array.isArray(q.tags) && q.tags.length ? q.tags.map((t) => `#${t}`).join(' ') : '';
          listBox.appendChild(el('label', { class: 'mcq-card row', style: { cursor: 'pointer', alignItems: 'flex-start' } }, [
            cb,
            el('div', { class: 'stack-xs', style: { flex: '1' } }, [
              el('div', { class: 'xs', text: (q.stem || '').slice(0, 160) }),
              el('div', { class: 'muted xs', text: `${(q.source_type || 'original').toUpperCase()} ${q.exam || ''} ${qTagText}`.trim() }),
            ]),
          ]));
        });
      }

      [searchIn, tagIn].forEach((inp) => inp.addEventListener('input', renderPickerRows));
      [subjSel, srcSel].forEach((sel) => sel.addEventListener('change', renderPickerRows));

      (async () => {
        listBox.appendChild(el('div', { class: 'muted xs', text: 'Loading live questions...' }));
        const { data, error } = await sb
          .from('questions')
          .select('id, stem, source_type, exam, exam_year, subject_id, tags')
          .eq('status', 'live')
          .order('created_at', { ascending: false })
          .limit(600);
        if (error) {
          App.clear(listBox);
          listBox.appendChild(el('div', { class: 'alert alert-danger', text: error.message }));
          return;
        }
        pool = data || [];
        renderPickerRows();
      })();

      App.openModal('Pick 10 Curated Match Questions', el('div', { class: 'stack-sm' }, [
        el('div', { class: 'row-between' }, [
          el('span', { class: 'muted xs', text: 'Search by stem or tag to assign exact 10 MCQs for this match.' }),
          countBadge,
        ]),
        el('div', { class: 'grid-2' }, [searchIn, tagIn]),
        el('div', { class: 'grid-2' }, [subjSel, srcSel]),
        listBox,
      ]), [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary',
          text: 'Confirm Questions',
          onclick: () => {
            onPicked(Array.from(picked));
          },
        }),
      ]);
    }

    async function openTournamentBuilderModal(season, initialRoundKey = 'super16') {
      let rounds = allRounds.filter((r) => r.season_id === season.id);
      let matches = allMatches.filter((m) => m.season_id === season.id);
      const participants = allParticipants.filter((p) => p.season_id === season.id);
      const userIds = Array.from(new Set(participants.map((p) => p.user_id).filter(Boolean)));
      const profileMap = new Map();
      if (userIds.length) {
        const { data: profs } = await sb.from('profiles').select('id, username, display_name, trophies').in('id', userIds);
        (profs || []).forEach((p) => profileMap.set(p.id, p));
      }

      let activeRoundKey = initialRoundKey || 'super16';
      const contentHost = el('div', { class: 'stack-md' });
      const tabsBar = el('div', { class: 'tabs' });

      function renderRoundTab() {
        App.clear(tabsBar);
        App.clear(contentHost);
        TOURNAMENT_ROUND_SPECS.forEach((spec) => {
          const r = rounds.find((x) => x.round_key === spec.key);
          tabsBar.appendChild(el('button', {
            type: 'button',
            class: `tab-btn ${activeRoundKey === spec.key ? 'active' : ''}`,
            text: `${spec.order}. ${spec.title} (${r ? r.duration_days : spec.defaultDays}d)`,
            onclick: () => {
              activeRoundKey = spec.key;
              renderRoundTab();
            },
          }));
        });

        const roundRow = rounds.find((x) => x.round_key === activeRoundKey);
        if (!roundRow) {
          contentHost.appendChild(el('div', { class: 'stack-sm' }, [
            el('div', { class: 'alert alert-warning', text: 'No round schedule generated for this season yet.' }),
            el('button', {
              type: 'button',
              class: 'btn btn-primary',
              text: '⚡ Generate Default 5 Rounds (7d · 4d · 4d · 2d · 1d)',
              onclick: async () => {
                const { data, error } = await sb.rpc('admin_generate_season_rounds', { p_season_id: season.id });
                if (error) return App.toast(error.message, 'error');
                rounds = Array.isArray(data) ? data : [];
                const mRes = await sb.from('season_matches').select('*').eq('season_id', season.id).order('match_number', { ascending: true });
                matches = mRes.data || [];
                App.toast('5 rounds & match slots generated!', 'success');
                renderRoundTab();
              },
            }),
          ]));
          return;
        }

        const rStatusSel = el('select', {}, ['upcoming', 'active', 'completed'].map((st) => {
          const opt = el('option', { value: st, text: st.toUpperCase() });
          if (roundRow.status === st) opt.selected = true;
          return opt;
        }));
        const rStartIn = el('input', { type: 'datetime-local', value: toLocalInput(roundRow.starts_at) });
        const rEndIn = el('input', { type: 'datetime-local', value: toLocalInput(roundRow.ends_at) });
        contentHost.appendChild(el('div', { class: 'card stack-sm' }, [
          el('div', { class: 'row-between' }, [
            el('strong', { text: `${roundRow.title} — ${roundRow.selection_mode === 'random_filtered' ? 'Random Filtered (10 MCQs)' : 'Admin-Curated Matches (10 MCQs each)'}` }),
            el('button', {
              type: 'button',
              class: 'btn btn-primary btn-sm',
              text: 'Save Round Timing/Status',
              onclick: async () => {
                const { error } = await sb.from('season_rounds').update({
                  status: rStatusSel.value,
                  starts_at: rStartIn.value ? new Date(rStartIn.value).toISOString() : roundRow.starts_at,
                  ends_at: rEndIn.value ? new Date(rEndIn.value).toISOString() : roundRow.ends_at,
                  updated_at: new Date().toISOString(),
                }).eq('id', roundRow.id);
                if (error) return App.toast(error.message, 'error');
                roundRow.status = rStatusSel.value;
                App.toast(`${roundRow.title} updated!`, 'success');
              },
            }),
          ]),
          el('div', { class: 'grid-3' }, [
            el('label', { class: 'field' }, [el('span', { text: 'Round Status' }), rStatusSel]),
            el('label', { class: 'field' }, [el('span', { text: 'Starts At' }), rStartIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Ends At' }), rEndIn]),
          ]),
        ]));

        if (activeRoundKey === 'league') {
          const lf = season.league_filter || {};
          contentHost.appendChild(el('div', { class: 'card stack-xs' }, [
            el('strong', { text: 'League Random Matchmaking Filter (10 Questions / Duel)' }),
            el('div', { class: 'muted xs', text: `Sources: ${(lf.source_types || ['pyq', 'pyt', 'original']).join(', ')} · Exams: ${(lf.exams && lf.exams.length) ? lf.exams.join(', ') : 'All'} · Subjects: ${(lf.subject_slugs && lf.subject_slugs.length) ? lf.subject_slugs.join(', ') : 'All'} · Tags: ${(lf.tags && lf.tags.length) ? lf.tags.join(', ') : 'All'}` }),
            el('div', { class: 'hint', text: 'Edit these filters inside Season Edit modal anytime before or during League stage.' }),
          ]));
          return;
        }

        const roundMatches = matches.filter((m) => m.round_key === activeRoundKey);
        if (!roundMatches.length) {
          contentHost.appendChild(el('div', { class: 'muted xs', text: 'No knockout matches found for this round.' }));
          return;
        }

        roundMatches.forEach((m) => {
          let curatedIds = Array.isArray(m.question_ids) ? [...m.question_ids] : [];
          const titleIn = el('input', { type: 'text', value: m.title || '' });
          const startIn = el('input', { type: 'datetime-local', value: toLocalInput(m.scheduled_start || roundRow.starts_at) });
          const endIn = el('input', { type: 'datetime-local', value: toLocalInput(m.scheduled_end || roundRow.ends_at) });
          const statusSel = el('select', {}, ['scheduled', 'live', 'completed', 'bye'].map((st) => {
            const opt = el('option', { value: st, text: st });
            if (m.status === st) opt.selected = true;
            return opt;
          }));

          const buildPlayerSelect = (selectedId) => {
            const sel = el('select', {}, [el('option', { value: '', text: '— TBD Player —' })]);
            participants.forEach((p) => {
              const prof = profileMap.get(p.user_id);
              const label = prof ? `@${prof.username} (${p.points} pts · 🏆${prof.trophies || 0})` : p.user_id;
              const opt = el('option', { value: p.user_id, text: label });
              if (p.user_id === selectedId) opt.selected = true;
              sel.appendChild(opt);
            });
            return sel;
          };
          const p1Sel = buildPlayerSelect(m.player1_id);
          const p2Sel = buildPlayerSelect(m.player2_id);
          const qBadge = el('span', {
            class: `badge ${curatedIds.length === 10 ? 'badge-live' : 'badge-warning'}`,
            text: `${curatedIds.length}/10 Questions`,
          });

          const saveMatchBtn = el('button', {
            type: 'button',
            class: 'btn btn-primary btn-sm',
            text: 'Save Match',
            onclick: async () => {
              const { data, error } = await sb.rpc('admin_save_season_match', {
                p_season_id: season.id,
                p_round_key: activeRoundKey,
                p_match_number: m.match_number,
                p_title: titleIn.value.trim() || m.title,
                p_player1_id: p1Sel.value || null,
                p_player2_id: p2Sel.value || null,
                p_winner_id: m.winner_id || null,
                p_scheduled_start: startIn.value ? new Date(startIn.value).toISOString() : null,
                p_scheduled_end: endIn.value ? new Date(endIn.value).toISOString() : null,
                p_question_ids: curatedIds,
                p_status: statusSel.value,
              });
              if (error) return App.toast(error.message, 'error');
              if (data) Object.assign(m, data);
              App.toast(`${m.title} saved!`, 'success');
            },
          });

          contentHost.appendChild(el('div', { class: 'mcq-card stack-sm' }, [
            el('div', { class: 'row-between' }, [
              el('div', { class: 'row' }, [
                el('strong', { text: `Match #${m.match_number}` }),
                qBadge,
              ]),
              el('div', { class: 'row' }, [
                el('button', {
                  type: 'button',
                  class: 'btn btn-outline btn-sm',
                  text: '📝 Pick 10 Questions',
                  onclick: () => {
                    const roundSnapshot = activeRoundKey;
                    openQuestionPickerModal(curatedIds, async (newIds) => {
                      const { data, error } = await sb.rpc('admin_save_season_match', {
                        p_season_id: season.id,
                        p_round_key: roundSnapshot,
                        p_match_number: m.match_number,
                        p_title: titleIn.value.trim() || m.title,
                        p_player1_id: p1Sel.value || null,
                        p_player2_id: p2Sel.value || null,
                        p_winner_id: m.winner_id || null,
                        p_scheduled_start: startIn.value ? new Date(startIn.value).toISOString() : null,
                        p_scheduled_end: endIn.value ? new Date(endIn.value).toISOString() : null,
                        p_question_ids: newIds,
                        p_status: statusSel.value,
                      });
                      if (error) return App.toast(error.message, 'error');
                      if (data) Object.assign(m, data);
                      else m.question_ids = newIds;
                      App.toast(`Saved ${newIds.length}/10 curated questions for ${m.title}!`, 'success');
                      await openTournamentBuilderModal(season, roundSnapshot);
                    });
                  },
                }),
                saveMatchBtn,
              ]),
            ]),
            el('div', { class: 'grid-2' }, [
              el('label', { class: 'field' }, [el('span', { text: 'Match Title' }), titleIn]),
              el('label', { class: 'field' }, [el('span', { text: 'Status' }), statusSel]),
            ]),
            el('div', { class: 'grid-2' }, [
              el('label', { class: 'field' }, [el('span', { text: 'Player 1' }), p1Sel]),
              el('label', { class: 'field' }, [el('span', { text: 'Player 2' }), p2Sel]),
            ]),
            el('div', { class: 'grid-2' }, [
              el('label', { class: 'field' }, [el('span', { text: 'Scheduled Start' }), startIn]),
              el('label', { class: 'field' }, [el('span', { text: 'Scheduled End' }), endIn]),
            ]),
          ]));
        });
      }

      renderRoundTab();
      App.openModal(`5-Round Tournament Builder — ${season.name}`, el('div', { class: 'stack-md' }, [tabsBar, contentHost]), [
        el('button', {
          type: 'button',
          class: 'btn btn-outline',
          text: 'Close',
          onclick: async () => {
            App.closeModal();
            await renderSeasonsSection(workspace, topbarActions);
          },
        }),
      ]);
    }

    async function openSeasonLeaderboardModal(season) {
      const { data, error } = await sb.rpc('get_season_leaderboard', { p_season_id: season.id, p_limit: 50 });
      if (error) return App.toast(error.message, 'error');
      const rows = Array.isArray(data) ? data : [];

      const body = el('div', { class: 'stack-md' }, [
        el('div', {
          class: 'alert alert-info',
          text: `Prize Pool: ₹${season.prize_pool_inr || 0} · Min Qualifying Trophies: 🏆 ${season.min_trophies || 0}. Tip: For easy external payouts, use RazorpayX Payout Links, verified UPI transfers, or Amazon/Flipkart Gift Vouchers after post-win ID verification.`,
        }),
      ]);

      if (!rows.length) {
        body.appendChild(el('div', { class: 'card muted', text: 'No players have joined this season yet.' }));
      } else {
        body.appendChild(el('div', { class: 'table-wrap' }, el('table', {}, [
          el('thead', {}, el('tr', {}, [
            el('th', { text: 'Rank' }),
            el('th', { text: 'Player & College' }),
            el('th', { text: 'Pts / W-L' }),
            el('th', { text: 'Round' }),
            el('th', { text: 'Cash Prize (₹)' }),
            el('th', { text: 'Payout' }),
          ])),
          el('tbody', {}, rows.map((r) => {
            const prizeIn = el('input', { type: 'number', min: 0, value: String(r.prize_inr || 0), style: { width: '90px' } });
            const statusSel = el('select', { style: { width: '115px' } }, ['none', 'pending', 'approved', 'paid'].map((st) => {
              const opt = el('option', { value: st, text: st });
              if ((r.payout_status || 'none') === st) opt.selected = true;
              return opt;
            }));
            const refIn = el('input', { type: 'text', placeholder: 'UPI / Voucher Ref', style: { width: '130px' } });
            return el('tr', {}, [
              el('td', { text: `#${r.rank}` }),
              el('td', {}, [
                el('strong', { text: `@${r.username}` }),
                el('div', { class: 'muted xs', text: r.medical_college || 'College not set' }),
              ]),
              el('td', { text: `${r.points} pts (${r.wins}W-${r.losses}L)` }),
              el('td', { text: r.current_round || 'league' }),
              el('td', {}, prizeIn),
              el('td', {}, el('div', { class: 'row' }, [
                statusSel,
                refIn,
                el('button', {
                  type: 'button',
                  class: 'btn btn-primary btn-sm',
                  text: 'Save',
                  onclick: async () => {
                    const res = await sb.rpc('admin_award_season_payout', {
                      p_season_id: season.id,
                      p_user_id: r.user_id,
                      p_prize_inr: Math.max(0, Number(prizeIn.value) || 0),
                      p_payout_status: statusSel.value,
                      p_payout_method: refIn.value.trim() ? 'UPI/Voucher' : null,
                      p_payout_ref: refIn.value.trim() || null,
                    });
                    if (res.error) return App.toast(res.error.message, 'error');
                    App.toast(`Updated payout for @${r.username}`, 'success');
                  },
                }),
              ])),
            ]);
          })),
        ])));
      }

      App.openModal(`Seasonal Leaderboard & Cash Prizes — ${season.name}`, body, [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Close', onclick: App.closeModal }),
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
      text: '＋ New 5-Round Season',
      onclick: () => openSeasonEditor(null),
    }));

    if (!seasons.length) {
      workspace.appendChild(el('div', { class: 'card muted', text: 'No seasons created yet. Click "+ New 5-Round Season" to create one.' }));
      return;
    }

    const list = el('div', { class: 'stack-md' }, seasons.map((s) => {
      const rules = allRules.filter((r) => r.season_id === s.id);
      const rounds = allRounds.filter((r) => r.season_id === s.id);
      const participantsCount = allParticipants.filter((p) => p.season_id === s.id).length;
      const status = String(s.status || 'upcoming').toLowerCase();

      const timelineNode = el('div', { class: 'round-timeline' }, TOURNAMENT_ROUND_SPECS.map((spec) => {
        const rr = rounds.find((x) => x.round_key === spec.key);
        const days = rr ? rr.duration_days : ((s.round_durations && s.round_durations[spec.key]) || spec.defaultDays);
        const rStatus = rr ? rr.status : 'upcoming';
        return el('div', { class: `round-step-card ${rStatus === 'active' ? 'active' : ''}` }, [
          el('div', { class: 'row-between' }, [
            el('strong', { class: 'xs', text: `${spec.order}. ${spec.title}` }),
            el('span', { class: 'badge badge-neutral', text: `${days}d` }),
          ]),
          el('span', { class: 'muted xs', text: spec.mode === 'random_filtered' ? '10Q Random Filter' : `10Q Admin Curated` }),
        ]);
      }));

      return el('div', { class: 'card stack-md' }, [
        el('div', { class: 'row-between' }, [
          el('div', { class: 'stack-xs' }, [
            el('div', { class: 'row' }, [
              el('strong', { text: `${s.emoji || '🏆'} ${s.name}` }),
              el('span', { class: `badge ${status === 'active' ? 'badge-live' : status === 'ended' ? 'badge-retired' : 'badge-draft'}`, text: status }),
              el('span', { class: 'badge badge-info', text: `Qualify: 🏆 ${s.min_trophies ?? 0}+` }),
              el('span', { class: 'badge badge-neutral', text: (s.entry_fee_inr || 0) > 0 ? `Fee: ₹${s.entry_fee_inr}` : 'Free Entry' }),
              (s.prize_pool_inr || 0) > 0 ? el('span', { class: 'badge badge-success', text: `Prize Pool: ₹${s.prize_pool_inr}` }) : null,
            ]),
            el('div', { class: 'muted xs', text: `${s.starts_at ? new Date(s.starts_at).toLocaleString() : '—'} → ${s.ends_at ? new Date(s.ends_at).toLocaleString() : '—'} · Joined: ${participantsCount} · Reset: >${s.reset_threshold ?? 500} kept at ${s.reset_percent ?? 50}%` }),
          ]),
          el('div', { class: 'row' }, [
            el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', onclick: () => openSeasonEditor(s) }),
            !tournamentSchemaMissing ? el('button', { type: 'button', class: 'btn btn-primary btn-sm', text: '🗓️ Rounds & Matches', onclick: () => openTournamentBuilderModal(s) }) : null,
            !tournamentSchemaMissing ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '🏅 Leaderboard & Prizes', onclick: () => openSeasonLeaderboardModal(s) }) : null,
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '+ Rule', onclick: () => openAddRuleModal(s) }),
            status === 'upcoming' ? el('button', {
              type: 'button',
              class: 'btn btn-primary btn-sm',
              text: '▶ Start Season',
              onclick: async () => {
                if (!window.confirm(`Start season "${s.name}" now?`)) return;
                const { error } = await sb.rpc('admin_start_season', { p_season_id: s.id });
                if (error) return App.toast(error.message, 'error');
                await notifySeasonPush(sb, s.name, 'started');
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
                await notifySeasonPush(sb, s.name, 'ended');
                App.toast('Season ended & rewards queued!', 'success');
                await renderSeasonsSection(workspace, topbarActions);
              },
            }) : null,
          ]),
        ]),
        timelineNode,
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
        ])) : el('div', { class: 'muted xs', text: 'No extra trophy reset reward rules attached yet.' }),
      ]);
    }));

    workspace.appendChild(list);
  };

  function isPermissionDeniedError(err) {
    if (!err) return false;
    const code = String(err.code || '').trim();
    const msg = String(err.message || err || '');
    return code === '42501' || /permission denied/i.test(msg);
  }

  async function loadPlusPlanCatalog(sb) {
    const { data, error } = await sb
      .from('plus_plan_catalog')
      .select('*')
      .order('sort_order', { ascending: true });
    if (!error) return { rows: data || [], viaRpc: false };

    if (isPermissionDeniedError(error)) {
      const { data: rpcData, error: rpcErr } = await sb.rpc('admin_list_plus_plans');
      if (!rpcErr) {
        return { rows: Array.isArray(rpcData) ? rpcData : [], viaRpc: true };
      }
      const combined = new Error(
        'Permission denied for table plus_plan_catalog. Run supabase/monetization_billing_ads_events.sql in your Supabase Dashboard SQL Editor to apply table GRANTs & admin RPCs.'
      );
      combined.code = '42501';
      throw combined;
    }
    throw error;
  }

  async function savePlusPlanCatalog(sb, payload, isUpdate) {
    if (isUpdate) {
      const { error } = await sb
        .from('plus_plan_catalog')
        .update({
          title: payload.title,
          subtitle: payload.subtitle,
          fallback_price_inr: payload.fallback_price_inr,
          duration_days: payload.duration_days,
          badge_text: payload.badge_text,
          sort_order: payload.sort_order,
          play_product_id: payload.play_product_id,
          is_active: payload.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('base_plan_id', payload.base_plan_id);
      if (!error) return null;
      if (!isPermissionDeniedError(error)) return error;
    } else {
      const { error } = await sb
        .from('plus_plan_catalog')
        .upsert([{ ...payload, updated_at: new Date().toISOString() }], { onConflict: 'base_plan_id' });
      if (!error) return null;
      if (!isPermissionDeniedError(error)) return error;
    }

    const { error: rpcErr } = await sb.rpc('admin_upsert_plus_plan', {
      p_base_plan_id: payload.base_plan_id,
      p_play_product_id: payload.play_product_id,
      p_title: payload.title,
      p_subtitle: payload.subtitle,
      p_duration_days: payload.duration_days,
      p_fallback_price_inr: payload.fallback_price_inr,
      p_badge_text: payload.badge_text,
      p_sort_order: payload.sort_order,
      p_is_active: payload.is_active,
    });
    return rpcErr || null;
  }

  async function renderSubscriptionPlansView(contentHost, onReload) {
    const sb = App.ensureClient();
    const { rows } = await loadPlusPlanCatalog(sb);

    App.clear(contentHost);

    contentHost.appendChild(el('div', {
      class: 'alert alert-info',
      text: 'Prices set here update public.plus_plan_catalog immediately and appear in the Android Shop via get_shop_catalog(). If Google Play Billing SKUs are live in Play Console, keep Play Console base plan prices matched as well.',
    }));

    if (!rows.length) {
      contentHost.appendChild(el('div', {
        class: 'card muted',
        text: 'No subscription plans found in plus_plan_catalog. Run supabase/monetization_billing_ads_events.sql or add a plan below.',
      }));
    } else {
      rows.forEach((plan) => {
        const priceIn = el('input', { type: 'number', min: 0, step: '1', value: String(plan.fallback_price_inr ?? 0) });
        const titleIn = el('input', { type: 'text', value: plan.title || '' });
        const subtitleIn = el('input', { type: 'text', value: plan.subtitle || '' });
        const daysIn = el('input', { type: 'number', min: 1, step: '1', value: String(plan.duration_days ?? 30) });
        const badgeIn = el('input', { type: 'text', value: plan.badge_text || '', placeholder: 'Optional (e.g. Popular)' });
        const sortIn = el('input', { type: 'number', step: '1', value: String(plan.sort_order ?? 0) });
        const prodIn = el('input', { type: 'text', value: plan.play_product_id || 'neetpg_plus' });
        const activeCb = el('input', { type: 'checkbox', checked: plan.is_active !== false });

        contentHost.appendChild(el('div', { class: 'card stack-sm' }, [
          el('div', { class: 'row-between' }, [
            el('div', { class: 'row' }, [
              el('strong', { text: `${plan.title || plan.base_plan_id}` }),
              el('span', { class: 'badge badge-draft mono', text: plan.base_plan_id }),
              el('span', { class: `badge ${plan.is_active !== false ? 'badge-live' : 'badge-retired'}`, text: plan.is_active !== false ? 'Active' : 'Inactive' }),
            ]),
            el('button', {
              type: 'button',
              class: 'btn btn-primary btn-sm',
              text: 'Save Plan Price',
              onclick: async () => {
                const parsedPrice = Number(priceIn.value);
                const parsedDays = Number(daysIn.value);
                if (!titleIn.value.trim()) return App.toast('Title is required.', 'error');
                if (Number.isNaN(parsedPrice) || parsedPrice < 0) return App.toast('Enter a valid non-negative INR price.', 'error');
                if (Number.isNaN(parsedDays) || parsedDays <= 0) return App.toast('Duration days must be > 0.', 'error');

                const uErr = await savePlusPlanCatalog(sb, {
                  base_plan_id: plan.base_plan_id,
                  title: titleIn.value.trim(),
                  subtitle: subtitleIn.value.trim(),
                  fallback_price_inr: Math.round(parsedPrice),
                  duration_days: Math.round(parsedDays),
                  badge_text: badgeIn.value.trim() || null,
                  sort_order: Math.round(Number(sortIn.value) || 0),
                  play_product_id: prodIn.value.trim() || 'neetpg_plus',
                  is_active: activeCb.checked,
                }, true);
                if (uErr) return App.toast(uErr.message, 'error');
                App.toast(`Saved ${plan.base_plan_id} (₹${Math.round(parsedPrice)})`, 'success');
                await onReload();
              },
            }),
          ]),
          el('div', { class: 'grid-3' }, [
            el('label', { class: 'field' }, [el('span', { text: 'Price (₹ INR) *' }), priceIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Title *' }), titleIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Duration (Days) *' }), daysIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Subtitle' }), subtitleIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Badge Text' }), badgeIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Sort Order' }), sortIn]),
            el('label', { class: 'field' }, [el('span', { text: 'Play Product ID' }), prodIn]),
          ]),
          el('label', { class: 'checkbox-row' }, [activeCb, el('span', { text: 'Active (visible in Android Shop)' })]),
        ]));
      });
    }

    // Add / Upsert new subscription plan card
    const newIdIn = el('input', { type: 'text', placeholder: 'e.g. plus-2y' });
    const newPriceIn = el('input', { type: 'number', min: 0, value: '1299' });
    const newTitleIn = el('input', { type: 'text', placeholder: 'e.g. 2 Years' });
    const newSubIn = el('input', { type: 'text', placeholder: 'Subtitle shown on plan card' });
    const newDaysIn = el('input', { type: 'number', min: 1, value: '730' });
    const newBadgeIn = el('input', { type: 'text', placeholder: 'e.g. Pro Value' });
    const newSortIn = el('input', { type: 'number', value: String(rows.length + 1) });
    const newProdIn = el('input', { type: 'text', value: 'neetpg_plus' });
    const newActiveCb = el('input', { type: 'checkbox', checked: true });

    contentHost.appendChild(el('div', { class: 'card stack-sm' }, [
      el('h3', { class: 'card-title', text: '＋ Add / Upsert Subscription Plan' }),
      el('div', { class: 'grid-3' }, [
        el('label', { class: 'field' }, [el('span', { text: 'Base Plan ID *' }), newIdIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Price (₹ INR) *' }), newPriceIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Title *' }), newTitleIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Duration (Days) *' }), newDaysIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Subtitle' }), newSubIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Badge Text' }), newBadgeIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Sort Order' }), newSortIn]),
        el('label', { class: 'field' }, [el('span', { text: 'Play Product ID' }), newProdIn]),
      ]),
      el('div', { class: 'row-between' }, [
        el('label', { class: 'checkbox-row' }, [newActiveCb, el('span', { text: 'Active' })]),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: 'Save New Plan',
          onclick: async () => {
            const basePlanId = newIdIn.value.trim();
            const title = newTitleIn.value.trim();
            const price = Number(newPriceIn.value);
            const days = Number(newDaysIn.value);
            if (!basePlanId || !title) return App.toast('Base Plan ID and Title are required.', 'error');
            if (Number.isNaN(price) || price < 0) return App.toast('Enter a valid non-negative INR price.', 'error');
            if (Number.isNaN(days) || days <= 0) return App.toast('Duration days must be > 0.', 'error');

            const upErr = await savePlusPlanCatalog(sb, {
              base_plan_id: basePlanId,
              play_product_id: newProdIn.value.trim() || 'neetpg_plus',
              title,
              subtitle: newSubIn.value.trim(),
              duration_days: Math.round(days),
              fallback_price_inr: Math.round(price),
              badge_text: newBadgeIn.value.trim() || null,
              sort_order: Math.round(Number(newSortIn.value) || 0),
              is_active: newActiveCb.checked,
            }, false);
            if (upErr) return App.toast(upErr.message, 'error');
            App.toast(`Saved subscription plan ${basePlanId}`, 'success');
            await onReload();
          },
        }),
      ]),
    ]));
  }

  App.sections.subscriptions = async function renderSubscriptionsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    const host = el('div', { class: 'stack-md' });
    workspace.appendChild(host);
    host.appendChild(el('div', { class: 'card muted', text: 'Loading subscription plans...' }));
    try {
      await renderSubscriptionPlansView(host, () => renderSubscriptionsSection(workspace, topbarActions));
    } catch (err) {
      App.clear(host);
      host.appendChild(el('div', { class: 'alert alert-danger', text: err.message || 'Failed to load plus_plan_catalog.' }));
    }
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
      ['plus_plan_catalog', 'Subscription Pricing'],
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
        } else if (tabKey === 'plus_plan_catalog') {
          await renderSubscriptionPlansView(contentHost, () => loadTab('plus_plan_catalog'));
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
