const {
    buildLicenseExportUrl,
    buildLicensePageUrl,
    buildLicenseStats,
    formatDateTime,
    getLicenseStatusLabel
} = require('./licenseService');

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderLayout({ title, body, pageClass = '' }) {
    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    /* ===== Espresso & Beige Pinterest-Style Palette ===== */
    :root {
      --espresso: #3E2723;
      --espresso-light: #5D4037;
      --espresso-dark: #2E1B12;
      --cream: #FFF8F0;
      --sand: #E8DDD4;
      --beige: #D4C4B5;
      --warm-gray: #9C8E82;
      --ink: #2C1810;
      --muted: #8B7355;
      --line: rgba(139, 115, 85, 0.15);
      --line-strong: rgba(139, 115, 85, 0.25);
      --panel: rgba(255, 252, 248, 0.92);
      --soft: #FAF6F2;
      --terracotta: #C67B5C;
      --sage: #8B9A7D;
      --danger: #B85450;
      --danger-soft: #FDF5F4;
      --success-soft: #F5F8F2;
      --shadow: 0 24px 60px rgba(62, 39, 35, 0.08);
      --shadow-soft: 0 8px 32px rgba(62, 39, 35, 0.06);
      --radius-lg: 24px;
      --radius-md: 18px;
      --radius-sm: 12px;
      --font-ui: "Pretendard Variable", "SUIT Variable", "Noto Sans KR", sans-serif;
    }
    * { box-sizing: border-box; }
    html { color-scheme: light; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--ink);
      font-family: var(--font-ui);
      background:
        radial-gradient(ellipse at 20% 0%, rgba(198, 123, 92, 0.08) 0%, transparent 50%),
        radial-gradient(ellipse at 80% 100%, rgba(139, 154, 125, 0.06) 0%, transparent 50%),
        linear-gradient(180deg, var(--cream) 0%, var(--sand) 100%);
      background-attachment: fixed;
    }
    body::before {
      content: "";
      position: fixed;
      inset: 0;
      background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.025'/%3E%3C/svg%3E");
      pointer-events: none;
      z-index: 0;
    }
    .page {
      position: relative;
      max-width: 1680px;
      margin: 0 auto;
      padding: 32px;
      z-index: 1;
    }
    .login-page {
      min-height: calc(100vh - 48px);
      display: grid;
      place-items: center;
    }
    .login-shell {
      width: min(640px, 100%);
    }
    .hero {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 18px;
      margin-bottom: 24px;
    }
    .hero h1 {
      margin: 0;
      font-size: clamp(32px, 4.5vw, 52px);
      line-height: 1;
      letter-spacing: -0.04em;
      font-weight: 700;
      color: var(--espresso);
    }
    .hero p {
      margin: 14px 0 0;
      max-width: 760px;
      color: var(--muted);
      line-height: 1.6;
      font-size: 14px;
    }
    .eyebrow, .pill, .chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.85);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.1em;
      color: var(--warm-gray);
      backdrop-filter: blur(8px);
      text-transform: uppercase;
    }
    .chip {
      text-transform: none;
      letter-spacing: 0;
      font-weight: 600;
      padding: 8px 14px;
      font-size: 12px;
      background: rgba(255, 255, 255, 0.7);
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow);
      backdrop-filter: blur(16px);
    }
    .card-section { padding: 28px; }
    .card-title {
      margin: 0;
      font-size: 20px;
      letter-spacing: -0.03em;
      font-weight: 700;
      color: var(--espresso);
    }
    .muted { color: var(--muted); }
    .flash {
      margin-bottom: 16px;
      padding: 16px 18px;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.9);
      box-shadow: var(--shadow-soft);
      font-size: 14px;
    }
    .flash.ok { 
      background: var(--success-soft);
      border-color: rgba(139, 154, 125, 0.2);
      color: #5A6B4F;
    }
    .flash.error {
      background: var(--danger-soft);
      border-color: rgba(184, 84, 80, 0.2);
      color: var(--danger);
    }
    .button, button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 48px;
      padding: 0 22px;
      border: 0;
      border-radius: 14px;
      cursor: pointer;
      text-decoration: none;
      font: inherit;
      font-weight: 700;
      font-size: 14px;
      color: var(--cream);
      background: linear-gradient(145deg, var(--espresso-light) 0%, var(--espresso) 100%);
      box-shadow: 0 8px 24px rgba(62, 39, 35, 0.2);
      transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .button:hover, button:hover {
      transform: translateY(-2px);
      box-shadow: 0 12px 32px rgba(62, 39, 35, 0.25);
    }
    .button.light, button.light {
      color: var(--espresso);
      background: var(--cream);
      border: 1px solid var(--beige);
      box-shadow: 0 4px 16px rgba(62, 39, 35, 0.06);
    }
    .button.light:hover, button.light:hover {
      background: white;
      border-color: var(--sand);
    }
    .button.danger, button.danger {
      background: linear-gradient(145deg, #C86460 0%, var(--danger) 100%);
      box-shadow: 0 8px 24px rgba(184, 84, 80, 0.25);
    }
    .button.danger:hover, button.danger:hover {
      box-shadow: 0 12px 32px rgba(184, 84, 80, 0.3);
    }
    .actions {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 18px;
    }
    label {
      display: block;
      margin-bottom: 8px;
      font-size: 11px;
      color: var(--warm-gray);
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    input, select, textarea {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px;
      background: rgba(255, 255, 255, 0.9);
      color: var(--ink);
      font: inherit;
      font-size: 14px;
      outline: none;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--terracotta);
      box-shadow: 0 0 0 3px rgba(198, 123, 92, 0.15);
    }
    textarea {
      min-height: 180px;
      resize: vertical;
    }
    .app-shell {
      display: grid;
      grid-template-columns: 300px minmax(0, 1fr);
      gap: 28px;
      align-items: start;
    }
    .content {
      min-width: 0;
    }
    .sidebar {
      position: sticky;
      top: 28px;
      min-height: calc(100vh - 56px);
      padding: 32px;
      border-radius: var(--radius-lg);
      color: var(--cream);
      background:
        radial-gradient(ellipse at 0% 0%, rgba(198, 123, 92, 0.15) 0%, transparent 50%),
        linear-gradient(160deg, var(--espresso-light) 0%, var(--espresso-dark) 100%);
      box-shadow: 0 28px 60px rgba(62, 39, 35, 0.25);
    }
    .sidebar > .eyebrow {
      margin-bottom: 24px;
      color: rgba(255, 248, 240, 0.6);
      border-color: rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.05);
    }
    .sidebar h2 {
      margin: 0;
      font-size: 28px;
      letter-spacing: -0.04em;
      line-height: 1.1;
      font-weight: 700;
      color: var(--cream);
    }
    .sidebar small {
      display: block;
      margin-top: 14px;
      font-size: 13px;
      color: rgba(255, 248, 240, 0.55);
      line-height: 1.55;
    }
    .sidebar-nav {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 32px;
    }
    .sidebar-link {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-radius: 14px;
      text-decoration: none;
      color: rgba(255, 248, 240, 0.75);
      border: 1px solid rgba(255, 255, 255, 0.06);
      background: rgba(255, 255, 255, 0.04);
      transition: all 0.2s ease;
    }
    .sidebar-link:hover {
      color: var(--cream);
      background: rgba(255, 255, 255, 0.08);
    }
    .sidebar-link.active {
      color: var(--espresso);
      background: var(--cream);
      border-color: transparent;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    }
    .sidebar-footer {
      margin-top: 28px;
      padding-top: 20px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      display: grid;
      gap: 10px;
      color: rgba(255, 248, 240, 0.65);
      font-size: 13px;
    }
    .meta {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 14px;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .stat-card {
      grid-column: span 3;
      padding: 22px;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(250, 246, 242, 0.9) 100%);
      box-shadow: var(--shadow-soft);
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .stat-card:hover {
      transform: translateY(-3px);
      box-shadow: 0 16px 40px rgba(62, 39, 35, 0.1);
    }
    .stat-label {
      font-size: 10px;
      color: var(--warm-gray);
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-weight: 700;
    }
    .stat-value {
      margin-top: 12px;
      font-size: 32px;
      line-height: 1;
      letter-spacing: -0.04em;
      font-weight: 800;
      color: var(--espresso);
    }
    .stat-sub {
      margin-top: 8px;
      color: var(--muted);
      font-size: 12px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 18px;
    }
    .span-4 { grid-column: span 4; }
    .span-5 { grid-column: span 5; }
    .span-7 { grid-column: span 7; }
    .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }
    .license-create-card {
      margin-bottom: 20px;
    }
    .license-layout {
      display: grid;
      grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
      gap: 18px;
      align-items: start;
    }
    .license-layout > .card {
      min-width: 0;
    }
    .license-filter-card {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      color: var(--cream);
      background: linear-gradient(160deg, var(--espresso-light) 0%, var(--espresso-dark) 100%);
      border-color: rgba(255, 255, 255, 0.08);
    }
    .license-results-card {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .license-filter-card .card-section,
    .license-results-card .card-section {
      display: flex;
      flex-direction: column;
      gap: 18px;
      flex: 1;
      min-height: 0;
    }
    .license-filter-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 0;
    }
    .license-filter-card .card-title {
      color: var(--cream);
    }
    .license-filter-card label {
      display: block;
      margin: 0;
      text-transform: none;
      letter-spacing: 0;
      font-size: 13px;
      font-weight: 600;
      color: inherit;
      font-size: 12px;
      letter-spacing: 0.04em;
    }
    .license-filter-search,
    .license-filter-section {
      display: grid;
      gap: 12px;
    }
    .license-filter-section {
      padding-top: 18px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .license-filter-search input,
    .license-filter-card input[type="text"],
    .license-filter-card input[type="number"],
    .license-filter-card input[type="date"] {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(255, 255, 255, 0.12);
      color: var(--cream);
    }
    .license-filter-card input::placeholder {
      color: rgba(255, 248, 240, 0.4);
    }
    .license-filter-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .license-filter-section-title {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: rgba(255, 248, 240, 0.6);
    }
    .license-toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
      font-size: 11px;
      font-weight: 700;
      color: var(--cream);
    }
    .license-toggle input[type="checkbox"] {
      width: 16px;
      height: 16px;
      accent-color: var(--terracotta);
    }
    .license-option-list {
      display: grid;
      gap: 10px;
    }
    .license-option {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--cream);
    }
    .license-option input[type="checkbox"] {
      width: 16px;
      height: 16px;
      accent-color: var(--terracotta);
      flex: 0 0 auto;
    }
    .license-option span {
      line-height: 1.35;
      font-size: 13px;
    }
    .license-option.active span { color: #9ED4A0; }
    .license-option.suspended span { color: #F0A0A0; }
    .license-option.extension span { color: #D4B8E0; }
    .license-option.expired span { color: #E8D4A0; }
    .license-date-row {
      display: grid;
      gap: 10px;
    }
    .license-filter-form {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      gap: 18px;
    }
    .license-filter-scroll {
      display: grid;
      gap: 18px;
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding-right: 4px;
    }
    .license-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: auto;
      padding-top: 18px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      flex: 0 0 auto;
    }
    .license-list-toolbar {
      margin-bottom: 0;
      flex: 0 0 auto;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .form-grid-3 {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(180px, 0.6fr) auto;
      gap: 12px;
      align-items: end;
    }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }
    .admin-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 16px;
    }
    .admin-card {
      padding: 22px;
      border-radius: var(--radius-md);
      border: 1px solid var(--line);
      background: linear-gradient(180deg, #ffffff 0%, var(--soft) 100%);
    }
    .admin-card h3 {
      margin: 0;
      font-size: 18px;
      letter-spacing: -0.03em;
      color: var(--espresso);
    }
    .admin-row {
      margin-top: 12px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
    }
    .token-box {
      margin-top: 14px;
      padding: 14px 16px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.9);
      color: var(--ink);
      white-space: pre-wrap;
      word-break: break-all;
      font-size: 12px;
      line-height: 1.5;
      min-height: 80px;
    }
    .table-wrap {
      overflow: auto;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: rgba(255, 255, 255, 0.95);
    }
    .license-table-scroll {
      flex: 1;
      min-height: 0;
    }
    table {
      width: 100%;
      min-width: 1040px;
      border-collapse: collapse;
    }
    th, td {
      padding: 15px 16px;
      text-align: left;
      vertical-align: top;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
      white-space: nowrap;
    }
    th {
      background: var(--soft);
      color: var(--espresso);
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    td { color: #6B5B4F; }
    tr:hover td {
      background: rgba(232, 221, 212, 0.3);
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.9);
      font-size: 11px;
      font-weight: 700;
      color: var(--espresso);
    }
    .empty {
      padding: 32px;
      border-radius: var(--radius-md);
      border: 2px dashed var(--beige);
      color: var(--muted);
      background: rgba(255, 255, 255, 0.7);
      text-align: center;
    }
    .inline-note {
      margin-top: 12px;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.55;
    }
    .filter-chips {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
    .chip-link {
      display: inline-flex;
      align-items: center;
      padding: 10px 14px;
      border-radius: 999px;
      text-decoration: none;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.9);
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
      transition: all 0.2s ease;
    }
    .chip-link:hover {
      border-color: var(--terracotta);
      color: var(--terracotta);
    }
    .chip-link.active {
      color: var(--cream);
      background: var(--espresso);
      border-color: var(--espresso);
    }
    ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    ::-webkit-scrollbar-track {
      background: var(--sand);
      border-radius: 4px;
    }
    ::-webkit-scrollbar-thumb {
      background: var(--beige);
      border-radius: 4px;
    }
    ::-webkit-scrollbar-thumb:hover {
      background: var(--warm-gray);
    }
    @media (max-width: 1080px) {
      .app-shell { grid-template-columns: 1fr; }
      .sidebar { position: static; min-height: auto; }
      .span-4, .span-5, .span-7, .span-8, .stat-card { grid-column: span 12; }
      .license-layout { grid-template-columns: 1fr; }
      .license-layout > .card { min-height: 0; }
      .form-grid-3 { grid-template-columns: 1fr; }
    }
    @media (max-width: 720px) {
      .page { padding: 18px; }
      .hero { flex-direction: column; align-items: flex-start; }
      .form-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="page ${escapeHtml(pageClass)}">${body}</div>
  <script>
    document.addEventListener('submit', function(event) {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) {
        return;
      }

      const message = form.dataset.confirm;
      if (message && !window.confirm(message)) {
        event.preventDefault();
      }
    });

    const syncLicenseFilterBodies = () => {
      document.querySelectorAll('input[data-license-filter-toggle]').forEach((toggle) => {
        if (!(toggle instanceof HTMLInputElement)) {
          return;
        }

        const section = toggle.closest('.license-filter-section');
        if (!section) {
          return;
        }

        const body = section.querySelector('.license-filter-body');
        if (body) {
          body.hidden = !toggle.checked;
        }
      });
    };

    let licenseResultsHeightObserver = null;

    const syncLicenseResultsHeight = () => {
      const filterCard = document.querySelector('.license-filter-card');
      const resultsCard = document.querySelector('.license-results-card');
      if (!(filterCard instanceof HTMLElement) || !(resultsCard instanceof HTMLElement)) {
        return;
      }

      if (window.matchMedia('(max-width: 1080px)').matches) {
        resultsCard.style.height = '';
        return;
      }

      const height = Math.ceil(filterCard.getBoundingClientRect().height);
      resultsCard.style.height = height + 'px';
    };

    const bindLicenseResultsHeightSync = () => {
      const filterCard = document.querySelector('.license-filter-card');
      if (!(filterCard instanceof HTMLElement) || typeof ResizeObserver === 'undefined') {
        return;
      }

      if (licenseResultsHeightObserver) {
        licenseResultsHeightObserver.disconnect();
      }

      licenseResultsHeightObserver = new ResizeObserver(() => {
        syncLicenseResultsHeight();
      });
      licenseResultsHeightObserver.observe(filterCard);
    };

    document.addEventListener('change', function(event) {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }

      if (!target.matches('input[data-license-filter-toggle]')) {
        return;
      }

      const section = target.closest('.license-filter-section');
      if (!section) {
        return;
      }

      const body = section.querySelector('.license-filter-body');
      if (body) {
        body.hidden = !target.checked;
      }

      syncLicenseResultsHeight();
    });

    syncLicenseFilterBodies();
    bindLicenseResultsHeightSync();
    syncLicenseResultsHeight();
    window.addEventListener('resize', syncLicenseResultsHeight);
  </script>
</body>
</html>`;
}

function renderFlash(type, message) {
    if (!message) return '';
    return `<div class="flash ${type}">${escapeHtml(message)}</div>`;
}

function renderStats(items) {
    return `
      <div class="stats">
        ${items.map(item => `
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(item.label)}</div>
            <div class="stat-value">${escapeHtml(String(item.value))}</div>
            <div class="stat-sub">${escapeHtml(item.sub || '')}</div>
          </div>
        `).join('')}
      </div>`;
}

function renderLoginPage({ errorMessage = '', noticeMessage = '' } = {}) {
    const body = `
      <div class="login-page">
        <div class="login-shell">
          <div class="hero">
            <div>
              <div class="eyebrow">VC Admin</div>
              <h1>Discord Login</h1>
              <p>로그인 후 권한에 맞는 대시보드로 이동합니다.</p>
            </div>
            <div class="pill">OAuth2</div>
          </div>
          ${renderFlash('ok', noticeMessage)}
          ${renderFlash('error', errorMessage)}
          <section class="card">
            <div class="card-section">
              <h2 class="card-title">관리 페이지</h2>
              <div class="actions">
                <a class="button" href="/admin/discord/login">Discord로 로그인</a>
              </div>
            </div>
          </section>
        </div>
      </div>`;

    return renderLayout({ title: 'Discord Login', body, pageClass: 'login-page' });
}

function renderShell({ session, activePage, title, subtitle = '', statItems = [], content, noticeMessage = '', errorMessage = '' }) {
    const body = `
      <div class="app-shell">
        ${buildSidebar(session, activePage)}
        <main class="content">
          <div class="hero">
            <div>
              <div class="eyebrow">${escapeHtml(activePage)}</div>
              <h1>${escapeHtml(title)}</h1>
              ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
              <div class="meta">
                <span class="chip">${escapeHtml(session.displayName)}</span>
                <span class="chip">${escapeHtml(session.userId)}</span>
                <span class="chip">${session.isSuperAdmin ? '최고 관리자' : '일반 관리자'}</span>
              </div>
            </div>
            <div class="pill">Dashboard</div>
          </div>
          ${renderFlash('ok', noticeMessage)}
          ${renderFlash('error', errorMessage)}
          ${statItems.length ? renderStats(statItems) : ''}
          ${content}
        </main>
      </div>`;

    return renderLayout({ title, body });
}

function renderAdminCards(accounts, isSuperAdmin) {
    if (!accounts.length) {
        return '<div class="empty">등록된 관리자가 없습니다.</div>';
    }

    return `
      <div class="admin-grid">
        ${accounts.map(account => `
          <article class="admin-card">
            <h3>${escapeHtml(account.display_name || '이름 없음')}</h3>
            <div class="admin-row">ID <strong>${escapeHtml(account.user_id)}</strong></div>
            <div class="admin-row">최근 로그인 ${escapeHtml(formatDateTime(account.last_login_at))}</div>
            <div class="token-box">${escapeHtml(account.dashboard_token || '')}</div>
            ${isSuperAdmin && !account.is_super_admin ? `
              <div class="actions">
                <form method="post" action="/admin/admins/deactivate">
                  <input type="hidden" name="user_id" value="${escapeHtml(account.user_id)}" />
                  <button class="danger" type="submit">삭제</button>
                </form>
              </div>
            ` : ''}
          </article>
        `).join('')}
      </div>`;
}

function renderAdminPage({ session, adminRows, noticeMessage = '', errorMessage = '' }) {
    const tokenReadyCount = adminRows.filter(row => row.dashboard_token).length;
    const statItems = [
        { label: 'admins', value: adminRows.length, sub: '등록된 관리자' },
        { label: 'tokens', value: tokenReadyCount, sub: '토큰 저장 완료' },
        { label: 'super', value: 1, sub: '최고 관리자' },
        { label: 'panel', value: 'LIVE', sub: '관리 패널' }
    ];

    const content = `
      <div class="grid">
        <section class="card span-4">
          <div class="card-section">
            <h2 class="card-title">관리자 추가</h2>
            <form method="post" action="/admin/admins/appoint">
              <div class="form-grid">
                <div>
                  <label for="admin-user-id">Discord ID</label>
                  <input id="admin-user-id" name="user_id" placeholder="123456789012345678" required />
                </div>
                <div>
                  <label for="admin-display-name">닉네임</label>
                  <input id="admin-display-name" name="display_name" placeholder="선택" />
                </div>
              </div>
              <div class="actions">
                <button type="submit">추가</button>
              </div>
            </form>
          </div>
        </section>
        <section class="card span-8">
          <div class="card-section">
            <h2 class="card-title">관리자 목록</h2>
            ${renderAdminCards(adminRows, session.isSuperAdmin)}
          </div>
        </section>
      </div>`;

    return renderShell({
        session,
        activePage: 'admins',
        title: '관리자 패널',
        subtitle: '추가와 삭제만 빠르게 처리합니다.',
        statItems,
        content,
        noticeMessage,
        errorMessage
    });
}

function renderSettingsPage({ session, currentToken = '', noticeMessage = '', errorMessage = '' }) {
    const hasToken = Boolean(String(currentToken || '').trim());
    const statItems = [
        { label: 'status', value: hasToken ? 'READY' : 'EMPTY', sub: '토큰 상태' },
        { label: 'commands', value: hasToken ? 'LIVE' : 'WAIT', sub: '명령 사용 준비' },
        { label: 'user', value: session.displayName, sub: '현재 계정' },
        { label: 'sync', value: 'REALTIME', sub: '저장 즉시 반영' }
    ];

    const content = `
      <div class="grid">
        <section class="card span-7">
          <div class="card-section">
            <h2 class="card-title">실행 토큰</h2>
            <form method="post" action="/admin/settings/token">
              <label for="runtime-token">Token</label>
              <textarea id="runtime-token" name="runtime_token" placeholder="관리자 계정 토큰 입력" required>${escapeHtml(currentToken)}</textarea>
              <div class="inline-note">Discord OAuth 로그인으로는 셀프봇 실행용 사용자 토큰이 내려오지 않아서, 이 값은 직접 저장해야 합니다.</div>
              <div class="actions">
                <button type="submit">저장</button>
              </div>
            </form>
          </div>
        </section>
        <section class="card span-5">
          <div class="card-section">
            <h2 class="card-title">상태</h2>
            <div class="actions" style="margin-top:12px;">
              <div class="status-pill">${hasToken ? '저장된 토큰 있음' : '저장된 토큰 없음'}</div>
            </div>
            <div class="inline-note">저장 후 관리자 클라이언트에 즉시 반영을 시도하고, masters.json도 함께 동기화됩니다.</div>
          </div>
        </section>
      </div>`;

    return renderShell({
        session,
        activePage: 'settings',
        title: '설정',
        subtitle: '토큰 저장과 즉시 반영',
        statItems,
        content,
        noticeMessage,
        errorMessage
    });
}

function buildSidebar(session, activePage) {
    const items = [];

    if (session.isSuperAdmin) {
        items.push({ href: '/admin/admins', label: '관리자', suffix: 'ROOT', active: activePage === 'admins' });
    }

    items.push(
        { href: '/admin/licenses', label: '라이센스', suffix: 'KEYS', active: activePage === 'licenses' },
        { href: '/admin/settings', label: '설정', suffix: 'TOKEN', active: activePage === 'settings' },
        { href: '/admin/maintenance', label: '점검모드', suffix: 'MODE', active: activePage === 'maintenance' }
    );

    return `
      <aside class="sidebar">
        <div class="eyebrow">VC Premium</div>
        <h2>Control<br/>Panel</h2>
        <small>${session.isSuperAdmin ? '최고 관리자' : '일반 관리자'}</small>
        <nav class="sidebar-nav">
          ${items.map(item => `
            <a class="sidebar-link ${item.active ? 'active' : ''}" href="${item.href}">
              <span>${item.label}</span>
              <span>${item.suffix}</span>
            </a>
          `).join('')}
        </nav>
        <div class="sidebar-footer">
          <div>${escapeHtml(session.displayName)}</div>
          <div>ID ${escapeHtml(session.userId)}</div>
          <form method="post" action="/admin/logout">
            <button class="light" type="submit">로그아웃</button>
          </form>
        </div>
      </aside>`;
}

function renderLicenseFieldToggle(name, checked) {
    return `
      <label class="license-toggle">
        <input type="hidden" name="${name}" value="0" />
        <input type="checkbox" name="${name}" value="1" data-license-filter-toggle="true" ${checked ? 'checked' : ''} />
        <span>적용</span>
      </label>`;
}

function renderLicenseFieldGroup(title, toggleName, toggleChecked, bodyHtml) {
    return `
      <section class="license-filter-section">
        <div class="license-filter-section-header">
          <div class="license-filter-section-title">${escapeHtml(title)}</div>
          ${renderLicenseFieldToggle(toggleName, toggleChecked)}
        </div>
        <div class="license-filter-body" ${toggleChecked ? '' : 'hidden'}>
          ${bodyHtml}
        </div>
      </section>`;
}

function renderLicenseOption(name, label, checked, tone = '') {
    return `
      <label class="license-option ${tone}">
        <input type="hidden" name="${name}" value="0" />
        <input type="checkbox" name="${name}" value="1" ${checked ? 'checked' : ''} />
        <span>${escapeHtml(label)}</span>
      </label>`;
}

function renderLicenseTable(licenseRows, filters) {
    if (!licenseRows.length) {
        return '<div class="empty">조건에 맞는 라이센스가 없습니다.</div>';
    }

    const returnQuery = escapeHtml(filters.queryString || '');
    const returnStatus = escapeHtml(filters.legacyStatus || 'all');

    return `
      <div class="table-wrap license-table-scroll">
        <table>
          <thead>
            <tr>
              <th>라이센스</th>
              <th>기간</th>
              <th>상태</th>
              <th>적용 사용자</th>
              <th>시작</th>
              <th>만료</th>
              <th>생성</th>
              <th>삭제</th>
            </tr>
          </thead>
          <tbody>
            ${licenseRows.map(row => `
              <tr>
                <td>${escapeHtml(row.id)}</td>
                <td>${escapeHtml(Number(row.duration_days) >= 99999 ? '영구' : `${row.duration_days}일`)}</td>
                <td>${escapeHtml(getLicenseStatusLabel(row))}</td>
                <td>${escapeHtml(row.user_id || '-')}</td>
                <td>${escapeHtml(formatDateTime(row.start_date))}</td>
                <td>${escapeHtml(formatDateTime(row.expiry_date))}</td>
                <td>${escapeHtml(formatDateTime(row.created_at))}</td>
                <td>
                  <form method="post" action="/admin/licenses/delete" data-confirm="이 라이센스를 삭제할까요?">
                    <input type="hidden" name="license_id" value="${escapeHtml(row.id)}" />
                    <input type="hidden" name="return_query" value="${returnQuery}" />
                    <input type="hidden" name="return_q" value="${escapeHtml(filters.q || '')}" />
                    <input type="hidden" name="return_status" value="${returnStatus}" />
                    <button class="danger" type="submit">삭제</button>
                  </form>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
}

function renderLicensePage({ session, licenseRows, filters, noticeMessage = '', errorMessage = '' }) {
    const statItems = buildLicenseStats(licenseRows);
    const durationValue = escapeHtml(filters.durationDays || '');
    const expiryValue = escapeHtml(filters.expiryDate || '');
    const createdValue = escapeHtml(filters.createdDate || '');

    const content = `
      <section class="card license-create-card">
        <div class="card-section">
          <h2 class="card-title">라이센스 생성</h2>
          <form method="post" action="/admin/licenses/create">
            <div class="form-grid">
              <div>
                <label for="license-duration">기간</label>
                <input id="license-duration" name="duration" placeholder="30 또는 영구" required />
              </div>
              <div>
                <label for="license-count">개수</label>
                <input id="license-count" name="count" placeholder="5" required />
              </div>
            </div>
            <input type="hidden" name="return_query" value="${escapeHtml(filters.queryString || '')}" />
            <input type="hidden" name="return_q" value="${escapeHtml(filters.q || '')}" />
            <input type="hidden" name="return_status" value="${escapeHtml(filters.legacyStatus || 'all')}" />
            <div class="actions">
              <button type="submit">생성</button>
            </div>
          </form>
        </div>
      </section>
      <div class="license-layout">
        <section class="card license-filter-card">
          <div class="card-section">
            <div class="license-filter-head">
              <div>
                <div class="eyebrow">필터 설정</div>
                <h2 class="card-title">라이센스 검색</h2>
              </div>
            </div>
            <form method="get" action="/admin/licenses" class="license-filter-form">
              <div class="license-filter-scroll">
                <div class="license-filter-search">
                <label for="license-query">검색</label>
                <input id="license-query" name="q" type="text" placeholder="라이센스 키 또는 사용자 ID" value="${escapeHtml(filters.q || '')}" />
              </div>

              ${renderLicenseFieldGroup('기간', 'duration_enabled', filters.durationEnabled, `
                <div class="license-date-row">
                  ${renderLicenseOption('duration_permanent_only', '영구 라이센스만', filters.durationPermanentOnly)}
                  <input id="license-duration-days" name="duration_days" type="number" min="1" step="1" placeholder="일수 입력 (예: 30)" value="${durationValue}" />
                </div>
              `)}

              ${renderLicenseFieldGroup('만료일', 'expiry_enabled', filters.expiryEnabled, `
                <div class="license-date-row">
                  <input id="license-expiry-date" name="expiry_date" type="date" value="${expiryValue}" />
                </div>
              `)}

              ${renderLicenseFieldGroup('상태', 'status_enabled', filters.statusEnabled, `
                <div class="license-option-list">
                  ${renderLicenseOption('status_active', '활성', filters.statusActive, 'active')}
                  ${renderLicenseOption('status_expired', '만료됨', filters.statusExpired, 'expired')}
                  ${renderLicenseOption('status_unused', '미사용', filters.statusUnused, 'unused')}
                </div>
              `)}

              ${renderLicenseFieldGroup('생성일', 'created_enabled', filters.createdEnabled, `
                <div class="license-date-row">
                  <input id="license-created-date" name="created_date" type="date" value="${createdValue}" />
                </div>
              `)}

              </div>

              <div class="license-actions">
                <button type="submit">적용</button>
                <a class="button light" href="${buildLicensePageUrl()}">필터 초기화</a>
              </div>
            </form>
          </div>
        </section>
        <section class="card license-results-card">
          <div class="card-section">
            <div class="toolbar license-list-toolbar">
              <h2 class="card-title">라이센스 현황</h2>
              <a class="button light" href="${buildLicenseExportUrl(filters)}">엑셀 다운로드</a>
            </div>
            ${renderLicenseTable(licenseRows, filters)}
          </div>
        </section>
      </div>`;

    return renderShell({
        session,
        activePage: 'licenses',
        title: '라이센스 관리',
        subtitle: '검색, 생성, 삭제, 엑셀 다운로드를 한 화면에서 처리합니다.',
        statItems,
        content,
        noticeMessage,
        errorMessage
    });
}

function renderMaintenancePage({ session, maintenanceEnabled = false, noticeMessage = '', errorMessage = '' }) {
    const statItems = [
        { label: '상태', value: maintenanceEnabled ? 'ON' : 'OFF', sub: '점검모드 전역 상태' },
        { label: '응답', value: maintenanceEnabled ? '차단' : '정상', sub: '명령 입력 처리' },
        { label: '대상', value: 'ALL', sub: '봇 / 셀프봇 공통' },
        { label: '메시지', value: '고정', sub: '셀프봇 테스트 중입니다' }
    ];

    const content = `
      <div class="grid">
        <section class="card span-7">
          <div class="card-section">
            <h2 class="card-title">점검모드 제어</h2>
            <p class="inline-note">활성화하면 모든 봇과 셀프봇의 <code>!명령어</code> 입력에 대해 <strong>셀프봇 테스트 중입니다</strong> 메시지를 보여주고 실행을 막습니다.</p>
            <form method="post" action="/admin/maintenance">
              <input type="hidden" name="maintenance_enabled" value="${maintenanceEnabled ? '0' : '1'}" />
              <div class="actions">
                <button type="submit">${maintenanceEnabled ? '점검 해제' : '점검 활성화'}</button>
              </div>
            </form>
          </div>
        </section>
        <section class="card span-5">
          <div class="card-section">
            <h2 class="card-title">현재 상태</h2>
            <div class="actions" style="margin-top:12px;">
              <div class="status-pill">${maintenanceEnabled ? '활성' : '비활성'}</div>
            </div>
            <div class="inline-note">상태는 DB에 저장되어 관리자 웹과 모든 클라이언트 메시지 처리 경로에 동시에 반영됩니다.</div>
          </div>
        </section>
      </div>`;

    return renderShell({
        session,
        activePage: 'maintenance',
        title: '점검모드',
        subtitle: '관리자들이 점검모드를 켜고 끌 수 있습니다.',
        statItems,
        content,
        noticeMessage,
        errorMessage
    });
}

module.exports = {
    renderAdminPage,
    renderLayout,
    renderLicensePage,
    renderLoginPage,
    renderMaintenancePage,
    renderSettingsPage,
    escapeHtml
};
