/**
 * Tests for src/tickets/TicketsConfig.gs's pure payment-QR helpers:
 * ticketsExtractDataUriParts_ and ticketsPaymentQrImageUrl_. The
 * surrounding Drive/Blob handling (Admin.gs's ticketsAdminSavePaymentQr,
 * ticketsUploadPaymentQrBlob_, ticketsFindOrCreateUploadsFolder_, and
 * Setup.gs's migratePaymentQrToDrive_) is Apps-Script-only glue and is
 * not unit tested here, consistent with the rest of this project.
 */
const assert = require('assert');
const T = require('../src/tickets/TicketsConfig.gs');

module.exports = function run() {
  // ---- ticketsExtractDataUriParts_ ----
  assert.deepStrictEqual(
    T.ticketsExtractDataUriParts_('data:image/png;base64,aGVsbG8='),
    { mimeType: 'image/png', base64: 'aGVsbG8=', extension: 'png' }
  );
  // jpeg maps to the "jpg" extension, not "jpeg"
  assert.strictEqual(T.ticketsExtractDataUriParts_('data:image/jpeg;base64,aGVsbG8=').extension, 'jpg');
  // webp passes through unchanged
  assert.strictEqual(T.ticketsExtractDataUriParts_('data:image/webp;base64,aGVsbG8=').extension, 'webp');
  // an unmapped image subtype falls back to the subtype itself, not a throw
  assert.strictEqual(T.ticketsExtractDataUriParts_('data:image/bmp;base64,aGVsbG8=').extension, 'bmp');
  // not a data URI at all, or not an image, or missing the base64 payload -> null, never a throw
  assert.strictEqual(T.ticketsExtractDataUriParts_('not a data uri'), null);
  assert.strictEqual(T.ticketsExtractDataUriParts_('data:text/plain;base64,aGVsbG8='), null);
  assert.strictEqual(T.ticketsExtractDataUriParts_('data:image/png;base64,'), null);
  assert.strictEqual(T.ticketsExtractDataUriParts_(''), null);
  assert.strictEqual(T.ticketsExtractDataUriParts_(undefined), null);
  assert.strictEqual(T.ticketsExtractDataUriParts_(null), null);

  // ---- ticketsPaymentQrImageUrl_ ----
  assert.strictEqual(
    T.ticketsPaymentQrImageUrl_('1AbC-xyz_123'),
    'https://drive.google.com/thumbnail?id=1AbC-xyz_123&sz=w1000'
  );
  // blank/missing file id -> blank URL, the "no QR uploaded" signal used everywhere else
  assert.strictEqual(T.ticketsPaymentQrImageUrl_(''), '');
  assert.strictEqual(T.ticketsPaymentQrImageUrl_(undefined), '');
  assert.strictEqual(T.ticketsPaymentQrImageUrl_(null), '');
  // whitespace-only is treated as blank
  assert.strictEqual(T.ticketsPaymentQrImageUrl_('   '), '');
};
