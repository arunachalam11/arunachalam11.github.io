(function () {
  const App = window.AdminApp;
  const el = App.el;

  const FILTER_TABS = [
    ['needs_review', 'Needs Review'],
    ['doubtful', 'Doubtful Only'],
    ['auto_approved', 'Auto-Approved (Sure)'],
    ['verified', 'All Verified'],
    ['rejected', 'Rejected'],
    ['all', 'All'],
  ];

  const DOC_LABELS = {
    college_id: 'College ID Card',
    bonafide: 'Bonafide Certificate',
    admit_card: 'NEET / Univ. Admit Card',
    nmc_registration: 'NMC / Council Reg.',
    fmge_certificate: 'FMGE Certificate',
  };

  const STAGE_LABELS = {
    mbbs_student: 'MBBS Student',
    intern: 'MBBS Intern',
    graduate: 'MBBS Graduate',
    fmg: 'FMG / Abroad',
  };

  let activeFilter = 'needs_review';
  let currentRows = [];

  function statusBadge(row) {
    if (row.status === 'verified') {
      return el('span', {
        class: 'badge badge-success',
        text: row.auto_approved ? 'Verified · Auto (Sure)' : 'Verified',
      });
    }
    if (row.status === 'rejected') {
      return el('span', { class: 'badge badge-danger', text: 'Rejected' });
    }
    return el('span', { class: 'badge badge-warning', text: 'Pending' });
  }

  function ocrBadge(row) {
    if (!row.ocr_status || row.ocr_status === 'not_run') {
      return el('span', { class: 'badge badge-neutral', text: 'OCR: Not Run' });
    }
    const conf = typeof row.ocr_confidence === 'number' ? ` (${row.ocr_confidence}%)` : '';
    const verdict = (row.ocr_verdict || row.ocr_status || '').toUpperCase();
    const cls =
      row.ocr_status === 'auto_approved' || row.ocr_verdict === 'sure'
        ? 'badge-success'
        : row.ocr_verdict === 'mismatch'
          ? 'badge-danger'
          : 'badge-warning';
    return el('span', { class: `badge ${cls}`, text: `OCR: ${verdict}${conf}` });
  }

  async function getSignedDocumentUrl(documentPath) {
    const sb = App.ensureClient();
    if (!sb || !documentPath) return null;
    const { data, error } = await sb.storage
      .from('student-verifications')
      .createSignedUrl(documentPath, 300);
    if (error || !data || !data.signedUrl) {
      throw new Error(error?.message || 'Could not generate private signed URL.');
    }
    if (!App.isSafeHttpUrl(data.signedUrl)) {
      throw new Error('Blocked unsafe document URL.');
    }
    return data.signedUrl;
  }

  function openImageZoomModal(row, signedUrl) {
    if (!App.isSafeHttpUrl(signedUrl)) {
      App.toast('Invalid image URL.', 'error');
      return;
    }
    const body = el('div', { class: 'stack-sm' }, [
      el('div', { class: 'row-between' }, [
        el('div', { class: 'stack-xs' }, [
          el('strong', { text: `${row.full_name || 'Student'} (@${row.username || 'user'})` }),
          el('span', {
            class: 'muted xs',
            text: `${row.medical_college || 'No college'} · ${row.medical_state || ''} · ${DOC_LABELS[row.document_type] || row.document_type}`,
          }),
        ]),
        row.registration_number
          ? el('span', { class: 'badge badge-info mono', text: `Reg: ${row.registration_number}` })
          : null,
      ]),
      el('div', { class: 'verification-zoom-frame' }, [
        el('img', {
          src: signedUrl,
          alt: `Verification ID for ${row.full_name || row.username || 'student'}`,
          class: 'verification-zoom-img',
        }),
      ]),
      row.ocr_summary
        ? el('div', { class: 'alert alert-warning', text: `Gemini OCR Summary: ${row.ocr_summary}` })
        : null,
    ]);

    App.openModal('Inspect Student Verification Document', body, [
      el('a', {
        href: signedUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: 'btn btn-outline',
        text: 'Open in New Tab',
      }),
      el('button', { type: 'button', class: 'btn btn-primary', text: 'Close', onclick: App.closeModal }),
    ]);
  }

  function openRejectModal(row, onDone) {
    const reasonInput = el('textarea', {
      placeholder:
        'e.g., College ID is blurry / student name does not match Stage 1 medical college. Please re-upload a clear front photo.',
    });
    const presetRow = el('div', { class: 'pill-group' });
    [
      'Photo is blurry or unreadable — please upload a sharp photo.',
      'College name on ID does not match Stage 1 college.',
      'Document is not a valid Indian medical student / NMC / FMGE credential.',
      'Name on document does not match submitted full name.',
    ].forEach((preset) => {
      presetRow.appendChild(
        el('button', {
          type: 'button',
          class: 'pill-btn',
          text: preset.slice(0, 42) + (preset.length > 42 ? '…' : ''),
          onclick: () => {
            reasonInput.value = preset;
          },
        })
      );
    });

    const submitBtn = el('button', {
      type: 'button',
      class: 'btn btn-danger',
      text: 'Reject Submission',
      onclick: async () => {
        const reason = reasonInput.value.trim();
        if (reason.length < 5) {
          App.toast('Please enter a clear rejection reason for the student.', 'error');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = 'Rejecting…';
        try {
          const sb = App.ensureClient();
          const { error } = await sb.rpc('admin_review_verification', {
            p_verification_id: row.id,
            p_decision: 'reject',
            p_rejection_reason: reason,
          });
          if (error) throw error;
          App.closeModal();
          App.toast(`Rejected @${row.username || 'student'}.`, 'success');
          await onDone();
        } catch (err) {
          App.toast(err.message || 'Could not reject submission.', 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Reject Submission';
        }
      },
    });

    const body = el('div', { class: 'stack-sm' }, [
      el('p', {
        class: 'muted',
        text: `Reject verification for ${row.full_name || ''} (@${row.username || 'user'}). The student will see this reason and can re-upload.`,
      }),
      presetRow,
      el('label', { class: 'field' }, [el('span', { text: 'Rejection Reason *' }), reasonInput]),
    ]);

    App.openModal('Reject Student Verification', body, [
      el('button', { type: 'button', class: 'btn btn-outline', text: 'Cancel', onclick: App.closeModal }),
      submitBtn,
    ]);
  }

  async function invokeGeminiOcr(verificationId) {
    const sb = App.ensureClient();
    const { data, error } = await sb.functions.invoke('verify-student-ocr', {
      body: {
        verification_id: verificationId,
        auto_approve_if_sure: true,
      },
    });
    if (error) {
      throw new Error(error.message || 'Gemini OCR Edge Function failed.');
    }
    if (data && data.error) {
      throw new Error(data.error);
    }
    return data;
  }

  function renderVerificationCard(row, reload) {
    const previewHost = el('div', { class: 'verification-thumb-box' }, [
      el('span', { class: 'muted xs', text: 'Loading private preview…' }),
    ]);

    // Lazily load signed URL for private storage thumbnail
    if (row.document_path) {
      getSignedDocumentUrl(row.document_path)
        .then((signedUrl) => {
          App.clear(previewHost);
          const img = el('img', {
            src: signedUrl,
            alt: `ID preview for ${row.full_name || row.username || 'student'}`,
            class: 'verification-thumb-img',
            onclick: () => openImageZoomModal(row, signedUrl),
          });
          previewHost.appendChild(img);
          previewHost.appendChild(
            el('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm full-width',
              text: '🔍 Inspect Full Image',
              onclick: () => openImageZoomModal(row, signedUrl),
            })
          );
        })
        .catch((err) => {
          App.clear(previewHost);
          previewHost.appendChild(
            el('span', { class: 'muted xs', text: err.message || 'Preview unavailable' })
          );
        });
    } else {
      App.clear(previewHost);
      previewHost.appendChild(el('span', { class: 'muted xs', text: 'No document uploaded' }));
    }

    const ocrBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      text: '✨ Run Gemini OCR',
      onclick: async () => {
        ocrBtn.disabled = true;
        ocrBtn.textContent = 'Running OCR…';
        try {
          const res = await invokeGeminiOcr(row.id);
          if (res && res.auto_approved) {
            App.toast(
              `Auto-approved @${row.username || 'student'} (Sure · ${res.ocr_confidence || 0}%).`,
              'success'
            );
          } else {
            App.toast(
              `OCR completed: ${String(res?.ocr_verdict || 'doubtful').toUpperCase()} (${res?.ocr_confidence ?? 0}%) — routed to manual review.`
            );
          }
          await reload();
        } catch (err) {
          App.toast(err.message || 'Gemini OCR failed.', 'error');
          ocrBtn.disabled = false;
          ocrBtn.textContent = '✨ Run Gemini OCR';
        }
      },
    });

    const approveBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary btn-sm',
      text: '✓ Approve',
      disabled: row.status === 'verified',
      onclick: async () => {
        approveBtn.disabled = true;
        try {
          const sb = App.ensureClient();
          const { error } = await sb.rpc('admin_review_verification', {
            p_verification_id: row.id,
            p_decision: 'approve',
            p_rejection_reason: null,
          });
          if (error) throw error;
          App.toast(`Approved @${row.username || 'student'}!`, 'success');
          await reload();
        } catch (err) {
          App.toast(err.message || 'Could not approve submission.', 'error');
          approveBtn.disabled = false;
        }
      },
    });

    const rejectBtn = el('button', {
      type: 'button',
      class: 'btn btn-danger-soft btn-sm',
      text: '✕ Reject',
      onclick: () => openRejectModal(row, reload),
    });

    const unlockBtn = el('button', {
      type: 'button',
      class: 'btn btn-ghost btn-sm',
      text: row.college_locked ? '🔓 Unlock Stage 1' : 'Stage 1 Unlocked',
      disabled: !row.college_locked,
      onclick: async () => {
        unlockBtn.disabled = true;
        try {
          const sb = App.ensureClient();
          const { error } = await sb.rpc('admin_unlock_college_details', {
            p_user_id: row.user_id,
          });
          if (error) throw error;
          App.toast(`Unlocked Stage 1 medical college for @${row.username || 'student'}.`, 'success');
          await reload();
        } catch (err) {
          App.toast(err.message || 'Could not unlock Stage 1.', 'error');
          unlockBtn.disabled = false;
        }
      },
    });

    const ocrDetails = [];
    if (row.ocr_summary) {
      ocrDetails.push(el('p', { class: 'xs', text: `OCR Summary: ${row.ocr_summary}` }));
    }
    if (row.ocr_extracted && typeof row.ocr_extracted === 'object') {
      const ext = row.ocr_extracted;
      const parts = [];
      if (ext.extracted_name) parts.push(`Name: ${ext.extracted_name}`);
      if (ext.extracted_college) parts.push(`College: ${ext.extracted_college}`);
      if (ext.extracted_registration_number) parts.push(`Reg: ${ext.extracted_registration_number}`);
      if (parts.length > 0) {
        ocrDetails.push(el('p', { class: 'muted xs mono', text: parts.join(' | ') }));
      }
    }
    if (Array.isArray(row.ocr_flags) && row.ocr_flags.length > 0) {
      ocrDetails.push(
        el(
          'div',
          { class: 'row' },
          row.ocr_flags.map((flag) => el('span', { class: 'badge badge-danger', text: flag }))
        )
      );
    }

    const submittedAtText = row.created_at ? new Date(row.created_at).toLocaleString() : '—';

    return el('div', { class: 'card verification-card' }, [
      el('div', { class: 'verification-card-grid' }, [
        previewHost,
        el('div', { class: 'stack-sm' }, [
          el('div', { class: 'row-between' }, [
            el('div', { class: 'stack-xs' }, [
              el('strong', { text: `${row.full_name || 'Unnamed Student'} (@${row.username || 'user'})` }),
              el('span', { class: 'muted xs', text: `Submitted: ${submittedAtText}` }),
            ]),
            el('div', { class: 'row' }, [statusBadge(row), ocrBadge(row)]),
          ]),

          el('div', { class: 'grid-2 verification-meta-box' }, [
            el('div', { class: 'stack-xs' }, [
              el('span', { class: 'stat-label', text: 'Stage 1 · Locked College' }),
              el('strong', { text: row.medical_college || 'Not set' }),
              el('span', {
                class: 'muted xs',
                text: [
                  STAGE_LABELS[row.student_stage] || row.student_stage || 'Stage unset',
                  row.medical_state || '',
                  row.admission_year ? `Batch ${row.admission_year}` : '',
                  row.college_locked ? '🔒 Locked' : 'Unlocked',
                ]
                  .filter(Boolean)
                  .join(' · '),
              }),
            ]),
            el('div', { class: 'stack-xs' }, [
              el('span', { class: 'stat-label', text: 'Stage 2 · Submitted Document' }),
              el('strong', { text: DOC_LABELS[row.document_type] || row.document_type || 'Unknown' }),
              el('span', {
                class: 'muted xs mono',
                text: row.registration_number ? `Reg/Roll: ${row.registration_number}` : 'No reg. number provided',
              }),
            ]),
          ]),

          row.rejection_reason
            ? el('div', { class: 'alert alert-danger', text: `Rejection reason: ${row.rejection_reason}` })
            : null,

          ocrDetails.length > 0 ? el('div', { class: 'verification-ocr-box stack-xs' }, ocrDetails) : null,

          el('div', { class: 'row' }, [ocrBtn, approveBtn, rejectBtn, unlockBtn]),
        ]),
      ]),
    ]);
  }

  async function renderVerificationsSection(workspace, topbarActions) {
    App.clear(workspace);
    App.clear(topbarActions);

    const listHost = el('div', { class: 'stack-md' });
    const summaryHost = el('div', { class: 'row' });

    const batchBtn = el('button', {
      type: 'button',
      class: 'btn btn-primary',
      text: '✨ Auto-Validate Sure',
    });

    const refreshBtn = el('button', {
      type: 'button',
      class: 'btn btn-outline',
      text: '↻ Refresh',
    });

    async function loadQueue() {
      App.clear(listHost);
      listHost.appendChild(el('p', { class: 'muted', text: 'Loading student verification queue…' }));

      const sb = App.ensureClient();
      const { data, error } = await sb.rpc('admin_list_verifications', {
        p_filter: activeFilter,
        p_limit: 150,
      });
      if (error) {
        App.clear(listHost);
        listHost.appendChild(
          el('div', {
            class: 'alert alert-danger',
            text:
              (error.message || 'Could not load verifications.') +
              ' Run supabase/student_verification_and_gemini_ocr.sql in your Supabase SQL Editor.',
          })
        );
        return;
      }

      currentRows = Array.isArray(data) ? data : [];
      App.clear(summaryHost);
      const pendingUnchecked = currentRows.filter(
        (r) => r.status === 'pending' && (!r.ocr_status || r.ocr_status === 'not_run')
      ).length;
      summaryHost.appendChild(
        el('span', {
          class: 'badge badge-info',
          text: `${currentRows.length} submission${currentRows.length === 1 ? '' : 's'}`,
        })
      );
      if (pendingUnchecked > 0) {
        summaryHost.appendChild(
          el('span', {
            class: 'badge badge-warning',
            text: `${pendingUnchecked} ready for Gemini OCR`,
          })
        );
      }

      App.clear(listHost);
      if (currentRows.length === 0) {
        listHost.appendChild(
          el('div', { class: 'card' }, [
            el('p', { class: 'muted', text: 'No verification submissions match this filter.' }),
          ])
        );
        return;
      }

      currentRows.forEach((row) => {
        listHost.appendChild(renderVerificationCard(row, loadQueue));
      });
    }

    refreshBtn.addEventListener('click', loadQueue);

    batchBtn.addEventListener('click', async () => {
      const targets = currentRows.filter(
        (r) => r.status === 'pending' && (!r.ocr_status || r.ocr_status === 'not_run')
      );
      if (targets.length === 0) {
        App.toast('No pending un-scanned submissions in the current view.');
        return;
      }
      batchBtn.disabled = true;
      let autoApproved = 0;
      let needsReview = 0;
      let failed = 0;

      for (let i = 0; i < targets.length; i++) {
        batchBtn.textContent = `Validating ${i + 1}/${targets.length}…`;
        try {
          const res = await invokeGeminiOcr(targets[i].id);
          if (res && res.auto_approved) autoApproved++;
          else needsReview++;
        } catch (_) {
          failed++;
        }
      }

      batchBtn.disabled = false;
      batchBtn.textContent = '✨ Auto-Validate Sure';
      App.toast(
        `Batch complete: ${autoApproved} auto-approved, ${needsReview} routed to manual review${failed ? `, ${failed} failed` : ''}.`,
        failed > 0 && autoApproved === 0 ? 'error' : 'success'
      );
      await loadQueue();
    });

    topbarActions.appendChild(refreshBtn);
    topbarActions.appendChild(batchBtn);

    const tabsBar = el('div', { class: 'tabs' });
    FILTER_TABS.forEach(([key, label]) => {
      const btn = el('button', {
        type: 'button',
        class: `tab-btn ${key === activeFilter ? 'active' : ''}`,
        text: label,
        onclick: () => {
          activeFilter = key;
          tabsBar.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          loadQueue();
        },
      });
      tabsBar.appendChild(btn);
    });

    workspace.appendChild(
      el('div', { class: 'stack-md' }, [
        el('div', { class: 'row-between' }, [tabsBar, summaryHost]),
        listHost,
      ])
    );

    await loadQueue();
  }

  App.sections.verifications = renderVerificationsSection;
})();
