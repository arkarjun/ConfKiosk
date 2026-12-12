/**
 * Mailer.gs - emails the feedback link to the attendee list.
 *
 * Sends in batches (SendBatchSize, and never more than today's Gmail
 * quota) and records each address in the Outbox tab as it goes, so a
 * send can stop and pick up later without emailing anyone twice.
 * Outbox is not linked to Responses in any way.
 *
 * Every function here is prefixed "pulse" (they are plain private
 * helpers, but generic enough names - buildEmail_, sendTest_ and so on
 * - that another module sending its own emails could plausibly define
 * the same name; the kernel's one global scope means whichever file
 * loads last would silently win, so these are prefixed defensively
 * rather than waiting to find out the hard way during the Tickets
 * port).
 */

var OUTBOX_HEADERS_ = ['Email', 'SentAt', 'Status'];
var PULSE_SEND_TIME_BUDGET_MS_ = 4.5 * 60 * 1000; // Apps Script stops a run at 6 minutes

/** Pure: subject and body for one attendee. */
function pulseBuildEmail_(config, attendee) {
  var vars = {
    Name: (attendee && attendee.name) ? attendee.name : 'there',
    EventName: config.EventName || '',
    FormLink: config.FormUrl || ''
  };
  return { subject: fillTemplate_(config.EmailSubject, vars), body: fillTemplate_(config.EmailBody, vars) };
}

/** Pure: reasons sending can't start, if any. */
function pulseSendProblems_(config) {
  var p = [];
  var url = (config.FormUrl || '').toString().trim();
  if (!url) p.push('FormUrl is empty in Config. Paste the public form link there first.');
  else if (!/^https:\/\//.test(url)) p.push('FormUrl should start with https://');
  if (!/\{\{\s*FormLink\s*\}\}/.test(String(config.EmailBody || ''))) p.push('EmailBody has no {{FormLink}}, so the email would not contain the form link.');
  if (!String(config.EmailSubject || '').trim()) p.push('EmailSubject is empty.');
  return p;
}

/** Pure: who still needs the email, up to `limit`. `outbox` is { email: status }. */
function pulsePlanBatch_(attendees, outbox, limit) {
  var pending = attendees.filter(function (a) { return outbox[a.email] !== 'sent'; });
  return { pending: pending.length, batch: pending.slice(0, Math.max(0, limit)) };
}

/** { email: { row, status } } from the Outbox tab. */
function pulseReadOutbox_(sheet) {
  var out = {};
  getAllDataRows_(sheet).forEach(function (r, i) {
    var email = (r[0] || '').toString().trim().toLowerCase();
    if (email) out[email] = { row: i + 2, status: (r[2] || '').toString() };
  });
  return out;
}

function pulseOutboxStatusMap_(outbox) {
  var m = {};
  Object.keys(outbox).forEach(function (k) { m[k] = outbox[k].status; });
  return m;
}

function pulseMailOptions_(config) {
  var o = {};
  if (String(config.EmailFromName || '').trim()) o.name = String(config.EmailFromName).trim();
  if (String(config.ReplyToEmail || '').trim()) o.replyTo = String(config.ReplyToEmail).trim();
  return o;
}

function pulseSendTest_(ss, config, adminEmail) {
  var problems = pulseSendProblems_(config);
  if (problems.length) throw new Error(problems.join(' '));
  var msg = pulseBuildEmail_(config, { email: adminEmail, name: '' });
  MailApp.sendEmail(adminEmail, '[TEST] ' + msg.subject, msg.body, pulseMailOptions_(config));
  log_(ss, 'pulse', adminEmail, 'send test', 'to ' + adminEmail);
  return { to: adminEmail };
}

function pulseSendBatch_(ss, config, actor) {
  var problems = pulseSendProblems_(config);
  if (problems.length) throw new Error(problems.join(' '));

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) throw new Error('Another send is already running. Try again in a minute.');
  try {
    var started = Date.now();
    var list = getAttendees_(ss, config).attendees;
    var sheet = ensureSheet_(ss, SHEET_OUTBOX, OUTBOX_HEADERS_);
    var outbox = pulseReadOutbox_(sheet);
    var quota = MailApp.getRemainingDailyQuota();
    var batchSize = Math.max(1, parseInt(config.SendBatchSize, 10) || 50);
    var plan = pulsePlanBatch_(list, pulseOutboxStatusMap_(outbox), Math.min(batchSize, quota));
    var opts = pulseMailOptions_(config);

    var sent = 0, failed = 0, stoppedEarly = '';
    for (var i = 0; i < plan.batch.length; i++) {
      if (Date.now() - started > PULSE_SEND_TIME_BUDGET_MS_) { stoppedEarly = 'time limit'; break; }
      var a = plan.batch[i];
      var status;
      try {
        var msg = pulseBuildEmail_(config, a);
        MailApp.sendEmail(a.email, msg.subject, msg.body, opts);
        status = 'sent';
        sent++;
      } catch (err) {
        status = 'error: ' + err.message;
        failed++;
      }
      var rowValues = [[a.email, new Date(), safeCell_(status)]];
      if (outbox[a.email]) {
        sheet.getRange(outbox[a.email].row, 1, 1, 3).setValues(rowValues);
      } else {
        sheet.appendRow(rowValues[0]);
        outbox[a.email] = { row: sheet.getLastRow(), status: status };
      }
      if (status !== 'sent' && /too many|quota|limit/i.test(status)) { stoppedEarly = 'daily quota'; break; }
    }
    var remaining = plan.pending - sent;
    log_(ss, 'pulse', actor, 'send batch', sent + ' sent, ' + failed + ' failed, ' + remaining + ' remaining' + (stoppedEarly ? ' (stopped: ' + stoppedEarly + ')' : ''));
    return { sent: sent, failed: failed, remaining: remaining, quotaLeft: MailApp.getRemainingDailyQuota(), stoppedEarly: stoppedEarly };
  } finally {
    lock.releaseLock();
  }
}

/** Counts for the admin page. Problems are returned, not thrown, so the page can still load. */
function pulseSendStatus_(ss, config) {
  var status = { problems: pulseSendProblems_(config), quotaLeft: MailApp.getRemainingDailyQuota() };
  try {
    var r = getAttendees_(ss, config);
    var sheet = ss.getSheetByName(SHEET_OUTBOX);
    var outbox = sheet ? pulseOutboxStatusMap_(pulseReadOutbox_(sheet)) : {};
    var plan = pulsePlanBatch_(r.attendees, outbox, 0);
    var failed = r.attendees.filter(function (a) { return /^error/.test(outbox[a.email] || ''); }).length;
    status.sourceLabel = r.label;
    status.attendees = r.attendees.length;
    status.counts = r.counts;
    status.sent = r.attendees.length - plan.pending;
    status.remaining = plan.pending;
    status.failed = failed;
    status.preview = r.attendees.slice(0, 5);
  } catch (err) {
    status.attendeeError = err.message;
  }
  return status;
}

if (typeof module !== 'undefined') {
  module.exports = { pulseBuildEmail_: pulseBuildEmail_, pulseSendProblems_: pulseSendProblems_, pulsePlanBatch_: pulsePlanBatch_ };
}
