const fs = require('fs');
const path = require('path');
const EmailValidator = require('./src/validator');

// Simple argument parser
const args = process.argv.slice(2);
function getArg(flag, defaultValue = null) {
  const index = args.indexOf(flag);
  if (index !== -1 && index + 1 < args.length) {
    return args[index + 1];
  }
  return defaultValue;
}

const inputFile = getArg('--input', 'emails.txt');
const outputFile = getArg('--output', 'validation_results.csv');
const statusOnlyFile = getArg('--status-file', 'status_column.txt');

// Load config.json if flags are omitted
let user = getArg('--user');
let pass = getArg('--pass');
let senderName = getArg('--name');
let subject = getArg('--subject');
let body = getArg('--body');
let bounceWait = parseInt(getArg('--wait', '25'), 10);
let delay = parseInt(getArg('--delay', '3500'), 10);
let mode = getArg('--mode', 'pipelined');

const configPath = path.join(__dirname, 'config.json');
if (fs.existsSync(configPath)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!user) user = cfg.user;
    if (!pass) pass = cfg.pass;
    if (!senderName) senderName = cfg.senderName;
    if (!subject) subject = cfg.subject;
    if (!body) body = cfg.body;
    if (!getArg('--wait') && cfg.bounceWaitSeconds) bounceWait = cfg.bounceWaitSeconds;
    if (!getArg('--delay') && cfg.delayBetweenSendsMs) delay = cfg.delayBetweenSendsMs;
    if (!getArg('--mode') && cfg.mode) mode = cfg.mode;
  } catch (e) {}
}

if (!user || !pass) {
  console.error('\n❌ Error: Gmail credentials missing!');
  console.log('Usage: node cli.js --input <emails.txt> --user <your-gmail@gmail.com> --pass <app-password>');
  console.log('Or save credentials in the Web UI / config.json first.\n');
  process.exit(1);
}

if (!fs.existsSync(inputFile)) {
  console.error(`\n❌ Error: Input file "${inputFile}" not found.`);
  console.log('Please provide a text or csv file with one email per line.\n');
  process.exit(1);
}

const rawText = fs.readFileSync(inputFile, 'utf8');
const lines = rawText.split(/\r?\n/).filter((l) => l.trim() !== '');

console.log(`\n======================================================`);
console.log(`🚀 Starting Email Validation via Gmail (${mode.toUpperCase()} MODE)`);
console.log(`📁 Input file: ${inputFile} (${lines.length} rows, order preserved)`);
console.log(`👤 Sender: ${user}`);
console.log(`⏱️ Bounce Wait: ${bounceWait}s | Delay: ${delay / 1000}s`);
console.log(`======================================================\n`);

const validator = new EmailValidator({
  user,
  pass,
  senderName,
  subject: subject || 'Hi',
  body: body || "Hi,\n\nHope you're doing well!\n\nBest,",
  bounceWaitSeconds: bounceWait,
  delayBetweenSendsMs: delay,
  mode,
  smartCacheDuplicates: true,
  deleteBounces: true
});

(async () => {
  try {
    const results = await validator.validateList(lines, {
      onRowUpdate: (item) => {
        const icon = item.status === 'VALID' ? '✅' : (item.status === 'INVALID' ? '❌' : (item.status === 'STOPPED' ? '🛑' : '⏳'));
        console.log(`[Row ${item.index + 1}/${lines.length}] ${icon} ${item.originalEmail} -> ${item.status} (${item.reason})`);
      },
      onDailyLimitExceeded: (info) => {
        console.error(`\n⚠️ ${info.message}\n`);
      }
    });

    // Write full CSV
    const csvHeader = ['Row_Number', 'Original_Email', 'Status', 'Reason', 'Timestamp'].join(',');
    const csvRows = results.map((r) => [
      r.index + 1,
      `"${r.originalEmail.replace(/"/g, '""')}"`,
      r.status,
      `"${r.reason.replace(/"/g, '""')}"`,
      r.timestamp || ''
    ].join(','));
    fs.writeFileSync(outputFile, [csvHeader, ...csvRows].join('\r\n'), 'utf8');

    // Write status-only column (exact line-for-line matching original input)
    const statusLines = results.map((r) => r.status).join('\r\n');
    fs.writeFileSync(statusOnlyFile, statusLines, 'utf8');

    console.log(`\n======================================================`);
    console.log(`✨ Validation Completed!`);
    console.log(`📊 Full CSV saved to: ${outputFile}`);
    console.log(`📋 Status column saved to: ${statusOnlyFile}`);
    console.log(`👉 You can copy everything in "${statusOnlyFile}" and paste directly into your original Excel sheet!`);
    console.log(`======================================================\n`);
  } catch (err) {
    console.error('\n❌ Fatal error:', err.message);
    process.exit(1);
  }
})();
