/* IDOL X admin putul — plays in the lamp room; click = runs to chain, pulls, light toggles. */
(() => {
  const panel = document.getElementById("loginPanel");
  const scene = panel && panel.querySelector(".lamp-scene");
  const putul = document.getElementById("putul");
  const chain = document.getElementById("lampChain");
  if (!panel || !scene || !putul || !chain) return;
  const body = putul.querySelector(".putul-body");
  const img = putul.querySelector("img");
  const bubble = putul.querySelector(".putul-bubble");
  const ball = scene.querySelector(".putul-ball");
  const spark = scene.querySelector(".putul-spark");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let x = 0;              // current translateX (px, from left anchor)
  let token = 0;          // cancels the running activity
  let busy = false;       // chain-pull sequence running
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const W = () => scene.clientWidth;
  const H = () => scene.clientHeight;
  const S = () => Math.max(.8, Math.min(1.6, H()/560)); // scale motion to room height
  const pw = () => putul.offsetWidth;
  const floorY = 0;
  const clampX = (v) => Math.max(6, Math.min(W() - pw() - 6, v));
  const randX = () => clampX(10 + Math.random() * (W() - pw() - 20));

  function say(text, ms = 1800) {
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(say.t);
    say.t = setTimeout(() => bubble.classList.remove("show"), ms);
  }
  function face(dir) { img.style.transform = dir < 0 ? "scaleX(-1)" : ""; }

  /* Move horizontally with a running bob; resolves false if interrupted. */
  async function runTo(target, speed = 0.32, my) {
    target = clampX(target);
    const dist = Math.abs(target - x);
    if (dist < 4) return true;
    face(target > x ? 1 : -1);
    putul.classList.add("running");
    const dur = Math.max(320, dist / (speed * S()));
    const anim = putul.animate(
      [{ transform: `translate3d(${x}px,${floorY}px,0)` },
       { transform: `translate3d(${target}px,${floorY}px,0)` }],
      { duration: dur, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" });
    try { await anim.finished; } catch (e) { return false; }
    if (my !== token) return false;
    x = target;
    putul.style.transform = `translate3d(${x}px,${floorY}px,0)`;
    anim.cancel();
    putul.classList.remove("running");
    return true;
  }

  /* One squash-and-stretch hop in place (or drifting dx). */
  async function hop(height = 34, dx = 0, my, dur = 460) { height *= S(); dx *= S(); dur *= 1.12;
    const from = x, to = clampX(x + dx);
    if (dx) face(dx > 0 ? 1 : -1);
    const anim = putul.animate([
      { transform: `translate3d(${from}px,0,0) scale(1.12,.86)`, offset: 0 },
      { transform: `translate3d(${(from + to) / 2}px,${-height}px,0) scale(.94,1.08)`, offset: .45 },
      { transform: `translate3d(${to}px,0,0) scale(1.14,.84)`, offset: .82 },
      { transform: `translate3d(${to}px,0,0) scale(1,1)`, offset: 1 },
    ], { duration: dur, easing: "ease-out", fill: "forwards" });
    try { await anim.finished; } catch (e) { return false; }
    if (my !== token) return false;
    x = to;
    putul.style.transform = `translate3d(${x}px,0,0)`;
    anim.cancel();
    return true;
  }

  const acts = {
    async run(my) { say("Dourai! 🏃", 1200); if (await runTo(randX(), .34, my)) await runTo(randX(), .34, my); },
    async wave(my) {
      putul.classList.add("waving"); say("Hi hi! 👋", 2400);
      await wait(2600); putul.classList.remove("waving");
    },
    async ballPlay(my) {
      say("Bol kheli! ⚽", 1600);
      ball.classList.add("show");
      let bx = clampX(x + (x < W() / 2 ? 90 : -110));
      const place = (v, y = 0) => { ball.style.transform = `translate3d(${v}px,${y}px,0)`; };
      place(bx);
      for (let kick = 0; kick < 3 && my === token; kick++) {
        if (!(await runTo(bx + (bx > x ? -pw() * .55 : pw() * .55), .36, my))) break;
        putul.classList.add("kicking");
        const dir = bx >= x ? 1 : -1;
        const to = clampX(bx + dir * (70 + Math.random() * 70));
        const fly = ball.animate([
          { transform: `translate3d(${bx}px,0,0) rotate(0deg)` },
          { transform: `translate3d(${(bx + to) / 2}px,${-120*S()}px,0) rotate(${dir * 260}deg)`, offset: .5 },
          { transform: `translate3d(${to}px,0,0) rotate(${dir * 520}deg)`, offset: .82 },
          { transform: `translate3d(${to + dir * 14}px,${-22*S()}px,0) rotate(${dir * 600}deg)`, offset: .92 },
          { transform: `translate3d(${to + dir * 20}px,0,0) rotate(${dir * 640}deg)` },
        ], { duration: 720, easing: "cubic-bezier(.3,.6,.4,1)", fill: "forwards" });
        await wait(180); putul.classList.remove("kicking");
        try { await fly.finished; } catch (e) { break; }
        bx = clampX(to + dir * 20); place(bx); fly.cancel();
        if (kick === 1) say("Goal! 🎉", 1400);
      }
      ball.classList.remove("show");
    },
    async dance(my) {
      putul.classList.add("dancing"); say("Nachi nachi! 🎵", 2400);
      await wait(3000); putul.classList.remove("dancing");
    },
    async chase(my) {
      spark.classList.add("show"); say("Projapoti! 🦋", 1800);
      for (let i = 0; i < 3 && my === token; i++) {
        const sx = randX();
        spark.animate([{ transform: spark.style.transform || "translate3d(40px,-160px,0)" },
          { transform: `translate3d(${sx}px,${-(150 + Math.random() * 90) * S()}px,0)` }],
          { duration: 900, easing: "ease-in-out", fill: "forwards" });
        spark.style.transform = `translate3d(${sx}px,${-190*S()}px,0)`;
        if (!(await runTo(sx - pw() / 3, .3, my))) break;
        await hop(40, 0, my, 420);
      }
      spark.classList.remove("show");
    },
    async hops(my) {
      say("Lafai! 🐰", 1400);
      const dir = x < W() / 2 ? 1 : -1;
      for (let i = 0; i < 4 && my === token; i++) if (!(await hop(38, dir * 34, my))) break;
    },
    async peek(my) {
      if (!(await runTo(W() / 2 - pw() / 2, .3, my))) return;
      putul.classList.add("peeking"); say("Lukailam! 🙈", 2000);
      await wait(1500);
      putul.classList.remove("peeking"); say("Boo! 😄", 1400);
      await hop(30, 0, my);
    },
    async sleepy(my) {
      putul.classList.add("sleepy"); say("Ektu ghumai… 💤", 2600);
      await wait(3200); putul.classList.remove("sleepy");
      await hop(26, 0, my);
    },
  };

  async function loop() {
    const names = Object.keys(acts);
    let last = "";
    while (!busy) {
      const my = token;
      let name;
      do { name = names[Math.floor(Math.random() * names.length)]; } while (name === last);
      last = name;
      try { await acts[name](my); } catch (e) { /* interrupted */ }
      putul.classList.remove("running", "waving", "dancing", "peeking", "sleepy", "kicking");
      if (my !== token) return;
      await wait(500 + Math.random() * 900);
    }
  }

  /* Click: drop everything, run to the chain, jump, pull it, light toggles. */
  async function pullChain() {
    if (busy) return;
    busy = true;
    const my = ++token;
    try { const m = new DOMMatrixReadOnly(getComputedStyle(putul).transform); x = clampX(m.e); } catch (e) {}
    putul.getAnimations().forEach((a) => a.cancel());
    putul.style.transform = `translate3d(${x}px,0,0)`;
    ball.classList.remove("show"); spark.classList.remove("show");
    putul.classList.remove("waving", "dancing", "peeking", "sleepy", "kicking");
    say("Light jalai! 💡", 2200);
    const chainX = W() / 2 + 60 + 14;               // chain knob centre
    await runTo(chainX - pw() * .72, .42, my);
    face(1);
    /* jump up and grab the knob, hang a beat, pull down */
    const grab = putul.animate([
      { transform: `translate3d(${x}px,0,0) scale(1.12,.86)`, offset: 0 },
      { transform: `translate3d(${x + 8}px,${-128*S()}px,0) scale(.95,1.07) rotate(4deg)`, offset: .38 },
      { transform: `translate3d(${x + 8}px,${-118*S()}px,0) scale(1,1) rotate(2deg)`, offset: .55 },
      { transform: `translate3d(${x + 8}px,${-42*S()}px,0) scale(.97,1.05) rotate(-2deg)`, offset: .8 },
      { transform: `translate3d(${x + 8}px,0,0) scale(1.14,.84)`, offset: .93 },
      { transform: `translate3d(${x + 8}px,0,0) scale(1,1)`, offset: 1 },
    ], { duration: 1080, easing: "ease-out", fill: "forwards" });
    await wait(480);
    chain.click();                                   // existing lamp toggle + sound
    try { await grab.finished; } catch (e) {}
    x = clampX(x + 8);
    putul.style.transform = `translate3d(${x}px,0,0)`;
    grab.cancel();
    const on = panel.classList.contains("lamp-on");
    say(on ? "Light jole gelo! ✨" : "Light off! 🌙", 2200);
    await hop(36, -30, my); await hop(30, 0, my);
    busy = false;
    loop();
  }

  putul.addEventListener("click", pullChain);
  x = clampX(W() * .16);
  putul.style.transform = `translate3d(${x}px,0,0)`;
  if (!reduced) { say("Amake click koro! 💡", 2600); setTimeout(loop, 900); }
})();
