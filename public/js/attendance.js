/* ═══════════════════════════════════════════════════
   GymOS — Attendance Module
   ═══════════════════════════════════════════════════ */

const Attendance = (() => {
  const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  async function load() {
    try {
      const [attData, statusData] = await Promise.all([
        API.get('/attendance/me'),
        API.get('/attendance/today-status'),
      ]);
      renderAll(attData, statusData);
    } catch (err) {
      console.error('Attendance load error:', err);
    }
  }

  function renderAll(attData, statusData) {
    const { records, streak, total } = attData;
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    // ── Stats ──
    document.getElementById('att-streak').textContent = streak;
    document.getElementById('att-total').textContent  = total;

    const thisMonth = records.filter(r => r.date.startsWith(todayStr.slice(0,7))).length;
    document.getElementById('att-month').textContent  = thisMonth;

    // ── Today date display ──
    const dateEl = document.getElementById('att-today-date');
    if (dateEl) dateEl.textContent = today.toDateString();

    // ── Mark status text ──
    updateMarkUI(statusData.marked);

    // ── Dashboard card update ──
    document.getElementById('dc-streak').textContent      = streak;
    document.getElementById('dc-total-visits').textContent = total;
    updateDashTodayCard(statusData.marked);

    // ── Heatmap ──
    renderHeatmap(records);

    // ── History list ──
    const histEl = document.getElementById('att-history-list');
    if (histEl) {
      if (records.length === 0) {
        histEl.innerHTML = '<div class="empty-state">No attendance recorded yet.</div>';
      } else {
        histEl.innerHTML = records.slice(0, 60).map(r => {
          const d = new Date(r.date + 'T00:00:00');
          return `
            <div class="history-item">
              <span class="history-date">${r.date}</span>
              <span class="history-day">${DAYS[d.getDay()]}</span>
              <span class="history-time">🕐 ${r.time_in || '--:--'}</span>
            </div>`;
        }).join('');
      }
    }
  }

  function updateMarkUI(marked) {
    const statusEl = document.getElementById('att-mark-status');
    const markBtn  = document.getElementById('att-mark-btn');
    const dcBtn    = document.getElementById('dc-mark-btn');

    if (statusEl) {
      statusEl.textContent = marked ? '✓ Already checked in today' : 'Not yet checked in today';
      statusEl.className = 'mark-status' + (marked ? ' marked' : '');
    }
    [markBtn, dcBtn].forEach(btn => {
      if (!btn) return;
      if (marked) {
        btn.textContent = '✓ PRESENT — CHECKED IN';
        btn.classList.add('marked');
        btn.disabled = true;
      } else {
        btn.textContent = '[ MARK PRESENT ]';
        btn.classList.remove('marked');
        btn.disabled = false;
      }
    });
  }

  function updateDashTodayCard(marked) {
    const el = document.getElementById('dc-today-status');
    if (el) {
      el.textContent  = marked ? '✓ PRESENT' : '✗ ABSENT';
      el.style.color  = marked ? 'var(--green)' : 'var(--red)';
    }
  }

  function renderHeatmap(records) {
    const container = document.getElementById('heatmap');
    if (!container) return;

    const recordedDates = new Set(records.map(r => r.date));
    const today = new Date();
    today.setHours(0,0,0,0);

    // Go back 26 weeks (182 days)
    const start = new Date(today);
    start.setDate(start.getDate() - 181);
    // Align to Sunday
    start.setDate(start.getDate() - start.getDay());

    container.innerHTML = '';
    let d = new Date(start);

    while (d <= today) {
      const weekEl = document.createElement('div');
      weekEl.className = 'heatmap-week';

      for (let dow = 0; dow < 7; dow++) {
        const cell = document.createElement('div');
        const dStr = d.toISOString().split('T')[0];
        const isFuture = d > today;
        cell.className = 'heatmap-cell';
        if (!isFuture && recordedDates.has(dStr)) {
          cell.classList.add('level-2');
        } else if (!isFuture) {
          cell.classList.add('level-0');
        }
        cell.title = dStr;
        weekEl.appendChild(cell);
        d.setDate(d.getDate() + 1);
      }
      container.appendChild(weekEl);
    }
  }

  async function markAttendance() {
    try {
      await API.post('/attendance', {});
      App.toast('> ATTENDANCE LOGGED. Session recorded successfully.');
      await load();
      await updateActivityLog();
    } catch (err) {
      if (err.message.includes('Already marked')) {
        App.toast('Already checked in today!', 'error');
      } else {
        App.toast(err.message, 'error');
      }
    }
  }

  async function updateActivityLog() {
    try {
      const { records } = await API.get('/attendance/me');
      const logEl = document.getElementById('activity-log');
      if (!logEl) return;
      if (records.length === 0) {
        logEl.innerHTML = '<div class="log-line"><span class="log-event">No activity yet. Start by marking attendance!</span></div>';
        return;
      }
      logEl.innerHTML = records.slice(0, 8).map(r => `
        <div class="log-line">
          <span class="log-time">[${r.date}]</span>
          <span class="log-event success">attendance.mark() → SUCCESS @ ${r.time_in || '--:--'}</span>
        </div>`).join('');
    } catch {}
  }

  // ── Wire up mark buttons ──
  ['att-mark-btn', 'dc-mark-btn'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', markAttendance);
  });

  return { load, updateActivityLog };
})();
