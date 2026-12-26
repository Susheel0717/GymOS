/* ═══════════════════════════════════════════════════
   GymOS — Plans Module
   ═══════════════════════════════════════════════════ */

const Plans = (() => {
  let allPlans = [];
  let currentMembership = null;
  let pendingPlanId = null;

  async function load() {
    try {
      [allPlans, currentMembership] = await Promise.all([
        API.get('/plans'),
        API.get('/memberships/me'),
      ]);
      renderDashPlans();
      renderCurrentPlanBanner();
      updateDashCard();
    } catch (err) {
      console.error('Plans load error:', err);
    }
  }

  function renderDashPlans() {
    const grid = document.getElementById('dash-plans-grid');
    if (!grid) return;
    grid.innerHTML = allPlans.map(p => planCardHTML(p, currentMembership)).join('');
    grid.querySelectorAll('.plan-buy-btn').forEach(btn => {
      btn.addEventListener('click', () => openPurchaseModal(parseInt(btn.dataset.planId)));
    });
  }

  function planCardHTML(p, activeMembership) {
    const isCurrent = activeMembership && activeMembership.plan_id === p.id;
    const color = API.safeColor(p.badge_color);
    const name = API.esc(p.name);
    const desc = API.esc(p.description);
    const featuresHTML = (p.features || []).map(f => `<li>${API.esc(f)}</li>`).join('');
    return `
      <div class="plan-card ${isCurrent ? 'featured' : ''}" style="--plan-color:${color}">
        <div class="plan-badge">${name}</div>
        <div class="plan-name">${name}</div>
        <div class="plan-desc">${desc}</div>
        <div class="plan-price"><sup>₹</sup>${API.esc(p.price)}<span>/month</span></div>
        <div class="plan-duration">${API.esc(p.duration)} days access</div>
        <ul class="plan-features">${featuresHTML}</ul>
        ${isCurrent
          ? '<div class="btn-primary full-width" style="text-align:center;opacity:0.6;cursor:default">✓ CURRENT PLAN</div>'
          : `<button class="btn-primary full-width plan-buy-btn" data-plan-id="${Number(p.id)}">$ ./buy --plan=${API.esc(String(p.name || '').toLowerCase())}</button>`
        }
      </div>`;
  }

  function renderCurrentPlanBanner() {
    const banner = document.getElementById('current-plan-banner');
    if (!banner) return;
    if (currentMembership) {
      const daysLeft = Math.ceil((new Date(currentMembership.end_date) - new Date()) / 86400000);
      const color = API.safeColor(currentMembership.badge_color);
      banner.className = 'current-plan-banner has-plan';
      banner.innerHTML = `
        <span class="log-event">// ACTIVE_PLAN:</span>
        <span class="banner-plan-name" style="color:${color}">${API.esc(currentMembership.plan_name)}</span>
        <span class="banner-plan-expires">Expires: ${API.esc(currentMembership.end_date)} (${Number(daysLeft)} days left)</span>`;
    } else {
      banner.className = 'current-plan-banner';
      banner.innerHTML = '<span class="log-event" style="color:var(--muted)">// NO_ACTIVE_PLAN — Select a configuration below</span>';
    }
  }

  function updateDashCard() {
    const planName = document.getElementById('dc-plan-name');
    const planExp  = document.getElementById('dc-plan-expires');
    if (!planName) return;

    if (currentMembership) {
      const daysLeft = Math.ceil((new Date(currentMembership.end_date) - new Date()) / 86400000);
      planName.textContent = currentMembership.plan_name;
      planName.style.color = currentMembership.badge_color;
      planExp.textContent  = `Expires in ${daysLeft} days`;
    } else {
      planName.textContent = 'NO PLAN';
      planName.style.color = 'var(--muted)';
      planExp.textContent  = 'No active plan';
    }
  }

  function openPurchaseModal(planId) {
    const plan = allPlans.find(p => p.id === planId);
    if (!plan) return;
    pendingPlanId = planId;

    const color = API.safeColor(plan.badge_color);
    const details = document.getElementById('modal-plan-details');
    details.innerHTML = `
      <div style="font-size:13px;color:var(--muted);margin-bottom:16px">
        You are about to purchase:
      </div>
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px;margin-bottom:16px">
        <div class="plan-name" style="color:${color};font-size:20px;margin-bottom:4px">${API.esc(plan.name)}</div>
        <div class="plan-desc" style="font-size:12px;color:var(--muted);margin-bottom:12px">${API.esc(plan.description)}</div>
        <div style="font-family:var(--font-display);font-size:28px;color:${color}">₹${API.esc(plan.price)}<span style="font-size:14px;color:var(--muted);font-weight:400">/month</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">${API.esc(plan.duration)} days duration</div>
      </div>
      ${currentMembership ? '<div style="color:var(--amber);font-size:12px;padding:8px;border:1px solid var(--amber);border-radius:var(--radius);background:rgba(255,184,0,0.05)">⚠ Your current plan will be replaced.</div>' : ''}`;

    document.getElementById('purchase-modal').classList.remove('hidden');
  }

  document.getElementById('modal-cancel').addEventListener('click', () => {
    document.getElementById('purchase-modal').classList.add('hidden');
    pendingPlanId = null;
  });

  document.getElementById('modal-confirm').addEventListener('click', async () => {
    if (!pendingPlanId) return;
    const btn = document.getElementById('modal-confirm');
    btn.disabled = true;
    btn.textContent = '$ ./processing...';

    try {
      await API.post('/memberships', { plan_id: pendingPlanId });
      document.getElementById('purchase-modal').classList.add('hidden');
      App.toast('> PLAN ACTIVATED. Configuration applied successfully.');
      await load();
    } catch (err) {
      App.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '$ ./confirm-purchase';
      pendingPlanId = null;
    }
  });

  // ── Landing page plans ──
  async function loadLandingPlans() {
    try {
      const plans = await API.get('/plans');
      const grid = document.getElementById('landing-plans-grid');
      if (!grid) return;
      grid.innerHTML = plans.map(p => {
        const color = API.safeColor(p.badge_color);
        const name = API.esc(p.name);
        return `
        <div class="plan-card" style="--plan-color:${color}">
          <div class="plan-badge">${name}</div>
          <div class="plan-name">${name}</div>
          <div class="plan-desc">${API.esc(p.description)}</div>
          <div class="plan-price"><sup>₹</sup>${API.esc(p.price)}<span>/month</span></div>
          <div class="plan-duration">${API.esc(p.duration)} days access</div>
          <ul class="plan-features">${(p.features || []).map(f => `<li>${API.esc(f)}</li>`).join('')}</ul>
          <button class="btn-primary full-width" onclick="App.navigateTo('auth-register')">$ ./get-started</button>
        </div>`;
      }).join('');
    } catch {}
  }

  document.getElementById('dc-upgrade-btn')?.addEventListener('click', () => {
    App.switchDashView('dash-plans');
  });

  return { load, loadLandingPlans };
})();
