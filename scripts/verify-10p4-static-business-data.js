'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_ROOTS = ['apps/api', 'apps/web', 'apps/admin', 'packages'];
const EXCLUDED = new Set(['node_modules', '.next', 'build', 'dist', 'coverage', '.git']);
const EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);

const findings = [];
const BUSINESS_NAMES = new Set([
  'users','vendors','vendor','trips','trip','bookings','booking','destinations','destination',
  'coupons','coupon','communities','community','community_members','community_posts',
  'community_events','rentals','rental','rental_orders','products','product','listings','listing',
  'reviews','review','wishlists','wishlist','carts','cart','notifications','notification',
  'messages','message','conversations','conversation','payment_transactions','paymentTransaction',
  'subscription_plans','tenant_subscriptions','advertising_packages','advertising_campaigns',
  'campaigns','campaign','orders','order','partners','partner','guides','guide','porters','porter',
  'basecamps','basecamp','homestays','homestay','transportations','transportation','events','event',
  'gear','gears','routes','route'
]);

const BUSINESS_KEYS = [
  /(^|_)id$/i,/tenant_?id/i,/user_?id/i,/vendor_?id/i,/trip_?id/i,/booking_?id/i,
  /price/i,/amount/i,/currency/i,/status/i,/capacity/i,/quantity/i,/inventory/i,/slug/i,/partner/i
];

function shouldSkip(file) {
  const parts = file.split(path.sep);
  return parts.some((part) => EXCLUDED.has(part)) ||
    /(^|[\\/])(test|tests|__tests__|fixtures|mocks?|stories)([\\/]|$)/i.test(file);
}

function add(file,line,name,reason,sample) {
  findings.push({file:path.relative(ROOT,file),line,name,reason,sample:sample.trim().slice(0,300)});
}

const ALLOWED_STATIC_METADATA = [
  ['apps/api/modules/ai/services/ai-adventure-intelligence.service.js', 'categories'],
  ['apps/api/modules/ai/services/ai-adventure-intelligence.service.js', 'emergencyProtocols'],
  ['apps/api/modules/ai/services/ai-evaluation.service.js', 'capabilities'],
  ['apps/api/modules/ai/services/ai-seo.service.js', 'DEFAULT_NEWS_SOURCES'],
  ['apps/web/src/components/site/Navbar.jsx', 'MARKETPLACE_CATEGORIES'],
  ['apps/admin/src/components/site/Navbar.jsx', 'MARKETPLACE_CATEGORIES'],
  ['apps/web/src/lib/exportCsv.js', 'columns'],
  ['apps/admin/src/lib/exportCsv.js', 'columns'],
  ['apps/web/src/pages/AITripDiscoveryDashboard.jsx', 'PROMPT_PRESETS'],
  ['apps/web/src/pages/Checkout.jsx', 'paymentChannels'],
  ['apps/web/src/pages/Home.jsx', 'CATEGORIES_12'],
  ['apps/web/src/pages/partner/PartnerRegister.jsx', 'MARKETPLACE_12_CATEGORIES'],
  ['apps/web/src/pages/vendor/VendorDashboard.jsx', 'kpis'],
  ['apps/web/src/pages/vendor/VendorLayout.jsx', 'navSections'],
  ['apps/web/src/pages/vendor/VendorOnboard.jsx', 'TYPE_OPTIONS'],
  ['apps/web/src/pages/vendor/VendorProducts.jsx', 'MARKETPLACE_12_CATEGORIES'],
  ['apps/admin/src/pages/super/SuperMasterData.jsx', 'navTabs'],
  ['apps/admin/src/pages/vendor/VendorProducts.jsx', 'MARKETPLACE_12_CATEGORIES'],
];

function isAllowedStaticMetadata(file, name) {
  const relative = path.relative(ROOT, file).split(path.sep).join('/');
  return ALLOWED_STATIC_METADATA.some(([allowedPath, allowedName]) => relative === allowedPath && name === allowedName);
}

function scanFile(file) {
  if (shouldSkip(file) || !EXTENSIONS.has(path.extname(file))) return;
  const text = fs.readFileSync(file,'utf8');
  const lines = text.split(/\r?\n/);
  const arrayPattern = /(?:const|let|var|export\s+const|export\s+let|export\s+var)\s+([A-Za-z][A-Za-z0-9_]*)\s*=\s*\[\s*\{/g;
  let match;
  while ((match = arrayPattern.exec(text))) {
    const name = match[1], start = match.index;
    if (isAllowedStaticMetadata(file, name)) continue;
    const line = text.slice(0,start).split(/\r?\n/).length;
    const window = text.slice(start,Math.min(text.length,start+2500));
    const normalizedName = name.toLowerCase();
    const productionPath = /(^|[\\/])(apps[\\/](api|web|admin)|packages)([\\/]|$)/.test(file);
    const businessName = BUSINESS_NAMES.has(normalizedName) ||
      [...BUSINESS_NAMES].some((term) => normalizedName.includes(term));
    const businessShape = BUSINESS_KEYS.some((pattern) => pattern.test(window));
    if (productionPath && (businessName || businessShape)) {
      add(file,line,name,businessName?'business-named-static-array':'business-shaped-static-array',lines[line-1]||'');
    }
  }
}

function walk(target) {
  const absolute = path.join(ROOT,target);
  if (!fs.existsSync(absolute)) return;
  if (fs.statSync(absolute).isFile()) return scanFile(absolute);
  for (const entry of fs.readdirSync(absolute,{withFileTypes:true})) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue;
    const full = path.join(absolute,entry.name);
    if (entry.isDirectory()) walk(path.relative(ROOT,full)); else scanFile(full);
  }
}

for (const root of SCAN_ROOTS) walk(root);

const report = {
  stage:'10P.4',
  policy:'Production business data must not use static object arrays as a source of truth; immutable configuration/reference data is allowed.',
  status:findings.length?'BLOCKED':'PASS',
  finding_count:findings.length,
  findings
};

console.log(JSON.stringify(report,null,2));
if (findings.length) process.exit(1);
