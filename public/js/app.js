/* ═══════════════════════════════════════════════════
   GymOS — Main App Router & State
   ═══════════════════════════════════════════════════ */

const App = (() => {
  let currentUser = null;

  // ══════════════════════════════════════════════
  // NAV: update landing navbar based on auth state
  // ══════════════════════════════════════════════
  function updateNavForAuth(user) {
    // Guest elements
    document.querySelectorAll('.nav-guest').forEach(el => {
      el.classList.toggle('hidden', !!user);
    });
    // Auth elements
    document.querySelectorAll('.nav-auth').forEach(el => {
      el.classList.toggle('hidden', !user);
    });
    // Hero CTA swap
    document.getElementById('hero-actions-guest')?.classList.toggle('hidden', !!user);
    document.getElementById('hero-actions-auth')?.classList.toggle('hidden', !user);

    if (user) {
      // Fill in avatar initials & name
      const initials = user.name
        .split(' ')
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
      document.getElementById('nav-avatar-initials').textContent = initials;
      document.getElementById('nav-user-name').textContent = user.name.split(' ')[0];

      // Admin pill colour
      const pill = document.getElementById('nav-user-pill');
      if (user.role === 'admin') pill.classList.add('nav-admin-pill');
      else pill.classList.remove('nav-admin-pill');

      // Update Library drawer profile & sections
      document.getElementById('lib-profile-guest')?.classList.add('hidden');
      document.getElementById('lib-profile-auth')?.classList.remove('hidden');
      document.getElementById('lib-avatar-initials').textContent = initials;
      document.getElementById('lib-avatar-initials').classList.toggle('admin', user.role === 'admin');
      document.getElementById('lib-user-name').textContent = user.name;
      document.getElementById('lib-user-email').textContent = user.email || '';
      const libRole = document.getElementById('lib-user-role');
      if (libRole) {
        libRole.textContent = user.role === 'admin' ? 'ROOT' : 'MEMBER';
        libRole.classList.toggle('admin-badge', user.role === 'admin');
      }
      document.getElementById('lib-group-member')?.classList.toggle('hidden', user.role === 'admin');
      document.getElementById('lib-group-admin')?.classList.toggle('hidden', user.role !== 'admin');
      document.getElementById('lib-root-tag')?.classList.toggle('hidden', user.role !== 'admin');
      document.getElementById('lib-profile-auth')?.classList.toggle('is-admin', user.role === 'admin');
      document.getElementById('nav-dd-profile')?.classList.toggle('hidden', user.role === 'admin');
      document.getElementById('lib-session-guest')?.classList.add('hidden');
      document.getElementById('lib-session-auth')?.classList.remove('hidden');
    } else {
      // Reset sidebar to guest state
      document.getElementById('lib-profile-guest')?.classList.remove('hidden');
      document.getElementById('lib-profile-auth')?.classList.add('hidden');
      document.getElementById('lib-profile-auth')?.classList.remove('is-admin');
      document.getElementById('nav-dd-profile')?.classList.remove('hidden');
      document.getElementById('lib-group-member')?.classList.add('hidden');
      document.getElementById('lib-group-admin')?.classList.add('hidden');
      document.getElementById('lib-root-tag')?.classList.add('hidden');
      document.getElementById('lib-session-guest')?.classList.remove('hidden');
      document.getElementById('lib-session-auth')?.classList.add('hidden');
    }
  }

  // ── Unified Hideable Left Sidebar ──
  const libDrawer = document.getElementById('library-drawer');
  const libOverlay = document.getElementById('library-overlay');
  const libToggleBtns = [
    document.getElementById('library-open-btn'),
    document.getElementById('dash-library-btn'),
    document.getElementById('admin-library-btn'),
  ].filter(Boolean);

  function isMobile() {
    return window.innerWidth <= 768;
  }

  function setActiveSidebarLink(selector) {
    document.querySelectorAll('.library-link').forEach(l => l.classList.remove('active'));
    if (selector) {
      document.querySelector(selector)?.classList.add('active');
    }
  }

  function openLibrary() {
    if (!libDrawer) return;
    libDrawer.classList.add('open');
    document.body.classList.add('sidebar-open');
    libDrawer.setAttribute('aria-hidden', 'false');
    libToggleBtns.forEach(b => b.setAttribute('aria-expanded', 'true'));
    if (isMobile() && libOverlay) {
      libOverlay.classList.remove('hidden');
      libOverlay.setAttribute('aria-hidden', 'false');
      requestAnimationFrame(() => libOverlay.classList.add('open'));
    }
  }

  function closeLibrary() {
    if (!libDrawer) return;
    libDrawer.classList.remove('open');
    document.body.classList.remove('sidebar-open');
    libDrawer.setAttribute('aria-hidden', 'true');
    libToggleBtns.forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (libOverlay) {
      libOverlay.classList.remove('open');
      libOverlay.setAttribute('aria-hidden', 'true');
      setTimeout(() => {
        if (!libOverlay.classList.contains('open')) libOverlay.classList.add('hidden');
      }, 220);
    }
  }

  function closeIfMobile() {
    if (isMobile()) closeLibrary();
  }

  libToggleBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (libDrawer?.classList.contains('open')) closeLibrary();
      else openLibrary();
    });
  });
  document.getElementById('library-close-btn')?.addEventListener('click', closeLibrary);
  libOverlay?.addEventListener('click', closeLibrary);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isMobile() && libDrawer?.classList.contains('open')) closeLibrary();
  });
  window.addEventListener('resize', () => {
    if (!isMobile() && libOverlay) {
      libOverlay.classList.remove('open');
      libOverlay.classList.add('hidden');
    }
  });

  // ── Dropdown toggle ──
  const pill = document.getElementById('nav-user-pill');
  pill?.addEventListener('click', (e) => {
    e.stopPropagation();
    pill.classList.toggle('open');
  });
  document.addEventListener('click', () => pill?.classList.remove('open'));

  // ── Page navigation ──
  function navigateTo(pageId) {
    // Auth is now a modal overlay — only hide non-landing pages
    const isAuthPage = (pageId === 'auth-login' || pageId === 'auth-register');

    if (!isAuthPage) {
      // Close auth modal if open
      document.getElementById('page-auth').classList.remove('active');
      document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    }

    if (pageId === 'auth-login') {
      // Show landing underneath, overlay auth on top
      if (!document.getElementById('page-landing').classList.contains('active')) {
        document.getElementById('page-landing').classList.add('active');
        Plans.loadLandingPlans();
        loadLandingStats();
      }
      document.getElementById('page-auth').classList.add('active');
      Auth.showLogin();
    } else if (pageId === 'auth-register') {
      if (!document.getElementById('page-landing').classList.contains('active')) {
        document.getElementById('page-landing').classList.add('active');
        Plans.loadLandingPlans();
        loadLandingStats();
      }
      document.getElementById('page-auth').classList.add('active');
      Auth.showRegister();
    } else if (pageId === 'dashboard') {
      document.getElementById('page-dashboard').classList.add('active');
      if (!isMobile()) openLibrary();
      loadDashboard();
      setActiveSidebarLink('.library-link[data-lib-dash="dash-home"]');
    } else if (pageId === 'admin') {
      document.getElementById('page-admin').classList.add('active');
      if (!isMobile()) openLibrary();
      Admin.init();
      setActiveSidebarLink('.library-link[data-lib-admin="admin-overview"]');
    } else {
      document.getElementById('page-landing').classList.add('active');
      closeLibrary();
      Plans.loadLandingPlans();
      loadLandingStats();
      setActiveSidebarLink('.library-link[data-lib-page="landing"]');
    }

    window.scrollTo(0, 0);
  }

  // ── Close auth modal ──
  function closeAuthModal() {
    document.getElementById('page-auth').classList.remove('active');
  }

  // ── Dashboard initialization ──
  async function loadDashboard() {
    if (!currentUser) return;
    const firstName = currentUser.name.split(' ')[0].toUpperCase();
    document.getElementById('topbar-username').textContent = currentUser.name;
    document.getElementById('topbar-role').textContent = currentUser.role.toUpperCase();
    const greetingEl = document.getElementById('dash-greeting');
    if (greetingEl) {
      greetingEl.textContent = '> WELCOME BACK, ';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'accent-green';
      nameSpan.textContent = firstName;
      const cursor = document.createElement('span');
      cursor.className = 'cursor blink';
      cursor.textContent = '█';
      greetingEl.append(nameSpan, cursor);
    }

    await Promise.all([
      Attendance.load(),
      Plans.load(),
      Profile.load(),
    ]);
    Attendance.updateActivityLog();

    try {
      const membership = await API.get('/memberships/me');
      Profile.updateBadgePlan(membership);
    } catch {}
  }

  // ── Dashboard sub-view switching ──
  function switchDashView(viewName) {
    document.querySelectorAll('#page-dashboard .dash-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.sidebar-link[data-view]').forEach(l => l.classList.remove('active'));
    document.getElementById(`view-${viewName}`)?.classList.add('active');
    document.querySelector(`.sidebar-link[data-view="${viewName}"]`)?.classList.add('active');

    const pathMap = {
      'dash-home':       '~/dashboard',
      'dash-attendance': '~/dashboard/attendance',
      'dash-plans':      '~/dashboard/plans',
      'dash-profile':    '~/dashboard/profile',
    };
    document.getElementById('topbar-path').textContent = pathMap[viewName] || '~/dashboard';
    setActiveSidebarLink(`.library-link[data-lib-dash="${viewName}"]`);
  }

  // ── Landing stats (only fetch protected overview stats when logged in as admin) ──
  async function loadLandingStats() {
    if (!currentUser || currentUser.role !== 'admin') return;
    try {
      const stats = await API.get('/users/stats/overview');
      document.getElementById('stat-members').textContent = stats.totalMembers;
      document.getElementById('stat-today').textContent   = stats.todayAttendance;
    } catch {}
  }

  // ── Logout helper ──
  function doLogout() {
    API.clearToken();
    currentUser = null;
    updateNavForAuth(null);
    closeAuthModal();
    closeLibrary();
    // Hide dashboard/admin, show landing
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-landing').classList.add('active');
    Plans.loadLandingPlans();
    loadLandingStats();
    toast('> SESSION TERMINATED. Logged out.');
  }

  // ── State ──
  function setUser(user) {
    currentUser = user;
    updateNavForAuth(user);
  }
  function getUser() { return currentUser; }

  // ── Toast ──
  function toast(msg, type = 'success') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  // ── Auto-login from token ──
  async function tryAutoLogin() {
    const token = API.getToken();
    if (!token) return false;
    try {
      const user = await API.get('/auth/me');
      currentUser = user;
      return true;
    } catch {
      API.clearToken();
      return false;
    }
  }

  // ══════════════════════════════════
  // WIRE UP ALL EVENTS
  // ══════════════════════════════════

  // Landing guest nav
  document.getElementById('nav-login-btn')?.addEventListener('click', (e) => { e.preventDefault(); navigateTo('auth-login'); });
  document.getElementById('nav-register-btn')?.addEventListener('click', (e) => { e.preventDefault(); navigateTo('auth-register'); });

  // Auth modal close button
  document.getElementById('auth-close-btn')?.addEventListener('click', closeAuthModal);
  // Click outside auth container closes modal
  document.getElementById('page-auth')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('page-auth')) closeAuthModal();
  });
  document.getElementById('nav-plans-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    // If not on landing page, go there first then scroll
    if (!document.getElementById('page-landing').classList.contains('active')) {
      navigateTo('landing');
      setTimeout(() => document.getElementById('plans-preview-section')?.scrollIntoView({ behavior: 'smooth' }), 100);
    } else {
      document.getElementById('plans-preview-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  // Landing auth nav — Dashboard button
  document.getElementById('nav-dashboard-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (currentUser?.role === 'admin') navigateTo('admin');
    else navigateTo('dashboard');
  });

  // ── Smart redirect to role-appropriate dashboard ──
  function goToDashboard() {
    if (!currentUser) return navigateTo('auth-login');
    if (currentUser.role === 'admin') navigateTo('admin');
    else navigateTo('dashboard');
  }

  // Dropdown items
  document.getElementById('nav-dd-dashboard')?.addEventListener('click', (e) => {
    e.preventDefault();
    pill?.classList.remove('open');
    goToDashboard();
  });
  document.getElementById('nav-dd-profile')?.addEventListener('click', (e) => {
    e.preventDefault();
    pill?.classList.remove('open');
    if (!currentUser || currentUser.role === 'admin') return;
    if (!document.getElementById('page-dashboard').classList.contains('active')) {
      navigateTo('dashboard');
    }
    switchDashView('dash-profile');
  });
  document.getElementById('nav-dd-logout')?.addEventListener('click', (e) => {
    e.preventDefault();
    pill?.classList.remove('open');
    doLogout();
  });

  // Hero buttons
  document.getElementById('hero-register-btn')?.addEventListener('click', () => navigateTo('auth-register'));
  document.getElementById('hero-login-btn')?.addEventListener('click', () => navigateTo('auth-login'));
  document.getElementById('hero-goto-dashboard-btn')?.addEventListener('click', goToDashboard);

  // Auth back to home
  document.getElementById('auth-back-home')?.addEventListener('click', (e) => { e.preventDefault(); navigateTo('landing'); });

  // Dashboard sidebar navigation
  document.querySelectorAll('.sidebar-link[data-view]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchDashView(link.dataset.view);
      document.getElementById('sidebar')?.classList.remove('open');
    });
  });

  // Dashboard / Admin logout buttons
  document.getElementById('snav-logout')?.addEventListener('click', (e) => { e.preventDefault(); doLogout(); });
  document.getElementById('admin-logout')?.addEventListener('click', (e) => { e.preventDefault(); doLogout(); });

  // Mobile sidebar toggle
  document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
  });

  // Admin sub-view nav is wired inside Admin module (admin.js) to avoid duplicate listeners

  // Dashboard upgrade card button → Plans view
  document.getElementById('dc-upgrade-btn')?.addEventListener('click', () => switchDashView('dash-plans'));

  // ── Unified Sidebar Navigation Wiring ──
  document.getElementById('lib-profile-auth')?.addEventListener('click', () => {
    closeIfMobile();
    if (!currentUser || currentUser.role === 'admin') return;
    if (!document.getElementById('page-dashboard').classList.contains('active')) {
      navigateTo('dashboard');
    }
    switchDashView('dash-profile');
  });

  document.querySelectorAll('.library-link[data-lib-page]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      closeIfMobile();
      navigateTo(link.dataset.libPage);
    });
  });

  document.querySelector('.library-link[data-lib-action="plans-preview"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    closeIfMobile();
    if (!document.getElementById('page-landing').classList.contains('active')) {
      navigateTo('landing');
      setTimeout(() => document.getElementById('plans-preview-section')?.scrollIntoView({ behavior: 'smooth' }), 100);
    } else {
      document.getElementById('plans-preview-section')?.scrollIntoView({ behavior: 'smooth' });
    }
    setActiveSidebarLink('.library-link[data-lib-action="plans-preview"]');
  });

  document.querySelectorAll('.library-link[data-lib-dash]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      closeIfMobile();
      if (!currentUser) return navigateTo('auth-login');

      const target = link.dataset.libDash;
      // "dashboard/" redirects to the user's or admin's own dashboard
      if (target === 'dash-home') {
        if (currentUser.role === 'admin') {
          if (!document.getElementById('page-admin').classList.contains('active')) {
            navigateTo('admin');
          }
          Admin.switchView('admin-overview');
        } else {
          if (!document.getElementById('page-dashboard').classList.contains('active')) {
            navigateTo('dashboard');
          }
          switchDashView('dash-home');
        }
        return;
      }

      if (!document.getElementById('page-dashboard').classList.contains('active')) {
        navigateTo('dashboard');
      }
      switchDashView(target);
    });
  });

  document.querySelectorAll('.library-link[data-lib-admin]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      closeIfMobile();
      if (currentUser?.role !== 'admin') return;
      if (!document.getElementById('page-admin').classList.contains('active')) {
        navigateTo('admin');
      }
      Admin.switchView(link.dataset.libAdmin);
    });
  });

  document.getElementById('lib-logout-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    closeLibrary();
    doLogout();
  });

  // ── Init ──
  async function init() {
    Auth.typeWriter();

    const loggedIn = await tryAutoLogin();
    updateNavForAuth(loggedIn ? currentUser : null);

    if (loggedIn) {
      if (currentUser.role === 'admin') navigateTo('admin');
      else navigateTo('dashboard');
    } else {
      navigateTo('landing');
    }
  }

  init();

  return { navigateTo, switchDashView, setUser, getUser, toast, doLogout, closeAuthModal };
})();
