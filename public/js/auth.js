/* ═══════════════════════════════════════════════════
   GymOS — Auth Module (Login & Register)
   ═══════════════════════════════════════════════════ */

const Auth = (() => {
  // ── Typewriter effect ──
  const phrases = [
    'FORGE YOUR CODE. FORGE YOUR BODY.',
    'EXECUTE DISCIPLINE = RESULTS;',
    'while(alive) { push_harder(); }',
    'git commit -m "gains achieved"',
    'sudo apt-get install strength',
  ];
  let phraseIdx = 0, charIdx = 0, deleting = false;
  const typeEl = document.getElementById('hero-typewriter');

  function typeWriter() {
    if (!typeEl) return;
    const current = phrases[phraseIdx];
    if (!deleting) {
      typeEl.textContent = current.slice(0, ++charIdx);
      if (charIdx === current.length) {
        deleting = true;
        setTimeout(typeWriter, 2000);
        return;
      }
    } else {
      typeEl.textContent = current.slice(0, --charIdx);
      if (charIdx === 0) {
        deleting = false;
        phraseIdx = (phraseIdx + 1) % phrases.length;
      }
    }
    setTimeout(typeWriter, deleting ? 40 : 80);
  }

  // ── Show/Hide auth error ──
  function showError(el, msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function clearError(el) { el.classList.add('hidden'); }

  // ── Tab switching (Member / Admin) ──
  let activeTab = 'member';
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeTab = tab.dataset.tab;
      if (activeTab === 'admin') {
        document.getElementById('login-email').value = 'admin@gymos.io';
        document.getElementById('login-password').value = '';
        document.getElementById('login-email').setAttribute('placeholder', 'admin@gymos.io');
      } else {
        document.getElementById('login-email').value = '';
        document.getElementById('login-email').setAttribute('placeholder', 'user@domain.com');
      }
    });
  });

  // ── Login Form ──
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    clearError(errEl);

    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn      = document.getElementById('login-submit-btn');

    btn.disabled = true;
    btn.textContent = '$ ./authenticating...';

    try {
      const { token, user } = await API.post('/auth/login', { email, password });
      API.setToken(token);
      App.setUser(user);
      App.closeAuthModal();

      if (user.role === 'admin') {
        App.navigateTo('admin');
      } else {
        App.navigateTo('dashboard');
      }
      App.toast(`> BOOT SEQUENCE COMPLETE. Welcome, ${user.name.split(' ')[0]}.`);
    } catch (err) {
      showError(errEl, err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-prefix">$</span> ./authenticate';
    }
  });

  // ── Register Steps ──
  let regData = {};
  let selectedPlanId = null;

  function goToStep(n) {
    document.querySelectorAll('.reg-step').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.step').forEach((s, i) => {
      s.classList.toggle('active', i + 1 === n);
      s.classList.toggle('done', i + 1 < n);
    });
    document.getElementById(`reg-step-${n}`).classList.add('active');
  }

  // Step 1
  document.getElementById('reg-form-1').addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('reg-error-1');
    clearError(errEl);

    const name     = document.getElementById('reg-name').value.trim();
    const email    = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirm  = document.getElementById('reg-confirm').value;

    if (password !== confirm) return showError(errEl, 'Passwords do not match');
    if (password.length < 6)  return showError(errEl, 'Password must be at least 6 characters');

    regData = { name, email, password };
    goToStep(2);
  });

  // Step 2
  document.getElementById('reg-back-1').addEventListener('click', () => goToStep(1));
  document.getElementById('reg-form-2').addEventListener('submit', (e) => {
    e.preventDefault();
    regData.phone            = document.getElementById('reg-phone').value.trim();
    regData.dob              = document.getElementById('reg-dob').value;
    regData.gender           = document.getElementById('reg-gender').value;
    regData.emergency_contact= document.getElementById('reg-emergency').value.trim();
    goToStep(3);
    loadRegPlans();
  });

  // Step 3
  document.getElementById('reg-back-2').addEventListener('click', () => goToStep(2));

  async function loadRegPlans() {
    const container = document.getElementById('reg-plans-list');
    container.innerHTML = '<div class="log-line">Loading plans...</div>';
    try {
      const plans = await API.get('/plans');
      container.innerHTML = plans.map(p => {
        const color = API.safeColor(p.badge_color);
        return `
        <label class="reg-plan-item" data-plan-id="${Number(p.id)}">
          <input type="radio" name="reg-plan" class="reg-plan-radio" value="${Number(p.id)}" />
          <div class="reg-plan-info">
            <div class="reg-plan-name" style="color:${color}">${API.esc(p.name)}</div>
            <div class="reg-plan-desc">${API.esc(p.description)}</div>
          </div>
          <div class="reg-plan-price" style="color:${color}">₹${API.esc(p.price)}<span style="font-size:11px;color:var(--muted)">/mo</span></div>
        </label>`;
      }).join('');

      // Select first by default
      const firstRadio = container.querySelector('input[type="radio"]');
      if (firstRadio) {
        firstRadio.checked = true;
        selectedPlanId = parseInt(firstRadio.value);
        firstRadio.closest('.reg-plan-item').classList.add('selected');
      }

      container.querySelectorAll('.reg-plan-item').forEach(item => {
        item.addEventListener('click', () => {
          container.querySelectorAll('.reg-plan-item').forEach(i => i.classList.remove('selected'));
          item.classList.add('selected');
          item.querySelector('input').checked = true;
          selectedPlanId = parseInt(item.dataset.planId);
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="auth-error">Failed to load plans: ${API.esc(err.message)}</div>`;
    }
  }

  document.getElementById('reg-submit-btn').addEventListener('click', async () => {
    const errEl = document.getElementById('reg-error-3');
    clearError(errEl);
    if (!selectedPlanId) return showError(errEl, 'Please select a plan');

    const btn = document.getElementById('reg-submit-btn');
    btn.disabled = true;
    btn.textContent = '$ ./initializing...';

    try {
      const { token, user } = await API.post('/auth/register', { ...regData, skip_welcome_email: true });
      API.setToken(token);
      // Buy the selected plan (triggers combined Welcome + Plan Activated email)
      await API.post('/memberships', { plan_id: selectedPlanId });

      App.setUser(user);
      App.closeAuthModal();
      App.navigateTo('dashboard');
      App.toast('> INITIALIZATION COMPLETE. Welcome to GymOS!');
    } catch (err) {
      showError(errEl, err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-prefix">$</span> ./initialize';
    }
  });

  // ── Forgot Password Flow (OTP via Email) ──
  let forgotEmail = '';

  function setForgotMsg(el, msg, isSuccess = false) {
    if (!el) return;
    el.textContent = msg;
    el.className = isSuccess ? 'auth-error success' : 'auth-error';
    el.classList.remove('hidden');
  }

  function showForgotStep(n) {
    document.getElementById('forgot-step-1')?.classList.toggle('active', n === 1);
    document.getElementById('forgot-step-2')?.classList.toggle('active', n === 2);
  }

  function showForgot() {
    document.getElementById('auth-login')?.classList.remove('active');
    document.getElementById('auth-register')?.classList.remove('active');
    document.getElementById('auth-forgot')?.classList.add('active');
    clearError(document.getElementById('forgot-msg-1'));
    clearError(document.getElementById('forgot-msg-2'));
    const loginEmail = document.getElementById('login-email')?.value.trim();
    if (loginEmail && !document.getElementById('forgot-email').value) {
      document.getElementById('forgot-email').value = loginEmail;
    }
    showForgotStep(1);
  }

  async function requestResetCode(email, msgEl, btn) {
    if (btn) {
      btn.disabled = true;
      btn.textContent = '$ ./sending...';
    }
    try {
      const res = await API.post('/auth/forgot-password', { email });
      forgotEmail = email;
      const hint = document.getElementById('forgot-sent-hint');
      if (hint) hint.textContent = `// Code sent to ${email} (expires in 15 min)`;
      showForgotStep(2);
      setForgotMsg(document.getElementById('forgot-msg-2'), res.message, true);
      App.toast('> RESET CODE SENT. Check your inbox.');
    } catch (err) {
      setForgotMsg(msgEl, err.message, false);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span class="btn-prefix">$</span> ./send-reset-code';
      }
    }
  }

  document.getElementById('forgot-form-1')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('forgot-email').value.trim();
    const msgEl = document.getElementById('forgot-msg-1');
    const btn = document.getElementById('forgot-send-btn');
    clearError(msgEl);
    await requestResetCode(email, msgEl, btn);
  });

  document.getElementById('forgot-resend-btn')?.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!forgotEmail) return showForgotStep(1);
    const msgEl = document.getElementById('forgot-msg-2');
    clearError(msgEl);
    await requestResetCode(forgotEmail, msgEl, null);
  });

  document.getElementById('forgot-form-2')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('forgot-code').value.trim();
    const newPassword = document.getElementById('forgot-new-password').value;
    const confirmPassword = document.getElementById('forgot-confirm-password').value;
    const msgEl = document.getElementById('forgot-msg-2');
    const btn = document.getElementById('forgot-reset-btn');

    clearError(msgEl);
    if (!/^\d{6}$/.test(code)) {
      return setForgotMsg(msgEl, 'Please enter the 6-digit numeric code.', false);
    }
    if (newPassword.length < 6) {
      return setForgotMsg(msgEl, 'Password must be at least 6 characters.', false);
    }
    if (newPassword !== confirmPassword) {
      return setForgotMsg(msgEl, 'Passwords do not match.', false);
    }

    btn.disabled = true;
    btn.textContent = '$ ./resetting...';
    try {
      const res = await API.post('/auth/reset-password', {
        email: forgotEmail,
        code,
        newPassword,
      });
      App.toast('> PASSWORD UPDATED. Please log in with your new password.');
      document.getElementById('login-email').value = forgotEmail;
      document.getElementById('login-password').value = '';
      document.getElementById('forgot-form-2').reset();
      showLogin();
    } catch (err) {
      setForgotMsg(msgEl, err.message, false);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-prefix">$</span> ./reset-password';
    }
  });

  // ── Show login / register panels ──
  function showLogin() {
    document.getElementById('auth-login').classList.add('active');
    document.getElementById('auth-register').classList.remove('active');
    document.getElementById('auth-forgot')?.classList.remove('active');
  }
  function showRegister() {
    document.getElementById('auth-register').classList.add('active');
    document.getElementById('auth-login').classList.remove('active');
    document.getElementById('auth-forgot')?.classList.remove('active');
    goToStep(1);
  }

  document.getElementById('go-register').addEventListener('click', (e) => { e.preventDefault(); showRegister(); });
  document.getElementById('go-login').addEventListener('click', (e) => { e.preventDefault(); showLogin(); });
  document.getElementById('go-forgot')?.addEventListener('click', (e) => { e.preventDefault(); showForgot(); });
  document.getElementById('forgot-back-login')?.addEventListener('click', (e) => { e.preventDefault(); showLogin(); });
  document.getElementById('forgot-back-login-2')?.addEventListener('click', (e) => { e.preventDefault(); showLogin(); });

  return { typeWriter, showLogin, showRegister, showForgot };
})();
