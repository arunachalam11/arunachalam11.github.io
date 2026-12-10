(function () {
  const App = window.AdminApp;
  const el = (...a) => App.el(...a);

  const PLUS_BASE_PLANS = [
    ['plus-1m', '1 Month (plus-1m)'],
    ['plus-3m', '3 Months (plus-3m)'],
    ['plus-6m', '6 Months (plus-6m)'],
    ['plus-1y', '1 Year (plus-1y)'],
  ];

  const REWARD_TYPES = [
    ['plus_days', 'Direct Plus Days Grant (No Play Store needed)'],
    ['gems', 'Bonus Gems Grant (No Play Store needed)'],
    ['free_event', 'Free Event Pass Grant (No Play Store needed)'],
    ['play_offer', 'Google Play Offer ID (Subscription Discount — optional Play Console)'],
  ];

  function toDatetimeLocalValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fromDatetimeLocalValue(val) {
    const clean = String(val || '').trim();
    if (!clean) return null;
    const d = new Date(clean);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  function formatShortDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function generateRandomPromoCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `PG${suffix}`;
  }

  function computeCodeStatus(row) {
    const now = Date.now();
    if (!row.is_active) return { label: 'Paused', badgeClass: 'badge-retired' };
    if (row.starts_at && new Date(row.starts_at).getTime() > now) {
      return { label: 'Scheduled', badgeClass: 'badge-neutral' };
    }
    if (row.expires_at && new Date(row.expires_at).getTime() < now) {
      return { label: 'Expired', badgeClass: 'badge-retired' };
    }
    if (row.max_uses != null && Number(row.used_count || 0) >= Number(row.max_uses)) {
      return { label: 'Maxed Out', badgeClass: 'badge-retired' };
    }
    return { label: 'Active', badgeClass: 'badge-live' };
  }

  function describeReward(row, eventsById) {
    switch (row.reward_type) {
      case 'play_offer': {
        const offer = row.play_offer_id ? `Offer: ${row.play_offer_id}` : 'Offer ID missing';
        const plan = row.target_base_plan_id || 'plus-3m';
        return `${offer} (${plan})`;
      }
      case 'plus_days':
        return `+${row.plus_days || 0} Plus days`;
      case 'gems':
        return `+${row.gems_amount || 0} Gems`;
      case 'free_event': {
        const evt = row.event_id ? eventsById.get(row.event_id) : null;
        return evt ? `Free Pass: ${evt.title}` : 'Free Event Pass';
      }
      default:
        return row.reward_type || '—';
    }
  }

  App.sections.promo_codes = async function renderPromoCodesSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);
    workspace.appendChild(el('div', { class: 'card muted', text: 'Loading advertiser promo codes & campaign statistics...' }));

    const sb = App.ensureClient();
    const safeRpc = async (fn, params) => {
      try {
        const res = params ? await sb.rpc(fn, params) : await sb.rpc(fn);
        return res || { data: null, error: null };
      } catch (err) {
        return { data: null, error: err };
      }
    };

    const [promosRes, eventsRes] = await Promise.all([
      safeRpc('admin_list_promo_codes_with_stats'),
      safeRpc('admin_list_paid_events'),
    ]);

    App.clear(workspace);

    if (promosRes.error) {
      const msg = promosRes.error.message || 'Could not load promo codes.';
      const isMissingMigration = /admin_list_promo_codes_with_stats|does not exist|404|PGRST202/i.test(msg);
      workspace.appendChild(el('div', { class: 'alert alert-danger stack-sm' }, [
        el('strong', { text: isMissingMigration ? 'Promo Code SQL migration not applied yet' : 'Error loading Promo Codes' }),
        el('div', {
          text: isMissingMigration
            ? 'Run supabase/advertiser_promo_codes.sql in Supabase Dashboard -> SQL Editor, then click Refresh.'
            : msg,
        }),
      ]));
      topbarActions.appendChild(el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: '↻ Refresh',
        onclick: () => renderPromoCodesSection(workspace, topbarActions),
      }));
      return;
    }

    const promoList = Array.isArray(promosRes.data) ? promosRes.data : [];
    const events = (!eventsRes.error && Array.isArray(eventsRes.data)) ? eventsRes.data : [];
    const eventsById = new Map(events.map((e) => [e.id, e]));

    let currentFilter = 'all';
    let searchTerm = '';

    async function refreshSection() {
      await renderPromoCodesSection(workspace, topbarActions);
    }

    async function openStatsModal(promo) {
      const holder = el('div', { class: 'stack-sm' }, [
        el('div', { class: 'muted', text: 'Loading redemption log...' }),
      ]);

      App.openModal(
        `Campaign Stats — ${promo.code} (${promo.advertiser_name})`,
        holder,
        [
          el('button', { type: 'button', class: 'btn btn-outline', text: 'Close', onclick: App.closeModal }),
        ]
      );

      const { data, error } = await sb.rpc('admin_get_promo_redemptions', {
        p_promo_code_id: promo.id,
      });

      App.clear(holder);
      if (error) {
        holder.appendChild(el('div', { class: 'alert alert-danger', text: error.message || 'Failed to load redemptions.' }));
        return;
      }

      const rows = Array.isArray(data) ? data : [];
      const totalSuccess = promo.reward_type === 'play_offer'
        ? Number(promo.total_converted || 0)
        : Number(promo.total_granted || 0);
      const totalApplied = Number(promo.total_applied || 0);
      const convDenominator = totalApplied + Number(promo.total_converted || 0);
      const convRate = convDenominator > 0
        ? `${Math.round((Number(promo.total_converted || 0) / convDenominator) * 100)}%`
        : '—';

      const summaryGrid = el('div', { class: 'grid-4' }, [
        el('div', { class: 'stat-card' }, [
          el('div', { class: 'stat-label', text: promo.reward_type === 'play_offer' ? 'Play Conversions' : 'Redeemed' }),
          el('div', { class: 'stat-value', text: String(totalSuccess) }),
        ]),
        el('div', { class: 'stat-card' }, [
          el('div', { class: 'stat-label', text: 'Unique Students' }),
          el('div', { class: 'stat-value', text: String(promo.unique_users || 0) }),
        ]),
        el('div', { class: 'stat-card' }, [
          el('div', { class: 'stat-label', text: promo.reward_type === 'play_offer' ? 'Checkout Rate' : 'Plus Days Given' }),
          el('div', {
            class: 'stat-value',
            text: promo.reward_type === 'play_offer' ? convRate : String(promo.total_plus_days_granted || 0),
          }),
        ]),
        el('div', { class: 'stat-card' }, [
          el('div', { class: 'stat-label', text: promo.reward_type === 'play_offer' ? 'Pending Checkouts' : 'Gems Given' }),
          el('div', {
            class: 'stat-value',
            text: promo.reward_type === 'play_offer' ? String(totalApplied) : String(promo.total_gems_granted || 0),
          }),
        ]),
      ]);
      holder.appendChild(summaryGrid);

      if (rows.length > 0) {
        holder.appendChild(el('div', { class: 'row-between' }, [
          el('span', { class: 'muted xs', text: `Showing latest ${rows.length} redemptions` }),
          el('button', {
            type: 'button',
            class: 'btn btn-outline btn-sm',
            text: 'Export CSV',
            onclick: () => {
              const header = ['username', 'display_name', 'medical_college', 'status', 'reward_type', 'play_order_id', 'plus_days_granted', 'gems_granted', 'created_at', 'converted_at'];
              const lines = [
                header.join(','),
                ...rows.map((r) => [
                  r.username || '',
                  r.display_name || '',
                  r.medical_college || '',
                  r.status || '',
                  r.reward_type || '',
                  r.play_order_id || '',
                  r.plus_days_granted ?? 0,
                  r.gems_granted ?? 0,
                  r.created_at || '',
                  r.converted_at || '',
                ].map(App.escapeCsvCell).join(',')),
              ];
              App.downloadText(`promo_${promo.code}_stats.csv`, lines.join('\n'));
            },
          }),
        ]));

        const logTable = el('table', {}, [
          el('thead', {}, el('tr', {}, [
            el('th', { text: 'Student' }),
            el('th', { text: 'Status' }),
            el('th', { text: 'Grant / Play Order' }),
            el('th', { text: 'Time' }),
          ])),
          el('tbody', {}, rows.map((r) => {
            const st = String(r.status || 'granted');
            const badgeCls = st === 'converted' || st === 'granted' ? 'badge-live' : 'badge-neutral';
            const detail = r.play_order_id
              ? `Order: ${r.play_order_id}`
              : r.plus_days_granted > 0
                ? `+${r.plus_days_granted} Plus days`
                : r.gems_granted > 0
                  ? `+${r.gems_granted} gems`
                  : r.play_offer_id || '—';
            return el('tr', {}, [
              el('td', {}, [
                el('strong', { text: r.username ? `@${r.username}` : (r.display_name || 'Student') }),
                r.medical_college ? el('div', { class: 'muted xs', text: r.medical_college }) : null,
              ]),
              el('td', {}, el('span', { class: `badge ${badgeCls}`, text: st })),
              el('td', { class: 'mono xs', text: detail }),
              el('td', { class: 'xs muted', text: formatShortDate(r.converted_at || r.created_at) }),
            ]);
          })),
        ]);
        holder.appendChild(el('div', { class: 'table-wrap' }, logTable));
      } else {
        holder.appendChild(el('div', { class: 'card muted', text: 'No redemptions recorded for this promo code yet.' }));
      }
    }

    function openUpsertModal(existing) {
      const isEdit = Boolean(existing && existing.id);
      const codeIn = el('input', {
        type: 'text',
        value: existing ? existing.code || '' : '',
        placeholder: 'e.g. DOC2026',
        style: { textTransform: 'uppercase' },
      });
      const genBtn = el('button', {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        text: '🎲 Random',
        onclick: () => {
          codeIn.value = generateRandomPromoCode();
        },
      });
      const advIn = el('input', {
        type: 'text',
        value: existing ? existing.advertiser_name || '' : '',
        placeholder: 'e.g. MedCoach India',
      });
      const campIn = el('input', {
        type: 'text',
        value: existing ? existing.campaign_name || '' : '',
        placeholder: 'e.g. YouTube Launch Campaign',
      });
      const labelIn = el('input', {
        type: 'text',
        value: existing ? existing.discount_label || '' : '',
        placeholder: 'e.g. 20% OFF 3 Months or +14 Days Free',
      });
      const typeSel = el(
        'select',
        {},
        REWARD_TYPES.map(([val, text]) =>
          el('option', {
            value: val,
            text,
            selected: val === (existing ? existing.reward_type : 'plus_days'),
          })
        )
      );

      const offerIdIn = el('input', {
        type: 'text',
        value: existing ? existing.play_offer_id || '' : '',
        placeholder: 'Exact Offer ID from Play Console (e.g. promo-doc2026)',
      });
      const basePlanSel = el(
        'select',
        {},
        PLUS_BASE_PLANS.map(([val, text]) =>
          el('option', {
            value: val,
            text,
            selected: val === (existing && existing.target_base_plan_id ? existing.target_base_plan_id : 'plus-3m'),
          })
        )
      );
      const plusDaysIn = el('input', {
        type: 'number',
        min: 1,
        value: String(existing && existing.plus_days ? existing.plus_days : 14),
      });
      const gemsIn = el('input', {
        type: 'number',
        min: 1,
        value: String(existing && existing.gems_amount ? existing.gems_amount : 250),
      });
      const eventSel = el(
        'select',
        {},
        events.length > 0
          ? events.map((ev) =>
              el('option', {
                value: ev.id,
                text: `${ev.title} (${ev.entry_fee_inr > 0 ? `₹${ev.entry_fee_inr}` : 'Free'})`,
                selected: existing && existing.event_id === ev.id,
              })
            )
          : [el('option', { value: '', text: 'No events created yet' })]
      );

      const playOfferGroup = el('div', { class: 'grid-2' }, [
        el('label', { class: 'field' }, [
          el('span', { text: 'Google Play Console Offer ID *' }),
          offerIdIn,
        ]),
        el('label', { class: 'field' }, [
          el('span', { text: 'Target Plus Base Plan' }),
          basePlanSel,
        ]),
      ]);
      const plusDaysGroup = el('label', { class: 'field' }, [
        el('span', { text: 'Plus Days to Grant *' }),
        plusDaysIn,
      ]);
      const gemsGroup = el('label', { class: 'field' }, [
        el('span', { text: 'Bonus Gems to Grant *' }),
        gemsIn,
      ]);
      const eventGroup = el('label', { class: 'field' }, [
        el('span', { text: 'Linked Event *' }),
        eventSel,
      ]);

      function syncRewardVisibility() {
        const t = typeSel.value;
        playOfferGroup.classList.toggle('hidden', t !== 'play_offer');
        plusDaysGroup.classList.toggle('hidden', t !== 'plus_days');
        gemsGroup.classList.toggle('hidden', t !== 'gems');
        eventGroup.classList.toggle('hidden', t !== 'free_event');
      }
      typeSel.addEventListener('change', syncRewardVisibility);
      syncRewardVisibility();

      const maxUsesIn = el('input', {
        type: 'number',
        min: 1,
        value: existing && existing.max_uses != null ? String(existing.max_uses) : '',
        placeholder: 'Unlimited',
      });
      const perUserIn = el('input', {
        type: 'number',
        min: 1,
        value: String(existing && existing.per_user_limit ? existing.per_user_limit : 1),
      });
      const startsIn = el('input', {
        type: 'datetime-local',
        value: toDatetimeLocalValue(existing ? existing.starts_at : null),
      });
      const expiresIn = el('input', {
        type: 'datetime-local',
        value: toDatetimeLocalValue(existing ? existing.expires_at : null),
      });
      const activeCb = el('input', {
        type: 'checkbox',
        checked: existing ? Boolean(existing.is_active) : true,
      });
      const notesIn = el('textarea', {
        value: existing ? existing.notes || '' : '',
        placeholder: 'Internal advertiser commission rate, contact email, or campaign notes...',
      });

      const saveBtn = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        text: isEdit ? 'Save Changes' : 'Create Promo Code',
        onclick: async () => {
          const cleanCode = codeIn.value.trim().toUpperCase().replace(/\s+/g, '');
          const cleanAdv = advIn.value.trim();
          const rewardType = typeSel.value;
          if (cleanCode.length < 3) return App.toast('Promo code must be at least 3 characters.', 'error');
          if (!cleanAdv) return App.toast('Advertiser name is required.', 'error');
          if (rewardType === 'play_offer' && !offerIdIn.value.trim()) {
            return App.toast('Google Play Offer ID is required for Play Offer codes.', 'error');
          }
          if (rewardType === 'free_event' && !eventSel.value) {
            return App.toast('Select a target event.', 'error');
          }

          const cleanLabel = labelIn.value.trim() || (
            rewardType === 'plus_days'
              ? `+${Math.max(1, Number(plusDaysIn.value) || 1)} Days Plus`
              : rewardType === 'gems'
                ? `+${Math.max(1, Number(gemsIn.value) || 1)} Gems`
                : rewardType === 'free_event'
                  ? 'Free Event Pass'
                  : ''
          );

          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
          const { error } = await sb.rpc('admin_upsert_promo_code', {
            p_id: isEdit ? existing.id : null,
            p_code: cleanCode,
            p_advertiser_name: cleanAdv,
            p_campaign_name: campIn.value.trim() || null,
            p_discount_label: cleanLabel,
            p_reward_type: rewardType,
            p_play_offer_id: rewardType === 'play_offer' ? offerIdIn.value.trim() : null,
            p_target_base_plan_id: rewardType === 'play_offer' ? basePlanSel.value : null,
            p_plus_days: rewardType === 'plus_days' ? Math.max(1, Number(plusDaysIn.value) || 1) : 0,
            p_gems_amount: rewardType === 'gems' ? Math.max(1, Number(gemsIn.value) || 1) : 0,
            p_event_id: rewardType === 'free_event' ? eventSel.value : null,
            p_max_uses: maxUsesIn.value.trim() ? Math.max(1, Number(maxUsesIn.value)) : null,
            p_per_user_limit: Math.max(1, Number(perUserIn.value) || 1),
            p_starts_at: fromDatetimeLocalValue(startsIn.value),
            p_expires_at: fromDatetimeLocalValue(expiresIn.value),
            p_is_active: activeCb.checked,
            p_notes: notesIn.value.trim() || null,
          });
          saveBtn.disabled = false;
          saveBtn.textContent = isEdit ? 'Save Changes' : 'Create Promo Code';
          if (error) return App.toast(error.message || 'Could not save promo code.', 'error');
          App.closeModal();
          App.toast(`Saved promo code ${cleanCode}`, 'success');
          await refreshSection();
        },
      });

      const body = el('div', { class: 'stack-sm' }, [
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [
            el('span', { text: 'Promo Code *' }),
            el('div', { class: 'row' }, [
              el('div', { style: { flex: '1' } }, codeIn),
              genBtn,
            ]),
          ]),
          el('label', { class: 'field' }, [
            el('span', { text: 'Advertiser / Partner Name *' }),
            advIn,
          ]),
        ]),
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Campaign Name' }), campIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Discount Badge Label (shown in app)' }), labelIn]),
        ]),
        el('label', { class: 'field' }, [el('span', { text: 'Reward Type *' }), typeSel]),
        playOfferGroup,
        plusDaysGroup,
        gemsGroup,
        eventGroup,
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Max Total Uses (blank = unlimited)' }), maxUsesIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Per-User Limit' }), perUserIn]),
        ]),
        el('div', { class: 'grid-2' }, [
          el('label', { class: 'field' }, [el('span', { text: 'Starts At (optional)' }), startsIn]),
          el('label', { class: 'field' }, [el('span', { text: 'Expires At (optional)' }), expiresIn]),
        ]),
        el('label', { class: 'checkbox-row' }, [activeCb, el('span', { text: 'Active (can be redeemed by students)' })]),
        el('label', { class: 'field' }, [el('span', { text: 'Internal Notes' }), notesIn]),
      ]);

      App.openModal(isEdit ? `Edit Promo — ${existing.code}` : 'New Advertiser Promo Code', body, [
        el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
        saveBtn,
      ]);
    }

    // Topbar actions
    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '↻ Refresh',
      onclick: refreshSection,
    }));
    topbarActions.appendChild(el('button', {
      type: 'button',
      class: 'btn btn-primary btn-sm',
      text: '＋ New Promo Code',
      onclick: () => openUpsertModal(null),
    }));

    // KPI Summary
    const activeCount = promoList.filter((p) => computeCodeStatus(p).label === 'Active').length;
    const totalRedemptions = promoList.reduce((acc, p) => acc + Number(p.used_count || 0), 0);
    const totalPlayConversions = promoList.reduce((acc, p) => acc + Number(p.total_converted || 0), 0);
    const totalAppliedIntents = promoList.reduce((acc, p) => acc + Number(p.total_applied || 0), 0);
    const totalPlusDays = promoList.reduce((acc, p) => acc + Number(p.total_plus_days_granted || 0), 0);
    const totalGems = promoList.reduce((acc, p) => acc + Number(p.total_gems_granted || 0), 0);

    const kpiGrid = el('div', { class: 'grid-4' }, [
      el('div', { class: 'stat-card' }, [
        el('div', { class: 'stat-label', text: 'Active Codes' }),
        el('div', { class: 'stat-value', text: `${activeCount} / ${promoList.length}` }),
      ]),
      el('div', { class: 'stat-card' }, [
        el('div', { class: 'stat-label', text: 'Total Redemptions' }),
        el('div', { class: 'stat-value', text: String(totalRedemptions) }),
      ]),
      el('div', { class: 'stat-card' }, [
        el('div', { class: 'stat-label', text: 'Play Conversions' }),
        el('div', { class: 'stat-value', text: `${totalPlayConversions} (${totalAppliedIntents} applied)` }),
      ]),
      el('div', { class: 'stat-card' }, [
        el('div', { class: 'stat-label', text: 'Direct Grants' }),
        el('div', { class: 'stat-value', text: `${totalPlusDays}d · ${totalGems} 💎` }),
      ]),
    ]);

    const searchIn = el('input', {
      type: 'search',
      placeholder: 'Search code, advertiser, or campaign...',
    });
    const filterHost = el('div', { class: 'row' });
    const tableHost = el('div');

    function renderTable() {
      App.clear(tableHost);
      const q = searchTerm.trim().toLowerCase();
      const filtered = promoList.filter((p) => {
        if (currentFilter === 'active' && computeCodeStatus(p).label !== 'Active') return false;
        if (currentFilter === 'play_offer' && p.reward_type !== 'play_offer') return false;
        if (currentFilter === 'direct' && p.reward_type === 'play_offer') return false;
        if (!q) return true;
        return [p.code, p.advertiser_name, p.campaign_name, p.discount_label, p.play_offer_id]
          .some((f) => String(f || '').toLowerCase().includes(q));
      });

      if (filtered.length === 0) {
        tableHost.appendChild(el('div', {
          class: 'card muted',
          text: promoList.length === 0
            ? 'No advertiser promo codes created yet. Click "+ New Promo Code" to create one.'
            : 'No promo codes match the current filter.',
        }));
        return;
      }

      const table = el('table', {}, [
        el('thead', {}, el('tr', {}, [
          el('th', { text: 'Code & Status' }),
          el('th', { text: 'Advertiser & Campaign' }),
          el('th', { text: 'Reward Rule' }),
          el('th', { text: 'Uses' }),
          el('th', { text: 'Conversion Stats' }),
          el('th', { text: 'Actions' }),
        ])),
        el('tbody', {}, filtered.map((p) => {
          const st = computeCodeStatus(p);
          const usageText = `${p.used_count ?? 0} / ${p.max_uses != null ? p.max_uses : '∞'}`;
          const statsLine = p.reward_type === 'play_offer'
            ? `${p.total_converted || 0} converted · ${p.total_applied || 0} applied`
            : `${p.total_granted || 0} granted · ${p.unique_users || 0} users`;

          return el('tr', {}, [
            el('td', {}, [
              el('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, [
                el('strong', { class: 'mono', text: p.code }),
                el('span', { class: `badge ${st.badgeClass}`, text: st.label }),
              ]),
              p.discount_label ? el('div', { class: 'muted xs', text: p.discount_label }) : null,
            ]),
            el('td', {}, [
              el('strong', { text: p.advertiser_name || '—' }),
              p.campaign_name ? el('div', { class: 'muted xs', text: p.campaign_name }) : null,
            ]),
            el('td', {}, [
              el('div', { class: 'xs mono', text: describeReward(p, eventsById) }),
              p.expires_at ? el('div', { class: 'muted xs', text: `Exp: ${formatShortDate(p.expires_at)}` }) : null,
            ]),
            el('td', {}, [
              el('strong', { text: usageText }),
              el('div', { class: 'muted xs', text: `${p.per_user_limit || 1}/student` }),
            ]),
            el('td', {}, [
              el('div', { class: 'xs', text: statsLine }),
              p.last_redeemed_at
                ? el('div', { class: 'muted xs', text: `Last: ${formatShortDate(p.last_redeemed_at)}` })
                : el('div', { class: 'muted xs', text: 'No activity yet' }),
            ]),
            el('td', {}, el('div', { class: 'row' }, [
              el('button', {
                type: 'button',
                class: 'btn btn-outline btn-sm',
                text: 'Stats',
                onclick: () => openStatsModal(p),
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-outline btn-sm',
                text: 'Edit',
                onclick: () => openUpsertModal(p),
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: p.is_active ? 'Pause' : 'Resume',
                onclick: async () => {
                  const { error } = await sb.rpc('admin_upsert_promo_code', {
                    p_id: p.id,
                    p_code: p.code,
                    p_advertiser_name: p.advertiser_name,
                    p_campaign_name: p.campaign_name,
                    p_discount_label: p.discount_label || '',
                    p_reward_type: p.reward_type,
                    p_play_offer_id: p.play_offer_id,
                    p_target_base_plan_id: p.target_base_plan_id,
                    p_plus_days: p.plus_days || 0,
                    p_gems_amount: p.gems_amount || 0,
                    p_event_id: p.event_id,
                    p_max_uses: p.max_uses,
                    p_per_user_limit: p.per_user_limit || 1,
                    p_starts_at: p.starts_at,
                    p_expires_at: p.expires_at,
                    p_is_active: !p.is_active,
                    p_notes: p.notes,
                  });
                  if (error) return App.toast(error.message, 'error');
                  App.toast(`${p.code} ${p.is_active ? 'paused' : 'activated'}.`, 'success');
                  await refreshSection();
                },
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: 'Copy',
                onclick: async () => {
                  try {
                    await navigator.clipboard.writeText(p.code);
                    App.toast(`Copied ${p.code}`, 'success');
                  } catch (_) {
                    App.toast(p.code);
                  }
                },
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-danger-soft btn-sm',
                text: 'Del',
                onclick: async () => {
                  const used = Number(p.used_count || 0);
                  const msg = used > 0
                    ? `Delete "${p.code}" and its ${used} redemption record(s)? (Tip: Use Pause instead to keep advertiser stats.)`
                    : `Delete promo code "${p.code}"?`;
                  if (!window.confirm(msg)) return;
                  let delErr = null;
                  const r1 = await sb.rpc('admin_delete_promo_code', { p_id: p.id });
                  if (r1.error) {
                    const r2 = await sb.from('promo_codes').delete().eq('id', p.id);
                    delErr = r2.error;
                  }
                  if (delErr) return App.toast(delErr.message || 'Could not delete promo code.', 'error');
                  App.toast(`Deleted promo code ${p.code}.`, 'success');
                  await refreshSection();
                },
              }),
            ])),
          ]);
        })),
      ]);
      tableHost.appendChild(el('div', { class: 'table-wrap' }, table));
    }

    const filterDefs = [
      ['all', 'All'],
      ['active', 'Active'],
      ['play_offer', 'Play Offers'],
      ['direct', 'Direct Grants'],
    ];
    function renderFilterButtons() {
      App.clear(filterHost);
      filterDefs.forEach(([key, label]) => {
        filterHost.appendChild(el('button', {
          type: 'button',
          class: `tab-btn ${currentFilter === key ? 'active' : ''}`,
          text: label,
          onclick: () => {
            currentFilter = key;
            renderFilterButtons();
            renderTable();
          },
        }));
      });
    }
    renderFilterButtons();

    searchIn.addEventListener('input', () => {
      searchTerm = searchIn.value;
      renderTable();
    });

    const infoBanner = el('div', { class: 'card' }, [
      el('div', { class: 'xs muted', text: 'Direct Plus Days, Bonus Gems, and Free Event Pass promo codes work immediately in the app with zero Play Store setup. Use Google Play Offer ID only later when you configure discounted subscription offers in Google Play Console.' }),
    ]);

    workspace.appendChild(el('div', { class: 'stack-md' }, [
      kpiGrid,
      infoBanner,
      el('div', { class: 'card stack-sm' }, [
        el('div', { class: 'row-between', style: { gap: '12px', flexWrap: 'wrap' } }, [
          filterHost,
          el('div', { style: { minWidth: '240px', flex: '1', maxWidth: '380px' } }, searchIn),
        ]),
      ]),
      tableHost,
    ]));

    renderTable();
  };
})();
