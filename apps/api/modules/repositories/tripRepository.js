const { getPool } = require('../persistence/supabasePostgres');

const SELECT_COLUMNS = [
  'id', 'external_id', 'title', 'destination', 'price', 'duration_days',
  'available_seats', 'category', 'vendor_id', 'slug', 'status',
  'cover_image', 'description', 'data', 'tenant_id', 'created_at', 'updated_at'
].join(', ');

function hydrate(row) {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: row.external_id || String(row.id),
    title: row.title,
    destination: row.destination,
    price: row.price === null ? null : Number(row.price),
    duration_days: row.duration_days,
    available_seats: row.available_seats,
    category: row.category || data.category || null,
    vendor_id: row.vendor_id || data.vendor_id || null,
    slug: row.slug || data.slug || null,
    status: row.status || data.status || null,
    published: data.published !== undefined ? data.published : row.status === 'published',
    cover_image: row.cover_image || data.cover_image || null,
    description: row.description || data.description || null,
    created_at: row.created_at || data.created_at || null,
    updated_at: row.updated_at || data.updated_at || null,
    tenant_id: row.tenant_id,
  };
}

function readScope(options, allowLegacy = false) {
  const scope = options || {};
  if (scope.tenantId) return { where: 'tenant_id = $1', values: [String(scope.tenantId)] };
  if (scope.publicOnly === true) return { where: "tenant_id IS NOT NULL AND status = 'published'", values: [] };
  if (scope.global === true || (allowLegacy && scope.legacyRuntime === true)) return { where: 'TRUE', values: [] };
  throw new Error('Trip repository requires trusted tenant, public, or global scope');
}

async function list(options) {
  const legacy = arguments.length === 0;
  const scope = readScope(legacy ? { legacyRuntime: true } : options, true);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM trips WHERE ' + scope.where + ' ORDER BY created_at ASC, id ASC',
    scope.values
  );
  return result.rows.map(hydrate);
}

async function findById(id, options = {}) {
  if (!id) return null;
  const scope = readScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const value = String(id);
  const placeholder = '$' + (scope.values.length + 1);
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM trips WHERE (' + scope.where + ') AND ' +
    '(external_id = ' + placeholder + ' OR (external_id IS NULL AND id::text = ' + placeholder + ')) LIMIT 1',
    [...scope.values, value]
  );
  return result.rows[0] ? hydrate(result.rows[0]) : null;
}

async function save(trip) {
  if (!trip || !trip.id) throw new Error('Trip id is required');
  if (!trip.tenant_id) throw new Error('Trip tenant_id is required; implicit tenant assignment is prohibited');
  if (typeof trip.title !== 'string' || !trip.title.trim()) throw new Error('Trip title is required');
  const destination = trip.destination || trip.location;
  if (typeof destination !== 'string' || !destination.trim()) throw new Error('Trip destination is required');
  if (trip.price === null || trip.price === undefined || !Number.isFinite(Number(trip.price))) {
    throw new Error('Trip price is required and must be numeric');
  }
  const status = trip.status || (trip.published === true ? 'published' : trip.published === false ? 'draft' : null);
  if (!status) throw new Error('Trip publication status is required');
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');

  const data = { ...trip, tenant_id: String(trip.tenant_id), status };
  const result = await p.query(
    'INSERT INTO trips (external_id, title, destination, price, duration_days, available_seats, ' +
    'category, vendor_id, slug, status, cover_image, description, data, tenant_id, updated_at) ' +
    'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,NOW()) ' +
    'ON CONFLICT (external_id) DO UPDATE SET title=EXCLUDED.title, destination=EXCLUDED.destination, ' +
    'price=EXCLUDED.price, duration_days=EXCLUDED.duration_days, available_seats=EXCLUDED.available_seats, ' +
    'category=EXCLUDED.category, vendor_id=EXCLUDED.vendor_id, slug=EXCLUDED.slug, status=EXCLUDED.status, ' +
    'cover_image=EXCLUDED.cover_image, description=EXCLUDED.description, data=EXCLUDED.data, updated_at=NOW() ' +
    'WHERE trips.tenant_id = EXCLUDED.tenant_id RETURNING ' + SELECT_COLUMNS,
    [
      String(trip.id), trip.title.trim(), destination.trim(), Number(trip.price),
      trip.duration_days === undefined ? null : Number(trip.duration_days),
      trip.available_seats === undefined ? null : Number(trip.available_seats),
      trip.category || null, trip.vendor_id ? String(trip.vendor_id) : null,
      trip.slug || null, status, trip.cover_image || null, trip.description || null,
      JSON.stringify(data), String(trip.tenant_id),
    ]
  );
  if (!result.rows[0]) throw new Error('Trip write rejected: tenant mismatch or conflicting ownership');
  return hydrate(result.rows[0]);
}

async function remove(id, options = {}) {
  if (!id) return false;
  const scope = readScope(options, true);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const placeholder = '$' + (scope.values.length + 1);
  const result = await p.query(
    'DELETE FROM trips WHERE (' + scope.where + ') AND ' +
    '(external_id = ' + placeholder + ' OR (external_id IS NULL AND id::text = ' + placeholder + '))',
    [...scope.values, String(id)]
  );
  return result.rowCount > 0;
}

module.exports = { list, findById, save, remove, hydrate };
