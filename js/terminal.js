// Vault Terminal: mobile-first live vault & 12-agent control app matching the reference screens.
// Supports both live server/vault-service.js (Airwallex Production) and local encrypted ledger mode.
(() => {
  "use strict";
  const { esc } = U;
  const P = () => Payouts;
  const cur = () => (S.cur || P().cur() || "AUD").toUpperCase();
  const fmt = (c, code) => {
    const k = (code || cur()).toUpperCase();
    const sym = { AUD: "A$", USD: "$", GBP: "£", EUR: "€", SGD: "S$", PKR: "Rs " }[k] || "";
    const n = (Number(c) || 0) / 100;
    const s = Math.abs(n).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? "-" : "") + (sym ? sym + s : s + " " + k);
  };
  const S = {
    screen: "vault",
    locked: false, // opens directly into Vault Terminal; tap Lock or enable auto-lock in Agents & Security
    hide: false,
    cur: "AUD",
    rail: "payid",
    idType: "email",
    limitMode: "floor", // "floor" | "ceiling"
    limitVal: 15000,
    warnCross: true,
    payAmt: "",
    payTo: "",
    payName: "",
    payBsb: "",
    payAcc: "",
    paySwift: "",
    payRef: "",
    cardReveal: false,
    q: "",
    f1: "all", // rail filter
    f2: "all", // status filter
    f3: "30",  // date filter
    open: "",
    draft: null,
    idle: Date.now(),
    tick: null,
    msg: ""
  };
  const CK = "vt.cred", OK = "vt.opts";
  const opts = () => ({ bio: true, timeout: 5, freeze: false, limit: 100000, cardLast4: "1937", requireLockOnStart: false, ...Store.get(OK, {}) });
  const setOpts = o => Store.set(OK, { ...opts(), ...o });
  let root = null;

  // ---------- device unlock (WebAuthn + PIN fallback) ----------
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const canBio = async () => {
    try {
      return !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch { return false; }
  };
  async function enroll() {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "Vault Terminal" },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "owner", displayName: "Vault Owner" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
        timeout: 60000
      }
    });
    Store.set(CK, b64(cred.rawId));
    Core.Audit.log("security", "Vault Terminal: device unlock set up");
  }
  async function verifyDevice() {
    const id = Store.get(CK, null);
    if (!id || !opts().bio) return null;
    try {
      await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{ type: "public-key", id: unb64(id) }],
          userVerification: "required",
          timeout: 60000
        }
      });
      return true;
    } catch { return false; }
  }
  async function prove(why) {
    const d = await verifyDevice();
    if (d === true) return true;
    if (d === false) return false;
    if (Lock.enabled()) {
      const pin = await U.form(why || "Enter your PIN", [{ key: "pin", label: "App PIN", type: "password", required: true }], {}, { submit: "Confirm" });
      return !!pin && await Lock.verify(pin.pin);
    }
    const v = await U.form("Set a PIN for the vault", [{ key: "pin", label: "Choose a PIN (4 digits or more)", type: "password", required: true }], {}, { submit: "Save PIN" });
    if (!v || String(v.pin).length < 4) return false;
    await Lock.set(v.pin);
    return true;
  }

  function lockNow() { S.locked = true; S.cardReveal = false; S.msg = ""; render(); }
  function touch() { S.idle = Date.now(); }
  function lockCountdown() {
    const mins = opts().timeout || 0;
    if (!mins) return "unlocked";
    const rem = Math.max(0, mins * 60000 - (Date.now() - S.idle));
    const m = String(Math.floor(rem / 60000)).padStart(2, "0");
    const s = String(Math.floor((rem % 60000) / 1000)).padStart(2, "0");
    return `locks in ${m}:${s}`;
  }
  function startTimer() {
    clearInterval(S.tick);
    S.tick = setInterval(() => {
      if (!root || root.offsetParent === null) return;
      if (!S.locked) {
        const pill = root.querySelector("#vtLockCountdown");
        if (pill) pill.textContent = LV() ? `Live vault · ${lockCountdown()}` : `Vault unlocked · ${lockCountdown()}`;
        if (opts().timeout && Date.now() - S.idle > opts().timeout * 60000) lockNow();
        if (LV() && ["vault", "tracker"].includes(S.screen) && !document.querySelector("dialog[open]") && Date.now() % 10000 < 1000) {
          LV().refresh().then(render);
        }
      }
    }, 1000);
  }

  // ---------- icons ----------
  const ico = (d, size = 21, sw = 1.8) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const CHECK_SVG = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg>`;
  const FP_SVG = (s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 11v3a6 6 0 0 1-1 3M8 14v-3a4 4 0 0 1 8 0v1M5 12v-1a7 7 0 0 1 14 0v1M16 15a10 10 0 0 1-1 4M8.5 18c.5-1 .5-2 .5-3"/></svg>`;
  const NAV = [
    ["vault", "Vault", "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"],
    ["pay", "Pay", "M3 11l18-8-8 18-2-8z"],
    ["card", "Card", "M3 6h18v12H3zM3 10h18"],
    ["tracker", "Tracker", "M5 7h14M5 12h14M5 17h14"],
    ["agents", "Agents", "M6 9h12v9H6zM12 5v4M9.5 13.5h.01M14.5 13.5h.01"]
  ];

  // ---------- live service detection ----------
  const LV = () => (window.VaultService && VaultService.S && VaultService.S.data && VaultService.S.secret) ? VaultService : null;
  const isLiveMode = () => {
    const lv = LV();
    if (lv) return lv.S.data.status.mode === "live" && !lv.S.data.status.provider_sandbox;
    return P().rail().mode === "live";
  };
  const modeBadge = () => {
    const lv = LV();
    if (lv) {
      const s = lv.S.data.status;
      if (s.provider_sandbox) return `<button class="vt-mode" data-t="lv-connect-modal" title="Connected to Airwallex Sandbox">Sandbox</button>`;
      if (s.mode === "live") return `<button class="vt-mode live" data-t="lv-connect-modal" title="Connected to Live Account">Live account</button>`;
      return `<button class="vt-mode sim" data-t="lv-connect-modal">Simulator</button>`;
    }
    const m = P().rail().mode;
    if (m === "live") return `<button class="vt-mode live" data-t="lv-connect-modal" title="Tap to connect live bank service">Live · Connect</button>`;
    if (m === "sandbox") return `<button class="vt-mode" data-t="lv-connect-modal">Sandbox</button>`;
    return `<button class="vt-mode sim" data-t="lv-connect-modal">Simulator</button>`;
  };
  const lmoney = c => LV() ? LV().money(c) : fmt(c);
  const LSTATE = {
    AWAITING_APPROVAL: ["Initiated", "amber"],
    AWAITING_MANUAL_SEND: ["Initiated", "amber"],
    PENDING_GATEWAY: ["Processing", "blue"],
    SETTLED: ["Cleared", "ok"],
    FAILED_REVERSED: ["Flagged", "red"],
    REJECTED: ["Flagged", "red"],
    EXPIRED: ["Flagged", "red"],
    RETURNED: ["Flagged", "red"]
  };
  const STATE = {
    INITIATED: ["Initiated", "blue"],
    PENDING_RAIL: ["Processing", "blue"],
    SETTLED: ["Cleared", "ok"],
    FAILED: ["Flagged", "amber"],
    RETURNED: ["Flagged", "amber"]
  };
  const tag = (t, k) => `<span class="vt-tag ${k || ""}">${esc(t)}</span>`;
  const shortDate = ms => ms ? new Date(ms).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "";
  const shortTime = ms => ms ? new Date(ms).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "";

  function head(title, back = true) {
    return `<div class="vt-head">${back ? `<button class="vt-ico" data-t="go" data-s="vault" aria-label="Back">${ico("M15 18l-6-6 6-6", 20, 2.2)}</button>` : ""}<div class="vt-head-title">${esc(title)}</div>${modeBadge()}</div>`;
  }

  async function openLiveConnectModal() {
    const savedUrl = Store.get("vsvc.url", "http://127.0.0.1:8787");
    const lv = LV();
    const v = await U.form(
      lv ? "Live account connection" : "Connect live Vault account",
      [
        { key: "url", label: "Vault service URL (production)", placeholder: "http://127.0.0.1:8787", required: true },
        { key: "secret", label: "ADMIN_SECRET (kept in memory only)", type: "password", placeholder: "Paste from server/airwallex-production.env", required: true }
      ],
      { url: lv ? (VaultService.S.url || savedUrl) : savedUrl, secret: "" },
      { submit: lv ? "Reconnect" : "Connect live" }
    );
    if (!v) return;
    Store.set("vsvc.url", v.url.trim());
    VaultService.S.url = v.url.trim();
    VaultService.S.secret = v.secret.trim();
    await VaultService.refresh();
    if (VaultService.S.error) {
      U.toast(VaultService.S.error);
    } else {
      U.toast("Connected to live Vault service.");
      P().saveRail({ ...P().rail(), mode: "live" });
    }
    render();
  }

  // ---------- Lock screen ----------
  function lockScreen() {
    return `<div class="vt-lock">
      <div class="vt-shield">${ico("M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", 32, 1.7)}</div>
      <h1>Vault Terminal</h1>
      <p class="muted" style="max-width:290px">Vault is locked. Live balances, cards and drafts stay hidden until you verify.</p>
      <button class="vt-fp" data-t="unlock" aria-label="Touch to unlock">${FP_SVG(66)}</button>
      <b>Touch to unlock</b>
      <div class="muted small">Auto-locks after ${opts().timeout || "never"} ${opts().timeout ? "minutes idle" : ""}</div>
      ${S.msg ? `<div class="vt-err">${esc(S.msg)}</div>` : ""}
      <button class="vt-ghost" data-t="pin" style="margin-top:auto">${Store.get(CK, null) ? "Use app PIN instead" : "Unlock with app PIN"}</button>
    </div>`;
  }

  // ---------- Screen 1: Vault Terminal ----------
  function vaultScreen() {
    const lv = LV();
    const hide = S.hide;
    if (lv) {
      const d = lv.S.data, s = d.status;
      const cap = s.reserve_ceiling_cents || 0;
      const used = cap ? Math.min(100, (100 * s.balance_cents / cap)) : 0;
      const usedStr = used.toFixed(1);
      const headroom = cap ? Math.max(0, cap - s.balance_cents) : 0;
      const need = d.transfers.filter(t => t.direction === "OUTBOUND" && t.status === "AWAITING_APPROVAL");
      const accs = Finance.accounts().filter(a => !a.archived).slice(0, 4);
      const balLabel = s.provider_sandbox ? "Sandbox vault balance" : s.mode === "live" ? "Live account balance" : "Reserve balance";
      const subLine = `${s.mode === "live" && !s.provider_sandbox ? "Live synced" : "Synced"} · ${new Date(s.updated_at).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false })} · ${s.provider ? esc(s.provider) : "vault service"}`;
      return `
        <div class="vt-top">
          <div class="row" style="gap:6px"><button class="vt-ico" data-t="menu" aria-label="Menu">${ico("M4 7h16M4 12h16M4 17h16", 18, 2)}</button><span class="vt-pill"><span class="vt-dot"></span><span id="vtLockCountdown">Live · ${lockCountdown()}</span></span></div>
          <div class="row">
            <button class="vt-ico" data-t="lock" aria-label="Lock now">${ico("M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z", 18)}</button>
            <button class="vt-ico" data-t="notif" aria-label="Alerts">${ico("M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0", 18)}${need.length ? `<span class="vt-ndot"></span>` : ""}</button>
          </div>
        </div>
        <div class="vt-head">
          <h2>Vault Terminal</h2>
          ${modeBadge()}
        </div>
        ${s.circuit_breaker_frozen ? `<div class="vt-warn red"><div><b>Vault is frozen.</b> All new payouts are blocked.</div><button class="vt-link" data-t="lv-open">Controls</button></div>` : ""}
        <div class="vt-card vt-hero">
          <div class="row between">
            <span class="muted">${balLabel}</span>
            <button class="vt-cur" data-t="cur">${esc(s.currency)} ▾</button>
          </div>
          <div class="vt-big">${hide ? "••••••" : lmoney(s.balance_cents)}</div>
          <div class="muted small">${subLine}</div>
          ${cap ? `<div class="vt-bar"><i style="width:${Math.min(100, Math.max(0, used))}%"></i></div>` : ""}
          <div class="row between">
            <div>
              <b style="font-size:14px">${cap ? "Ceiling " + lmoney(cap) : "No ceiling set"}</b>
              <div class="muted small">${cap ? `${hide ? "••••" : lmoney(headroom)} headroom · ${usedStr}% used` : `${hide ? "••••" : lmoney(s.max_spendable_now_cents)} spendable now`}</div>
            </div>
            <button class="vt-btn" data-t="lv-open">${cap ? "Edit ceiling" : "Set ceiling"}</button>
          </div>
        </div>
        <div class="vt-actions">
          <button class="vt-act main" data-t="go" data-s="pay">${ico("M3 11l18-8-8 18-2-8z", 21, 2)}<span>Send / Pay</span></button>
          <button class="vt-act" data-t="log">${ico("M12 5v14M5 12h14", 21, 2)}<span>Add / Log</span></button>
          <button class="vt-act" data-t="rules">${ico("M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6", 19, 1.9)}<span>Ceiling rules</span></button>
          <button class="vt-act" data-t="go" data-s="tracker">${ico("M3 12h4l3-7 4 14 3-7h4", 20, 1.9)}<span>Activity</span></button>
        </div>
        <div class="row between" style="margin-top:4px">
          <h3>Accounts and buckets</h3>
          <button class="vt-link" data-t="hide">${hide ? "Show balances" : "Hide balances"}</button>
        </div>
        <div class="vt-grid">
          ${accs.map(a => `<div class="vt-mini"><b>${esc(a.name)}</b><div class="muted small">${esc(a.location || a.type)}</div><div class="vt-amt">${hide ? "••••" : fmt(Math.round(Finance.balance(a.id) * 100), a.currency)}</div><div class="muted small" style="margin-top:4px">Live · synced</div></div>`).join("")}
        </div>
        ${need.length ? `<div class="vt-warn amber"><div><b>${need.length} payout${need.length > 1 ? "s" : ""} awaiting your signature</b><div class="small" style="opacity:.85;margin-top:2px">${lmoney(need[0].amount_cents)} · ${esc(need[0].rail || "PayID")} · ${esc(need[0].label || "")}</div></div><button class="vt-link" data-t="lv-open-tx" data-id="${need[0].tx_id}">Review</button></div>` : ""}
      `;
    }

    // Local / awaiting live service connection
    const st = P().status();
    const r = P().rail();
    const cap = st.reserve_ceiling_cents || 0;
    const bal = st.balance_cents || 0;
    const used = cap ? Math.min(100, (100 * bal / cap)) : 0;
    const usedStr = used.toFixed(1);
    const headroom = cap ? Math.max(0, cap - bal) : 0;
    const drafts = P().transfers().filter(t => t.state === "INITIATED");
    const firstDraft = drafts[0];
    const accs = Finance.accounts().filter(a => !a.archived).slice(0, 4);
    const isLive = r.mode === "live";

    return `
      <div class="vt-top">
        <div class="row" style="gap:6px"><button class="vt-ico" data-t="menu" aria-label="Menu">${ico("M4 7h16M4 12h16M4 17h16", 18, 2)}</button><span class="vt-pill"><span class="vt-dot"></span><span id="vtLockCountdown">Unlocked · ${lockCountdown()}</span></span></div>
        <div class="row">
          <button class="vt-ico" data-t="lock" aria-label="Lock now">${ico("M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z", 18)}</button>
          <button class="vt-ico" data-t="notif" aria-label="Alerts">${ico("M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0", 18)}${drafts.length || isLive ? `<span class="vt-ndot"></span>` : ""}</button>
        </div>
      </div>
      <div class="vt-head">
        <h2>Vault Terminal</h2>
        ${modeBadge()}
      </div>
      ${r.frozen ? `<div class="vt-warn red"><div><b>Vault is frozen.</b> No new payouts allowed.</div><button class="vt-link" data-t="unfreeze">Unfreeze</button></div>` : ""}
      <div class="vt-card vt-hero">
        <div class="row between">
          <span class="muted">${isLive ? "Live account reserve" : "Reserve ledger"}</span>
          <button class="vt-cur" data-t="cur">${esc(cur())} ▾</button>
        </div>
        <div class="vt-big">${hide ? "••••••" : fmt(bal)}</div>
        <div class="muted small">${isLive ? `Live mode active · <button class="vt-link" data-t="lv-connect-modal" style="padding:0;font-size:12.5px">connect Airwallex server</button>` : "Updated from ledger"}</div>
        ${cap ? `<div class="vt-bar"><i style="width:${Math.min(100, Math.max(0, used))}%"></i></div>` : `<div class="vt-bar"><i style="width:0%"></i></div>`}
        <div class="row between">
          <div>
            <b style="font-size:14px">${cap ? "Ceiling " + fmt(cap) : "No ceiling set"}</b>
            <div class="muted small">${cap ? `${hide ? "••••" : fmt(headroom)} headroom · ${usedStr}% used` : "Tap to set reserve ceiling"}</div>
          </div>
          <button class="vt-btn" data-t="ceiling">${cap ? "Edit ceiling" : "Set ceiling"}</button>
        </div>
      </div>
      <div class="vt-actions">
        <button class="vt-act main" data-t="go" data-s="pay">${ico("M3 11l18-8-8 18-2-8z", 21, 2)}<span>Send / Pay</span></button>
        <button class="vt-act" data-t="log">${ico("M12 5v14M5 12h14", 21, 2)}<span>Add / Log</span></button>
        <button class="vt-act" data-t="rules">${ico("M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6", 19, 1.9)}<span>Ceiling rules</span></button>
        <button class="vt-act" data-t="go" data-s="tracker">${ico("M3 12h4l3-7 4 14 3-7h4", 20, 1.9)}<span>Activity</span></button>
      </div>
      <div class="row between" style="margin-top:4px">
        <h3>Accounts and buckets</h3>
        <button class="vt-link" data-t="hide">${hide ? "Show balances" : "Hide balances"}</button>
      </div>
      <div class="vt-grid">
        ${accs.map(a => `<div class="vt-mini"><b>${esc(a.name)}</b><div class="muted small">${esc(a.location || a.type)}</div><div class="vt-amt">${hide ? "••••" : fmt(Math.round(Finance.balance(a.id) * 100), a.currency)}</div><div class="muted small" style="margin-top:4px">${isLive ? "Live ledger" : "Logged today"}</div></div>`).join("") || `<div class="muted small">No accounts yet. Tap Add / Log.</div>`}
      </div>
      ${firstDraft ? `<div class="vt-warn amber"><div><b>${drafts.length} draft${drafts.length > 1 ? "s" : ""} awaiting your signature</b><div class="small" style="opacity:.85;margin-top:2px">${fmt(firstDraft.amountCents)} · ${firstDraft.destType === "payid" ? "PayID" : "BSB"} · ${esc(firstDraft.name)}</div></div><button class="vt-link" data-t="review" data-id="${firstDraft.id}">Review</button></div>` : ""}
    `;
  }

  // ---------- Screen 2: New payment ----------
  function payScreen() {
    const lv = LV();
    const st = lv ? lv.S.data.status : P().status();
    const liveBalCents = st.balance_cents || 0;
    const payAmtNum = Number(S.payAmt) || 0;
    const payCents = Math.round(payAmtNum * 100);
    const afterCents = liveBalCents - payCents;
    const limCents = Math.round((Number(S.limitVal) || 0) * 100);
    const sliderMax = Math.max(50000, Math.round(liveBalCents / 100) + 10000, S.limitVal);
    const checkDiff = S.limitMode === "floor" ? afterCents - limCents : limCents - payCents;
    const passed = payCents <= 0 ? (S.limitMode === "floor" ? liveBalCents >= limCents : true) : checkDiff >= 0;
    const railLabel = S.rail === "payid" ? "PayID" : S.rail === "bsb" ? "BSB & Account" : "SWIFT";
    const recipients = lv ? lv.S.data.recipients : [];

    return `${head("New payment", true)}
      ${st.circuit_breaker_frozen ? `<div class="vt-warn red"><div><b>Vault is frozen.</b> Payments are blocked.</div></div>` : ""}
      <div class="vt-card">
        <h3>Your manual limit</h3>
        <div class="vt-seg">
          <button class="${S.limitMode === "floor" ? "on" : ""}" data-t="lmode" data-v="floor">Reserve floor</button>
          <button class="${S.limitMode === "ceiling" ? "on" : ""}" data-t="lmode" data-v="ceiling">Spending ceiling</button>
        </div>
        <div class="vt-label">${S.limitMode === "floor" ? `Keep the reserve at or above (${cur()})` : `Maximum spend per transaction (${cur()})`}</div>
        <input class="vt-in lg" id="vtLimVal" inputmode="decimal" value="${esc(String(S.limitVal))}" aria-label="Manual limit">
        <input class="vt-range" id="vtLimSlider" type="range" min="0" max="${sliderMax}" step="500" value="${Math.min(sliderMax, S.limitVal)}">
        <div class="vt-row" style="border:0;padding:2px 0">
          <div><b style="font-size:14px">Warn before crossing</b><div class="muted small">Asks you to acknowledge first</div></div>
          <button class="vt-sw ${S.warnCross ? "on" : ""}" role="switch" aria-checked="${S.warnCross}" data-t="warncross"><i></i></button>
        </div>
      </div>

      <div class="vt-label" style="margin-top:2px">Payment amount (${cur()})</div>
      <input class="vt-in lg" id="vtAmt" inputmode="decimal" placeholder="0.00" value="${esc(S.payAmt)}" aria-label="Payment amount">

      <div class="vt-seg">
        <button class="${S.rail === "payid" ? "on" : ""}" data-t="rail" data-r="payid">PayID</button>
        <button class="${S.rail === "bsb" ? "on" : ""}" data-t="rail" data-r="bsb">BSB &amp; Account</button>
        <button class="${S.rail === "swift" ? "on" : ""}" data-t="rail" data-r="swift">SWIFT</button>
      </div>

      ${lv && recipients.length ? `
        <div class="vt-label">Saved live recipient</div>
        <select class="vt-in" id="vtRid">${recipients.map(r => `<option value="${esc(r.id)}">${esc(r.label)} (${esc(r.railType)})</option>`).join("")}</select>
      ` : ""}

      ${S.rail === "payid" ? `
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <span class="muted small" style="margin-right:4px">ID type</span>
          <div class="vt-chips">
            <button class="${S.idType === "email" ? "on" : ""}" data-t="idtype" data-v="email">Email</button>
            <button class="${S.idType === "mobile" ? "on" : ""}" data-t="idtype" data-v="mobile">Mobile</button>
            <button class="${S.idType === "abn" ? "on" : ""}" data-t="idtype" data-v="abn">ABN</button>
          </div>
        </div>
        <div class="vt-label">PayID value</div>
        <input class="vt-in" id="vtPid" placeholder="${S.idType === "email" ? "accounts@company.com" : S.idType === "mobile" ? "+61 400 000 000" : "12 345 678 901"}" value="${esc(S.payTo)}" autocapitalize="off">
      ` : S.rail === "bsb" ? `
        <div class="vt-label">Account holder name</div>
        <input class="vt-in" id="vtName" placeholder="Recipient name" value="${esc(S.payName)}">
        <div class="vt-grid">
          <input class="vt-in" id="vtBsb" inputmode="numeric" placeholder="BSB (6 digits)" value="${esc(S.payBsb)}">
          <input class="vt-in" id="vtAcc" inputmode="numeric" placeholder="Account number" value="${esc(S.payAcc)}">
        </div>
      ` : `
        <div class="vt-label">Beneficiary name</div>
        <input class="vt-in" id="vtName" placeholder="Beneficiary legal name" value="${esc(S.payName)}">
        <input class="vt-in" id="vtSwift" placeholder="SWIFT / BIC code" value="${esc(S.paySwift)}" autocapitalize="characters">
        <input class="vt-in" id="vtAcc" placeholder="IBAN / Account number" value="${esc(S.payAcc)}">
      `}

      <div class="vt-label">Reference note</div>
      <input class="vt-in" id="vtRef" maxlength="35" placeholder="INV-0042" value="${esc(S.payRef)}">

      <div class="vt-card">
        <div class="row between"><h3>Agent proposal</h3>${tag("Draft", "amber")}</div>
        <div class="vt-agrow">
          <div class="vt-av lc">LC</div>
          <div><b style="font-size:13.5px">Ledger / Categoriser Agent</b><div class="muted small">Suggests category: Operating · ${railLabel}</div></div>
        </div>
        <div class="vt-agrow">
          <div class="vt-av pp">PP</div>
          <div><b style="font-size:13.5px">Payment Prep Agent</b><div class="muted small">${payCents > 0 ? `Drafted ${fmt(payCents)} via ${railLabel}` : `Ready to draft via ${railLabel}`}</div></div>
        </div>
        <div class="vt-kv" style="margin-top:4px">
          <span>${lv ? "Live balance" : "Ledger reserve"}</span><b>${fmt(liveBalCents)}</b>
          <span>This payment</span><b>${payCents > 0 ? "− " + fmt(payCents) : fmt(0)}</b>
          <span>Reserve after</span><b>${fmt(afterCents)}</b>
        </div>
        <div id="vtCheckBox" class="vt-check ${passed ? "" : "warn"}">
          ${passed
            ? `Check passed: ${fmt(Math.abs(checkDiff))} ${S.limitMode === "floor" ? "above your floor" : "under your ceiling"}`
            : `Warning: ${fmt(Math.abs(checkDiff))} ${S.limitMode === "floor" ? "below your floor" : "above your ceiling"}`}
        </div>
        <button class="vt-primary" data-t="${lv ? "lv-submit-pay" : "sign-direct"}">${FP_SVG(19)}<span>Confirm &amp; Sign (Biometric)</span></button>
        <button class="vt-link" data-t="go" data-s="tracker" style="text-align:center;width:100%">View in tracker</button>
        <p class="muted small" style="margin:0;line-height:1.45">${lv ? "Approved payouts submit directly to your live Airwallex vault service." : "Agents prepare drafts and cannot sign or send. Connect your live Airwallex vault service to dispatch funds directly."}</p>
      </div>
    `;
  }

  // ---------- Screen 3: Wallet and card ----------
  function cardScreen() {
    const o = opts();
    const cons = Connectors.list();
    const lv = LV();
    const liveConnected = !!lv;
    const pan = S.cardReveal
      ? `4532  8910  4421  ${esc(o.cardLast4 || "1937")}`
      : `••••  ••••  ••••  ${esc(o.cardLast4 || "1937")}`;
    const exp = S.cardReveal ? "08/29" : "••/••";
    const cvv = S.cardReveal ? "482" : "•••";
    const stateTag = c => c.state === "Configured" ? "ok" : c.state === "Sandbox" ? "blue" : /read/i.test(c.state) ? "amber" : "";
    return `${head("Wallet and card", true)}
      <div class="vt-vcard ${o.freeze ? "frozen" : ""}">
        <div class="row between">
          <b style="font-size:14.5px;letter-spacing:.7px">VAULT TERMINAL</b>
          ${o.freeze ? tag("Frozen", "red") : liveConnected ? `<span class="vt-tag" style="background:var(--vm);color:#042017">Active</span>` : `<span class="vt-tag" style="background:#64e5bc;color:#042017">Active</span>`}
        </div>
        <div class="muted small" style="margin-top:-10px">${liveConnected ? "Virtual card · live vault controls" : "Virtual card · provider controls"}</div>
        <div class="vt-pan">${pan}</div>
        <div class="row" style="gap:28px;margin-top:4px">
          <div><div class="muted small">Expires</div><b style="font-size:14px;letter-spacing:1px">${exp}</b></div>
          <div><div class="muted small">Security code</div><b style="font-size:14px;letter-spacing:1px">${cvv}</b></div>
        </div>
      </div>

      <div class="vt-card" style="gap:4px">
        <div class="vt-row">
          <div><b style="font-size:14.5px">Show details</b><div class="muted small">Needs fingerprint again</div></div>
          <button class="vt-btn" data-t="card-reveal">${S.cardReveal ? "Hide" : "Show"}</button>
        </div>
        <div class="vt-row">
          <div><b style="font-size:14.5px">Freeze card</b><div class="muted small">Blocks new card spend</div></div>
          <button class="vt-sw ${o.freeze ? "on" : ""}" role="switch" aria-checked="${o.freeze}" data-t="freeze"><i></i></button>
        </div>
        <div class="vt-row">
          <div><b style="font-size:14.5px">Spend limit</b><div class="muted small">Per day</div></div>
          <div class="vt-step">
            <button data-t="lim" data-d="-10000" aria-label="Decrease limit">−</button>
            <b>${fmt(o.limit).replace(/\.00$/, "")}</b>
            <button data-t="lim" data-d="10000" aria-label="Increase limit">+</button>
          </div>
        </div>
      </div>

      <div class="vt-sheet">
        <div class="vt-handle"></div>
        <div class="row between">
          <h3 style="font-size:17px">MCP and connectors</h3>
          <span class="muted small">Admin view</span>
        </div>
        ${cons.map(c => `
          <button class="vt-conn" data-t="conn-edit" data-id="${esc(c.id)}">
            <div class="row between">
              <b style="font-size:14.5px">${esc(c.name)}</b>
              ${tag(c.state === "Read-only" ? "Read-Only" : c.state, stateTag(c))}
            </div>
            <div class="muted small">${c.synced ? "Last sync " + shortTime(c.synced) : "Never synced"}</div>
            <div class="mono small" style="color:#cad8da;margin-top:2px">${esc(c.preview || "No key stored")}</div>
          </button>
        `).join("")}
        <p class="muted small" style="margin:4px 0 0;line-height:1.45">Masked previews only. Full secrets stay server-side and are never rendered here.</p>
      </div>
    `;
  }

  // ---------- Screen 4: Transfers / Tracker ----------
  function trackerScreen() {
    const lv = LV();
    const q = S.q.trim().toLowerCase();
    const now = Date.now();
    const days = S.f3 === "7" ? 7 : S.f3 === "30" ? 30 : 0;

    // Normalize either live service transfers or local payout engine transfers into one crisp list
    const items = lv
      ? lv.S.data.transfers.filter(t => t.direction === "OUTBOUND").map(t => ({
          live: true,
          id: t.tx_id,
          name: t.label || t.destination || "Transfer",
          amountCents: t.amount_cents,
          rail: (t.rail || "PAYID").replace("BSB_ACCOUNT", "BSB"),
          created: t.t0_intent_ms || now,
          statusLabel: (LSTATE[t.status] || [t.status, "amber"])[0],
          statusTone: (LSTATE[t.status] || [t.status, "amber"])[1],
          ref: t.reference || t.tx_id,
          raw: t
        }))
      : P().transfers().map(t => ({
          live: false,
          id: t.id,
          name: t.name || "Transfer",
          amountCents: t.amountCents,
          rail: t.destType === "payid" ? "PayID" : t.destType === "swift" ? "SWIFT" : t.destType === "card" ? "Card" : "BSB",
          created: t.created || now,
          statusLabel: (STATE[t.state] || [t.state, "amber"])[0],
          statusTone: (STATE[t.state] || [t.state, "amber"])[1],
          ref: t.reference || t.id,
          raw: t
        }));

    const flt = items.filter(x => {
      if (S.f1 !== "all" && !x.rail.toLowerCase().includes(S.f1)) return false;
      if (S.f2 !== "all" && x.statusLabel.toLowerCase() !== S.f2) return false;
      if (days && now - x.created > days * 864e5) return false;
      if (q && !(x.name + " " + x.ref + " " + x.rail + " " + x.id).toLowerCase().includes(q)) return false;
      return true;
    });

    if ((!S.open || !flt.some(x => x.id === S.open)) && flt.length) S.open = flt[0].id;
    const selected = flt.find(x => x.id === S.open) || null;
    const chips = (k, list) => `<div class="vt-chips">${list.map(([v, l]) => `<button class="${S[k] === v ? "on" : ""}" data-t="f" data-k="${k}" data-v="${v}">${l}</button>`).join("")}</div>`;

    return `${head("Transfers", true)}
      <input class="vt-in search" id="vtSearch" placeholder="Search name, reference or tag" value="${esc(S.q)}" aria-label="Search transfers">
      ${chips("f1", [["all", "All"], ["payid", "PayID"], ["bsb", "BSB"], ["swift", "SWIFT"], ["card", "Card"]])}
      ${chips("f2", [["all", "All"], ["initiated", "Initiated"], ["processing", "Processing"], ["cleared", "Cleared"], ["flagged", "Flagged"]])}
      ${chips("f3", [["7", "Last 7 days"], ["30", "Last 30 days"], ["all", "All dates"]])}
      <div style="display:flex;flex-direction:column;gap:9px">
        ${flt.map(x => `
          <button class="vt-tx ${selected && selected.id === x.id ? "sel" : ""}" data-t="open" data-id="${esc(x.id)}">
            <div class="row between"><b style="font-size:15px">${esc(x.name)}</b><b style="font-size:15px;font-variant-numeric:tabular-nums">${fmt(x.amountCents)}</b></div>
            <div class="row between"><span class="muted small">${esc(x.rail)} · ${shortDate(x.created)}</span><span class="vt-tag-plain ${x.statusTone}">${esc(x.statusLabel)}</span></div>
          </button>
        `).join("") || `<div class="vt-card"><p class="muted small" style="margin:0;text-align:center">No transfers match your filters yet. Start a payment from the Pay tab.</p></div>`}
      </div>
      ${selected ? renderTransferDetail(selected) : ""}
    `;
  }

  function renderTransferDetail(x) {
    const t = x.raw;
    let steps = [];
    if (x.live) {
      steps = [
        ["Drafted", t.t0_intent_ms, "Payment Prep Agent"],
        ["Approved", t.t1_approved_ms, "You, fingerprint"],
        ["Submitted", t.t2_dispatched_ms, "Live payment rail"],
        ["Settled", t.t3_settled_ms, "Bank receipt reconciled"]
      ];
    } else {
      const h = t.history || [];
      const find = s => h.find(e => e.state === s);
      const init = find("INITIATED") || { ts: t.created, note: "Payment Prep Agent" };
      const pend = find("PENDING_RAIL");
      const sett = find("SETTLED");
      steps = [
        ["Drafted", init ? init.ts : null, "Payment Prep Agent"],
        ["Approved", pend ? pend.ts : null, "You, fingerprint"],
        ["Submitted", pend ? pend.ts : null, "Live rail / bank portal"],
        ["Settled", sett ? sett.ts : null, "Receipt reconciled"]
      ];
    }
    const feeCents = 0;
    const totalCents = x.amountCents + feeCents;
    const canApproveLive = x.live && t.status === "AWAITING_APPROVAL" && !t.owner_approved;
    const canMarkSettled = !x.live && t.state !== "SETTLED";
    const canSandboxPaid = x.live && t.status === "PENDING_GATEWAY" && LV().S.data.status.provider_sandbox;

    return `<div class="vt-card" style="gap:14px">
      <div class="row between">
        <div>
          <b style="font-size:16.5px">${esc(x.name)}</b>
          <div class="muted small mono">${esc(x.rail)} · ${esc(x.ref || x.id)}</div>
        </div>
        <b style="font-size:17px;font-variant-numeric:tabular-nums">${fmt(x.amountCents)}</b>
      </div>
      <ol class="vt-tl">
        ${steps.map(([label, ms, sub]) => `
          <li class="${ms ? "done" : ""}">
            <span class="vt-tl-dot">${ms ? CHECK_SVG : ""}</span>
            <b style="font-size:14px">${label}</b>
            <div class="muted small">${ms ? `${shortTime(ms)} · ${esc(sub)}` : "Pending"}</div>
          </li>
        `).join("")}
      </ol>
      <div class="vt-kv">
        <span>Amount</span><b>${fmt(x.amountCents)}</b>
        <span>Rail fee</span><b>${fmt(feeCents)}</b>
      </div>
      <div class="vt-kv total">
        <b style="text-align:left;color:var(--vtext)">Total</b><b>${fmt(totalCents)}</b>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${tag(x.rail, "")}
        ${tag(x.live ? "Live" : "Ledger", "ok")}
      </div>
      <div class="muted small">${x.statusLabel === "Cleared" ? "Settled and reconciled." : "Waiting for the bank receipt to reconcile."}</div>
      ${canApproveLive ? `<button class="vt-primary" data-t="lv-approve" data-id="${esc(x.id)}">Approve and send</button>` : ""}
      ${canSandboxPaid ? `<button class="vt-ghost" data-t="lv-paid" data-id="${esc(x.id)}">Sandbox: mark as paid</button>` : ""}
      ${canMarkSettled ? `<button class="vt-primary" data-t="mark-settled" data-id="${esc(x.id)}">Mark settled from receipt</button>` : ""}
    </div>`;
  }

  // ---------- Screen 5: Agents and security ----------
  function agentsScreen() {
    const o = opts();
    const vagents = Core.agents().filter(a => a.group === "vsub");
    return `${head("Agents and security", true)}
      <button class="vt-kill" data-t="kill">Kill switch: pause all agents &amp; freeze payouts</button>
      <div class="vt-card">
        <div class="row between">
          <div><b>Live Vault Service</b><div class="muted small">${LV() ? "Connected to Airwallex Vault backend" : "Not linked yet · tap to connect live account"}</div></div>
          <button class="vt-btn" data-t="lv-connect-modal">${LV() ? "Manage" : "Connect"}</button>
        </div>
      </div>
      ${vagents.map(a => `
        <div class="vt-card" style="padding:14px 16px;gap:6px">
          <div class="row between">
            <div><b style="font-size:14.5px">${esc(a.name)}</b><div class="small" style="color:${a.enabled ? "var(--vm)" : "var(--vmuted)"}">${a.enabled ? "Running · read and draft only" : "Paused"}</div></div>
            <button class="vt-btn" data-t="agent" data-id="${esc(a.id)}">${a.enabled ? "Pause" : "Resume"}</button>
          </div>
          <div class="muted small">${esc(a.role || "")}</div>
        </div>
      `).join("")}
      <h3 style="margin-top:4px">Security and biometrics</h3>
      <div class="vt-card" style="gap:4px">
        <div class="vt-row">
          <div><b>Fingerprint / device unlock</b><div class="muted small">Required to unlock and sign${Store.get(CK, null) ? "" : " · not set up yet"}</div></div>
          <button class="vt-sw ${o.bio && Store.get(CK, null) ? "on" : ""}" role="switch" aria-checked="${!!(o.bio && Store.get(CK, null))}" data-t="bio"><i></i></button>
        </div>
        <div class="vt-row">
          <b>Session timeout</b>
          <div class="vt-seg sm">${[1, 5, 15].map(m => `<button class="${o.timeout === m ? "on" : ""}" data-t="timeout" data-m="${m}">${m} min</button>`).join("")}</div>
        </div>
        <div class="vt-row">
          <div><b>Full Agent Studio</b><div class="muted small">75 agents, Vault tabs, settings &amp; logs</div></div>
          <button class="vt-btn" data-t="open-studio">Open</button>
        </div>
      </div>
    `;
  }

  // ---------- render ----------
  function render() {
    if (!root) return;
    let body;
    if (S.locked) body = lockScreen();
    else body = ({ vault: vaultScreen, pay: payScreen, card: cardScreen, tracker: trackerScreen, agents: agentsScreen }[S.screen] || vaultScreen)();
    root.innerHTML = `<div class="vt"><div class="vt-body">${body}</div>${S.locked ? "" : `<nav class="vt-nav">${NAV.map(([id, l, d]) => `<button class="${S.screen === id ? "on" : ""}" data-t="go" data-s="${id}">${ico(d, 21, 1.8)}<span>${l}</span></button>`).join("")}</nav>`}</div>`;
  }

  const val = id => (root.querySelector("#" + id) || {}).value || "";

  function onInput(e) {
    const el = e.target;
    if (el.id === "vtLimSlider") {
      S.limitVal = Number(el.value) || 0;
      const num = root.querySelector("#vtLimVal");
      if (num) num.value = String(S.limitVal);
      updatePayCheck();
    } else if (el.id === "vtLimVal") {
      S.limitVal = Number(el.value) || 0;
      const sl = root.querySelector("#vtLimSlider");
      if (sl) sl.value = String(S.limitVal);
      updatePayCheck();
    } else if (el.id === "vtAmt") {
      S.payAmt = el.value;
      updatePayCheck();
    } else if (el.id === "vtPid") {
      S.payTo = el.value;
    } else if (el.id === "vtName") {
      S.payName = el.value;
    } else if (el.id === "vtBsb") {
      S.payBsb = el.value;
    } else if (el.id === "vtAcc") {
      S.payAcc = el.value;
    } else if (el.id === "vtSwift") {
      S.paySwift = el.value;
    } else if (el.id === "vtRef") {
      S.payRef = el.value;
    } else if (el.id === "vtSearch") {
      S.q = el.value;
      const pos = el.selectionStart;
      render();
      const s2 = root.querySelector("#vtSearch");
      if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch {} }
    }
  }

  function updatePayCheck() {
    const box = root.querySelector("#vtCheckBox");
    if (!box) return;
    const lv = LV();
    const st = lv ? lv.S.data.status : P().status();
    const liveBalCents = st.balance_cents || 0;
    const payCents = Math.round((Number(S.payAmt) || 0) * 100);
    const afterCents = liveBalCents - payCents;
    const limCents = Math.round((Number(S.limitVal) || 0) * 100);
    const diff = S.limitMode === "floor" ? afterCents - limCents : limCents - payCents;
    const passed = payCents <= 0 ? (S.limitMode === "floor" ? liveBalCents >= limCents : true) : diff >= 0;
    box.className = "vt-check " + (passed ? "" : "warn");
    box.textContent = passed
      ? `Check passed: ${fmt(Math.abs(diff))} ${S.limitMode === "floor" ? "above your floor" : "under your ceiling"}`
      : `Warning: ${fmt(Math.abs(diff))} ${S.limitMode === "floor" ? "below your floor" : "above your ceiling"}`;
  }

  async function onClick(e) {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    touch();
    const a = b.dataset.t, d = b.dataset;
    try {
      if (a === "unlock") {
        const bio = await canBio(), has = !!Store.get(CK, null);
        if (has) {
          const ok = await verifyDevice();
          if (ok) { S.locked = false; S.msg = ""; } else S.msg = "Could not verify. Try again or use your PIN.";
        } else if (bio) {
          if (confirm("Set up fingerprint or device unlock for the vault?")) { await enroll(); S.locked = false; }
        } else {
          S.locked = false; S.msg = "";
        }
        render(); return;
      }
      if (a === "pin") {
        if (Lock.enabled() ? await (async () => { const v = await U.form("Enter your PIN", [{ key: "pin", label: "App PIN", type: "password", required: true }], {}, { submit: "Unlock" }); return v && await Lock.verify(v.pin); })() : await prove("Set a PIN")) {
          S.locked = false;
        } else S.msg = "PIN did not match.";
        render(); return;
      }
      if (a === "menu") { App.toggleSide(true); return; }
      if (a === "lock") return lockNow();
      if (a === "notif") {
        const n = LV() ? LV().S.data.transfers.filter(t => t.status === "AWAITING_APPROVAL").length : P().transfers().filter(t => t.state === "INITIATED").length;
        U.toast(n ? `${n} draft(s) awaiting your signature.` : "All caught up. No pending approvals.");
        return;
      }
      if (a === "lv-connect-modal") return openLiveConnectModal();
      if (a === "lv-open" || a === "open-studio" || a === "log" || a === "rules") { App.go("vault"); return; }
      if (a === "lv-open-tx") { S.screen = "tracker"; S.open = d.id; return render(); }
      if (a === "lv-approve") { await LV().act("approve", d.id); return render(); }
      if (a === "lv-paid") { await LV().act("sbx-paid", d.id); return render(); }
      if (a === "go") { S.screen = d.s; S.draft = null; return render(); }
      if (a === "hide") { S.hide = !S.hide; return render(); }
      if (a === "cur") {
        const v = await U.form("Display currency", [{ key: "c", label: "Currency", type: "select", options: ["AUD", "USD", "GBP", "EUR", "SGD", "PKR"].map(x => ({ value: x, label: x })) }], { c: cur() }, { submit: "Save" });
        if (v) { S.cur = v.c; P().saveRail({ ...P().rail(), currency: v.c }); render(); }
        return;
      }
      if (a === "ceiling") {
        const r = P().rail();
        const v = await U.form("Reserve ceiling", [{ key: "c", label: `Ceiling (${cur()}, 0 = none)`, type: "number", step: "any" }], { c: (r.reserveCeilingCents || 0) / 100 }, { submit: "Save" });
        if (v) { P().saveRail({ ...r, reserveCeilingCents: Math.round((+v.c || 0) * 100) }); Core.Audit.log("payout", "Ceiling updated in Vault Terminal"); render(); }
        return;
      }
      if (a === "unfreeze") { if (await prove("Confirm unfreeze")) { P().setFrozen(false); render(); } return; }
      if (a === "lmode") { S.limitMode = d.v; return render(); }
      if (a === "warncross") { S.warnCross = !S.warnCross; return render(); }
      if (a === "rail") { S.rail = d.r; return render(); }
      if (a === "idtype") { S.idType = d.v; return render(); }
      if (a === "lv-submit-pay") {
        const lv = LV();
        const amt = Number(val("vtAmt")) || 0;
        if (!(amt > 0)) throw new Error("Enter a payment amount.");
        const rid = val("vtRid");
        const r = lv.S.data.recipients.find(x => x.id === rid);
        if (!r) throw new Error("Add or select an allowed recipient first.");
        const cents = Policy.cents(amt);
        const [bsb, acct] = r.railType === "BSB_ACCOUNT" ? r.target.split(":") : ["", ""];
        const o = await lv.write("POST", "/admin/payouts", {
          amount_cents: cents,
          rail_type: r.railType,
          payid: r.railType === "PAYID" ? r.target : "",
          bsb, account_number: acct,
          description: val("vtRef").trim(),
          idempotency_key: "own-" + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36))
        });
        if (!o) return;
        await lv.refresh();
        S.payAmt = ""; S.screen = "tracker"; S.open = o.transfer.tx_id;
        U.toast("Live payout created. Approve it in Transfers.");
        return render();
      }
      if (a === "sign-direct") {
        const amt = Number(val("vtAmt")) || 0;
        if (!(amt > 0)) throw new Error("Enter a payment amount.");
        const name = (val("vtName") || val("vtPid") || "Recipient").trim();
        const ref = val("vtRef").trim();
        const req = {
          amount: amt, currency: cur(), name, reference: ref,
          payid: S.rail === "payid" ? val("vtPid").trim() : "",
          bsb: S.rail === "bsb" ? val("vtBsb").trim() : "",
          account_number: S.rail !== "payid" ? val("vtAcc").trim() : "",
          account: S.rail !== "payid" ? val("vtAcc").trim() : ""
        };
        const sim = P().simulate({ amount: amt, currency: cur() });
        if (!sim.would_succeed && S.warnCross) {
          if (!confirm((sim.message || "This payment crosses your reserve limit.") + "\n\nContinue anyway?")) return;
        }
        if (!(await prove("Confirm & Sign (Biometric)"))) throw new Error("Not verified. Nothing was sent.");
        const key = "vt-" + U.uid() + U.uid();
        const { transfer } = await P().requestTransfer(req, { idemKey: key, source: "owner" });
        const t = await P().approve(transfer.id);
        S.payAmt = ""; S.screen = "tracker"; S.open = t.id;
        U.toast("Signed & staged for live rail.");
        return render();
      }
      if (a === "review") {
        if (!(await prove("Confirm & Sign"))) throw new Error("Not verified.");
        const t = await P().approve(d.id);
        S.screen = "tracker"; S.open = t.id;
        U.toast("Signed & submitted.");
        return render();
      }
      if (a === "mark-settled") {
        const all = P().transfers();
        const idx = all.findIndex(x => x.id === d.id);
        if (idx >= 0) {
          const item = all[idx];
          item.state = "SETTLED";
          item.history = [...(item.history || []), { state: "SETTLED", ts: Date.now(), note: "Marked settled from receipt" }];
          Store.set("pay.transfers", all);
          Core.Audit.log("payout", `Marked settled ${item.id}`);
          U.toast("Marked settled from receipt.");
          render();
        }
        return;
      }
      if (a === "card-reveal") {
        if (S.cardReveal) { S.cardReveal = false; return render(); }
        if (await prove("Verify to reveal card details")) { S.cardReveal = true; render(); }
        return;
      }
      if (a === "freeze") { setOpts({ freeze: !opts().freeze }); return render(); }
      if (a === "lim") { setOpts({ limit: Math.max(0, opts().limit + Number(d.d)) }); return render(); }
      if (a === "conn-edit") { await Connectors.act("edit", d.id); return render(); }
      if (a === "open") { S.open = d.id; return render(); }
      if (a === "f") { S[d.k] = d.v; return render(); }
      if (a === "agent") {
        const ag = Core.agent(d.id);
        ag.enabled = !ag.enabled;
        Core.saveSystems();
        Core.Audit.log("security", `${ag.name} ${ag.enabled ? "resumed" : "paused"} in Vault Terminal`);
        return render();
      }
      if (a === "kill") {
        if (!confirm("Pause every vault agent and freeze payouts?")) return;
        Core.agents().filter(x => x.group === "vsub").forEach(x => x.enabled = false);
        Core.saveSystems();
        P().setFrozen(true);
        Core.Audit.log("security", "Kill switch used in Vault Terminal");
        U.toast("Agents paused. Payouts frozen.");
        return render();
      }
      if (a === "bio") {
        const o = opts();
        if (!Store.get(CK, null)) {
          if (!(await canBio())) throw new Error("This device has no fingerprint or screen-lock support.");
          await enroll(); setOpts({ bio: true });
        } else setOpts({ bio: !o.bio });
        return render();
      }
      if (a === "timeout") { setOpts({ timeout: Number(d.m) }); return render(); }
    } catch (err) {
      U.toast(err.message || String(err));
    }
  }

  App.register({
    id: "terminal",
    title: "Vault Terminal",
    short: "Vault",
    icon: "🛡️",
    mount(el) {
      root = el;
      el.classList.add("vt-host");
      el.addEventListener("click", onClick);
      el.addEventListener("input", onInput);
      ["pointerdown", "keydown"].forEach(ev => el.addEventListener(ev, touch));
      startTimer();
      render();
      Core.on(t => { if (["finance", "payout", "payouts"].includes(t) && el.classList.contains("active")) render(); });
    },
    show() { touch(); render(); }
  });
})();
