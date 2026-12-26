/* ═══════════════════════════════════════════════════
   GymOS — Profile Module
   ═══════════════════════════════════════════════════ */

const Profile = (() => {
  let currentUser = null;

  async function load() {
    try {
      const user = await API.get('/auth/me');
      currentUser = user;
      populateForm(user);
      updateBadge(user);
    } catch (err) {
      console.error('Profile load error:', err);
    }
  }

  function populateForm(user) {
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val || '';
    };
    set('pf-name',      user.name);
    set('pf-email',     user.email);
    set('pf-phone',     user.phone);
    set('pf-dob',       user.dob);
    set('pf-emergency', user.emergency_contact);
  }

  function updateBadge(user) {
    const el = (id) => document.getElementById(id);
    if (el('badge-name'))  el('badge-name').textContent  = user.name;
    if (el('badge-id'))    el('badge-id').textContent    = `ID: ${String(user.id).padStart(5,'0')}`;
    if (el('badge-since')) el('badge-since').textContent = `Member since ${user.join_date}`;
  }

  function updateBadgePlan(membership) {
    const el = document.getElementById('badge-plan');
    if (!el) return;
    if (membership) {
      el.textContent  = membership.plan_name;
      el.style.color  = membership.badge_color;
      el.style.borderColor = membership.badge_color + '50';
      el.style.background  = membership.badge_color + '15';
    } else {
      el.textContent = 'NO PLAN';
    }
  }

  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('profile-msg');
    msgEl.classList.add('hidden');
    msgEl.className = 'auth-error hidden';

    const payload = {
      name:              document.getElementById('pf-name').value.trim(),
      phone:             document.getElementById('pf-phone').value.trim(),
      dob:               document.getElementById('pf-dob').value,
      emergency_contact: document.getElementById('pf-emergency').value.trim(),
    };
    const pwd = document.getElementById('pf-password').value;
    if (pwd) payload.password = pwd;

    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = '$ ./saving...';

    try {
      const updated = await API.put(`/users/${App.getUser().id}`, payload);
      App.setUser({ ...App.getUser(), ...updated });
      populateForm(updated);
      updateBadge(updated);
      msgEl.textContent = 'Profile updated successfully';
      msgEl.className = 'auth-error success';
      msgEl.classList.remove('hidden');
      document.getElementById('topbar-username').textContent = updated.name;
      document.getElementById('pf-password').value = '';
      App.toast('> PROFILE UPDATED. Changes saved to database.');
    } catch (err) {
      msgEl.textContent = err.message;
      msgEl.className = 'auth-error';
      msgEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = '$ ./save-profile';
    }
  });

  return { load, updateBadgePlan };
})();
