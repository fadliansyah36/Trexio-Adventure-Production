'use strict';

// Regression coverage for tenant-isolated destructive bulk operations.

const assert = require('node:assert/strict');
const bookingRepository = require('../apps/api/modules/repositories/bookingRepository');
const paymentRepository = require('../apps/api/modules/repositories/paymentRepository');

async function assertUnscopedReplacementRejected(repository, label) {
  for (const options of [{}, { global: true }, { legacyRuntime: true }, { global: true, legacyRuntime: true }]) {
    await assert.rejects(
      repository.replaceAll([], options),
      /replaceAll requires explicit tenantId; unscoped replacement is prohibited/,
      label + ' must reject unscoped replacement'
    );
  }
}

(async () => {
  await assertUnscopedReplacementRejected(bookingRepository, 'bookingRepository');
  await assertUnscopedReplacementRejected(paymentRepository, 'paymentRepository');
  process.stdout.write('10P.10 tenant bulk-replacement guard: PASS\n');
})().catch((error) => {
  process.stderr.write((error && error.stack) || String(error));
  process.exitCode = 1;
});
