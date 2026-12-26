/* ═══════════════════════════════════════════════════
   GymOS — Matrix Rain Canvas Effect
   ═══════════════════════════════════════════════════ */
(function () {
  const canvas = document.getElementById('matrix-canvas');
  const ctx = canvas.getContext('2d');

  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$#@!%&*{}[]|<>/\\;:,.?~^`-=+_ΑΒΓΔΕΖΗΘ';
  const fontSize = 13;
  let columns, drops;

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    columns = Math.floor(canvas.width / fontSize);
    drops = Array.from({ length: columns }, () => Math.random() * -50);
  }

  function draw() {
    ctx.fillStyle = 'rgba(10, 10, 15, 0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = fontSize + 'px JetBrains Mono, monospace';

    for (let i = 0; i < drops.length; i++) {
      const char = chars[Math.floor(Math.random() * chars.length)];
      const y = drops[i] * fontSize;

      // gradient: bright head, dimmer trail
      if (Math.random() > 0.95) {
        ctx.fillStyle = '#ffffff';
      } else if (drops[i] > 2) {
        ctx.fillStyle = '#00ff41';
      } else {
        ctx.fillStyle = '#00cc33';
      }

      ctx.fillText(char, i * fontSize, y);

      if (y > canvas.height && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i] += 0.5;
    }
  }

  resize();
  window.addEventListener('resize', resize);
  setInterval(draw, 45);
})();
