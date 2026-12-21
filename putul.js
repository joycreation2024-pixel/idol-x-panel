/* IDOL X admin putul — choto bacchar moto khela.
   Real physics: gravity, bounding run, big lafalafi hops, squash & stretch,
   ball bounce/roll, butterfly chase. Click = dour diye giye laf diye
   lamp chain dhore jhule tan dey, light jole/oﬀ hoy. */
(() => {
  const panel = document.getElementById("loginPanel");
  const scene = panel && panel.querySelector(".lamp-scene");
  const putul = document.getElementById("putul");
  const chain = document.getElementById("lampChain");
  if (!panel || !scene || !putul || !chain) return;
  const body = putul.querySelector(".putul-body");
  const img = putul.querySelector(".putul-sprite");
  const bubble = putul.querySelector(".putul-bubble");
  const shadow = putul.querySelector(".putul-shadow");
  const ballEl = scene.querySelector(".putul-ball");
  const sparkEl = scene.querySelector(".putul-spark");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const G = 2250;                       // gravity px/s^2
  const W = () => scene.clientWidth;
  const H = () => scene.clientHeight;
  const pw = () => putul.offsetWidth;
  const ph = () => putul.offsetHeight;
  const clampX = (v) => Math.max(4, Math.min(W() - pw() - 4, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /* ---------- putul physics state ---------- */
  const p = {
    x: 30, y: 0, vx: 0, vy: 0,          // y = height above floor anchor
    grounded: true, face: 1, rot: 0,
    squash: 0, squashV: 0,              // + stretch / - squash, springy
    crouch: 0,                          // crouch timer before a jump
    cooldown: 0, spin: 0, spinDir: 1,
  };
  p.x = clampX(W() * 0.14);

  const ball = { on: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0 };
  const fly = { on: false, x: 60, y: 220, tx: 60, ty: 220, t: 0 };
  let pull = 0, pullV = 0;              // chain pull px (spring back)

  function say(text, ms = 1700) {
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(say.t);
    say.t = setTimeout(() => bubble.classList.remove("show"), ms);
  }

  function dust(x, big) {
    for (let i = 0; i < (big ? 7 : 4); i++) {
      const d = document.createElement("span");
      d.className = "putul-dust";
      const s = rnd(7, big ? 20 : 14);
      d.style.width = d.style.height = s + "px";
      d.style.left = (x + rnd(-8, 8)) + "px";
      scene.appendChild(d);
      const dx = rnd(-46, 46);
      d.animate([
        { transform: "translate(-50%,0) scale(.5)", opacity: .75 },
        { transform: `translate(calc(-50% + ${dx}px),${-rnd(10, 30)}px) scale(1.5)`, opacity: 0 },
      ], { duration: rnd(380, 620), easing: "ease-out" }).onfinish = () => d.remove();
    }
  }
  function sparkles(x, yFromBottom) {
    for (let i = 0; i < 8; i++) {
      const s = document.createElement("span");
      s.className = "putul-star";
      s.textContent = pick(["✨", "⭐", "💛"]);
      s.style.left = x + "px";
      s.style.bottom = yFromBottom + "px";
      scene.appendChild(s);
      s.animate([
        { transform: "translate(-50%,0) scale(.5)", opacity: 1 },
        { transform: `translate(calc(-50% + ${rnd(-80, 80)}px),${-rnd(40, 110)}px) scale(1.25) rotate(${rnd(-70, 70)}deg)`, opacity: 0 },
      ], { duration: rnd(650, 1000), easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => s.remove();
    }
  }

  /* ---------- movement primitives ---------- */
  function jump(vx, height, spin) {
    if (!p.grounded) return false;
    p.vy = Math.sqrt(2 * G * Math.max(18, height));
    p.vx = vx;
    p.grounded = false;
    p.crouch = 0;
    p.squash = 0.17; p.squashV = 0;     // stretch on launch
    p.spin = spin ? 1 : 0;
    p.spinDir = vx < 0 ? -1 : 1;
    if (vx) p.face = vx > 0 ? 1 : -1;
    dust(p.x + pw() / 2, height > 110);
    return true;
  }
  /* Bounding hop toward target: big childlike leaps, never sliding. */
  function boundToward(target, height, speed, spinChance = 0.08) {
    if (!p.grounded || p.cooldown > 0) return;
    target = clampX(target);
    const dx = target - p.x;
    const air = 2 * Math.sqrt(2 * G * height) / G;
    let vx = dx / air;
    vx = Math.max(-speed, Math.min(speed, vx));
    if (Math.abs(dx) < 26) vx = (dx >= 0 ? 1 : -1) * rnd(40, 90);
    jump(vx, height * rnd(0.85, 1.18), Math.random() < spinChance);
  }
  const farSide = () => (p.x < W() / 2 ? W() - pw() - 8 : 8);
  const randX = () => clampX(rnd(8, W() - pw() - 8));

  /* ---------- play modes (choto bacchar khela) ---------- */
  let mode = null, lastMode = "";
  function setMode(m) { mode = m; if (m) lastMode = m.name; }

  const makers = {
    lafalafi() {
      say(pick(["Lafai lafai! 🐰", "Laf laf laf! 😄", "Upor upor! ✨"]));
      return { name: "lafalafi", jumps: Math.round(rnd(6, 9)) };
    },
    dour() {
      say(pick(["Dourai dourai! 🏃", "Dour dour! 💨", "Dhorte parba na! 😜"]));
      return { name: "dour", target: farSide(), legs: 2 };
    },
    ghura() {
      say(pick(["Ghuraghuri! 🌀", "Eidik odik! 👀", "Koi jai koi jai! 😄"]));
      return { name: "ghura", target: randX(), stops: 4, lookT: 0 };
    },
    ball() {
      say(pick(["Bol kheli! ⚽", "Goal dibo! ⚽", "Bol bol! 🎉"]));
      ball.on = true;
      ball.x = clampX(p.x + (p.x < W() / 2 ? W() * 0.45 : -W() * 0.45));
      ball.y = H() * 0.42; ball.vx = rnd(-60, 60); ball.vy = 0; ball.rot = 0;
      ballEl.classList.add("show");
      return { name: "ball", kicks: 3, t: 11 };
    },
    projapoti() {
      say("Projapoti dhori! 🦋");
      fly.on = true; fly.x = randX(); fly.y = H() * rnd(0.45, 0.62);
      fly.tx = fly.x; fly.ty = fly.y; fly.t = 0;
      sparkEl.classList.add("show");
      return { name: "projapoti", t: rnd(6.5, 8.5) };
    },
    nach() {
      say(pick(["Nachi nachi! 🎵", "La la la! 🎶"]));
      return { name: "nach", jumps: 7, dir: p.x < W() / 2 ? 1 : -1 };
    },
    wave() {
      say("Hi hi! 👋", 2200);
      return { name: "wave", t: 2.1 };
    },
    peek() {
      say("Lukailam! 🙈");
      return { name: "peek", target: clampX(W() / 2 - pw() / 2), phase: "go", t: 0 };
    },
  };
  const bag = ["lafalafi", "lafalafi", "lafalafi", "dour", "dour", "dour",
               "ghura", "ghura", "ball", "ball", "projapoti", "nach", "wave", "peek"];

  function nextMode() {
    ball.on = false; ballEl.classList.remove("show");
    fly.on = false; sparkEl.classList.remove("show");
    let name;
    do { name = pick(bag); } while (name === lastMode);
    setMode(makers[name]());
  }

  /* Called on every landing — the child decides the next bounce. */
  function onLand(impact) {
    if (!mode || mode.name === "chain") return;
    p.cooldown = impact > 900 ? rnd(0.1, 0.2) : rnd(0.03, 0.13);
    const m = mode;
    if (m.name === "lafalafi") {
      if (--m.jumps <= 0) { m.done = true; return; }
      const away = p.x < 70 ? 1 : p.x > W() - pw() - 70 ? -1 : pick([-1, 1, 1, -1]);
      m.next = () => jump(away * rnd(30, 210), rnd(H() * 0.14, H() * 0.34), Math.random() < 0.22);
    } else if (m.name === "nach") {
      if (--m.jumps <= 0) { m.done = true; return; }
      m.dir *= -1;
      const d = m.dir;
      m.next = () => jump(d * rnd(150, 240), rnd(H() * 0.13, H() * 0.26), Math.random() < 0.18);
    }
  }

  function updateMode(dt) {
    if (!mode) { nextMode(); return; }
    const m = mode;
    if (m.done && p.grounded) { p.cooldown = Math.max(p.cooldown, rnd(0.25, 0.55)); nextMode(); return; }
    if (m.next && p.grounded && p.cooldown <= 0) { const f = m.next; m.next = null; f(); return; }
    if (!p.grounded || p.cooldown > 0) return;

    switch (m.name) {
      case "lafalafi": case "nach":
        if (!m.next) { // first jump of the mode
          const d = m.name === "nach" ? m.dir : pick([-1, 1]);
          jump(d * rnd(60, 200), rnd(H() * 0.16, H() * 0.32), Math.random() < 0.15);
        }
        break;
      case "dour":
        if (Math.abs(m.target - p.x) < 34) {
          if (--m.legs <= 0) { m.done = true; break; }
          m.target = farSide();
          say(pick(["Abar dour! 💨", "Ghure gelam! 😄"]), 1100);
        }
        boundToward(m.target, rnd(H() * 0.07, H() * 0.15), rnd(400, 540));
        break;
      case "ghura":
        if (m.lookT > 0) {           // stop, look left-right like a kid
          m.lookT -= dt;
          p.face = Math.sin(performance.now() / 240) > 0 ? 1 : -1;
          if (m.lookT <= 0) {
            if (--m.stops <= 0) { m.done = true; break; }
            m.target = randX();
            jump(pick([-1, 1]) * rnd(80, 160), H() * rnd(0.18, 0.3), Math.random() < 0.3);
          }
          break;
        }
        if (Math.abs(m.target - p.x) < 36) { m.lookT = rnd(0.7, 1.1); p.cooldown = 0.05; break; }
        boundToward(m.target, rnd(H() * 0.09, H() * 0.2), rnd(300, 430), 0.14);
        break;
      case "ball": {
        m.t -= dt;
        if (m.t <= 0 || (m.kicks <= 0 && Math.abs(ball.vx) < 40 && ball.y < 4)) { m.done = true; break; }
        const bc = ball.x + 23, pc = p.x + pw() / 2;
        const near = Math.abs(bc - pc) < pw() * 0.62;
        if (near && ball.y < 60 && m.kicks > 0) {
          const dir = bc >= pc ? 1 : -1;
          p.face = dir;
          ball.vx = dir * rnd(430, 640);
          ball.vy = rnd(560, 820);
          m.kicks--;
          jump(dir * rnd(60, 130), H() * rnd(0.14, 0.22));
          dust(bc, true);
          say(m.kicks === 1 ? "Goal! 🎉" : pick(["Kick! ⚽", "Ure gelo! 😄"]), 1200);
          p.cooldown = 0.32;
        } else {
          boundToward(ball.x - pw() * 0.32, rnd(H() * 0.08, H() * 0.16), 500);
        }
        break;
      }
      case "projapoti": {
        m.t -= dt;
        if (m.t <= 0) { m.done = true; break; }
        const under = Math.abs((fly.x + 18) - (p.x + pw() / 2)) < pw() * 0.4;
        if (under) jump(rnd(-50, 50), H() * rnd(0.3, 0.42));
        else boundToward(fly.x - pw() / 3, rnd(H() * 0.1, H() * 0.2), 460, 0.1);
        break;
      }
      case "wave":
        m.t -= dt;
        p.rot = Math.sin(performance.now() / 150) * 9;
        if (m.t < 0.9 && !m.hopped) { m.hopped = true; p.rot = 0; jump(0, H() * 0.2); }
        if (m.t <= 0) m.done = true;
        break;
      case "peek":
        if (m.phase === "go") {
          if (Math.abs(m.target - p.x) < 30) { m.phase = "hide"; m.t = 1.3; }
          else boundToward(m.target, H() * 0.1, 420);
        } else if (m.phase === "hide") {
          p.squash = -0.24;                       // crouch down, hiding
          m.t -= dt;
          if (m.t <= 0) { m.phase = "boo"; say("Boo! 😄", 1500); jump(pick([-1, 1]) * 90, H() * 0.34, true); }
        } else if (p.grounded) m.done = true;
        break;
    }
  }

  /* ---------- click: laf diye chain dhore jhule tan ---------- */
  let busy = false;
  function knobPos() {
    const sr = scene.getBoundingClientRect();
    const kr = chain.querySelector("i").getBoundingClientRect();
    return { x: kr.left - sr.left + kr.width / 2, fromBottom: sr.bottom - (kr.top + kr.height / 2) };
  }
  function pullChain() {
    if (busy) return;
    if (reduced) { chain.click(); return; }
    busy = true;
    ball.on = false; ballEl.classList.remove("show");
    fly.on = false; sparkEl.classList.remove("show");
    say("Light jalai! 💡", 2400);
    setMode({ name: "chain", phase: "approach" });
  }
  function updateChain(dt) {
    const m = mode, knob = knobPos();
    const grabX = clampX(knob.x - pw() * 0.66);   // top-right of putul at knob
    if (m.phase === "approach") {
      if (p.grounded && Math.abs(grabX - p.x) < 26) { m.phase = "crouch"; m.t = 0.34; p.face = 1; }
      else boundToward(grabX, rnd(H() * 0.08, H() * 0.15), 560);
    } else if (m.phase === "crouch") {
      p.squash = -0.26;                            // deep crouch, ready…
      m.t -= dt;
      if (m.t <= 0) {
        const baseBottom = H() - (putul.offsetTop + ph());
        const grabFromBottom = baseBottom + ph() * 0.88;
        m.rise = Math.max(80, knob.fromBottom - grabFromBottom + 14);
        m.grabX = grabX; m.knobX = knob.x;
        p.face = 1;
        jump((grabX - p.x) * 1.4, m.rise);         // BIG jump up to the chain
        say("Dhore fellam! 🙌", 1600);
        m.phase = "jump";
      }
    } else if (m.phase === "jump") {
      if (p.y >= m.rise * 0.94 || (p.vy < 0 && p.y > m.rise * 0.8)) {
        m.phase = "hang"; m.t = 0; m.clicked = false;
        p.vx = p.vy = 0; p.grounded = false;
        chain.classList.add("grabbed");
      } else if (p.grounded) { m.phase = "crouch"; m.t = 0.25; } // missed: try again
    } else if (m.phase === "hang") {
      m.t += dt;
      const swing = Math.sin(m.t * 5.2) * Math.exp(-m.t * 1.1);
      pull = 44 * Math.min(1, m.t / 0.42);         // body weight pulls chain down
      if (m.t > 0.42) pull = 44 + Math.sin((m.t - 0.42) * 9) * 5 * Math.exp(-(m.t - 0.42) * 2);
      p.x = m.grabX + swing * 40;
      p.y = m.rise - pull + Math.abs(swing) * 12;
      p.rot = swing * 15;
      p.squash = 0.09;                             // stretched while hanging
      if (!m.clicked && m.t >= 0.46) {             // chain pulled far enough!
        m.clicked = true;
        chain.click();                             // lamp toggle + sound + vibration
        sparkles(m.knobX, knob.fromBottom);
      }
      if (m.t >= 1.25) {                           // let go, drop with a push
        chain.classList.remove("grabbed");
        pullV = -260;                              // chain springs back up
        p.vx = -170; p.vy = -40; p.grounded = false; p.face = -1; p.rot = 0;
        m.phase = "fall";
        const on = panel.classList.contains("lamp-on");
        say(on ? "Light jole gelo! ✨" : "Light off! 🌙", 2200);
      }
    } else if (m.phase === "fall") {
      if (p.grounded) { m.phase = "celebrate"; m.jumps = 2; p.cooldown = 0.12; }
    } else if (m.phase === "celebrate") {
      if (p.grounded && p.cooldown <= 0) {
        if (m.jumps-- > 0) jump(pick([-1, 1]) * rnd(40, 110), H() * rnd(0.2, 0.3), m.jumps === 0);
        else { busy = false; setMode(null); }
      }
    }
  }

  /* ---------- physics step ---------- */
  function step(dt) {
    p.cooldown = Math.max(0, p.cooldown - dt);

    if (mode && mode.name === "chain") updateChain(dt);
    else updateMode(dt);

    const hanging = mode && mode.name === "chain" && mode.phase === "hang";
    if (!p.grounded && !hanging) {
      p.vy -= G * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < 4) { p.x = 4; p.vx = Math.abs(p.vx) * 0.55; p.face = 1; }
      if (p.x > W() - pw() - 4) { p.x = W() - pw() - 4; p.vx = -Math.abs(p.vx) * 0.55; p.face = -1; }
      if (p.y <= 0) {                              // landing!
        const impact = -p.vy;
        p.y = 0; p.vy = 0; p.vx = 0; p.grounded = true; p.spin = 0; p.rot = 0;
        p.squash = -Math.min(0.3, 0.1 + impact / 3800);
        p.squashV = 0;
        dust(p.x + pw() / 2, impact > 950);
        onLand(impact);
      }
    }

    /* squash & stretch spring (jelly kid body) */
    if (!hanging && !(mode && ((mode.name === "peek" && mode.phase === "hide") ||
        (mode.name === "chain" && mode.phase === "crouch")))) {
      const k = 210, damp = 13;
      p.squashV += (-k * p.squash - damp * p.squashV) * dt;
      p.squash += p.squashV * dt;
    }

    /* rotation: lean into flight / spin / grounded wobble */
    if (!hanging) {
      if (!p.grounded && p.spin) p.rot += p.spinDir * 560 * dt;
      else if (!p.grounded) p.rot += ((Math.max(-16, Math.min(16, p.vx / 26))) - p.rot) * Math.min(1, dt * 9);
      else if (!(mode && mode.name === "wave")) p.rot *= Math.max(0, 1 - dt * 10);
    }

    /* ball physics: bounce, roll, wall rebound */
    if (ball.on) {
      ball.vy -= G * 0.92 * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.x < 4) { ball.x = 4; ball.vx = Math.abs(ball.vx) * 0.78; }
      if (ball.x > W() - 50) { ball.x = W() - 50; ball.vx = -Math.abs(ball.vx) * 0.78; }
      if (ball.y <= 0) {
        ball.y = 0;
        if (Math.abs(ball.vy) > 170) { ball.vy = -ball.vy * 0.74; dust(ball.x + 23, false); }
        else { ball.vy = 0; ball.vx *= Math.max(0, 1 - dt * 1.6); }
      }
      ball.rot += (ball.vx / 23) * dt * 57.3;
      const sq = ball.y === 0 && Math.abs(ball.vx) > 60 ? 0.92 : 1;
      ballEl.style.transform = `translate3d(${ball.x}px,${-ball.y}px,0) rotate(${ball.rot}deg) scale(1,${sq})`;
    }

    /* butterfly wander */
    if (fly.on) {
      fly.t -= dt;
      if (fly.t <= 0) { fly.t = rnd(0.9, 1.6); fly.tx = randX(); fly.ty = H() * rnd(0.42, 0.66); }
      fly.x += (fly.tx - fly.x) * Math.min(1, dt * 1.7);
      fly.y += (fly.ty - fly.y) * Math.min(1, dt * 1.7);
      const bob = Math.sin(performance.now() / 130) * 9;
      sparkEl.style.transform = `translate3d(${fly.x}px,${-(fly.y + bob)}px,0) scaleX(${fly.tx >= fly.x ? 1 : -1})`;
    }

    /* chain spring-back after release */
    if (!hanging && (pull !== 0 || pullV !== 0)) {
      pullV += (-260 * pull - 9 * pullV) * dt;
      pull += pullV * dt;
      if (Math.abs(pull) < 0.4 && Math.abs(pullV) < 6) { pull = 0; pullV = 0; }
    }
    chain.style.setProperty("--pull", pull.toFixed(1) + "px");

    spriteStep(dt);
    render();
  }


  /* ---------- video sprite frames (user putul video, 97 frames @12fps) ---------- */
  const SPR = { cols: 8, rows: 13, total: 97, fps: 12, t: 0, idx: -1 };
  function setFrame(i) {
    i = Math.max(0, Math.min(SPR.total - 1, i | 0));
    if (i === SPR.idx || !img) return;
    SPR.idx = i;
    const col = i % SPR.cols, row = (i / SPR.cols) | 0;
    img.style.backgroundPosition =
      (col / (SPR.cols - 1) * 100) + "% " + (row / (SPR.rows - 1) * 100) + "%";
  }
  function spriteStep(dt) {
    const hanging = mode && mode.name === "chain" && mode.phase === "hang";
    const crouching = mode && ((mode.name === "chain" && mode.phase === "crouch") ||
      (mode.name === "peek" && mode.phase === "hide"));
    if (hanging) { setFrame(93); return; }          // dui haat upore, chain dhora
    if (crouching) { setFrame(84); return; }        // jhuke bosha, laf er prostuti
    SPR.t += dt * SPR.fps * (p.grounded ? 1 : 1.35);
    if (!p.grounded) {                              // laf er somoy haat upore khushi
      setFrame(89 + (Math.floor(SPR.t) % 8));
    } else {                                        // matite bacchar moto nach-khela loop
      setFrame(Math.floor(SPR.t) % 89);
    }
  }

  function render() {
    putul.style.transform = `translate3d(${p.x}px,${-p.y}px,0)`;
    const breathe = p.grounded && Math.abs(p.squash) < 0.02
      ? Math.sin(performance.now() / 420) * 0.012 : 0;
    const sy = 1 + p.squash + breathe;
    const sx = 1 - p.squash * 0.72 - breathe;
    body.style.transform = `rotate(${p.rot}deg) scale(${sx},${sy})`;
    img.style.transform = p.face < 0 ? "scaleX(-1)" : "";
    const shScale = Math.max(0.42, 1 - p.y / 520);
    shadow.style.transform = `translateY(${p.y}px) scale(${shScale},1)`;
    shadow.style.opacity = Math.max(0.25, 0.85 - p.y / 620);
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (document.hidden || !panel.offsetParent) return;   // login done / tab away
    step(dt);
  }

  putul.addEventListener("click", pullChain);
  addEventListener("resize", () => { p.x = clampX(p.x); });
  setFrame(reduced ? 93 : 0);
  render();
  if (!reduced) {
    say("Amake click koro! 💡", 2600);
    setMode(makers.lafalafi());            // shuru thekei lafalafi!
    requestAnimationFrame(frame);
  }
})();
