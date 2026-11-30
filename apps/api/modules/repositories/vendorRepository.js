const { getPool } = require('../persistence/supabasePostgres');

const SELECT_COLUMNS = `
  id,
  user_id,
  brand_name,
  slug,
  status,
  rating,
  total_trips,
  documents,
  data,
  created_at,
  updated_at,
  tenant_id
`;

function hydrate(row) {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: row.id,
    user_id: row.user_id,
    brand_name: row.brand_name,
    slug: row.slug,
    status: row.status,
    rating: row.rating !== null ? Number(row.rating) : undefined,
    total_trips: row.total_trips,
    documents: row.documents || data.documents || null,
    created_at: row.created_at || data.created_at,
    updated_at: row.updated_at || data.updated_at,
    tenant_id: row.tenant_id,
  };
}

async function list(options = {}) {
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  if (!options.tenantId && options.global !== true && options.legacyRuntime !== true) {
    throw new Error('Vendor list requires trusted tenant or global scope');
  }
  const result = await p.query(
    options.tenantId
      ? 'SELECT ' + SELECT_COLUMNS + ' FROM vendors WHERE tenant_id = $1 ORDER BY created_at ASC, id ASC'
      : 'SELECT ' + SELECT_COLUMNS + ' FROM vendors ORDER BY created_at ASC, id ASC',
    options.tenantId ? [String(options.tenantId)] : []
  );
  return result.rows.map(hydrate);
}

async function findById(id, options = {}) {
  if (!id) return null;
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  let where;
  let values;
  if (options.tenantId) {
    where = 'id = $1 AND tenant_id = $2';
    values = [String(id), String(options.tenantId)];
  } else if (options.publicOnly === true) {
    where = "id = $1 AND tenant_id IS NOT NULL AND status IN ('verified', 'active')";
    values = [String(id)];
  } else if (options.global === true || options.legacyRuntime === true) {
    where = 'id = $1';
    values = [String(id)];
  } else {
    throw new Error('Vendor lookup requires trusted tenant, public, or global scope');
  }
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM vendors WHERE ' + where + ' LIMIT 1',
    values
  );
  return result.rows[0] ? hydrate(result.rows[0]) : null;
}

async function findByUserId(userId, options = {}) {
  const tenantId = options.tenantId;
  if (!userId) return null;
  if (!options.tenantId && options.global !== true && options.legacyRuntime !== true) throw new Error('Vendor user lookup requires trusted tenant or global scope');
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const result = await p.query(
    tenantId ? `SELECT ${SELECT_COLUMNS} FROM vendors WHERE user_id = $1 AND tenant_id = $2 LIMIT 1` : `SELECT ${SELECT_COLUMNS} FROM vendors WHERE user_id = $1 LIMIT 1`,
    tenantId ? [String(userId), String(tenantId)] : [String(userId)]
  );
  return result.rows[0] ? hydrate(result.rows[0]) : null;
}

async function save(vendor) {
  if (!vendor || !vendor.id) throw new Error('Vendor id is required');
  if (typeof vendor.brand_name !== 'string' || !vendor.brand_name.trim()) throw new Error('Vendor brand_name is required');
  if (!vendor.status) throw new Error('Vendor status is required');
  if (!vendor.tenant_id) throw new Error('Vendor tenant_id is required; default tenant assignment is prohibited');
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');

  const data = { ...vendor };
  const result = await p.query(
    `INSERT INTO vendors (
       id, user_id, brand_name, slug, status, rating, total_trips, documents, data, tenant_id, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, NOW())
     ON CONFLICT (id) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       brand_name = EXCLUDED.brand_name,
       slug = EXCLUDED.slug,
       status = EXCLUDED.status,
       rating = EXCLUDED.rating,
       total_trips = EXCLUDED.total_trips,
       documents = EXCLUDED.documents,
       data = EXCLUDED.data,
       updated_at = NOW()
     WHERE vendors.tenant_id IS NOT DISTINCT FROM EXCLUDED.tenant_id
     RETURNING ${SELECT_COLUMNS}`,
    [
      String(vendor.id),
      vendor.user_id ? String(vendor.user_id) : null,
      vendor.brand_name.trim(),
      vendor.slug || null,
      vendor.status,
      vendor.rating === undefined ? null : Number(vendor.rating),
      vendor.total_trips === undefined ? null : Number(vendor.total_trips),
      JSON.stringify(vendor.documents || {}),
      JSON.stringify(data),
      String(vendor.tenant_id),
    ]
  );
  if (!result.rows[0]) throw new Error('Vendor write rejected: tenant mismatch or conflicting ownership');
  return hydrate(result.rows[0]);
}

async function remove(id, { tenantId } = {}) {
  if (!id) return false;
  if (!tenantId) throw new Error('Vendor delete requires trusted tenant scope');
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const result = await p.query('DELETE FROM vendors WHERE id = $1 AND tenant_id = $2', [String(id), String(tenantId)]);
  return result.rowCount > 0;
}

module.exports = { list, findById, findByUserId, save, remove };
