// State
let allResults = [];
let isRunning = false;
let isPaused = false;
let currentFilter = 'all';
let searchQuery = '';
let eventSource = null;

// DOM Elements
const settingsCard = document.getElementById('settingsCard');
const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
const gmailUser = document.getElementById('gmailUser');
const gmailPass = document.getElementById('gmailPass');
const togglePassBtn = document.getElementById('togglePassBtn');
const engineMode = document.getElementById('engineMode');
const bounceWait = document.getElementById('bounceWait');
const sendDelay = document.getElementById('sendDelay');
const smartCache = document.getElementById('smartCache');
const autoDelete = document.getElementById('autoDelete');
const senderName = document.getElementById('senderName');
const emailSubject = document.getElementById('emailSubject');
const emailBody = document.getElementById('emailBody');
const rotateTemplates = document.getElementById('rotateTemplates');
const testConnectionBtn = document.getElementById('testConnectionBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const connectionStatus = document.getElementById('connectionStatus');
const dailyLimitBanner = document.getElementById('dailyLimitBanner');
const dismissBannerBtn = document.getElementById('dismissBannerBtn');

const emailInput = document.getElementById('emailInput');
const fileUpload = document.getElementById('fileUpload');
const inputStats = document.getElementById('inputStats');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');
const clearBtn = document.getElementById('clearBtn');

const statTotal = document.getElementById('statTotal');
const statValid = document.getElementById('statValid');
const statInvalid = document.getElementById('statInvalid');
const statPending = document.getElementById('statPending');

const countAll = document.getElementById('countAll');
const countValid = document.getElementById('countValid');
const countInvalid = document.getElementById('countInvalid');
const countPending = document.getElementById('countPending');

const progressBar = document.getElementById('progressBar');
const progressLabel = document.getElementById('progressLabel');

const copyStatusBtn = document.getElementById('copyStatusBtn');
const copyBothBtn = document.getElementById('copyBothBtn');
const downloadCsvBtn = document.getElementById('downloadCsvBtn');

const tableSearch = document.getElementById('tableSearch');
const filterPills = document.querySelectorAll('.filter-pills .pill');
const resultsBody = document.getElementById('resultsBody');
const toastEl = document.getElementById('toast');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  loadConfig();
  connectSSE();
  setupEventListeners();
  updateInputStats();
});

// Load Config from Backend
async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    const data = await res.json();
    if (data.user) gmailUser.value = data.user;
    if (data.pass) gmailPass.value = data.pass;
    if (data.senderName) senderName.value = data.senderName;
    if (data.subject) emailSubject.value = data.subject;
    if (data.body) emailBody.value = data.body;
    if (data.rotateTemplates !== undefined) rotateTemplates.checked = data.rotateTemplates;
    if (data.mode && engineMode) engineMode.value = data.mode;
    if (data.bounceWaitSeconds) bounceWait.value = data.bounceWaitSeconds;
    if (data.delayBetweenSendsMs) sendDelay.value = data.delayBetweenSendsMs / 1000;
    if (data.smartCacheDuplicates !== undefined) smartCache.checked = data.smartCacheDuplicates;
    if (data.deleteBounces !== undefined) autoDelete.checked = data.deleteBounces;
  } catch (err) {
    console.error('Failed to load config:', err);
  }
}

// Save Settings
async function saveConfig() {
  try {
    const payload = {
      user: gmailUser.value.trim(),
      pass: gmailPass.value.trim(),
      senderName: senderName.value.trim(),
      subject: emailSubject.value.trim() || 'Hi',
      body: emailBody.value.trim() || "Hi,\n\nHope you're doing well!\n\nBest,",
      rotateTemplates: rotateTemplates.checked,
      mode: engineMode ? engineMode.value : 'pipelined',
      bounceWaitSeconds: parseInt(bounceWait.value, 10),
      delayBetweenSendsMs: Math.round(parseFloat(sendDelay.value) * 1000),
      smartCacheDuplicates: smartCache.checked,
      deleteBounces: autoDelete.checked
    };
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    showToast('Settings saved successfully', 'success');
  } catch (err) {
    showToast('Failed to save settings', 'error');
  }
}

// Test Connection
async function testConnection() {
  testConnectionBtn.disabled = true;
  connectionStatus.textContent = 'Testing connection...';
  connectionStatus.className = 'status-msg';

  try {
    const payload = {
      user: gmailUser.value.trim(),
      pass: gmailPass.value.trim()
    };
    const res = await fetch('/api/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      connectionStatus.textContent = '✅ ' + data.message;
      connectionStatus.className = 'status-msg success';
      showToast('Connected to Gmail successfully!', 'success');
    } else {
      connectionStatus.textContent = '❌ ' + (data.message || 'Connection failed');
      connectionStatus.className = 'status-msg error';
    }
  } catch (err) {
    connectionStatus.textContent = '❌ Error testing connection';
    connectionStatus.className = 'status-msg error';
  } finally {
    testConnectionBtn.disabled = false;
  }
}

// Server-Sent Events (Live streaming updates)
function connectSSE() {
  if (eventSource) eventSource.close();
  eventSource = new EventSource('/api/events');

  eventSource.addEventListener('init', (e) => {
    const data = JSON.parse(e.data);
    if (data.results && data.results.length > 0) {
      allResults = data.results;
      isRunning = data.isRunning;
      isPaused = data.isPaused;
      updateControlButtons();
      renderTable();
      updateStats();
    }
  });

  eventSource.addEventListener('started', (e) => {
    const data = JSON.parse(e.data);
    allResults = data.results;
    isRunning = true;
    isPaused = false;
    updateControlButtons();
    renderTable();
    updateStats();
    showToast('Validation started', 'info');
  });

  eventSource.addEventListener('rowUpdate', (e) => {
    const row = JSON.parse(e.data);
    if (allResults[row.index]) {
      allResults[row.index] = row;
      updateSingleRowInDOM(row);
      updateStats();
    }
  });

  eventSource.addEventListener('progress', (e) => {
    const data = JSON.parse(e.data);
    const pct = Math.round((data.currentIndex / data.total) * 100);
    progressBar.style.width = pct + '%';
    progressLabel.innerHTML = `<span>Processing row ${data.currentIndex + 1} of ${data.total}</span><span>${pct}%</span>`;
  });

  eventSource.addEventListener('completed', (e) => {
    const data = JSON.parse(e.data);
    allResults = data.results;
    isRunning = false;
    isPaused = false;
    updateControlButtons();
    progressBar.style.width = '100%';
    progressLabel.innerHTML = `<span>Validation complete!</span><span>100%</span>`;
    renderTable();
    updateStats();
    showToast('Validation complete! Status column ready to copy.', 'success');
  });

  eventSource.addEventListener('paused', () => {
    isPaused = true;
    updateControlButtons();
    showToast('Validation paused', 'info');
  });

  eventSource.addEventListener('resumed', () => {
    isPaused = false;
    updateControlButtons();
    showToast('Validation resumed', 'info');
  });

  eventSource.addEventListener('stopped', (e) => {
    const data = JSON.parse(e.data);
    if (data.results) allResults = data.results;
    isRunning = false;
    isPaused = false;
    updateControlButtons();
    showToast('Validation stopped', 'info');
  });

  eventSource.addEventListener('dailyLimitExceeded', (e) => {
    const data = JSON.parse(e.data);
    if (dailyLimitBanner) dailyLimitBanner.style.display = 'flex';
    isRunning = false;
    isPaused = false;
    updateControlButtons();
    showToast('⚠️ Gmail daily sending limit reached (550-5.4.5)', 'error');
  });
}

// Event Listeners
function setupEventListeners() {
  if (dismissBannerBtn) {
    dismissBannerBtn.addEventListener('click', () => {
      if (dailyLimitBanner) dailyLimitBanner.style.display = 'none';
    });
  }

  toggleSettingsBtn.addEventListener('click', () => {
    settingsCard.classList.toggle('collapsed');
  });

  togglePassBtn.addEventListener('click', () => {
    if (gmailPass.type === 'password') {
      gmailPass.type = 'text';
      togglePassBtn.textContent = 'Hide';
    } else {
      gmailPass.type = 'password';
      togglePassBtn.textContent = 'Show';
    }
  });

  saveSettingsBtn.addEventListener('click', saveConfig);
  testConnectionBtn.addEventListener('click', testConnection);

  emailInput.addEventListener('input', updateInputStats);

  fileUpload.addEventListener('change', handleFileUpload);

  startBtn.addEventListener('click', startValidation);
  pauseBtn.addEventListener('click', togglePause);
  stopBtn.addEventListener('click', stopValidation);
  clearBtn.addEventListener('click', clearAll);

  // KEY FEATURE: 1-Click Copy Status Column
  copyStatusBtn.addEventListener('click', copyStatusColumn);
  copyBothBtn.addEventListener('click', copyBothColumns);
  downloadCsvBtn.addEventListener('click', downloadCsv);

  tableSearch.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase();
    renderTable();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      filterPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.getAttribute('data-filter');
      renderTable();
    });
  });
}

// Update input stats
function updateInputStats() {
  const lines = getRawInputLines();
  const total = lines.length;
  if (total === 0) {
    inputStats.textContent = '0 rows detected';
    return;
  }
  const uniqueCount = new Set(lines.map((l) => l.trim().toLowerCase())).size;
  const duplicateCount = total - uniqueCount;
  inputStats.textContent = `${total} rows (Original order intact${duplicateCount > 0 ? ` • ${duplicateCount} duplicates` : ''})`;
}

function getRawInputLines() {
  const raw = emailInput.value;
  if (!raw.trim()) return [];
  // Split on newlines, preserving exact line sequence
  return raw.split(/\r?\n/).filter((line) => line !== '');
}

// Handle File Upload
function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (evt) => {
    const text = evt.target.result;
    // Simple CSV / text parsing: split by lines, extract first column if CSV
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
    const cleanLines = lines.map((line) => {
      // If comma or tab separated, take first column
      if (line.includes(',')) return line.split(',')[0].replace(/^["']|["']$/g, '').trim();
      if (line.includes('\t')) return line.split('\t')[0].replace(/^["']|["']$/g, '').trim();
      return line.trim();
    });

    emailInput.value = cleanLines.join('\n');
    updateInputStats();
    showToast(`Loaded ${cleanLines.length} rows from file`, 'success');
  };
  reader.readAsText(file);
}

// Start Validation
async function startValidation() {
  const lines = getRawInputLines();
  if (lines.length === 0) {
    showToast('Please paste or upload email addresses first.', 'error');
    return;
  }

  if (!gmailUser.value.trim() || !gmailPass.value.trim()) {
    settingsCard.classList.remove('collapsed');
    showToast('Please configure your secondary Gmail and App Password first.', 'error');
    return;
  }

  try {
    if (dailyLimitBanner) dailyLimitBanner.style.display = 'none';

    const payload = {
      emails: lines,
      user: gmailUser.value.trim(),
      pass: gmailPass.value.trim(),
      senderName: senderName.value.trim(),
      subject: emailSubject.value.trim() || 'Hi',
      body: emailBody.value.trim() || "Hi,\n\nHope you're doing well!\n\nBest,",
      rotateTemplates: rotateTemplates.checked,
      mode: engineMode ? engineMode.value : 'pipelined',
      bounceWaitSeconds: parseInt(bounceWait.value, 10),
      delayBetweenSendsMs: Math.round(parseFloat(sendDelay.value) * 1000),
      smartCacheDuplicates: smartCache.checked,
      deleteBounces: autoDelete.checked
    };

    const res = await fetch('/api/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Failed to start validation', 'error');
    }
  } catch (err) {
    showToast('Error starting validation: ' + err.message, 'error');
  }
}

// Pause / Resume
async function togglePause() {
  const endpoint = isPaused ? '/api/resume' : '/api/pause';
  await fetch(endpoint, { method: 'POST' });
}

// Stop
async function stopValidation() {
  await fetch('/api/stop', { method: 'POST' });
}

// Clear
function clearAll() {
  if (isRunning) {
    showToast('Cannot clear while running. Stop first.', 'error');
    return;
  }
  emailInput.value = '';
  fileUpload.value = '';
  allResults = [];
  updateInputStats();
  renderTable();
  updateStats();
  progressBar.style.width = '0%';
  progressLabel.textContent = 'Ready to validate';
}

// Update control buttons
function updateControlButtons() {
  startBtn.disabled = isRunning;
  pauseBtn.disabled = !isRunning;
  stopBtn.disabled = !isRunning;

  if (isPaused) {
    pauseBtn.textContent = 'Resume';
    pauseBtn.className = 'btn btn-success';
  } else {
    pauseBtn.textContent = 'Pause';
    pauseBtn.className = 'btn btn-warning';
  }
}

// Update Statistics
function updateStats() {
  const total = allResults.length;
  let valid = 0;
  let invalid = 0;
  let pending = 0;

  allResults.forEach((r) => {
    if (r.status === 'VALID') valid++;
    else if (r.status === 'INVALID') invalid++;
    else pending++;
  });

  statTotal.textContent = total;
  statValid.textContent = valid;
  statInvalid.textContent = invalid;
  statPending.textContent = pending;

  countAll.textContent = total;
  countValid.textContent = valid;
  countInvalid.textContent = invalid;
  countPending.textContent = pending;
}

// Render Results Table
function renderTable() {
  if (allResults.length === 0) {
    resultsBody.innerHTML = `
      <tr class="empty-row">
        <td colspan="4">No emails added yet. Paste your list on the left to start.</td>
      </tr>
    `;
    return;
  }

  const filtered = allResults.filter((item) => {
    // Filter pill check
    if (currentFilter !== 'all') {
      if (currentFilter === 'PENDING' && (item.status === 'CHECKING' || item.status === 'PENDING')) {
        // match
      } else if (item.status !== currentFilter) {
        return false;
      }
    }
    // Search check
    if (searchQuery) {
      const matchEmail = (item.originalEmail || '').toLowerCase().includes(searchQuery);
      const matchStatus = (item.status || '').toLowerCase().includes(searchQuery);
      const matchReason = (item.reason || '').toLowerCase().includes(searchQuery);
      if (!matchEmail && !matchStatus && !matchReason) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    resultsBody.innerHTML = `
      <tr class="empty-row">
        <td colspan="4">No matching records found.</td>
      </tr>
    `;
    return;
  }

  resultsBody.innerHTML = filtered.map((item) => renderRowHTML(item)).join('');
}

function renderRowHTML(item) {
  let badgeClass = 'badge-pending';
  let badgeText = item.status;

  if (item.status === 'VALID') {
    badgeClass = 'badge-valid';
    badgeText = 'VALID';
  } else if (item.status === 'INVALID') {
    badgeClass = 'badge-invalid';
    badgeText = 'INVALID';
  } else if (item.status === 'CHECKING') {
    badgeClass = 'badge-checking';
    badgeText = 'CHECKING...';
  } else if (item.status === 'STOPPED') {
    badgeClass = 'badge-stopped';
    badgeText = 'STOPPED';
  } else if (item.status === 'CHECK_FAILED') {
    badgeClass = 'badge-failed';
    badgeText = 'FAILED';
  }

  return `
    <tr id="row-${item.index}">
      <td style="color: var(--text-muted);">${item.index + 1}</td>
      <td style="font-weight: 500;">${escapeHTML(item.originalEmail)}</td>
      <td><span class="badge ${badgeClass}">${badgeText}</span></td>
      <td style="color: var(--text-secondary); font-size: 0.8rem;">${escapeHTML(item.reason || '-')}</td>
    </tr>
  `;
}

function updateSingleRowInDOM(item) {
  const existingRow = document.getElementById(`row-${item.index}`);
  if (existingRow) {
    // Check if it fits current filter/search
    const matchesFilter = currentFilter === 'all' || item.status === currentFilter;
    const matchesSearch = !searchQuery || item.originalEmail.toLowerCase().includes(searchQuery);

    if (matchesFilter && matchesSearch) {
      existingRow.outerHTML = renderRowHTML(item);
    } else {
      existingRow.style.display = 'none';
    }
  } else {
    // If table was empty or row not rendered yet
    renderTable();
  }
}

// ==========================================
// USER REQUIREMENT: EXACT 1:1 STATUS COPYING
// ==========================================

async function copyStatusColumn() {
  if (allResults.length === 0) {
    showToast('No results to copy yet!', 'error');
    return;
  }

  // Strictly maps each item in its exact original order to status
  const statusList = allResults.map((item) => item.status).join('\r\n');

  try {
    await navigator.clipboard.writeText(statusList);
    showToast(`📋 Copied ${allResults.length} status rows to clipboard! Ready to paste into Excel/Sheets.`, 'success');
  } catch (err) {
    // Fallback if clipboard API is restricted
    fallbackCopyTextToClipboard(statusList, `Copied ${allResults.length} status rows!`);
  }
}

async function copyBothColumns() {
  if (allResults.length === 0) {
    showToast('No results to copy yet!', 'error');
    return;
  }

  const tsv = allResults.map((item) => `${item.originalEmail}\t${item.status}`).join('\r\n');

  try {
    await navigator.clipboard.writeText(tsv);
    showToast(`📋 Copied ${allResults.length} rows (Email + Status) to clipboard!`, 'success');
  } catch (err) {
    fallbackCopyTextToClipboard(tsv, 'Copied email + status!');
  }
}

function downloadCsv() {
  if (allResults.length === 0) {
    showToast('No results to download!', 'error');
    return;
  }
  window.location.href = '/api/export/csv';
}

function fallbackCopyTextToClipboard(text, successMsg) {
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.top = '0';
  textArea.style.left = '0';
  textArea.style.position = 'fixed';
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand('copy');
    showToast(successMsg, 'success');
  } catch (err) {
    showToast('Failed to copy to clipboard', 'error');
  }
  document.body.removeChild(textArea);
}

// Toast Notification
function showToast(message, type = 'info') {
  toastEl.textContent = message;
  toastEl.className = `toast show ${type}`;
  setTimeout(() => {
    toastEl.className = 'toast';
  }, 4000);
}

function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
