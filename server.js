const express = require('express');
const path = require('path');
const fs = require('fs');
const EmailValidator = require('./src/validator');

const app = express();
const PORT = process.env.PORT || 3000;
const CONFIG_FILE = path.join(__dirname, 'config.json');

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Global state for ongoing validation
let currentValidator = null;
let currentResults = [];
let clients = []; // SSE clients

// Load or initialize config
function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch (e) {
      return {};
    }
  }
  return {
    user: '',
    pass: '',
    senderName: '',
    subject: 'Hi',
    body: "Hi,\n\nHope you're doing well!\n\nBest,",
    rotateTemplates: true,
    bounceWaitSeconds: 25,
    delayBetweenSendsMs: 3500,
    smartCacheDuplicates: true,
    deleteBounces: true,
    mode: 'pipelined'
  };
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

// Broadcast SSE event
function broadcast(eventType, data) {
  clients.forEach((client) => {
    client.res.write(`event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`);
  });
}

// API: Get config
app.get('/api/config', (req, res) => {
  const cfg = loadConfig();
  // Mask password for safety
  const safeConfig = {
    ...cfg,
    hasPassword: Boolean(cfg.pass),
    pass: cfg.pass ? '••••••••••••••••' : ''
  };
  res.json(safeConfig);
});

// API: Save config
app.post('/api/config', (req, res) => {
  const current = loadConfig();
  const updated = {
    ...current,
    ...req.body
  };
  // If pass is sent as masked, keep original
  if (req.body.pass === '••••••••••••••••') {
    updated.pass = current.pass;
  }
  saveConfig(updated);
  res.json({ success: true, message: 'Settings saved' });
});

// API: Test credentials
app.post('/api/test-connection', async (req, res) => {
  const cfg = loadConfig();
  const user = req.body.user || cfg.user;
  let pass = req.body.pass || cfg.pass;
  if (pass === '••••••••••••••••') pass = cfg.pass;

  if (!user || !pass) {
    return res.status(400).json({ success: false, message: 'Email and App Password are required' });
  }

  const validator = new EmailValidator({ user, pass });
  try {
    const result = await validator.testConnection();
    res.json(result);
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message || 'Connection test failed. Check your Gmail address and 16-character App Password.'
    });
  }
});

// SSE endpoint for live real-time row-by-row updates
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const clientId = Date.now();
  const newClient = { id: clientId, res };
  clients.push(newClient);

  // Send current state immediately upon connection
  if (currentResults.length > 0) {
    res.write(`event: init\ndata: ${JSON.stringify({
      results: currentResults,
      isRunning: currentValidator ? currentValidator.isRunning : false,
      isPaused: currentValidator ? currentValidator.isPaused : false
    })}\n\n`);
  }

  req.on('close', () => {
    clients = clients.filter((c) => c.id !== clientId);
  });
});

// API: Start validation
app.post('/api/start', async (req, res) => {
  if (currentValidator && currentValidator.isRunning) {
    currentValidator.stop();
  }

  const { emails, user, pass, senderName, subject, body, rotateTemplates, bounceWaitSeconds, delayBetweenSendsMs, smartCacheDuplicates, deleteBounces, mode } = req.body;

  if (!emails || !Array.isArray(emails) || emails.length === 0) {
    return res.status(400).json({ error: 'Please provide a non-empty list of emails.' });
  }

  const cfg = loadConfig();
  const gmailUser = user || cfg.user;
  let gmailPass = pass || cfg.pass;
  if (gmailPass === '••••••••••••••••') gmailPass = cfg.pass;

  if (!gmailUser || !gmailPass) {
    return res.status(400).json({ error: 'Sender Gmail and App Password must be configured.' });
  }

  // Initialize ordered results array strictly 1:1
  currentResults = emails.map((item, idx) => ({
    index: idx,
    originalEmail: item,
    cleanEmail: (item || '').trim(),
    status: 'PENDING',
    reason: '',
    timestamp: null
  }));

  currentValidator = new EmailValidator({
    user: gmailUser,
    pass: gmailPass,
    senderName: senderName || cfg.senderName,
    subject: subject || cfg.subject || 'Hi',
    body: body || cfg.body || "Hi,\n\nHope you're doing well!\n\nBest,",
    rotateTemplates: rotateTemplates !== undefined ? rotateTemplates : (cfg.rotateTemplates !== false),
    bounceWaitSeconds: Number(bounceWaitSeconds) || cfg.bounceWaitSeconds || 25,
    delayBetweenSendsMs: Number(delayBetweenSendsMs) || cfg.delayBetweenSendsMs || 3500,
    smartCacheDuplicates: smartCacheDuplicates !== undefined ? smartCacheDuplicates : (cfg.smartCacheDuplicates !== false),
    deleteBounces: deleteBounces !== undefined ? deleteBounces : (cfg.deleteBounces !== false),
    mode: mode || cfg.mode || 'pipelined'
  });

  // Notify clients
  broadcast('started', { total: currentResults.length, results: currentResults });

  // Run validation in background
  (async () => {
    try {
      await currentValidator.validateList(emails, {
        onRowUpdate: (rowItem) => {
          currentResults[rowItem.index] = rowItem;
          broadcast('rowUpdate', rowItem);
        },
        onProgress: (prog) => {
          broadcast('progress', prog);
        },
        onDailyLimitExceeded: (info) => {
          broadcast('dailyLimitExceeded', info);
        },
        onComplete: (finalResults) => {
          currentResults = finalResults;
          broadcast('completed', { results: currentResults });
        },
        onError: (err) => {
          broadcast('error', { message: err.message });
        }
      });
    } catch (err) {
      console.error('Validation error:', err);
    }
  })();

  res.json({ success: true, message: 'Validation started', total: emails.length });
});

// API: Pause
app.post('/api/pause', (req, res) => {
  if (currentValidator) {
    currentValidator.pause();
    broadcast('paused', {});
    res.json({ success: true, message: 'Paused' });
  } else {
    res.status(400).json({ error: 'No active job' });
  }
});

// API: Resume
app.post('/api/resume', (req, res) => {
  if (currentValidator) {
    currentValidator.resume();
    broadcast('resumed', {});
    res.json({ success: true, message: 'Resumed' });
  } else {
    res.status(400).json({ error: 'No active job' });
  }
});

// API: Stop
app.post('/api/stop', (req, res) => {
  if (currentValidator) {
    currentValidator.stop();
    broadcast('stopped', { results: currentResults });
    res.json({ success: true, message: 'Stopped' });
  } else {
    res.status(400).json({ error: 'No active job' });
  }
});

// API: Export status column only (exact 1:1 row order)
app.get('/api/export/status-only', (req, res) => {
  const lines = currentResults.map((r) => r.status).join('\r\n');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="status_column.txt"');
  res.send(lines);
});

// API: Export complete CSV (preserves original order and duplicates)
app.get('/api/export/csv', (req, res) => {
  const headers = ['Row_Number', 'Original_Email', 'Status', 'Reason', 'Timestamp'];
  const rows = currentResults.map((r) => [
    r.index + 1,
    `"${(r.originalEmail || '').replace(/"/g, '""')}"`,
    r.status,
    `"${(r.reason || '').replace(/"/g, '""')}"`,
    r.timestamp || ''
  ]);

  const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="email_validation_results.csv"');
  res.send(csvContent);
});

app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 Gmail Email Validator running on: http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});
