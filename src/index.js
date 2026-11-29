<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Learning Path</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      background: linear-gradient(135deg, #0f172a, #1e293b);
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      color: #ffffff;
      padding: 32px 18px 64px;
      gap: 24px;
    }

    h1 {
      font-size: clamp(1.8rem, 4vw, 3rem);
      font-weight: 700;
      letter-spacing: 0.5px;
      line-height: 1.35;
      text-align: center;
      margin-top: 8px;
    }

    .letter {
      display: inline-block;
      opacity: 0;
      transform: translateY(-45px);
      animation: dropIn 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    @keyframes dropIn {
      0% { opacity: 0; transform: translateY(-45px); }
      100% { opacity: 1; transform: translateY(0); }
    }

    #status-box,
    #login-card,
    #lock-loading-card,
    #terms-card,
    #wizard-card,
    #antifraud-card,
    #step4-card {
      opacity: 0;
      transform: translateY(14px);
      transition: opacity 0.35s ease, transform 0.35s ease;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 18px;
      padding: 24px;
      max-width: 580px;
      width: 100%;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
    }

    #status-box.visible,
    #login-card.visible,
    #lock-loading-card.visible,
    #terms-card.visible,
    #wizard-card.visible,
    #antifraud-card.visible,
    #step4-card.visible {
      opacity: 1;
      transform: translateY(0);
    }

    #status-box {
      text-align: center;
      max-width: 480px;
    }

    #checking-msg {
      font-size: 1rem;
      color: #cbd5e1;
      margin-bottom: 10px;
    }

    .badge {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      font-weight: 700;
      font-size: 0.92rem;
      margin: 6px 0;
    }

    .badge-weak { background: #ef4444; color: #ffffff; }
    .badge-strong { background: #eab308; color: #0f172a; }
    .badge-excellent { background: #22c55e; color: #0f172a; }
    .badge-offline { background: #64748b; color: #ffffff; }

    .details {
      font-size: 0.9rem;
      color: #e2e8f0;
      margin-top: 8px;
      line-height: 1.5;
    }

    .recheck-btn,
    .next-btn,
    .secondary-btn {
      padding: 11px 20px;
      border-radius: 10px;
      font-size: 0.95rem;
      font-weight: 600;
      cursor: pointer;
      border: none;
      transition: transform 0.15s ease, opacity 0.2s ease, background 0.2s ease;
    }

    .recheck-btn {
      margin-top: 12px;
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: rgba(255, 255, 255, 0.08);
      color: #ffffff;
    }

    .recheck-btn:hover { background: rgba(255, 255, 255, 0.16); }

    .form-title {
      font-size: 1.35rem;
      font-weight: 700;
      margin-bottom: 8px;
      color: #f8fafc;
    }

    .field-group {
      margin-top: 12px;
    }

    label.field-label {
      display: block;
      font-size: 0.85rem;
      color: #cbd5e1;
      margin-bottom: 6px;
      font-weight: 600;
    }

    input[type="text"],
    input[type="number"],
    input[type="date"],
    select,
    textarea {
      width: 100%;
      padding: 13px 14px;
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: rgba(30, 41, 59, 0.92);
      color: #ffffff;
      font-size: 1rem;
      font-family: inherit;
    }

    input:focus,
    select:focus,
    textarea:focus {
      outline: none;
      border-color: #38bdf8;
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.22);
    }

    textarea {
      min-height: 135px;
      resize: vertical;
      line-height: 1.5;
    }

    .hint {
      font-size: 0.82rem;
      color: #94a3b8;
      margin-top: 6px;
      line-height: 1.4;
    }

    .ok-text {
      color: #86efac;
      font-size: 0.88rem;
      margin-top: 8px;
      line-height: 1.4;
    }

    .warning-box {
      margin-top: 14px;
      padding: 14px;
      border-radius: 12px;
      background: rgba(234, 179, 8, 0.14);
      border: 1px solid rgba(234, 179, 8, 0.45);
      color: #fde68a;
      font-size: 0.9rem;
      line-height: 1.5;
    }

    .error-text {
      color: #f87171;
      font-size: 0.86rem;
      margin-top: 8px;
      line-height: 1.4;
    }

    .action-row {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 14px;
      flex-wrap: wrap;
    }

    .next-btn {
      background: linear-gradient(135deg, #0ea5e9, #2563eb);
      color: #ffffff;
      min-width: 120px;
    }

    .next-btn:hover { opacity: 0.94; }

    .secondary-btn {
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.2);
    }

    .secondary-btn:hover { background: rgba(255, 255, 255, 0.18); }

    .progress-bar-wrap {
      width: 100%;
      height: 6px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 16px;
    }

    .progress-bar-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #38bdf8, #22c55e);
      transition: width 0.35s ease;
    }

    .step-indicator {
      font-size: 0.82rem;
      color: #94a3b8;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    #question-stage {
      transition: opacity 0.28s ease, transform 0.28s ease;
      opacity: 1;
      transform: translateY(0);
    }

    #question-stage.magic-out {
      opacity: 0;
      transform: translateY(-12px) scale(0.98);
      pointer-events: none;
    }

    #question-stage.magic-in {
      opacity: 0;
      transform: translateY(12px) scale(0.98);
    }

    .q-title {
      font-size: 1.22rem;
      font-weight: 700;
      color: #f8fafc;
      margin-bottom: 14px;
      line-height: 1.4;
    }

    .option-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }

    .option-btn {
      width: 100%;
      text-align: left;
      padding: 13px 16px;
      border-radius: 12px;
      background: rgba(30, 41, 59, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: #ffffff;
      font-size: 0.98rem;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.2s ease, border-color 0.2s ease, transform 0.12s ease;
    }

    .option-btn:hover {
      background: rgba(56, 189, 248, 0.18);
      border-color: #38bdf8;
      transform: translateY(-1px);
    }

    .counter-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.82rem;
      color: #94a3b8;
      margin-top: 6px;
    }

    #lock-loading-card,
    #antifraud-card {
      text-align: center;
    }

    .antifraud-msg {
      font-size: 1.08rem;
      font-weight: 600;
      color: #f8fafc;
      line-height: 1.5;
      margin-bottom: 14px;
    }

    .double-dots {
      display: inline-block;
      font-size: 1.8rem;
      font-weight: 800;
      letter-spacing: 3px;
      color: #38bdf8;
      min-height: 36px;
    }

    .terms-scroll-box {
      max-height: 340px;
      overflow-y: auto;
      padding: 14px;
      border-radius: 12px;
      background: rgba(30, 41, 59, 0.72);
      border: 1px solid rgba(255, 255, 255, 0.16);
      margin-top: 12px;
      font-size: 0.88rem;
      line-height: 1.55;
      color: #e2e8f0;
    }

    .terms-scroll-box h3 {
      font-size: 1rem;
      color: #38bdf8;
      margin: 12px 0 6px;
    }

    .terms-scroll-box h3:first-child {
      margin-top: 0;
    }

    .terms-scroll-box p {
      margin-bottom: 8px;
    }

    .step4-sub {
      font-size: 0.95rem;
      color: #cbd5e1;
      line-height: 1.5;
    }
  </style>
</head>
<body>

  <h1 id="welcome-text" aria-label="Hello, welcome to Learning Path"></h1>

  <div id="status-box" aria-live="polite">
    <div id="checking-msg"></div>
    <div id="result-area"></div>
  </div>

  <!-- Login Card: Only Google login required -->
  <section id="login-card" style="display:none;" aria-label="Google Login">
    <h2 class="form-title">Login to Learning Path</h2>
    <p class="hint">
      Only Google login is required. Email, Facebook, WhatsApp, and mobile number are optional.
    </p>

    <div class="action-row" style="justify-content: flex-start;">
      <button type="button" id="google-login-btn" class="next-btn">Continue with Google (Required)</button>
    </div>
    <div id="google-status" class="hint">Google account not signed in yet.</div>

    <div class="field-group">
      <label class="field-label" for="opt-email">Email (Optional)</label>
      <input type="text" id="opt-email" placeholder="Optional email address" />
    </div>

    <div class="field-group">
      <label class="field-label" for="opt-facebook">Facebook (Optional)</label>
      <input type="text" id="opt-facebook" placeholder="Optional Facebook name or link" />
    </div>

    <div class="field-group">
      <label class="field-label" for="opt-whatsapp">WhatsApp (Optional)</label>
      <input type="text" id="opt-whatsapp" placeholder="Optional WhatsApp number" />
    </div>

    <div class="field-group">
      <label class="field-label" for="opt-mobile">Mobile Number (Optional)</label>
      <input type="text" id="opt-mobile" placeholder="Optional mobile number" />
    </div>

    <div id="permanent-google-warning" class="warning-box" style="display:none;">
      <strong>Warning — Permanent Google Account Lock:</strong> Once you tap <strong>Yes, Permanently Save &amp; Continue</strong>, your signed-in Google account (<span id="warning-google-email"></span>) will be <strong>permanently saved</strong> and <strong>cannot be changed in the future</strong>.
      <div class="action-row" style="justify-content: flex-start;">
        <button type="button" id="confirm-permanent-btn" class="next-btn">Yes, Permanently Save &amp; Continue</button>
        <button type="button" id="cancel-warning-btn" class="secondary-btn">Cancel</button>
      </div>
    </div>

    <div class="action-row" id="continue-btn-row">
      <button type="button" id="continue-login-btn" class="next-btn">Continue</button>
    </div>

    <div id="login-error" class="error-text"></div>
  </section>

  <!-- 5-Second Loading Screen after tapping Continue -> Yes (continuous .. dots, no timer) -->
  <section id="lock-loading-card" style="display:none;" aria-live="polite">
    <div class="antifraud-msg">Permanently saving your Google account and checking anti-fraud protection just a moment</div>
    <div id="lock-dots" class="double-dots">..</div>
  </section>

  <!-- Step 6: Terms & Conditions + Agree Button -->
  <section id="terms-card" style="display:none;" aria-label="Step 6 Terms and Conditions">
    <div class="step-indicator">
      <span>Step 6 of Learning Path</span>
      <span>Terms &amp; Conditions</span>
    </div>
    <h2 class="form-title">Step 6 — Terms &amp; Conditions</h2>
    <p class="hint">
      Please read these Terms &amp; Conditions, Copyright Rules, and Anti-Fraud Legal Provisions carefully, then tap <strong>I Agree</strong> to continue.
    </p>

    <div class="terms-scroll-box" id="terms-scroll-box">
      <h3>1. Permanent Google Account Binding</h3>
      <p>
        By continuing with Google Sign-In, your Google account identity is permanently saved and bound to your Learning Path profile, device fingerprint, and network/IP records. Once saved, the linked Google account cannot be changed, swapped, or transferred in the future.
      </p>

      <h3>2. Copyright Notice &amp; Intellectual Property Protection</h3>
      <p>
        All original software code, Worker scripts, UI layouts, animations, database schemas, text, graphics, and educational materials on Learning Path are protected by copyright and intellectual property laws. Unauthorized copying, scraping, reverse engineering, redistribution, commercial resale, or reproduction without prior written permission is strictly prohibited.
      </p>
      <p>
        <strong>Governing Copyright &amp; IP Laws:</strong> Works and users accessed from India are governed by the <strong>Copyright Act, 1957</strong> (including provisions on infringement, civil remedies, and criminal penalties under Sections 51, 55, and 63) and the <strong>Information Technology Act, 2000</strong> (including Section 43 and Section 66 regarding unauthorized access, data theft, and computer system interference), alongside international copyright frameworks such as the <strong>Berne Convention</strong> and <strong>WIPO Copyright Treaty (WCT)</strong> where cross-border rights apply.
      </p>

      <h3>3. Anti-Fraud System &amp; Legal Acts Enforced</h3>
      <p>
        Learning Path enforces strict anti-fraud controls—including one-account-per-device and IP tracking, duplicate-account blocking, automated abuse detection, and permanent account binding—to protect students and keep the platform fair. Creating multiple accounts via proxies, VPNs, emulators, bots, or forged identity/age details is a violation of these terms.
      </p>
      <p>
        <strong>Acts Defending Anti-Fraud &amp; Platform Integrity:</strong> Fraudulent account creation, impersonation, cheating/bypassing security controls, or unauthorized tampering with platform systems may be addressed under applicable laws, including the <strong>Information Technology Act, 2000</strong> (Sections 43, 66, 66C on identity theft/impersonation, and 66D on cheating by personation using computer resources), the <strong>Bharatiya Nyaya Sanhita (BNS), 2023</strong> (provisions addressing cheating, dishonest inducement, forgery, and criminal mischief), and the <strong>Digital Personal Data Protection (DPDP) Act, 2023</strong> regarding lawful processing and security safeguards.
      </p>

      <h3>4. Student Profile, Accuracy &amp; Acceptable Use</h3>
      <p>
        You agree to provide accurate details (such as your name, school/college details, age, date of birth, and learning goals) and use Learning Path lawfully for educational purposes. We may suspend or block accounts involved in fraud, abuse, or copyright infringement.
      </p>
      <p>
        <em>Note: This text is provided as a standard platform template and does not constitute formal legal advice.</em>
      </p>
    </div>

    <div id="terms-error" class="error-text"></div>
    <div class="action-row">
      <button type="button" id="agree-terms-btn" class="next-btn">I Agree</button>
    </div>
  </section>

  <!-- Form U3 Wizard -->
  <section id="wizard-card" style="display:none;" aria-label="Form U3">
    <div class="progress-bar-wrap">
      <div id="progress-fill" class="progress-bar-fill"></div>
    </div>
    <div class="step-indicator">
      <span id="step-label">Question 1</span>
      <span>Max 200 words per answer</span>
    </div>
    <div id="question-stage"></div>
  </section>

  <!-- Anti-fraud 5-second screen (continuous .. dots, no timer) -->
  <section id="antifraud-card" style="display:none;" aria-live="polite">
    <div class="antifraud-msg">wait....we need to save you information for antifraud just a moment</div>
    <div id="double-dots" class="double-dots">..</div>
  </section>

  <!-- Step 4 Main Screen -->
  <section id="step4-card" style="display:none;" aria-label="Step 4">
    <h2 class="form-title">Step 4 — Learning Path</h2>
    <p id="step4-message" class="step4-sub">You are logged in and ready for Step 4.</p>
  </section>

  <script>
    const DEVICE_STORAGE_KEY = "lp_device_id";
    let cachedDeviceId = null;
    let googleUserData = null;
    let pendingRouteAfterTerms = { skipForm: false, message: "" };

    function getOrCreateDeviceId() {
      if (cachedDeviceId) return cachedDeviceId;
      try {
        let id = localStorage.getItem(DEVICE_STORAGE_KEY);
        if (!id) {
          id =
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : "dev-" + Math.random().toString(36).slice(2) + "-" + Date.now().toString(36);
          localStorage.setItem(DEVICE_STORAGE_KEY, id);
        }
        cachedDeviceId = id;
        return id;
      } catch (_) {
        cachedDeviceId = "dev-session-" + Math.random().toString(36).slice(2);
        return cachedDeviceId;
      }
    }

    function getNetworkFingerprint() {
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      const typePart = conn && conn.type ? conn.type : "unknown-type";
      const effPart = conn && conn.effectiveType ? conn.effectiveType : "unknown-eff";
      const onlinePart = navigator.onLine ? "online" : "offline";
      return `${onlinePart}|${typePart}|${effPart}`;
    }

    (function loadGoogleFromUrl() {
      const params = new URLSearchParams(window.location.search);
      const rawAuth = params.get("google_auth");
      if (rawAuth) {
        try {
          const decodedJson = decodeURIComponent(escape(atob(decodeURIComponent(rawAuth))));
          const parsed = JSON.parse(decodedJson);
          if (parsed && parsed.sub && parsed.email) {
            googleUserData = parsed;
            sessionStorage.setItem("lp_google_user", JSON.stringify(parsed));
          }
        } catch (_) {}
        window.history.replaceState({}, document.title, window.location.pathname);
      } else {
        try {
          const savedSession = sessionStorage.getItem("lp_google_user");
          if (savedSession) {
            googleUserData = JSON.parse(savedSession);
          }
        } catch (_) {}
      }
    })();

    const message = "Hello, welcome to Learning Path";
    const container = document.getElementById("welcome-text");
    const statusBox = document.getElementById("status-box");
    const checkingMsg = document.getElementById("checking-msg");
    const resultArea = document.getElementById("result-area");
    const loginCard = document.getElementById("login-card");
    const lockLoadingCard = document.getElementById("lock-loading-card");
    const termsCard = document.getElementById("terms-card");
    const wizardCard = document.getElementById("wizard-card");
    const questionStage = document.getElementById("question-stage");
    const stepLabel = document.getElementById("step-label");
    const progressFill = document.getElementById("progress-fill");
    const antifraudCard = document.getElementById("antifraud-card");
    const step4Card = document.getElementById("step4-card");

    const words = message.split(" ");
    let letterIndex = 0;
    const stepDelay = 0.08;
    const animDuration = 0.8;

    words.forEach((word, wordIdx) => {
      const wordSpan = document.createElement("span");
      wordSpan.style.display = "inline-block";

      for (let char of word) {
        const span = document.createElement("span");
        span.textContent = char;
        span.className = "letter";
        span.style.animationDelay = `${letterIndex * stepDelay}s`;
        wordSpan.appendChild(span);
        letterIndex++;
      }

      container.appendChild(wordSpan);

      if (wordIdx < words.length - 1) {
        const space = document.createTextNode("\u00A0");
        container.appendChild(space);
        letterIndex++;
      }
    });

    function detectNetworkSource() {
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (!navigator.onLine) return "Offline (No Internet)";
      if (conn) {
        if (conn.type === "wifi") return "Wi-Fi";
        if (conn.type === "cellular") return "Mobile Data";
        if (conn.type && conn.type !== "unknown" && conn.type !== "none") {
          return conn.type.toUpperCase();
        }
        if (conn.effectiveType) {
          return `Active Network (${conn.effectiveType.toUpperCase()}; Wi-Fi vs. Mobile Data hidden by browser)`;
        }
      }
      return "Active Network (Wi-Fi vs. Mobile Data hidden by browser)";
    }

    async function runRealConnectionCheck() {
      statusBox.classList.add("visible");
      checkingMsg.textContent = "wait checking and telling you your connection";
      resultArea.innerHTML = "";

      const sourceLabel = detectNetworkSource();

      if (!navigator.onLine) {
        checkingMsg.textContent = "Connection check complete:";
        resultArea.innerHTML = `
          <div class="badge badge-offline">OFFLINE</div>
          <div class="details">Source: ${sourceLabel}<br>No active internet connection detected.</div>
          <button type="button" class="recheck-btn" onclick="runRealConnectionCheck()">Check Again</button>
        `;
        return;
      }

      try {
        const pingStart = performance.now();
        await fetch(`/?ping=${Date.now()}`, { method: "HEAD", cache: "no-store" });
        const latencyMs = Math.round(performance.now() - pingStart);

        const dlStart = performance.now();
        const response = await fetch(`/?speedtest=${Date.now()}`, { cache: "no-store" });
        const blob = await response.blob();
        const elapsedSec = Math.max((performance.now() - dlStart) / 1000, 0.01);
        const bytesTransferred = Math.max(blob.size, 2048);
        const mbps = (bytesTransferred * 8) / (elapsedSec * 1_000_000);

        let qualityLabel = "Weak";
        let badgeClass = "badge-weak";

        if (mbps >= 10 && latencyMs <= 180) {
          qualityLabel = "Excellent";
          badgeClass = "badge-excellent";
        } else if (mbps >= 1.5 && latencyMs <= 450) {
          qualityLabel = "Strong";
          badgeClass = "badge-strong";
        }

        checkingMsg.textContent = "Connection check complete:";
        resultArea.innerHTML = `
          <div class="badge ${badgeClass}">${qualityLabel}</div>
          <div class="details">
            <strong>Connection:</strong> ${sourceLabel}<br>
            <strong>Ping:</strong> ${latencyMs} ms &nbsp;|&nbsp; <strong>Speed:</strong> ${mbps.toFixed(2)} Mbps
          </div>
          <button type="button" class="recheck-btn" onclick="runRealConnectionCheck()">Check Again</button>
        `;
      } catch (err) {
        checkingMsg.textContent = "Connection check complete:";
        resultArea.innerHTML = `
          <div class="badge badge-weak">Weak</div>
          <div class="details">
            <strong>Connection:</strong> ${sourceLabel}<br>
            Could not complete speed probe.
          </div>
          <button type="button" class="recheck-btn" onclick="runRealConnectionCheck()">Check Again</button>
        `;
      }
    }

    function showCard(cardEl) {
      cardEl.style.display = "block";
      requestAnimationFrame(() => cardEl.classList.add("visible"));
    }

    function hideCard(cardEl) {
      cardEl.classList.remove("visible");
      cardEl.style.display = "none";
    }

    function openStep4(msg) {
      hideCard(loginCard);
      hideCard(lockLoadingCard);
      hideCard(termsCard);
      hideCard(wizardCard);
      hideCard(antifraudCard);
      document.getElementById("step4-message").textContent = msg;
      showCard(step4Card);
    }

    function openStep6Terms() {
      hideCard(loginCard);
      hideCard(lockLoadingCard);
      hideCard(wizardCard);
      hideCard(antifraudCard);
      document.getElementById("terms-error").textContent = "";
      showCard(termsCard);
    }

    function openFormWizard() {
      hideCard(loginCard);
      hideCard(lockLoadingCard);
      hideCard(termsCard);
      currentStepIndex = 0;
      isTransitioning = false;
      showCard(wizardCard);
      renderCurrentStep();
    }

    document.getElementById("google-login-btn").addEventListener("click", () => {
      window.location.href = "/auth/google/start";
    });

    const warningBox = document.getElementById("permanent-google-warning");
    const continueBtnRow = document.getElementById("continue-btn-row");

    document.getElementById("continue-login-btn").addEventListener("click", () => {
      const errEl = document.getElementById("login-error");
      errEl.textContent = "";

      if (!googleUserData || !googleUserData.sub || !googleUserData.email) {
        errEl.textContent = "Please sign in with Google first (only Google login is required).";
        return;
      }

      document.getElementById("warning-google-email").textContent = googleUserData.email;
      continueBtnRow.style.display = "none";
      warningBox.style.display = "block";
    });

    document.getElementById("cancel-warning-btn").addEventListener("click", () => {
      warningBox.style.display = "none";
      continueBtnRow.style.display = "flex";
    });

    document.getElementById("confirm-permanent-btn").addEventListener("click", async () => {
      const errEl = document.getElementById("login-error");
      errEl.textContent = "";

      if (!googleUserData || !googleUserData.sub || !googleUserData.email) {
        errEl.textContent = "Please sign in with Google first.";
        return;
      }

      warningBox.style.display = "none";
      continueBtnRow.style.display = "flex";
      hideCard(loginCard);
      showCard(lockLoadingCard);

      const dotsEl = document.getElementById("lock-dots");
      let dotToggle = false;
      const dotsInterval = setInterval(() => {
        dotToggle = !dotToggle;
        dotsEl.textContent = dotToggle ? ".." : "....";
      }, 350);

      let checkData = { skipForm: false, message: "Welcome to Step 6 Terms & Conditions." };
      let blockedError = "";

      try {
        const res = await fetch("/api/login-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            google_sub: googleUserData.sub,
            google_email: googleUserData.email,
            google_name: googleUserData.name || "",
            optional_email: document.getElementById("opt-email").value.trim(),
            facebook_handle: document.getElementById("opt-facebook").value.trim(),
            whatsapp_number: document.getElementById("opt-whatsapp").value.trim(),
            mobile_number: document.getElementById("opt-mobile").value.trim(),
            device_id: getOrCreateDeviceId(),
            network_info: getNetworkFingerprint()
          })
        });

        const parsed = await res.json().catch(() => ({}));
        if (!res.ok) {
          blockedError = parsed.message || parsed.error || "Login check failed.";
        } else {
          checkData = parsed;
        }
      } catch (_) {
        blockedError = "Network error while saving your Google login.";
      }

      setTimeout(() => {
        clearInterval(dotsInterval);
        if (blockedError) {
          hideCard(lockLoadingCard);
          showCard(loginCard);
          document.getElementById("login-error").textContent = blockedError;
          return;
        }
        pendingRouteAfterTerms = {
          skipForm: Boolean(checkData.skipForm),
          message: checkData.message || "Welcome to Step 4!"
        };
        openStep6Terms();
      }, 5000);
    });

    document.getElementById("agree-terms-btn").addEventListener("click", async () => {
      const termsErr = document.getElementById("terms-error");
      termsErr.textContent = "";

      try {
        if (googleUserData && googleUserData.sub) {
          await fetch("/api/accept-terms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ google_sub: googleUserData.sub })
          });
        }
      } catch (_) {}

      if (pendingRouteAfterTerms.skipForm) {
        openStep4(pendingRouteAfterTerms.message || "Welcome back to Step 4!");
      } else {
        openFormWizard();
      }
    });

    const MAX_WORDS_PER_QUESTION = 200;
    let formData = {
      sweet_name: "",
      institution_type: "",
      institution_category: "",
      school_section: null,
      college_section: null,
      father_name: "",
      mother_name: "",
      profile_parent_choice: "",
      subject_liking: "",
      finding_us: "",
      entered_age: "",
      dob: "",
      description: ""
    };

    let currentStepIndex = 0;
    let isTransitioning = false;
    let transitionTimer = null;

    function getActiveSteps() {
      const steps = [
        {
          key: "sweet_name",
          title: "1. What is your sweet name?",
          type: "text",
          placeholder: "Type your sweet name...",
          required: true
        },
        {
          key: "institution_type",
          title: "2. Which (School / College)?",
          type: "choice",
          options: ["School", "College"]
        }
      ];

      if (formData.institution_type === "College") {
        steps.push({
          key: "institution_category",
          title: "3. Is your College Government or Private?",
          type: "choice",
          options: ["Government College", "Private College"]
        });
        steps.push({
          key: "college_section",
          title: "4. Does your College have a Section? If so, enter your College Section.",
          type: "text",
          placeholder: "e.g., Sec-1, B.Sc-A (or leave blank and tap Next)",
          required: false
        });
      } else {
        steps.push({
          key: "institution_category",
          title: "3. Is your School Government or Private?",
          type: "choice",
          options: ["Government School", "Private School"]
        });
        steps.push({
          key: "school_section",
          title: "4. Does your School have a Section? If so, enter your School Section.",
          type: "text",
          placeholder: "e.g., A, B, Rose (or leave blank and tap Next)",
          required: false
        });
      }

      steps.push(
        {
          key: "father_name",
          title: "5a. What is your Father Name?",
          type: "text",
          placeholder: "Type your father's name...",
          required: true
        },
        {
          key: "mother_name",
          title: "5b. What is your Mother Name?",
          type: "text",
          placeholder: "Type your mother's name...",
          required: true
        },
        {
          key: "profile_parent_choice",
          title: "5c. Which Parent do you choose to show in your profile?",
          type: "choice",
          options: ["Father", "Mother"]
        },
        {
          key: "subject_liking",
          title: "6. Which Subject is your favourite?",
          type: "text",
          placeholder: "e.g., Mathematics, English, Science...",
          required: true
        },
        {
          key: "finding_us",
          title: "7. How did you find us?",
          type: "select",
          options: [
            "Friends",
            "Family",
            "Teacher",
            "School",
            "Google search",
            "Facebook",
            "Whatsapp",
            "YouTube",
            "ChatGpt",
            "Gemini",
            "Meta Ai"
          ]
        },
        {
          key: "entered_age",
          title: "8a. What is your sweet age?",
          type: "number",
          placeholder: "Enter your age (e.g., 16)",
          required: true
        },
        {
          key: "dob",
          title: "8b. What is your Date of Birth?",
          type: "date",
          required: true
        },
        {
          key: "description",
          title: "9. Tell us (max 200 words) what you would like to do after studies",
          type: "textarea",
          placeholder: "Write your goal after studies...",
          required: true
        }
      );

      return steps;
    }

    function countWords(str) {
      const trimmed = String(str || "").trim();
      return trimmed ? trimmed.split(/\s+/).length : 0;
    }

    function enforceWordLimit(rawText) {
      const tokens = rawText.trim().split(/\s+/).filter(Boolean);
      if (tokens.length > MAX_WORDS_PER_QUESTION) {
        return {
          text: tokens.slice(0, MAX_WORDS_PER_QUESTION).join(" "),
          count: MAX_WORDS_PER_QUESTION,
          hitLimit: true
        };
      }
      const finished200 = tokens.length === MAX_WORDS_PER_QUESTION && /\s$/.test(rawText);
      return {
        text: rawText,
        count: tokens.length,
        hitLimit: finished200
      };
    }

    function magicTransition(callback) {
      if (isTransitioning) {
        clearTimeout(transitionTimer);
        isTransitioning = false;
      }
      isTransitioning = true;
      questionStage.classList.remove("magic-in");
      questionStage.classList.add("magic-out");

      transitionTimer = setTimeout(() => {
        callback();
        questionStage.classList.remove("magic-out");
        questionStage.classList.add("magic-in");

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            questionStage.classList.remove("magic-in");
            isTransitioning = false;
          });
        });
      }, 260);
    }

    function advanceStep(value) {
      const steps = getActiveSteps();
      const step = steps[currentStepIndex];
      if (!step) return;

      if (step.key === "institution_type") {
        formData.institution_type = value;
        if (value === "School") {
          formData.college_section = null;
        } else {
          formData.school_section = null;
        }
      } else if (step.key === "school_section" || step.key === "college_section") {
        formData[step.key] = value ? String(value).trim() : null;
      } else if (step.key === "entered_age") {
        formData.entered_age = parseInt(value, 10);
      } else {
        formData[step.key] = String(value).trim();
      }

      const updatedSteps = getActiveSteps();
      if (currentStepIndex + 1 < updatedSteps.length) {
        magicTransition(() => {
          currentStepIndex += 1;
          renderCurrentStep();
        });
      } else {
        magicTransition(() => {
          autoSaveAndRunAntifraud();
        });
      }
    }

    function renderCurrentStep() {
      const steps = getActiveSteps();
      const step = steps[currentStepIndex];
      const total = steps.length;

      stepLabel.textContent = `Question ${currentStepIndex + 1} of ${total}`;
      progressFill.style.width = `${Math.round(((currentStepIndex + 1) / total) * 100)}%`;

      const existingVal = formData[step.key] ?? "";

      if (step.type === "choice") {
        questionStage.innerHTML = `
          <div class="q-title">${step.title}</div>
          <div class="option-grid">
            ${step.options
              .map(
                opt => `<button type="button" class="option-btn" data-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`
              )
              .join("")}
          </div>
          <div class="hint">Tap an option to automatically continue.</div>
        `;

        questionStage.querySelectorAll(".option-btn").forEach(btn => {
          btn.addEventListener("click", () => advanceStep(btn.getAttribute("data-val")));
        });
        return;
      }

      if (step.type === "select") {
        questionStage.innerHTML = `
          <div class="q-title">${step.title}</div>
          <select id="step-input">
            <option value="">-- Choose an option --</option>
            ${step.options
              .map(
                opt =>
                  `<option value="${escapeHtml(opt)}" ${existingVal === opt ? "selected" : ""}>${escapeHtml(opt)}</option>`
              )
              .join("")}
          </select>
          <div class="hint">Picking an option auto-advances—or tap Next.</div>
          <div id="step-error" class="error-text"></div>
          <div class="action-row">
            <button type="button" id="step-next-btn" class="next-btn">Next</button>
          </div>
        `;

        const sel = document.getElementById("step-input");
        const errEl = document.getElementById("step-error");

        sel.addEventListener("change", () => {
          if (sel.value) advanceStep(sel.value);
        });
        document.getElementById("step-next-btn").addEventListener("click", () => {
          if (!sel.value) {
            errEl.textContent = "Please choose an option.";
            return;
          }
          advanceStep(sel.value);
        });
        return;
      }

      if (step.type === "date") {
        questionStage.innerHTML = `
          <div class="q-title">${step.title}</div>
          <input type="date" id="step-input" value="${escapeHtml(existingVal)}" />
          <div class="hint">Your age automatically increases +1 every year on your DOB!</div>
          <div id="step-error" class="error-text"></div>
          <div class="action-row">
            <button type="button" id="step-next-btn" class="next-btn">Next</button>
          </div>
        `;

        const dateEl = document.getElementById("step-input");
        const errEl = document.getElementById("step-error");

        dateEl.addEventListener("change", () => {
          if (dateEl.value) advanceStep(dateEl.value);
        });

        document.getElementById("step-next-btn").addEventListener("click", () => {
          if (!dateEl.value) {
            errEl.textContent = "Please choose your Date of Birth.";
            return;
          }
          advanceStep(dateEl.value);
        });
        return;
      }

      if (step.type === "number") {
        questionStage.innerHTML = `
          <div class="q-title">${step.title}</div>
          <input type="number" id="step-input" min="3" max="120" placeholder="${escapeHtml(step.placeholder)}" value="${escapeHtml(existingVal)}" />
          <div id="step-error" class="error-text"></div>
          <div class="action-row">
            <button type="button" id="step-next-btn" class="next-btn">Next</button>
          </div>
        `;

        const numEl = document.getElementById("step-input");
        const errEl = document.getElementById("step-error");

        const submitNum = () => {
          const val = parseInt(numEl.value, 10);
          if (!val || val < 3 || val > 120) {
            errEl.textContent = "Please enter a valid age.";
            return;
          }
          advanceStep(val);
        };

        numEl.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            submitNum();
          }
        });
        document.getElementById("step-next-btn").addEventListener("click", submitNum);
        return;
      }

      const isTextarea = step.type === "textarea";
      const inputHtml = isTextarea
        ? `<textarea id="step-input" placeholder="${escapeHtml(step.placeholder)}">${escapeHtml(existingVal)}</textarea>`
        : `<input type="text" id="step-input" placeholder="${escapeHtml(step.placeholder)}" value="${escapeHtml(existingVal)}" />`;

      questionStage.innerHTML = `
        <div class="q-title">${step.title}</div>
        ${inputHtml}
        <div class="counter-row">
          <span id="word-counter">${countWords(existingVal)} / ${MAX_WORDS_PER_QUESTION} words</span>
          <span>Reaching 200 words auto-advances</span>
        </div>
        <div id="step-error" class="error-text"></div>
        <div class="action-row">
          <button type="button" id="step-next-btn" class="next-btn">${
            currentStepIndex === total - 1 ? "Finish" : "Next"
          }</button>
        </div>
      `;

      const inputEl = document.getElementById("step-input");
      const counterEl = document.getElementById("word-counter");
      const errEl = document.getElementById("step-error");

      inputEl.addEventListener("input", () => {
        const res = enforceWordLimit(inputEl.value);
        if (inputEl.value !== res.text) {
          inputEl.value = res.text;
        }
        counterEl.textContent = `${res.count} / ${MAX_WORDS_PER_QUESTION} words`;

        if (res.hitLimit) {
          advanceStep(res.text);
        }
      });

      const submitText = () => {
        const val = inputEl.value.trim();
        if (step.required && !val) {
          errEl.textContent = "Please enter your answer before clicking Next.";
          return;
        }
        advanceStep(val);
      };

      if (!isTextarea) {
        inputEl.addEventListener("keydown", e => {
          if (e.key === "Enter") {
            e.preventDefault();
            submitText();
          }
        });
      }

      document.getElementById("step-next-btn").addEventListener("click", submitText);
    }

    async function autoSaveAndRunAntifraud() {
      const payload = {
        ...formData,
        google_sub: googleUserData?.sub || null,
        device_id: getOrCreateDeviceId(),
        network_info: getNetworkFingerprint()
      };

      formData = {
        sweet_name: "",
        institution_type: "",
        institution_category: "",
        school_section: null,
        college_section: null,
        father_name: "",
        mother_name: "",
        profile_parent_choice: "",
        subject_liking: "",
        finding_us: "",
        entered_age: "",
        dob: "",
        description: ""
      };

      hideCard(wizardCard);
      showCard(antifraudCard);

      const dotsEl = document.getElementById("double-dots");
      let dotToggle = false;
      const dotsInterval = setInterval(() => {
        dotToggle = !dotToggle;
        dotsEl.textContent = dotToggle ? ".." : "....";
      }, 350);

      let nextStepMessage = "Step 4 unlocked. Welcome to Learning Path.";

      try {
        const res = await fetch("/api/form-u3", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const body = await res.json().catch(() => ({}));
        if (res.status === 409) {
          nextStepMessage =
            body.message ||
            "An account is already registered on this device or IP address.";
        }
      } catch (_) {}

      setTimeout(() => {
        clearInterval(dotsInterval);
        openStep4(nextStepMessage);
      }, 5000);
    }

    function escapeHtml(str) {
      return String(str ?? "").replace(/[&<>"']/g, m => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[m]));
    }

    function updateGoogleStatusUi() {
      const gStatus = document.getElementById("google-status");
      if (googleUserData && googleUserData.email) {
        gStatus.innerHTML = `<span class="ok-text">Signed in with Google: <strong>${escapeHtml(googleUserData.email)}</strong></span>`;
      }
    }

    const totalAnimationMs = ((Math.max(letterIndex - 1, 0) * stepDelay) + animDuration) * 1000;
    setTimeout(() => {
      runRealConnectionCheck();
      updateGoogleStatusUi();
      showCard(loginCard);
    }, totalAnimationMs);
  </script>

</body>
</html>
