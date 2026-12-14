/*
 * Mini-jeux affichés pendant le scan : Dino runner & Snake.
 * Un seul canvas, un jeu actif à la fois (GameManager.select).
 * Les couleurs suivent le thème via les variables CSS.
 */
(function () {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('game-score');
  const bestEl = document.getElementById('game-best');
  const keysEl = document.getElementById('game-keys');

  const W = canvas.width, H = canvas.height;

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  function palette() {
    return {
      bg: cssVar('--card2') || '#0e1522',
      fg: cssVar('--text') || '#e6ecff',
      dim: cssVar('--text2') || '#8b96b8',
      accent: cssVar('--accent') || '#8b5cf6',
      accent2: cssVar('--accent2') || '#22d3ee',
      danger: cssVar('--danger') || '#f87171',
      line: cssVar('--line') || '#223052'
    };
  }

  const best = { dino: 0, snake: 0 };

  /* ================= DINO RUNNER ================= */
  const dino = {
    reset() {
      this.y = 0; this.vy = 0; this.jumping = false;
      this.obstacles = []; this.clouds = [];
      this.speed = 5; this.score = 0; this.dead = false;
      this.spawnIn = 60; this.t = 0;
    },
    jump() {
      if (this.dead) { this.reset(); return; }
      if (!this.jumping) { this.vy = -13.5; this.jumping = true; }
    },
    update() {
      if (this.dead) return;
      this.t++;
      this.score += 0.15;
      this.speed = 5 + Math.min(6, this.score / 120);

      this.vy += 0.7;
      this.y += this.vy;
      if (this.y >= 0) { this.y = 0; this.vy = 0; this.jumping = false; }

      if (--this.spawnIn <= 0) {
        const h = 26 + Math.random() * 26;
        this.obstacles.push({ x: W + 20, w: 16 + Math.random() * 14, h });
        this.spawnIn = 55 + Math.random() * 70 - this.speed * 3;
      }
      if (Math.random() < 0.008) this.clouds.push({ x: W + 30, y: 30 + Math.random() * 90 });

      const groundY = H - 48;
      const px = 70, pw = 30, ph = 34;
      const py = groundY - ph + this.y;
      for (const o of this.obstacles) {
        o.x -= this.speed;
        const oy = groundY - o.h;
        if (px < o.x + o.w - 4 && px + pw - 4 > o.x && py + ph > oy + 4) this.die();
      }
      this.obstacles = this.obstacles.filter(o => o.x > -40);
      for (const c of this.clouds) c.x -= this.speed * 0.3;
      this.clouds = this.clouds.filter(c => c.x > -60);
    },
    die() {
      this.dead = true;
      best.dino = Math.max(best.dino, Math.floor(this.score));
    },
    draw(p) {
      const groundY = H - 48;
      // sol
      ctx.strokeStyle = p.line; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, groundY + 36); ctx.lineTo(W, groundY + 36); ctx.stroke();
      // pointillés du sol qui défilent
      ctx.fillStyle = p.dim;
      for (let i = 0; i < 12; i++) {
        const x = ((i * 70 - this.t * this.speed) % (W + 70) + W + 70) % (W + 70) - 35;
        ctx.fillRect(x, groundY + 42, 22, 2);
      }
      // nuages
      ctx.fillStyle = p.line;
      for (const c of this.clouds) {
        ctx.beginPath(); ctx.ellipse(c.x, c.y, 22, 9, 0, 0, 7); ctx.fill();
      }
      // dino (rectangle stylisé avec oeil et pattes)
      const px = 70, pw = 30, ph = 34;
      const py = groundY - ph + this.y;
      ctx.fillStyle = this.dead ? p.danger : p.accent;
      ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 6); ctx.fill();
      ctx.fillRect(px + pw - 8, py - 10, 16, 14); // tête
      ctx.fillStyle = p.bg;
      ctx.fillRect(px + pw + 2, py - 7, 3, 3);   // oeil
      if (!this.jumping && !this.dead) {
        ctx.fillStyle = p.accent;
        const leg = Math.floor(this.t / 6) % 2;
        ctx.fillRect(px + 4 + leg * 14, py + ph, 6, 8);
      }
      // obstacles (cactus)
      ctx.fillStyle = p.accent2;
      for (const o of this.obstacles) {
        ctx.beginPath(); ctx.roundRect(o.x, groundY - o.h, o.w, o.h, 4); ctx.fill();
      }
      // score
      drawScore(p, Math.floor(this.score), best.dino);
      if (this.dead) drawGameOver(p, 'Espace / clic pour rejouer');
    }
  };

  /* ================= SNAKE ================= */
  const CELL = 16;
  const COLS = Math.floor(W / CELL), ROWS = Math.floor((H - 8) / CELL);
  const snake = {
    reset() {
      this.body = [{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }];
      this.dir = { x: 1, y: 0 }; this.nextDir = { x: 1, y: 0 };
      this.food = this.spawnFood();
      this.score = 0; this.dead = false; this.tick = 0; this.speed = 7;
    },
    spawnFood() {
      let f;
      do {
        f = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
      } while (this.body && this.body.some(s => s.x === f.x && s.y === f.y));
      return f;
    },
    setDir(x, y) {
      if (this.dead) { this.reset(); return; }
      if (x === -this.dir.x && y === -this.dir.y) return;
      this.nextDir = { x, y };
    },
    update() {
      if (this.dead) return;
      if (++this.tick % Math.max(3, Math.round(60 / this.speed)) !== 0) return;
      this.dir = this.nextDir;
      const head = { x: this.body[0].x + this.dir.x, y: this.body[0].y + this.dir.y };
      if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS ||
          this.body.some(s => s.x === head.x && s.y === head.y)) {
        this.dead = true;
        best.snake = Math.max(best.snake, this.score);
        return;
      }
      this.body.unshift(head);
      if (head.x === this.food.x && head.y === this.food.y) {
        this.score += 10;
        this.speed = Math.min(16, this.speed + 0.4);
        this.food = this.spawnFood();
      } else {
        this.body.pop();
      }
    },
    draw(p) {
      // grille discrète
      ctx.strokeStyle = p.line; ctx.globalAlpha = 0.25; ctx.lineWidth = 1;
      for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, ROWS * CELL); ctx.stroke(); }
      for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(COLS * CELL, y * CELL); ctx.stroke(); }
      ctx.globalAlpha = 1;
      // nourriture
      ctx.fillStyle = p.accent2;
      ctx.beginPath();
      ctx.arc(this.food.x * CELL + CELL / 2, this.food.y * CELL + CELL / 2, CELL / 2 - 2, 0, 7);
      ctx.fill();
      // serpent
      this.body.forEach((s, i) => {
        ctx.fillStyle = i === 0 ? (this.dead ? p.danger : p.accent) : p.accent + (i % 2 ? 'cc' : 'ee');
        ctx.beginPath();
        ctx.roundRect(s.x * CELL + 1, s.y * CELL + 1, CELL - 2, CELL - 2, 4);
        ctx.fill();
      });
      drawScore(p, this.score, best.snake);
      if (this.dead) drawGameOver(p, 'Flèches / ZQSD pour rejouer');
    }
  };

  function drawScore(p, score, bestScore) {
    scoreEl.textContent = 'Score : ' + score;
    bestEl.textContent = 'Record : ' + bestScore;
  }

  function drawGameOver(p, hint) {
    ctx.fillStyle = p.bg + 'cc';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.fg;
    ctx.font = '700 26px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GAME OVER', W / 2, H / 2 - 10);
    ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = p.dim;
    ctx.fillText(hint, W / 2, H / 2 + 22);
  }

  /* ================= Manager ================= */
  let current = 'dino';
  let running = false;
  let raf = null;

  function loop() {
    const p = palette();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    const game = current === 'dino' ? dino : snake;
    game.update();
    game.draw(p);
    if (running) raf = requestAnimationFrame(loop);
  }

  function select(name) {
    current = name;
    (name === 'dino' ? dino : snake).reset();
    keysEl.textContent = name === 'dino'
      ? 'Espace / clic pour sauter'
      : 'Flèches ou ZQSD pour tourner';
    const title = document.getElementById('game-title');
    if (title) title.textContent = name === 'dino' ? 'Dino' : 'Snake';
  }

  function start(name) {
    if (name) current = name;
    if (running) return;
    running = true;
    select(current);
    loop();
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
  }

  function isRunning() { return running; }

  /* Entrées clavier / souris */
  document.addEventListener('keydown', (e) => {
    if (!running) return;
    const page = document.getElementById('page-scan');
    if (!page.classList.contains('active')) return;
    if (current === 'dino') {
      if (e.code === 'Space' || e.code === 'ArrowUp') { e.preventDefault(); dino.jump(); }
    } else {
      const map = {
        ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
        KeyW: [0, -1], KeyZ: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyQ: [-1, 0], KeyD: [1, 0]
      };
      if (map[e.code]) { e.preventDefault(); snake.setDir(...map[e.code]); }
    }
  });
  canvas.addEventListener('pointerdown', () => {
    if (current === 'dino') dino.jump();
    else if (snake.dead) snake.reset();
  });

  document.querySelectorAll('.game-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.game-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      current = tab.dataset.game;
      if (running) select(current);
    });
  });

  window.MiniGames = { start, stop, select, isRunning };
})();
