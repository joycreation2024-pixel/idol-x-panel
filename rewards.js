// Idol X rewards (21 Dec 2026): daily reward + referral + member badge.
// Lightweight and honest: points live on THIS device (localStorage), no
// server/Firestore calls, so the site stays fast. Points are a fun member
// badge system only — they do not buy downloads, credits or anything else.
// A server-verified points/referral system would need Firestore rules +
// backend checks (anti-cheat) and can be added later without changing UI.
(function () {
  const KEY = "idolx-rewards-v1";
  const TIERS = [
    { min: 0, icon: "🥉", name: "Bronze" },
    { min: 100, icon: "🥈", name: "Silver" },
    { min: 300, icon: "🥇", name: "Gold" },
    { min: 700, icon: "👑", name: "VIP" },
  ];
  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) || {};
      return {
        points: Number(s.points) || 0,
        streak: Number(s.streak) || 0,
        lastClaim: String(s.lastClaim || ""),
        code: String(s.code || ""),
        referredBy: String(s.referredBy || ""),
        referralBonus: s.referralBonus === true,
      };
    } catch { return { points: 0, streak: 0, lastClaim: "", code: "", referredBy: "", referralBonus: false }; }
  };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  // Calendar day in Bangladesh time, so the reward resets at local midnight.
  const dayKey = (d = new Date()) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const yesterdayKey = () => dayKey(new Date(Date.now() - 86400000));
  const makeCode = () => "IX-" + Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map(b => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("") +
    Array.from(crypto.getRandomValues(new Uint8Array(2)))
      .map(b => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");
  const tierOf = p => [...TIERS].reverse().find(t => p >= t.min) || TIERS[0];
  const nextTier = p => TIERS.find(t => p < t.min) || null;

  let state = load();
  if (!/^IX-[A-Z2-9]{6}$/.test(state.code)) { state.code = makeCode(); save(state); }

  // Incoming referral link (?ref=IX-XXXXXX): one-time +25 welcome bonus on
  // this device. Own code never counts; bonus can be claimed only once.
  let justReferred = false;
  try {
    const ref = (new URLSearchParams(location.search).get("ref") || "").toUpperCase();
    if (/^IX-[A-Z2-9]{6}$/.test(ref) && ref !== state.code && !state.referralBonus) {
      state.referredBy = ref; state.referralBonus = true; state.points += 25;
      save(state); justReferred = true;
    }
  } catch {}

  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg; el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 3000);
  }
  async function copyText(t) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; } } catch {}
    try {
      const i = document.createElement("textarea");
      i.value = t; i.setAttribute("readonly", "");
      i.style.cssText = "position:fixed;top:0;left:0;width:2px;height:2px;opacity:0";
      document.body.append(i); i.focus(); i.select(); i.setSelectionRange(0, t.length);
      const ok = document.execCommand("copy"); i.remove(); if (ok) return true;
    } catch {}
    return false;
  }

  function renderBadge() {
    const tier = tierOf(state.points);
    const badge = document.querySelector(".member-badge");
    if (badge) badge.textContent = `${tier.icon} ${tier.name.toUpperCase()} · ${state.points} PTS`;
  }
  function render() {
    renderBadge();
    const host = document.getElementById("rewardsCard");
    if (!host) return;
    const tier = tierOf(state.points), next = nextTier(state.points);
    const claimed = state.lastClaim === dayKey();
    const pct = next ? Math.min(100, Math.round(((state.points - tier.min) / (next.min - tier.min)) * 100)) : 100;
    const link = "https://idol-x-panelofficial.pages.dev/?ref=" + state.code;
    host.innerHTML = `
      <div class="eyebrow"><i></i> MEMBER REWARDS</div>
      <h2>Daily <span>Reward</span> 🎁</h2>
      <div class="reward-points"><strong>${state.points}</strong><span>POINTS</span>
        <em class="member-tier tier-${tier.name.toLowerCase()}">${tier.icon} ${tier.name} Member</em></div>
      <div class="reward-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"
        aria-label="${next ? `${state.points} of ${next.min} points to ${next.name}` : "Top member tier reached"}">
        <i style="width:${pct}%"></i></div>
      <p class="reward-note">${next
        ? `Aro <b>${next.min - state.points} points</b> hoile ${next.icon} ${next.name} badge khulbe.`
        : "👑 Top tier — tumi VIP Member!"}
        ${state.streak ? ` · 🔥 ${state.streak} diner streak` : ""}</p>
      <button type="button" class="primary-btn full-btn" id="dailyClaimBtn" ${claimed ? "disabled" : ""}>
        ${claimed ? "✅ Ajker reward neya hoise — kalke abar asho" : "🎁 Ajker +10 Points Nao"}</button>
      <p class="reward-note">Protidin ashle +10 points, 7 diner streak e bonus +50.
        Points ei device ei thake — badge er jonno, download / credit na.</p>
      <div class="referral-box">
        <b>👥 Bondhuke invite koro</b>
        <p class="reward-note">Tomar link diye bondhu ashle se <b>+25 welcome points</b> pabe.</p>
        <div class="referral-row">
          <input id="referralLink" readonly value="${link}" aria-label="Your referral link">
          <button type="button" class="secondary-btn" id="referralCopyBtn">Copy</button>
          <button type="button" class="secondary-btn" id="referralShareBtn">Share</button>
        </div>
        <small class="reward-note">Tomar code: <b>${state.code}</b>${state.referredBy ? ` · Invited by ${state.referredBy}` : ""}</small>
      </div>`;

    host.querySelector("#dailyClaimBtn")?.addEventListener("click", () => {
      state = load();
      const today = dayKey();
      if (state.lastClaim === today) return;
      state.streak = state.lastClaim === yesterdayKey() ? state.streak + 1 : 1;
      let gain = 10;
      if (state.streak % 7 === 0) gain += 50;
      state.points += gain; state.lastClaim = today; save(state);
      toast(`🎁 +${gain} points! Total ${state.points} · ${tierOf(state.points).icon} ${tierOf(state.points).name}`);
      render();
    });
    host.querySelector("#referralCopyBtn")?.addEventListener("click", async () => {
      toast(await copyText(link) ? "Referral link copied ✅" : "Copy hoyni — link ta dhore copy koro");
    });
    host.querySelector("#referralShareBtn")?.addEventListener("click", async () => {
      const text = `IDOL X PANEL e asho 🔥 Free Fire panel, Guild Glory Bot ar mod APK — amar link diye ashle +25 welcome points paba!`;
      if (navigator.share) {
        try { await navigator.share({ title: "IDOL X PANEL", text, url: link }); return; } catch {}
      }
      const wa = "https://wa.me/?text=" + encodeURIComponent(text + " " + link);
      window.open(wa, "_blank", "noopener");
    });
  }

  render();
  addEventListener("storage", e => { if (e.key === KEY) { state = load(); render(); } });
  if (justReferred) setTimeout(() => toast("🎉 Welcome bonus +25 points!"), 600);
})();
