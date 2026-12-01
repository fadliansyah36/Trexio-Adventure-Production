'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_ROOTS = ['apps/api', 'apps/web', 'apps/admin', 'frontend', 'server.js'];
const EXCLUDED = new Set(['node_modules', '.next', 'build', 'dist', 'coverage', '.git']);
const EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const findings = [];

// Non-business arrays containing UI metadata, controlled vocabularies, or
// safety/reference configuration. This does not exempt actual promo/product data.
const STATIC_METADATA = new Set([
  'apps/api/modules/ai/services/ai-adventure-intelligence.service.js:categories',
  'apps/api/modules/ai/services/ai-adventure-intelligence.service.js:contacts',
  'apps/api/modules/ai/services/ai-adventure-intelligence.service.js:emergencyProtocols',
  'apps/api/modules/ai/services/ai-evaluation.service.js:capabilities',
  'apps/api/modules/ai/services/ai-seo.service.js:DEFAULT_NEWS_SOURCES',
  'apps/api/modules/ai/services/ai-smart-search.service.js:KNOWN_MOUNTAIN_DICTIONARY',
  'apps/web/scripts/generate-icons.js:iconSizes',
  'apps/web/scripts/generate-icons.js:maskableSizes',
  'apps/web/src/components/RoleProfileEditor.jsx:criteria',
  'apps/web/src/components/site/MobileBottomNav.jsx:navItems',
  'apps/web/src/components/site/Navbar.jsx:MARKETPLACE_CATEGORIES',
  'apps/web/src/components/tenant-builder/landingTemplatesData.js:TENANT_LANDING_TEMPLATES',
  'apps/web/src/components/vendor/AnalyticsDashboard.jsx:PRESET_RANGES',
  'apps/web/src/components/vendor/VendorCoverImageManager.jsx:ADVENTURE_PRESETS',
  'apps/web/src/lib/exportCsv.js:columns',
  'apps/web/src/pages/About.jsx:values',
  'apps/web/src/pages/AITripDiscoveryDashboard.jsx:PROMPT_PRESETS',
  'apps/web/src/pages/Booking.jsx:steps',
  'apps/web/src/pages/Checkout.jsx:paymentChannels',
  'apps/web/src/pages/Home.jsx:CATEGORIES_12',
  'apps/web/src/pages/PaymentConfirmation.jsx:channels',
  'apps/admin/src/pages/super/SuperMasterData.jsx:navTabs',
  'apps/admin/src/pages/vendor/VendorProducts.jsx:MARKETPLACE_12_CATEGORIES',
  'apps/web/src/pages/partner/PartnerRegister.jsx:MARKETPLACE_12_CATEGORIES',
  'apps/web/src/pages/vendor/VendorDashboard.jsx:kpis',
  'apps/web/src/pages/vendor/VendorLayout.jsx:navSections',
  'apps/web/src/pages/vendor/VendorOnboard.jsx:TYPE_OPTIONS',
  'apps/web/src/pages/vendor/VendorProducts.jsx:MARKETPLACE_12_CATEGORIES',
  'apps/admin/scripts/generate-icons.js:iconSizes',
  'apps/admin/scripts/generate-icons.js:maskableSizes',
  'apps/admin/src/components/RoleProfileEditor.jsx:criteria',
  'apps/admin/src/components/site/MobileBottomNav.jsx:navItems',
  'apps/admin/src/components/site/Navbar.jsx:MARKETPLACE_CATEGORIES',
  'apps/admin/src/components/tenant-builder/landingTemplatesData.js:TENANT_LANDING_TEMPLATES',
  'apps/admin/src/components/vendor/AnalyticsDashboard.jsx:PRESET_RANGES',
  'apps/admin/src/components/vendor/VendorCoverImageManager.jsx:ADVENTURE_PRESETS',
  'apps/admin/src/lib/exportCsv.js:columns',
  'apps/admin/src/pages/admin/AdminLayout.jsx:mainItems',
  'apps/admin/src/pages/admin/AdminLayout.jsx:marketplaceItems',
  'apps/admin/src/pages/admin/AdminLayout.jsx:websiteSubItems',
  'apps/admin/src/pages/super/SuperAIControl.jsx:flagMetadata',
  'apps/admin/src/pages/super/SuperLayout.jsx:navGroups',
  'apps/admin/src/pages/super/SuperSettings.jsx:flagLabels',
]);

const UI_STORAGE_FILES = new Set([
  'apps/web/src/components/OnboardingModal.jsx',
  'apps/web/src/components/site/InstallPrompt.jsx',
  'apps/web/src/components/site/PWAInstallPrompt.jsx',
  'apps/web/src/components/site/PWASplashScreen.jsx',
  'apps/web/src/components/site/TrexioLogo.jsx',
  'apps/web/src/context/AuthContext.jsx',
  'apps/web/src/context/CompareContext.jsx',
  'apps/web/src/context/ThemeContext.jsx',
  'apps/web/src/lib/api.js',
  'apps/web/src/lib/apiClient.js',
  'apps/web/src/lib/authDiagnostics.js',
]);

function add(file, line, rule, text) {
  findings.push({ file: path.relative(ROOT, file), line, rule, text: text.trim().slice(0, 240) });
}

function shouldSkip(file) {
  const parts = file.split(path.sep);
  return parts.some((part) => EXCLUDED.has(part)) ||
    /(^|[\\/])(test|tests|__tests__|fixtures|mocks?|stories)([\\/]|$)/i.test(file);
}

function scanFile(file) {
  if (shouldSkip(file)) return;
  const ext = path.extname(file);
  if (!EXTENSIONS.has(ext)) return;
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);

  lines.forEach((lineText, i) => {
    const line = i + 1;
    if (/\b(writeFileSync|appendFileSync|readFileSync|createWriteStream)\s*\(/.test(lineText) &&
        !/config|lock|cache|tmp|migration|report/i.test(lineText)) {
      add(file, line, 'FILE_BUSINESS_PERSISTENCE', lineText);
    }
    const relative = path.relative(ROOT, file).split(path.sep).join('/');
    const storageReadWrite = /\b(localStorage|sessionStorage)\s*\.\s*(getItem|setItem)\s*\(/.test(lineText);
    const businessStorageKey = /(?:cart|wishlist|booking|payment|transaction|vendor[_-]?onboard[_-]?draft|vendor[_-]?draft|journey|shared[_-]?ride|expense|conversation|message|notification|wallet|checkout|order)/i.test(lineText);
    if (storageReadWrite && businessStorageKey && !UI_STORAGE_FILES.has(relative)) {
      add(file, line, 'BROWSER_BUSINESS_PERSISTENCE', lineText);
    }
    const isUiPlaceholder = /\bplaceholder\s*=|placeholder:|placeholder\.text|data-\[placeholder\]/i.test(lineText);
    const isComment = /^\s*(?:\/\/|\*|\{|<!--)/.test(lineText);
    const isConfigGuard = /includes\(['"](demo|test|placeholder)['"]\)/i.test(lineText);
    if (!isUiPlaceholder && !isComment && !isConfigGuard &&
        /\b(mockData|dummyData|fakeData|placeholderRecord|simulationData|scenarioData|demoData|simulatePaid|simulatePayment|mockResponse|fakeResponse|dummyResponse)\b/i.test(lineText)) {
      add(file, line, 'MOCK_SIMULATION_IDENTIFIER', lineText);
    }
    if (!/\bplaceholder\s*=/.test(lineText) && /example-vapid-key|example\.com|test@|admin@trexio\.id/.test(lineText)) {
      add(file, line, 'PLACEHOLDER_OR_DEFAULT_IDENTITY', lineText);
    }
  });

  const businessArrayPattern = /const\s+([A-Za-z][A-Za-z0-9_]*)\s*=\s*\[\s*\{/g;
  let match;
  while ((match = businessArrayPattern.exec(text))) {
    const name = match[1];
    const relative = path.relative(ROOT, file).split(path.sep).join('/');
    if (/^(config|routes|allowedOrigins|defaultAllowedOrigins|headers|rules|constants)$/i.test(name) ||
        STATIC_METADATA.has(relative + ':' + name)) continue;
    const line = text.slice(0, match.index).split(/\r?\n/).length;
    add(file, line, 'STATIC_OBJECT_ARRAY', `const ${name} = [{ ... }]`);
  }
}

function walk(target) {
  const absolute = path.join(ROOT, target);
  if (!fs.existsSync(absolute)) return;
  if (fs.statSync(absolute).isFile()) return scanFile(absolute);
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue;
    const full = path.join(absolute, entry.name);
    if (entry.isDirectory()) walk(path.relative(ROOT, full));
    else scanFile(full);
  }
}

function scanLegacyRootImport(file) {
  if (shouldSkip(file) || !EXTENSIONS.has(path.extname(file))) return;
  const source = fs.readFileSync(file, 'utf8');
  const importPattern = /(?:require\\s*\\(\\s*|from\\s+|import\\s*\\(\\s*)['"]([^'"]+)['"]/g;
  const legacyRoot = path.join(ROOT, 'src');
  let match;
  while ((match = importPattern.exec(source))) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(file), specifier);
    if (resolved === legacyRoot || resolved.startsWith(legacyRoot + path.sep)) {
      const line = source.slice(0, match.index).split(/\\r?\\n/).length;
      add(file, line, 'LEGACY_ROOT_SRC_IMPORT', specifier);
    }
  }
}

function walkImportBoundary(target) {
  const absolute = path.join(ROOT, target);
  if (!fs.existsSync(absolute)) return;
  if (fs.statSync(absolute).isFile()) return scanLegacyRootImport(absolute);
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue;
    const full = path.join(absolute, entry.name);
    if (entry.isDirectory()) walkImportBoundary(path.relative(ROOT, full));
    else scanLegacyRootImport(full);
  }
}

// Root src/ is retained as historical legacy source only. It is not part of the
// production runtime: the root entrypoint delegates to apps/api/server.js.
// Fail the gate if any active application imports from that legacy tree.
for (const root of ['apps/api', 'apps/web', 'apps/admin', 'packages', 'server.js']) {
  walkImportBoundary(root);
}

for (const root of SCAN_ROOTS) walk(root);

const byRule = findings.reduce((acc, f) => {
  acc[f.rule] = (acc[f.rule] || 0) + 1;
  return acc;
}, {});

const report = {
  generated_at: new Date().toISOString(),
  policy: 'Production runtime must use real persistent data and configured providers; no business-critical mock, fake, static, placeholder, scenario or file-based persistence. The legacy root src/ tree must remain unreachable from active application entrypoints.',
  status: findings.length ? 'BLOCKED' : 'PASS',
  finding_count: findings.length,
  by_rule: byRule,
  findings,
};

const dataDir = path.join(ROOT, 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'real-data-architecture-audit.json'), JSON.stringify(report, null, 2));

console.log(JSON.stringify(report, null, 2));
if (findings.length) process.exit(1);
