/**
 * TicketTypes.gs - admin CRUD for the TicketTypes sheet. Add and edit
 * only; there is deliberately no delete, since past Registrations rows
 * reference a TicketTypeId (see Setup.gs's ReadMe note on that column)
 * - an organiser retires a type by switching Active to false instead.
 */

/** Admin action: every ticket type, including inactive ones (the public ticketsGetTicketTypes in Registration.gs only returns active ones). */
function ticketsAdminGetTicketTypes() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  var rows = getSheetOrThrow_(ss, SHEET_TICKET_TYPES).getDataRange().getValues();
  var types = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    types.push({
      id: rows[i][0],
      name: rows[i][1],
      price: Number(rows[i][2]),
      active: rows[i][3] === true || String(rows[i][3]).toUpperCase() === 'TRUE'
    });
  }
  return types;
}

/** Admin action: adds a new ticket type. */
function ticketsAdminAddTicketType(id, name, price) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  id = String(id || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
  name = String(name || '').trim();
  price = Number(price);

  if (!id) return { ok: false, error: 'Give this ticket type a short id, e.g. "early-bird".' };
  if (!name) return { ok: false, error: 'Give this ticket type a display name.' };
  if (isNaN(price) || price < 0) return { ok: false, error: 'Price must be 0 or more.' };

  var sheet = getSheetOrThrow_(ss, SHEET_TICKET_TYPES);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toLowerCase() === id) {
      return { ok: false, error: 'A ticket type with that id already exists.' };
    }
  }
  appendRowSafely_(sheet, [id, name, price, true]);
  log_(ss, 'tickets', email, 'ticket_type_added', id + ' (' + name + ', Rs. ' + price + ')');
  return { ok: true, type: { id: id, name: name, price: price, active: true } };
}

/** Admin action: edits a ticket type's name/price, and/or flips Active. Never deletes the row. */
function ticketsAdminUpdateTicketType(id, name, price, active) {
  var ss = getKernelSs_();
  var email = requireAdmin_(ss);
  name = String(name || '').trim();
  price = Number(price);

  if (!name) return { ok: false, error: 'Give this ticket type a display name.' };
  if (isNaN(price) || price < 0) return { ok: false, error: 'Price must be 0 or more.' };

  var sheet = getSheetOrThrow_(ss, SHEET_TICKET_TYPES);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      sheet.getRange(i + 1, 2).setValue(name);
      sheet.getRange(i + 1, 3).setValue(price);
      sheet.getRange(i + 1, 4).setValue(!!active);
      log_(ss, 'tickets', email, 'ticket_type_updated', id + ' (' + name + ', Rs. ' + price + ', ' + (active ? 'active' : 'inactive') + ')');
      return { ok: true };
    }
  }
  return { ok: false, error: 'Ticket type not found.' };
}
