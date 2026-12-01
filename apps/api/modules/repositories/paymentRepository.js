const { getPool } = require('../persistence/supabasePostgres');

const SELECT_COLUMNS = [
  'id', 'tx_id', 'booking_code', 'order_id', 'amount', 'status', 'payment_type',
  'transaction_id', 'signature_key', 'raw_response', 'user_id', 'payment_method',
  'currency', 'data', 'tenant_id', 'created_at', 'updated_at'
].join(', ');

function hydrate(row) {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  return {
    ...data,
    id: data.id || row.tx_id,
    tx_id: row.tx_id,
    booking_code: row.booking_code,
    order_id: row.order_id,
    amount: row.amount === null ? null : Number(row.amount),
    status: row.status ?? data.status ?? null,
    payment_type: row.payment_type ?? data.payment_type ?? null,
    transaction_id: row.transaction_id ?? data.transaction_id ?? null,
    signature_key: row.signature_key ?? data.signature_key ?? null,
    raw_response: row.raw_response ?? data.raw_response ?? null,
    user_id: row.user_id ?? data.user_id ?? null,
    payment_method: row.payment_method ?? data.payment_method ?? null,
    currency: row.currency ?? data.currency ?? null,
    created_at: row.created_at ?? data.created_at ?? null,
    updated_at: row.updated_at ?? data.updated_at ?? null,
    tenant_id: row.tenant_id,
  };
}

function resolveScope(options = {}) {
  if (options.tenantId) return { where: 'tenant_id = $1', values: [String(options.tenantId)] };
  if (options.global === true || options.legacyRuntime === true) return { where: 'TRUE', values: [] };
  throw new Error('Payment repository requires trusted tenant or global scope');
}

async function list(options = {}) {
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const result = await p.query(
    'SELECT ' + SELECT_COLUMNS + ' FROM payment_transactions WHERE ' + scope.where + ' ORDER BY created_at ASC, id ASC',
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
    'SELECT ' + SELECT_COLUMNS + ' FROM payment_transactions WHERE (' + scope.where + ') AND ' +
    '(tx_id = ' + placeholder + ' OR order_id = ' + placeholder + ') LIMIT 1',
    [...scope.values, String(id)]
  );
  return result.rows[0] ? hydrate(result.rows[0]) : null;
}

async function findByTransactionId(txId, options) {
  return findById(txId, options);
}

async function save(payment, options = {}) {
  if (!payment || !(payment.tx_id || payment.id)) throw new Error('Payment transaction id is required');
  const tenantId = options.tenantId || payment.tenant_id;
  if (!tenantId) throw new Error('Payment tenant_id is required; implicit tenant assignment is prohibited');
  if (options.tenantId && payment.tenant_id && String(options.tenantId) !== String(payment.tenant_id)) {
    throw new Error('Payment write rejected: tenant context mismatch');
  }
  if (!options.tenantId && options.global !== true && options.legacyRuntime !== true) {
    throw new Error('Payment write requires trusted tenant or global scope');
  }
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const txId = String(payment.tx_id || payment.id);
  const data = { ...payment, tx_id: txId, tenant_id: String(tenantId) };
  const amount = Number(payment.amount);
  if (payment.amount === null || payment.amount === undefined || !Number.isFinite(amount)) {
    throw new Error('Payment amount is required and must be numeric');
  }
  const result = await p.query(
    'INSERT INTO payment_transactions (tx_id, booking_code, order_id, amount, status, payment_type, transaction_id, ' +
    'signature_key, raw_response, user_id, payment_method, currency, data, tenant_id, created_at, updated_at) ' +
    'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13::jsonb,$14,COALESCE($15::timestamptz,NOW()),NOW()) ' +
    'ON CONFLICT (tx_id) DO UPDATE SET booking_code=EXCLUDED.booking_code, order_id=EXCLUDED.order_id, amount=EXCLUDED.amount, ' +
    'status=EXCLUDED.status, payment_type=EXCLUDED.payment_type, transaction_id=EXCLUDED.transaction_id, ' +
    'signature_key=EXCLUDED.signature_key, raw_response=EXCLUDED.raw_response, user_id=EXCLUDED.user_id, ' +
    'payment_method=EXCLUDED.payment_method, currency=EXCLUDED.currency, data=EXCLUDED.data, updated_at=NOW() ' +
    'WHERE payment_transactions.tenant_id = EXCLUDED.tenant_id RETURNING ' + SELECT_COLUMNS,
    [
      txId, String(payment.booking_code || ''), String(payment.order_id || payment.booking_code || txId),
      amount, payment.status || payment.payment_status || 'pending', payment.payment_type || null,
      payment.transaction_id || null, payment.signature_key || null, JSON.stringify(payment.raw_response || {}),
      payment.user_id ? String(payment.user_id) : null, payment.payment_method || null,
      payment.currency || 'IDR', JSON.stringify(data), String(tenantId), payment.created_at || null,
    ]
  );
  if (!result.rows[0]) throw new Error('Payment write rejected: tenant mismatch or conflicting ownership');
  return hydrate(result.rows[0]);
}

async function remove(id, options = {}) {
  if (!id) return false;
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const placeholder = '$' + (scope.values.length + 1);
  const result = await p.query(
    'DELETE FROM payment_transactions WHERE (' + scope.where + ') AND (tx_id = ' + placeholder + ' OR order_id = ' + placeholder + ')',
    [...scope.values, String(id)]
  );
  return result.rowCount > 0;
}

async function replaceAll(payments, options = {}) {
  // Bulk replacement is destructive: it must never infer platform-wide scope
  // from legacyRuntime/global flags or from a caller-supplied document payload.
  if (!options.tenantId) {
    throw new Error('Payment replaceAll requires explicit tenantId; unscoped replacement is prohibited');
  }
  const scope = resolveScope(options);
  const p = getPool();
  if (!p) throw new Error('Supabase PostgreSQL pool is unavailable');
  const rows = Array.isArray(payments) ? payments.filter((payment) => payment && (payment.tx_id || payment.id)) : [];
  for (const payment of rows) await save(payment, options);
  const ids = rows.map((payment) => String(payment.tx_id || payment.id));
  if (options.tenantId) {
    if (ids.length) {
      await p.query('DELETE FROM payment_transactions WHERE tenant_id = $1 AND NOT (tx_id = ANY($2::text[]))', [String(options.tenantId), ids]);
    } else {
      await p.query('DELETE FROM payment_transactions WHERE tenant_id = $1', [String(options.tenantId)]);
    }
  } else if (ids.length) {
    await p.query('DELETE FROM payment_transactions WHERE NOT (tx_id = ANY($1::text[]))', [ids]);
  } else {
    await p.query('DELETE FROM payment_transactions');
  }
}

module.exports = { list, findById, findByTransactionId, save, remove, replaceAll };
