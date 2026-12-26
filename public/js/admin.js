/* ═══════════════════════════════════════════════════
   GymOS — Admin Module
   ═══════════════════════════════════════════════════ */

const Admin = (() => {
  // ── Admin nav switching ──
  function switchView(aview) {
    const viewId = 'view-' + aview;
    document.querySelectorAll('#page-admin .dash-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('[data-aview], .library-link').forEach(l => l.classList.remove('active'));
    document.getElementById(viewId)?.classList.add('active');
    document.querySelector(`[data-aview="${aview}"]`)?.classList.add('active');
    document.querySelector(`.library-link[data-lib-admin="${aview}"]`)?.classList.add('active');
    const pathEl = document.querySelector('#page-admin .topbar-path');
    if (pathEl) {
      const aPathMap = {
        'admin-overview':   '~/admin/console',
        'admin-members':    '~/admin/members',
        'admin-attendance': '~/admin/attendance',
        'admin-plans':      '~/admin/plans',
        'admin-emails':     '~/admin/emails',
      };
      pathEl.textContent = aPathMap[aview] || '~/admin/console';
    }
    if (aview === 'admin-overview')   loadOverview();
    if (aview === 'admin-members')    loadMembers();
    if (aview === 'admin-attendance') loadAttendance();
    if (aview === 'admin-plans')      loadAdminPlans();
    if (aview === 'admin-emails')     loadEmailStatus();
  }
  // Wire sidebar links (kept for direct use)
  document.querySelectorAll('[data-aview]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(link.dataset.aview);
    });
  });

  // ── Load Overview ──
  async function loadOverview() {
    try {
      const stats = await API.get('/users/stats/overview');
      document.getElementById('ast-total').textContent   = stats.totalMembers;
      document.getElementById('ast-active').textContent  = stats.activeMembers;
      document.getElementById('ast-today').textContent   = stats.todayAttendance;
      document.getElementById('ast-revenue').textContent = `₹${stats.monthRevenue.toLocaleString('en-IN')}`;

      // Today's attendance
      const today = new Date().toISOString().split('T')[0];
      const att = await API.get(`/attendance?date=${today}`);
      const tbody = document.getElementById('admin-today-att-body');
      tbody.innerHTML = att.length === 0
        ? '<tr><td colspan="3" class="empty-state">No attendance recorded today.</td></tr>'
        : att.map(r => `
            <tr>
              <td>${API.esc(r.user_name)}</td>
              <td style="color:var(--muted)">${API.esc(r.email)}</td>
              <td style="color:var(--cyan)">${API.esc(r.time_in || '--')}</td>
            </tr>`).join('');
    } catch (err) {
      console.error('Admin overview error:', err);
    }
  }

  // ── Load Members ──
  let allMembers = [];
  async function loadMembers() {
    try {
      allMembers = await API.get('/users');
      renderMembersTable(allMembers);
    } catch (err) {
      console.error('Admin members error:', err);
    }
  }

  function renderMembersTable(members) {
    const tbody = document.getElementById('admin-members-body');
    if (!tbody) return;
    if (members.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No members found.</td></tr>';
      return;
    }
    tbody.innerHTML = members.map(m => `
      <tr>
        <td style="color:var(--muted)">#${String(Number(m.id)).padStart(4,'0')}</td>
        <td style="color:var(--white)">${API.esc(m.name)}</td>
        <td style="color:var(--muted)">${API.esc(m.email)}</td>
        <td>${API.esc(m.phone || '—')}</td>
        <td>${m.plan_name
          ? `<span class="badge badge-active">${API.esc(m.plan_name)}</span>`
          : '<span class="badge badge-none">NONE</span>'}</td>
        <td>${m.membership_status === 'active'
          ? '<span class="badge badge-active">ACTIVE</span>'
          : '<span class="badge badge-none">INACTIVE</span>'}</td>
        <td style="color:var(--muted)">${API.esc(m.join_date)}</td>
        <td>
          <button class="tbl-btn" onclick="Admin.openAssignPlan(${Number(m.id)})">plan</button>
          <button class="tbl-btn danger" onclick="Admin.deleteMember(${Number(m.id)})">rm</button>
        </td>
      </tr>`).join('');
  }

  // ── Member search ──
  document.getElementById('member-search')?.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    const filtered = allMembers.filter(m =>
      m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
    );
    renderMembersTable(filtered);
  });

  async function deleteMember(id) {
    const member = allMembers.find(m => m.id === id);
    const label = member ? `${member.name} (ID:${id})` : `ID:${id}`;
    if (!confirm(`DELETE member ${label}?\nThis cannot be undone.`)) return;
    try {
      await API.delete(`/users/${id}`);
      App.toast(`> USER_${id} DELETED. Record purged.`);
      await loadMembers();
      await loadOverview();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  // ── Assign / Change Member Plan Modal ──
  async function openAssignPlan(userId) {
    const member = allMembers.find(m => m.id === userId);
    if (!member) return;

    if (!_plans.length) _plans = await API.get('/plans');
    const select = document.getElementById('assign-plan-select');
    const errEl = document.getElementById('assign-plan-error');
    const removeBtn = document.getElementById('assign-plan-remove');
    if (errEl) errEl.classList.add('hidden');

    document.getElementById('assign-user-id').value = member.id;
    document.getElementById('assign-membership-id').value = member.membership_id || '';
    document.getElementById('assign-member-name').textContent = member.name;
    document.getElementById('assign-member-email').textContent = member.email;
    document.getElementById('assign-current-plan').textContent = member.plan_name
      ? `Current Plan: ${member.plan_name} (expires ${member.plan_expires || '—'})`
      : 'Current Plan: NONE';

    if (select) {
      select.innerHTML = _plans.map(p =>
        `<option value="${Number(p.id)}" ${member.plan_id === p.id ? 'selected' : ''}>${API.esc(p.name)} — ₹${API.esc(p.price)} / ${API.esc(p.duration)} days</option>`
      ).join('');
    }
    if (removeBtn) {
      removeBtn.classList.toggle('hidden', !member.membership_id);
    }

    document.getElementById('assign-plan-modal').classList.remove('hidden');
  }

  document.getElementById('assign-plan-cancel')?.addEventListener('click', () => {
    document.getElementById('assign-plan-modal').classList.add('hidden');
  });
  document.getElementById('assign-plan-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('assign-plan-modal')) {
      document.getElementById('assign-plan-modal').classList.add('hidden');
    }
  });
  document.getElementById('assign-plan-save')?.addEventListener('click', async () => {
    const user_id = Number(document.getElementById('assign-user-id').value);
    const plan_id = Number(document.getElementById('assign-plan-select').value);
    const errEl = document.getElementById('assign-plan-error');
    const btn = document.getElementById('assign-plan-save');

    if (!user_id || !plan_id) {
      errEl.textContent = 'Please select a plan.';
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = '$ ./applying...';

    try {
      const res = await API.post('/memberships/assign', { user_id, plan_id });
      document.getElementById('assign-plan-modal').classList.add('hidden');
      App.toast(`> Plan set to ${res.plan_name} for user #${user_id}.`);
      await Promise.all([loadMembers(), loadOverview()]);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = '$ ./apply-plan';
    }
  });
  document.getElementById('assign-plan-remove')?.addEventListener('click', async () => {
    const membershipId = document.getElementById('assign-membership-id').value;
    if (!membershipId) return;
    if (!confirm('Remove this member’s active plan?')) return;
    const errEl = document.getElementById('assign-plan-error');
    try {
      await API.put(`/memberships/${membershipId}/cancel`, {});
      document.getElementById('assign-plan-modal').classList.add('hidden');
      App.toast('> Active plan removed.');
      await Promise.all([loadMembers(), loadOverview()]);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // ── Load Attendance ──
  async function loadAttendance(date) {
    try {
      const url = date ? `/attendance?date=${date}` : '/attendance';
      const records = await API.get(url);
      const tbody = document.getElementById('admin-att-body');
      if (!tbody) return;

      if (records.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No records found.</td></tr>';
        return;
      }
      tbody.innerHTML = records.map(r => `
        <tr>
          <td style="color:var(--muted)">#${Number(r.id)}</td>
          <td style="color:var(--white)">${API.esc(r.user_name)}</td>
          <td style="color:var(--muted)">${API.esc(r.email)}</td>
          <td style="color:var(--green)">${API.esc(r.date)}</td>
          <td style="color:var(--cyan)">${API.esc(r.time_in || '--')}</td>
        </tr>`).join('');
    } catch (err) {
      console.error('Admin attendance error:', err);
    }
  }

  document.getElementById('att-filter-btn')?.addEventListener('click', () => {
    const date = document.getElementById('att-filter-date').value;
    loadAttendance(date || undefined);
  });
  document.getElementById('att-filter-clear')?.addEventListener('click', () => {
    document.getElementById('att-filter-date').value = '';
    loadAttendance();
  });

  // ── Load Plans ──
  async function loadAdminPlans() {
    try {
      const plans = await API.get('/plans');
      const memberships = await API.get('/memberships');
      _plans = plans;

      const tbody = document.getElementById('admin-plans-body');
      if (!tbody) return;

      if (plans.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No plans found. Click $ ./add-plan to create one.</td></tr>';
        return;
      }

      tbody.innerHTML = plans.map(p => {
        const subs = memberships.filter(m => m.plan_id === p.id && m.status === 'active').length;
        const color = API.safeColor(p.badge_color);
        return `
          <tr>
            <td style="color:var(--muted)">#${Number(p.id)}</td>
            <td style="color:${color};font-family:var(--font-display);letter-spacing:2px">${API.esc(p.name)}</td>
            <td style="color:var(--green)">₹${API.esc(p.price)}</td>
            <td>${API.esc(p.duration)} days</td>
            <td style="color:var(--cyan)">${Number(subs)}</td>
            <td>
              <button class="tbl-btn" onclick="Admin.openEditPlan(${Number(p.id)})">edit</button>
              <button class="tbl-btn danger" onclick="Admin.deletePlan(${Number(p.id)})">rm</button>
            </td>
          </tr>`;
      }).join('');
    } catch (err) {
      console.error('Admin plans error:', err);
    }
  }

  // ── Plan Add / Edit Modal ──
  let _plans = [];  // cached for edit & assign lookup

  function openAddPlan() {
    document.getElementById('plan-modal-tag').textContent = '> admin.plans.create()';
    document.getElementById('plan-modal-title').innerHTML = 'ADD <span class="accent-green">PLAN</span>';
    document.getElementById('edit-plan-id').value         = '';
    document.getElementById('edit-plan-name').value       = '';
    document.getElementById('edit-plan-price').value      = '';
    document.getElementById('edit-plan-duration').value   = '30';
    document.getElementById('edit-plan-desc').value       = '';
    document.getElementById('edit-plan-features').value   = '';
    document.getElementById('edit-plan-color').value      = '#00ff41';
    document.getElementById('edit-plan-color-pick').value = '#00ff41';
    document.getElementById('edit-plan-save').textContent = '$ ./create-plan';
    document.getElementById('edit-plan-error').classList.add('hidden');
    document.getElementById('plan-edit-modal').classList.remove('hidden');
    document.querySelector('#plan-edit-modal .modal-body')?.scrollTo(0, 0);
  }

  document.getElementById('admin-add-plan-btn')?.addEventListener('click', openAddPlan);

  async function openEditPlan(planId) {
    // Fetch fresh list to get full data including features
    _plans = await API.get('/plans');
    const plan = _plans.find(p => p.id === planId);
    if (!plan) return;

    document.getElementById('plan-modal-tag').textContent = '> admin.plans.edit()';
    document.getElementById('plan-modal-title').innerHTML = 'EDIT <span class="accent-cyan">PLAN</span>';
    document.getElementById('edit-plan-id').value       = plan.id;
    document.getElementById('edit-plan-name').value     = plan.name;
    document.getElementById('edit-plan-price').value    = plan.price;
    document.getElementById('edit-plan-duration').value = plan.duration;
    document.getElementById('edit-plan-desc').value     = plan.description || '';
    document.getElementById('edit-plan-features').value = (plan.features || []).join('\n');
    document.getElementById('edit-plan-color').value    = plan.badge_color || '#00ff41';
    document.getElementById('edit-plan-color-pick').value = plan.badge_color || '#00ff41';
    document.getElementById('edit-plan-save').textContent = '$ ./save-plan';
    document.getElementById('edit-plan-error').classList.add('hidden');
    document.getElementById('plan-edit-modal').classList.remove('hidden');
    document.querySelector('#plan-edit-modal .modal-body')?.scrollTo(0, 0);
  }

  async function deletePlan(planId) {
    const plan = _plans.find(p => p.id === planId);
    const label = plan ? `${plan.name} (#${planId})` : `#${planId}`;
    if (!confirm(`DELETE plan ${label}?\nPlans with existing memberships cannot be deleted.`)) return;
    try {
      await API.delete(`/plans/${planId}`);
      _plans = [];
      App.toast(`> PLAN_${planId} deleted.`);
      await loadAdminPlans();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }

  // Sync colour picker ↔ text
  document.getElementById('edit-plan-color-pick')?.addEventListener('input', (e) => {
    document.getElementById('edit-plan-color').value = e.target.value;
  });
  document.getElementById('edit-plan-color')?.addEventListener('input', (e) => {
    if (/^#[0-9a-f]{6}$/i.test(e.target.value))
      document.getElementById('edit-plan-color-pick').value = e.target.value;
  });

  document.getElementById('edit-plan-cancel')?.addEventListener('click', () => {
    document.getElementById('plan-edit-modal').classList.add('hidden');
  });

  document.getElementById('plan-edit-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('plan-edit-modal'))
      document.getElementById('plan-edit-modal').classList.add('hidden');
  });

  document.getElementById('edit-plan-save')?.addEventListener('click', async () => {
    const id       = document.getElementById('edit-plan-id').value;
    const name     = document.getElementById('edit-plan-name').value.trim();
    const price    = parseFloat(document.getElementById('edit-plan-price').value);
    const duration = parseInt(document.getElementById('edit-plan-duration').value);
    const desc     = document.getElementById('edit-plan-desc').value.trim();
    const color    = document.getElementById('edit-plan-color').value.trim();
    const rawFeats = document.getElementById('edit-plan-features').value;
    const features = rawFeats.split('\n').map(f => f.trim()).filter(Boolean);

    const errEl = document.getElementById('edit-plan-error');
    if (!name || !price || !duration) {
      errEl.textContent = 'Name, price and duration are required.';
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');

    const btn = document.getElementById('edit-plan-save');
    btn.disabled = true;
    btn.textContent = '$ ./saving...';

    try {
      const payload = { name, price, duration, description: desc, features, badge_color: color || '#00ff41' };
      if (id) {
        await API.put(`/plans/${id}`, payload);
        App.toast(`> PLAN_${id} updated successfully.`);
      } else {
        const created = await API.post('/plans', payload);
        App.toast(`> PLAN_${created.id} (${created.name}) created.`);
      }
      _plans = []; // invalidate cache
      document.getElementById('plan-edit-modal').classList.add('hidden');
      await loadAdminPlans(); // refresh table
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = id ? '$ ./save-plan' : '$ ./create-plan';
    }
  });

  // ── Automated Email Status & Controls ──
  async function loadEmailStatus() {
    const statusEl = document.getElementById('email-smtp-status');
    const hostEl = document.getElementById('email-smtp-host');
    const daysEl = document.getElementById('email-reminder-days');
    const cronEl = document.getElementById('email-reminder-cron');
    const tbody = document.getElementById('admin-email-logs-body');
    const toInput = document.getElementById('email-test-to');
    if (!statusEl) return;

    try {
      const data = await API.get('/email/status');
      if (data.smtp.configured) {
        statusEl.textContent = 'ONLINE';
        statusEl.style.color = 'var(--green)';
      } else {
        statusEl.textContent = 'NOT SET';
        statusEl.style.color = 'var(--amber)';
      }
      hostEl.textContent = data.smtp.host ? `${data.smtp.host}:${data.smtp.port}` : 'Set in .env';
      daysEl.textContent = (data.reminders.daysBefore || []).join(', ') + ' d';
      cronEl.textContent = data.reminders.schedule || '0 9 * * *';
      if (toInput && !toInput.value && App.getUser()?.email) {
        toInput.value = App.getUser().email;
      }

      if (tbody) {
        const logs = data.recentReminders || [];
        tbody.innerHTML = logs.length === 0
          ? '<tr><td colspan="5" class="empty-state">No renewal reminders sent yet.</td></tr>'
          : logs.map(r => `
              <tr>
                <td style="color:var(--muted)">#${Number(r.id)}</td>
                <td style="color:var(--white)">${API.esc(r.user_name || '—')}</td>
                <td style="color:var(--muted)">${API.esc(r.email)}</td>
                <td style="color:var(--cyan)">${Number(r.days_before)}d</td>
                <td style="color:var(--green)">${API.esc(new Date(r.sent_at).toLocaleString())}</td>
              </tr>`).join('');
      }
    } catch (err) {
      statusEl.textContent = 'ERROR';
      statusEl.style.color = 'var(--red)';
      console.error('Email status error:', err);
    }
  }

  document.getElementById('email-test-btn')?.addEventListener('click', async () => {
    const to = document.getElementById('email-test-to')?.value.trim();
    const msgEl = document.getElementById('email-action-msg');
    const btn = document.getElementById('email-test-btn');
    if (msgEl) msgEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = '[ SENDING... ]';
    try {
      const res = await API.post('/email/test', { to });
      App.toast(`> ${res.message}`);
      if (msgEl) {
        msgEl.textContent = res.message;
        msgEl.className = 'auth-error success';
        msgEl.classList.remove('hidden');
      }
    } catch (err) {
      App.toast(err.message, 'error');
      if (msgEl) {
        msgEl.textContent = err.message;
        msgEl.className = 'auth-error';
        msgEl.classList.remove('hidden');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '[ SEND TEST ]';
    }
  });

  document.getElementById('email-run-reminders-btn')?.addEventListener('click', async () => {
    const msgEl = document.getElementById('email-action-msg');
    const btn = document.getElementById('email-run-reminders-btn');
    if (msgEl) msgEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = '$ ./running...';
    try {
      const res = await API.post('/email/run-reminders', {});
      const s = res.summary || {};
      const text = `Checked: ${s.checked ?? 0} | Sent: ${s.sent ?? 0} | Skipped: ${s.skipped ?? 0} | Failed: ${s.failed ?? 0}`;
      App.toast(`> REMINDERS: ${text}`);
      if (msgEl) {
        msgEl.textContent = text;
        msgEl.className = 'auth-error success';
        msgEl.classList.remove('hidden');
      }
      await loadEmailStatus();
    } catch (err) {
      App.toast(err.message, 'error');
      if (msgEl) {
        msgEl.textContent = err.message;
        msgEl.className = 'auth-error';
        msgEl.classList.remove('hidden');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '$ ./run-reminders';
    }
  });

  // ── Logout — handled by App.doLogout via app.js wiring ──

  async function init() {
    await loadOverview();
  }

  return { init, deleteMember, loadMembers, loadAttendance, switchView, openAddPlan, openEditPlan, deletePlan, openAssignPlan, loadEmailStatus };
})();
