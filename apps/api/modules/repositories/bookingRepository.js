const { getPool } = require('../persistence/supabasePostgres');

const SELECT_COLUMNS = [
  'id', 'external_id', 'booking_code', 'user_id', 'vendor_id', 'trip_id',
  'total_amount', 'payment_status', 'booking_status', 'payment_method',
  'payment_channel', 'midtrans_order_id', 'midtrans_token', 'ticket_token',
  'checked_in', 'checkin_time', 'paid_at', 'data', 'tenant_id', 'created_at', 'updated_at'
].join(', ');

function hydrate(row) {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: row.external_id || String(row.id),
    booking_code: row.booking_code,
    user_id: data.user_id ?? row.user_id,
    vendor_id: data.vendor_id ?? row.vendor_id,
    trip_id: data.trip_id ?? row.trip_id,
    total_amount: row.total_amount === null ? null : Number(row.total_amount),
    payment_status: row.payment_status ?? data.payment_status ?? null,
    booking_status: row.booking_status ?? data.booking_status ?? null,
    payment_method: row.payment_method ?? data.payment_method ?? null,
    payment_channel: row.payment_channel ?? data.payment_channel ?? null,
    midtrans_order_id: row.midtrans_order_id ?? data.midtrans_order_id ?? null,
    midtrans_token: row.midtrans_token ?? data.midtrans_token ?? null,
    ticket_token: row.ticket_token ?? data.ticket_token ?? null,
    checked_in: row.checked_in ?? data.checked_in ?? null,
    checkin_time: row.checkin_time ?? data.checkin_time ?? null,
    paid_at: row.paid_at ?? data.paid_at ?? null,
    created_at: row.created_at ?? data.created_at ?? null,
    updated_at: row.updated_at ?? data.updated_at ?? null,
    tenant_id: row.tenant_id,
  };
}

function resolveScope(options = {}) {
  if (options.tenantId) return { where: 'tenant_id = $1', values: [String(options.tenantId)] };
  if (options.global === true || options.legacyRuntime === true) return { where: 'TRUE', values: [] };
  throw new Error('Booking repository requires trusted tenant or global scope');
}

async function list(options = {}) {
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM bookings WHERE ' + scope.where + ' ORDER BY created_at ASC, id ASC',
    scope.values
  );
  return result.rows.map(hydrate);
}

async function findById(id, options = {}) {
  if (!id) return null;
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const placeholder = '$' + (scope.values.length + 1);
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM bookings WHERE (' + scope.where + ') AND ' +
    '(external_id = ' + placeholder + ' OR booking_code = ' + placeholder + ') LIMIT 1',
    [...scope.values, String(id)]
  );
  return result.rows[0] ? hydrate(result.rows[0]) : null;
}

async function findByCode(code, options) {
  return findById(code, options);
}

async function save(booking, options = {}) {
  if (!booking || !booking.id) throw new Error('Booking id is required');
  const tenantId = options.tenantId || booking.tenant_id;
  if (!tenantId) throw new Error('Booking tenant_id is required; implicit tenant assignment is prohibited');
  if (options.tenantId && booking.tenant_id && String(options.tenantId) !== String(booking.tenant_id)) {
    throw new Error('Booking write rejected: tenant context mismatch');
  }
  if (!options.tenantId && options.global !== true && options.legacyRuntime !== true) {
    throw new Error('Booking write requires trusted tenant or global scope');
  }
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const data = { ...booking, tenant_id: String(tenantId) };
  const result = await p.query(
    'INSERT INTO bookings (external_id, booking_code, user_id, vendor_id, trip_id, total_amount, ' +
    'payment_status, booking_status, payment_method, payment_channel, midtrans_order_id, midtrans_token, ' +
    'ticket_token, checked_in, checkin_time, paid_at, data, tenant_id, created_at, updated_at) ' +
    "VALUES ($1,$2,CASE WHEN $3 ~ '^[0-9]+$' THEN $3::INT ELSE NULL END,$4," +
    "CASE WHEN $5 ~ '^[0-9]+$' THEN $5::INT ELSE NULL END,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,COALESCE($19::timestamptz,NOW()),NOW()) " +
    'ON CONFLICT (external_id) DO UPDATE SET booking_code=EXCLUDED.booking_code, user_id=EXCLUDED.user_id, ' +
    'vendor_id=EXCLUDED.vendor_id, trip_id=EXCLUDED.trip_id, total_amount=EXCLUDED.total_amount, ' +
    'payment_status=EXCLUDED.payment_status, booking_status=EXCLUDED.booking_status, payment_method=EXCLUDED.payment_method, ' +
    'payment_channel=EXCLUDED.payment_channel, midtrans_order_id=EXCLUDED.midtrans_order_id, midtrans_token=EXCLUDED.midtrans_token, ' +
    'ticket_token=EXCLUDED.ticket_token, checked_in=EXCLUDED.checked_in, checkin_time=EXCLUDED.checkin_time, ' +
    'paid_at=EXCLUDED.paid_at, data=EXCLUDED.data, updated_at=NOW() ' +
    'WHERE bookings.tenant_id = EXCLUDED.tenant_id RETURNING ' + SELECT_COLUMNS,
    [
      String(booking.id), String(booking.booking_code || booking.id),
      String(booking.user_id ?? ''), booking.vendor_id ? String(booking.vendor_id) : null,
      String(booking.trip_id ?? ''), Number.isFinite(Number(booking.total_amount)) ? Number(booking.total_amount) : 0,
      booking.payment_status || 'pending', booking.booking_status || 'pending_payment',
      booking.payment_method || null, booking.payment_channel || null,
      booking.midtrans_order_id || null, booking.midtrans_token || null, booking.ticket_token || null,
      Boolean(booking.checked_in), booking.checkin_time || null, booking.paid_at || null,
      JSON.stringify(data), String(tenantId), booking.created_at || null,
    ]
  );
  if (!result.rows[0]) throw new Error('Booking write rejected: tenant mismatch or conflicting ownership');
  return hydrate(result.rows[0]);
}

async function remove(id, options = {}) {
  if (!id) return false;
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const placeholder = '$' + (scope.values.length + 1);
  const result = await p.query(
    'DELETE FROM bookings WHERE (' + scope.where + ') AND (external_id = ' + placeholder + ' OR booking_code = ' + placeholder + ')',
    [...scope.values, String(id)]
  );
  return result.rowCount > 0;
}

async function replaceAll(bookings, options = {}) {
  // Bulk replacement is destructive: it must never infer platform-wide scope
  // from legacyRuntime/global flags or from a caller-supplied document payload.
  if (!options.tenantId) {
    throw new Error('Booking replaceAll requires explicit tenantId; unscoped replacement is prohibited');
  }
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const rows = Array.isArray(bookings) ? bookings.filter((booking) => booking && booking.id) : [];
  for (const booking of rows) await save(booking, options);
  const ids = rows.map((booking) => String(booking.id));
  if (options.tenantId) {
    if (ids.length) {
      await p.query('DELETE FROM bookings WHERE tenant_id = $1 AND external_id IS NOT NULL AND NOT (external_id = ANY($2::text[]))', [String(options.tenantId), ids]);
    } else {
      await p.query('DELETE FROM bookings WHERE tenant_id = $1', [String(options.tenantId)]);
    }
  } else if (ids.length) {
    await p.query('DELETE FROM bookings WHERE external_id IS NOT NULL AND NOT (external_id = ANY($1::text[]))', [ids]);
  } else {
    await p.query('DELETE FROM bookings');
  }
}

module.exports = { list, findById, findByCode, save, remove, replaceAll };
