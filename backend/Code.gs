/**
 * Jerky Fixx - website form backend
 * ---------------------------------------------------------------
 * Google Apps Script web app, bound to the Google Sheet
 * "Jerky Fixx Website Leads". The static site (GitHub Pages,
 * https://jerkyfixx.com) POSTs form-urlencoded data here.
 *
 * What it does for every valid submission:
 *   1. Appends a row to a tab named after the form type
 *      (tab + header row are created on first use).
 *   2. Sends ONE notification email to the Jerky Fixx inboxes
 *      (reply-to = the customer).
 *   3. For orders only, sends the customer a confirmation with
 *      one tap Venmo / Cash App pay buttons (amount filled in).
 *
 * Pay online (no processor, no fees from this script):
 *   - The site gives each order a number (JF-XXXXX) and opens Venmo or
 *     Cash App with the total filled in.
 *   - form=payment: the customer taps "I sent it" (or switches to pay at
 *     drop off). The row is updated and the shop inbox gets an email with
 *     a "Mark paid" button.
 *   - The owners check the money landed in their app, then tap "Mark paid"
 *     (a signed link to doGet). The customer gets a payment receipt.
 *   - Outside Albuquerque / Rio Rancho (ZIP not 871xx) the owners tap
 *     "Add shipping" in the order email, type the shipping cost, and the
 *     customer gets the final total with pay buttons.
 *
 * Browser side: send a "simple" request so no CORS preflight is needed:
 *   fetch(FORM_ENDPOINT, { method: 'POST', body: new URLSearchParams(data) })
 * Do not add custom headers or a JSON content type.
 *
 * Fields (all strings, read from e.parameter):
 *   form     order | contact | vip | events | payment
 *   id       order number from the site, e.g. JF-7K3QX (orders, payment)
 *   pay      venmo | cashapp | dropoff (orders, payment)
 *   local    yes | no, ZIP inside the drop off area (orders; the ZIP in
 *            the address is checked here too)
 *   status   sent | dropoff (payment)
 *   payer    name on the customer's Venmo / Cash App (payment, optional)
 *   name, email, phone, address, topic, message
 *   items    JSON string: [{name, size, qty, price}, ...]
 *   total    order total (number or "$40.00")
 *   page     page URL the form was on
 *   hp       honeypot, must be empty
 *   t        milliseconds the visitor spent on the form (min 2500)
 *   consent  must be "yes" ("I'm not a robot" box)
 */

// ===================== SETTINGS (edit these) =====================

/** Both inboxes get every notification email. */
// ID of the "Jerky Fixx Website Leads" Google Sheet (from its URL). Leave blank if this script
// was created from the sheet itself (Extensions, Apps Script).
var SHEET_ID = '1ZENvOZjKjI1UUyJvhf3lEsiyG8csuz4T6P-PujCsVfA';

var NOTIFY_EMAILS = ['jerkyfixx@gmail.com', 'dyadmarketects@gmail.com', 'jerkyfixx.web@gmail.com'];
// Orders are also texted to these phones (T-Mobile email to text gateway, free).
var SMS_TO = ['5059225683@tmomail.net', '5053135169@tmomail.net', '5053640678@tmomail.net'];

/** The /exec URL of this web app (used for the Mark paid / Add shipping buttons in emails). */
var WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbyfya-gCc0M-n0NS9uyxu2yrDhKvfiqastBYMOBVLC4QVR02kXjqnRKjsl-rr6PtdGD/exec';

/** Where customers pay. Venmo fills in the amount and the note. Cash App is paid in its phone app; the link fills in the amount and the customer pastes the order number as the note. */
var PAY = { venmo: 'Anthony-Garduno-7', venmoName: 'Joseph Garduno', cashtag: 'garden777420', applePhone: '5053640678' };
var PAY_METHODS = { venmo: 'Venmo', cashapp: 'Cash App', applepay: 'Apple Pay (Apple Cash)', dropoff: 'Cash or Apple Pay at drop off' };

/** Local orders wait this long for the customer to say how they paid before the owners get the order alert anyway. */
var ALERT_WAIT_MIN = 10;

/** Extra columns on the Orders tab (added after Page, so older rows keep lining up). */
var ORDER_EXTRA = ['Order #', 'Pay with', 'Payment status', 'Payer name', 'Paid at', 'Shipping', 'Final total', 'Owner alerted'];
/** Bag prices. Keep in step with data/flavors.json (the site's prices); the order total is worked out from these, not trusted from the browser. */
var PRICE = { Small: 7, Large: 20 };
var COL = { name: 2, email: 3, phone: 4, address: 5, message: 7, items: 8, total: 9, id: 11, pay: 12, status: 13, payer: 14, paidAt: 15, ship: 16, final: 17 , alerted: 18 };

/** Shown as the "from" name on emails. Address is the script owner's Gmail. */
var SENDER_NAME = 'Jerky Fixx';

/** Where customers should reply to the order confirmation. */
var CUSTOMER_REPLY_TO = 'jerkyfixx@gmail.com';

/** Form type -> sheet tab name. */
var TAB_NAMES = {
  order: 'Orders',
  contact: 'Contact',
  vip: 'VIP Club',
  events: 'Event Alerts'
};

/** Header row used when a tab is created. */
var HEADERS = ['Timestamp', 'Name', 'Email', 'Phone', 'Address', 'Topic', 'Message', 'Items', 'Total', 'Page'];

/** Max characters kept per field, and other limits. */
var LIMITS = {
  name: 100,
  email: 254,
  phone: 40,
  address: 300,
  topic: 150,
  message: 4000,
  page: 300,
  itemName: 80,
  itemSize: 40,
  itemsRaw: 20000, // max length of the raw items JSON string
  maxItems: 50,
  maxQty: 99
};

/** Visitors who submit faster than this (ms) are treated as bots. */
var MIN_FORM_TIME_MS = 2500;

/** How long to wait for the write lock before giving up (ms). */
var LOCK_WAIT_MS = 20000;

// ===================== WEB APP ENTRY POINTS =====================

/** Health check: open the /exec URL in a browser to see this. */
function doGet(e) {
  if (e && e.parameter && e.parameter.a) return handleAction_(e.parameter);
  return jsonOut_({ ok: true, service: 'jerkyfixx-forms' });
}

/** Main handler for form submissions. */
function doPost(e) {
  try {
    if (!e || !e.parameter) {
      return jsonOut_({ ok: false, error: 'No data received.' });
    }
    var p = e.parameter;

    // ---- 1. Spam checks. Failures look like success to the sender. ----
    var spamReason = checkSpam_(p);
    if (spamReason) {
      // Internal log only (View > Executions in the Apps Script editor).
      console.log(JSON.stringify({ ok: false, rejected: spamReason, form: p.form || '', page: clean_(p.page, LIMITS.page) }));
      return jsonOut_({ ok: true });
    }

    // ---- 2. Clean and validate. These return a real error. ----
    var form = String(p.form || '').toLowerCase().trim();
    if (form === 'payment') return jsonOut_(handlePayment_(p));
    if (!TAB_NAMES.hasOwnProperty(form)) {
      return jsonOut_({ ok: false, error: 'Unknown form type.' });
    }

    var data = {
      form: form,
      name: clean_(p.name, LIMITS.name),
      email: clean_(p.email, LIMITS.email).toLowerCase(),
      phone: clean_(p.phone, LIMITS.phone),
      address: cleanMultiline_(p.address, LIMITS.address),
      topic: clean_(p.topic, LIMITS.topic),
      message: cleanMultiline_(p.message, LIMITS.message),
      page: clean_(p.page, LIMITS.page),
      total: parseMoney_(p.total),
      items: parseItems_(p.items)
    };
    if (form === 'order') {
      data.id = cleanId_(p.id) || makeId_();
      data.pay = PAY_METHODS.hasOwnProperty(p.pay) ? String(p.pay) : '';
      var zip = (String(data.address).match(/\b(\d{5})(?:-\d{4})?\s*$/) || [])[1];
      data.local = zip ? /^871/.test(zip) : String(p.local) !== 'no';
      data.status = startStatus_(data);
      // Work the total out from our own prices; flag anything that doesn't add up for the owners.
      var badSize = false, changed = false;
      (data.items || []).forEach(function (it) {
        if (PRICE.hasOwnProperty(it.size)) {
          var real = PRICE[it.size] * it.qty;
          if (it.price === null || Math.abs(it.price - real) > 0.005) changed = true;
          it.price = real;
        } else badSize = true;
      });
      var sum = (data.items || []).reduce(function (a, it) { return a + (it.price || 0); }, 0);
      changed = changed || data.total === null || Math.abs(sum - data.total) > 0.005;
      data.totalMismatch = badSize || changed;
      if (!badSize) data.total = Math.round(sum * 100) / 100;
    }

    var problem = validate_(data);
    if (problem) {
      return jsonOut_({ ok: false, error: problem });
    }

    // ---- 3. Save to the sheet (locked so rows never collide). ----
    var lock = LockService.getScriptLock();
    try {
      lock.waitLock(LOCK_WAIT_MS);
    } catch (lockErr) {
      console.log('Lock timeout: ' + lockErr);
      return jsonOut_({ ok: false, error: 'We are busy right now. Please try again in a moment.' });
    }
    try {
      // A retried request for the same order number must not make a second row or resend every email.
      if (data.form === 'order' && findOrderRow_(getSheet_('order'), data.id)) return jsonOut_({ ok: true, id: data.id });
      appendRow_(data);
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }

    // ---- 4. Emails. The row is already saved, so a mail failure is
    //         logged but does not make the visitor's submission fail. ----
    // Customer email first, so the daily quota always covers the email with their pay buttons.
    if (data.form === 'order') {
      try {
        sendCustomerConfirmation_(data);
      } catch (mailErr2) {
        console.log('Customer confirmation failed: ' + mailErr2);
      }
    }
    // Owners get ONE alert per order, with the payment method the customer actually used:
    //  - outside the drop off area: right away (they need to quote shipping, nothing to pay yet)
    //  - local orders: when the customer taps "I sent it" / "pay at drop off" (form=payment), or after
    //    ALERT_WAIT_MIN minutes with no word (flushPendingAlerts runs every 5 minutes).
    try {
      if (data.form !== 'order') sendNotification_(data);
      // Until setupPayOnline has turned on the 5 minute check, never hold an alert (nothing would ever send it).
      else if (!data.local || data.pay === 'dropoff' || !PropertiesService.getScriptProperties().getProperty('FLUSH_ON')) alertOwnersById_(data.id);
    } catch (mailErr) {
      console.log('Notification email failed: ' + mailErr);
    }

    return jsonOut_(data.form === 'order' ? { ok: true, id: data.id } : { ok: true });
  } catch (err) {
    console.log('doPost error: ' + err + (err && err.stack ? '\n' + err.stack : ''));
    return jsonOut_({ ok: false, error: 'Something went wrong. Please try again.' });
  }
}

// ===================== SPAM + VALIDATION =====================

/** Returns a reason string if the submission looks like spam, else ''. */
function checkSpam_(p) {
  if (p.hp !== undefined && String(p.hp).trim() !== '') return 'honeypot filled';

  // The "I sent it" note can come right after a page reload, so it skips the timer (it must match a real order instead).
  var t = Number(p.t);
  if (String(p.form) !== 'payment' && (!isFinite(t) || t < MIN_FORM_TIME_MS)) return 'too fast or missing timer (t=' + p.t + ')';

  if (String(p.consent || '').toLowerCase().trim() !== 'yes') return 'consent box not ticked';

  return '';
}

/** Returns an error message for the visitor, or '' if the data is fine. */
function validate_(d) {
  if (!isValidEmail_(d.email)) return 'Please enter a valid email address.';

  if ((d.form === 'order' || d.form === 'contact') && !d.name) {
    return 'Please tell us your name.';
  }
  if (d.form === 'contact' && !d.message) {
    return 'Please add a message.';
  }
  if (d.form === 'order') {
    if (d.items === null) return 'We could not read your order. Please try again.';
    if (d.items.length === 0) return 'Your order is empty.';
  }
  return '';
}

/** Simple, strict-enough email check (no spaces, one @, a dot in the domain). */
function isValidEmail_(email) {
  if (!email || email.length > LIMITS.email) return false;
  return /^[^\s@<>"',;:()\[\]\\]+@[^\s@<>"',;:()\[\]\\]+\.[A-Za-z]{2,}$/.test(email);
}

// ===================== CLEANING HELPERS =====================

/** Single-line text: strip control chars, collapse whitespace, trim, cap length. */
function clean_(value, max) {
  var s = (value === undefined || value === null) ? '' : String(value);
  s = s.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.substring(0, max);
}

/** Multi-line text: keep line breaks, strip other control chars, trim, cap length. */
function cleanMultiline_(value, max) {
  var s = (value === undefined || value === null) ? '' : String(value);
  s = s.replace(/\r\n?/g, '\n')
       .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
       .replace(/\n{4,}/g, '\n\n\n')
       .trim();
  return s.substring(0, max);
}

/** "$40.00" / "40" / 40 -> 40 (number rounded to cents), or null if blank/invalid. */
function parseMoney_(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  var n = parseFloat(String(value).replace(/[^0-9.\-]/g, ''));
  if (!isFinite(n) || n < 0 || n > 100000) return null;
  return Math.round(n * 100) / 100;
}

/** 40 -> "40", 12.5 -> "12.50". Empty string for null. */
function formatMoney_(n) {
  if (n === null || n === undefined) return '';
  return (n % 1 === 0) ? String(n) : n.toFixed(2);
}

/**
 * Parses the items JSON string into a clean array of
 * {name, size, qty, price}. Returns [] when nothing was sent and
 * null when the JSON is unreadable.
 */
function parseItems_(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return [];
  var str = String(raw);
  if (str.length > LIMITS.itemsRaw) return null;

  var arr;
  try {
    arr = JSON.parse(str);
  } catch (err) {
    return null;
  }
  if (!Array.isArray(arr)) return null;

  var out = [];
  for (var i = 0; i < arr.length && out.length < LIMITS.maxItems; i++) {
    var it = arr[i] || {};
    var name = clean_(it.name, LIMITS.itemName);
    if (!name) continue;
    var qty = parseInt(it.qty, 10);
    if (!isFinite(qty) || qty < 1) qty = 1;
    out.push({
      name: name,
      size: clean_(it.size, LIMITS.itemSize),
      qty: Math.min(qty, LIMITS.maxQty),
      price: parseMoney_(it.price)
    });
  }
  return out;
}

/** One readable line per item: "2 × Hot Cheetos (Large) $40". Price is shown as sent. */
function itemLines_(items) {
  return (items || []).map(function (it) {
    var line = it.qty + ' × ' + it.name;
    if (it.size) line += ' (' + it.size + ')';
    if (it.price !== null) line += ' $' + formatMoney_(it.price);
    return line;
  });
}

/** Escape text for safe use inside HTML. */
function esc_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ===================== SHEET =====================

/** Gets the tab for a form type, creating it (with header row) if needed. */
function getSheet_(form) {
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var tabName = TAB_NAMES[form];
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) sheet = ss.insertSheet(tabName);

  if (form === 'order' && sheet.getLastRow() > 0 && sheet.getRange(1, COL.id).getValue() === ORDER_EXTRA[0] && (sheet.getMaxColumns() < COL.alerted || sheet.getRange(1, COL.alerted).getValue() === '')) {
    if (sheet.getMaxColumns() < COL.alerted) sheet.insertColumnsAfter(sheet.getMaxColumns(), COL.alerted - sheet.getMaxColumns());
    sheet.getRange(1, COL.alerted).setValue(ORDER_EXTRA[ORDER_EXTRA.length - 1]).setFontWeight('bold').setBackground('#fde68a');
    // Orders taken before this column existed were already alerted the old way.
    if (sheet.getLastRow() > 1) sheet.getRange(2, COL.alerted, sheet.getLastRow() - 1, 1).setValue('earlier');
  }
  if (form === 'order' && sheet.getLastRow() > 0 && sheet.getRange(1, COL.id).getValue() !== ORDER_EXTRA[0]) {
    if (sheet.getMaxColumns() < COL.alerted) sheet.insertColumnsAfter(sheet.getMaxColumns(), COL.alerted - sheet.getMaxColumns());
    // Only claim columns K to Q if they're empty, so nothing the owners added by hand gets overwritten.
    if (sheet.getRange(1, COL.id, 1, ORDER_EXTRA.length).getDisplayValues()[0].join('') === '') {
      sheet.getRange(1, COL.id, 1, ORDER_EXTRA.length).setValues([ORDER_EXTRA]).setFontWeight('bold').setBackground('#fde68a');
    } else {
      throw new Error('Orders tab columns K to Q are in use. Move them before turning on pay online.');
    }
  }
  if (sheet.getLastRow() === 0) {
    var header = sheet.getRange(1, 1, 1, HEADERS.length);
    header.setValues([HEADERS])
          .setFontWeight('bold')
          .setBackground('#fde68a');
    if (form === 'order') sheet.getRange(1, COL.id, 1, ORDER_EXTRA.length).setValues([ORDER_EXTRA]).setFontWeight('bold').setBackground('#fde68a');
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setWrap(false);
    sheet.setColumnWidth(1, 150); // Timestamp
    sheet.setColumnWidth(6, 320); // Message
    sheet.setColumnWidth(7, 260); // Items
    // Plain-text format on data columns so nothing is ever treated as a
    // formula (e.g. a message starting with "=") and phone numbers keep "+".
    sheet.getRange(2, 2, sheet.getMaxRows() - 1, HEADERS.length - 1).setNumberFormat('@');
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(2, 6, sheet.getMaxRows() - 1, 2).setWrap(true); // Message + Items
  }
  return sheet;
}

/** Appends one submission as a new row. Call while holding the lock. */
function appendRow_(d) {
  var sheet = getSheet_(d.form);
  var row = [
    new Date(),
    d.name,
    d.email,
    d.phone,
    d.address,
    d.topic,
    d.message,
    itemLines_(d.items).join('\n'),
    d.total === null ? '' : '$' + formatMoney_(d.total),
    d.page
  ];
  if (d.form === 'order') row = row.concat([d.id, PAY_METHODS[d.pay] || 'Not chosen yet', d.status, '', '', '', '', 'waiting']);
  var target = sheet.getLastRow() + 1;
  // Make sure rows added past the formatted range are still plain text.
  sheet.getRange(target, 2, 1, row.length - 1).setNumberFormat('@');
  sheet.getRange(target, 1, 1, row.length).setValues([row]);
}

// ===================== EMAIL =====================

/** Builds the subject line for the team notification. */
function notificationSubject_(d) {
  var who = d.name || d.email;
  switch (d.form) {
    case 'order':
      return 'New order ' + d.id + ': ' + who + ' (' + (d.total !== null ? '$' + formatMoney_(d.total) + ', ' : '') +
        (d.local ? (PAY_METHODS[d.pay] || 'pay method not chosen') : 'shipping quote needed') + ')';
    case 'contact':
      return 'New question: ' + who;
    case 'vip':
      return 'VIP Club signup: ' + d.email;
    case 'events':
      return 'Event alerts signup: ' + d.email;
  }
  return 'New website submission: ' + who;
}

/** One email to both Jerky Fixx inboxes; reply goes to the customer. */
function sendNotification_(d) {
  var subject = notificationSubject_(d);
  var lines = itemLines_(d.items);

  // Table rows: [label, html, plain]. Blank values are skipped.
  var rows = [
    ['Form', esc_(TAB_NAMES[d.form]), TAB_NAMES[d.form]],
    ['Order #', d.id ? '<b>' + esc_(d.id) + '</b>' : '', d.id || ''],
    ['Pay with', d.form === 'order' ? esc_(PAY_METHODS[d.pay] || 'Not chosen') : '', d.form === 'order' ? (PAY_METHODS[d.pay] || 'Not chosen') : ''],
    ['Payment', d.form === 'order' ? esc_(d.status) : '', d.form === 'order' ? d.status : ''],
    ['Name', esc_(d.name), d.name],
    ['Email', '<a href="mailto:' + esc_(d.email) + '">' + esc_(d.email) + '</a>', d.email],
    ['Phone', esc_(d.phone), d.phone],
    ['Deliver to', esc_(d.address).replace(/\n/g, '<br>'), d.address],
    ['Topic', esc_(d.topic), d.topic],
    ['Message', esc_(d.message).replace(/\n/g, '<br>'), d.message],
    ['Items', lines.map(esc_).join('<br>'), lines.join('\n')],
    ['Total', d.total === null ? '' : '$' + esc_(formatMoney_(d.total)) + (d.totalMismatch ? ' <b style="color:#b91c1c;">(the website total didn\'t match our prices, check the items before you take payment)</b>' : ''), d.total === null ? '' : '$' + formatMoney_(d.total) + (d.totalMismatch ? ' (the website total didn\'t match our prices, check the items before you take payment)' : '')],
    ['Page', esc_(d.page), d.page],
    ['Received', esc_(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'EEE MMM d, yyyy h:mm a z')), '']
  ].filter(function (r) { return r[1] !== ''; });

  var htmlRows = rows.map(function (r) {
    return '<tr>' +
      '<td style="padding:8px 12px;border:1px solid #e5e7eb;background:#fffbeb;font-weight:bold;white-space:nowrap;vertical-align:top;">' + r[0] + '</td>' +
      '<td style="padding:8px 12px;border:1px solid #e5e7eb;vertical-align:top;">' + r[1] + '</td>' +
      '</tr>';
  }).join('');

  var htmlBody =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:600px;">' +
    '<h2 style="margin:0 0 12px;color:#b45309;">' + esc_(subject) + '</h2>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px;">' + htmlRows + '</table>' +
    '<p style="font-size:12px;color:#6b7280;margin-top:16px;">Hit reply to write back to the customer. Every submission is also saved in the "Jerky Fixx Website Leads" sheet.</p>' +
    '</div>';

  var plainBody = subject + '\n\n' + rows.map(function (r) {
    return r[2] ? r[0] + ': ' + r[2] : '';
  }).filter(Boolean).join('\n');

  MailApp.sendEmail({
    to: NOTIFY_EMAILS.join(','),
    subject: subject.replace(/[\r\n]+/g, ' '),
    body: plainBody,
    htmlBody: htmlBody,
    replyTo: d.email,
    name: SENDER_NAME
  });
}

/** Order confirmation to the customer, with one tap pay buttons when there's something to pay now. */
function sendCustomerConfirmation_(d) {
  var firstName = (d.name.split(' ')[0]) || 'friend';
  var lines = itemLines_(d.items);
  var totalText = d.total === null ? '' : '$' + formatMoney_(d.total);
  var payNow = d.local && d.pay !== 'dropoff' && d.total !== null;

  var intro;
  if (!d.local) intro = 'Thanks, your order is in! You\'re outside our Albuquerque and Rio Rancho drop off area, so shipping costs may apply. We\'ll email your shipping cost and final total with one tap pay buttons. Nothing to pay yet.';
  else if (d.pay === 'dropoff') intro = 'Thanks, your order is in! Have cash or Apple Pay ready when your dealer drops it off. They\'ll text you first to set up a time, and send a photo once it\'s delivered.';
  else intro = 'Thanks, your order is in! If you haven\'t paid yet, tap a button below. Venmo fills in the amount and your order number for you. On Cash App (phone only), the amount fills in too, just add ' + d.id + ' as the note. We\'ll email you a receipt as soon as your payment lands, then your dealer texts you to set up drop off.';

  var htmlBody =
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:560px;">' +
    '<h2 style="margin:0 0 4px;color:#b45309;">Hey ' + esc_(firstName) + ', get your fixx!</h2>' +
    '<div style="font-size:13px;color:#6b7280;margin-bottom:12px;">Order <b style="color:#1f2937;">' + esc_(d.id) + '</b></div>' +
    '<p style="font-size:15px;line-height:1.5;">' + esc_(intro) + '</p>' +
    (payNow ? payButtonsHtml_(d.total, d.id) : '') +
    orderBoxHtml_('Your order', lines, null, totalText, d.address) +
    '<p style="font-size:15px;">Got a change or a question? Just reply to this email.</p>' +
    '<p style="font-size:15px;">Stay snacky,<br>The Jerky Fixx crew</p>' +
    '</div>';

  var plainBody = 'Hey ' + firstName + ', get your fixx!\nOrder ' + d.id + '\n\n' + intro + '\n\n' +
    (payNow ? payLinksText_(d.total, d.id) + '\n\n' : '') +
    'Your order:\n' + lines.join('\n') +
    (totalText ? '\nTotal: ' + totalText : '') +
    (d.address ? '\nDeliver to: ' + d.address : '') +
    '\n\nGot a change or a question? Just reply to this email.\n\nStay snacky,\nThe Jerky Fixx crew';

  MailApp.sendEmail({
    to: d.email,
    subject: 'Your Jerky Fixx order ' + d.id + ' is in',
    body: plainBody,
    htmlBody: htmlBody,
    replyTo: CUSTOMER_REPLY_TO,
    name: SENDER_NAME
  });
}

// ===================== PAY ONLINE =====================

/** "JF-7K3QX" style order numbers. */
function cleanId_(v) {
  var s = String(v || '').toUpperCase().trim();
  return /^JF-[A-Z0-9]{4,8}$/.test(s) ? s : '';
}
function makeId_() {
  var A = 'ACDEFGHJKMNPQRTUVWXY34679', s = '';
  for (var i = 0; i < 5; i++) s += A.charAt(Math.floor(Math.random() * A.length));
  return 'JF-' + s;
}
function startStatus_(d) {
  if (!d.local) return 'Needs shipping quote';
  if (d.pay === 'dropoff') return 'Pay at drop off';
  return 'Waiting for payment';
}

function applePhoneText_() { var p = PAY.applePhone; return p.slice(0, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6); }
function venmoUrl_(amount, id) {
  return 'https://venmo.com/' + PAY.venmo + '?txn=pay&amount=' + formatMoney_(amount) + '&note=' + encodeURIComponent('Jerky Fixx order ' + id);
}
function cashUrl_(amount) {
  return 'https://cash.app/$' + PAY.cashtag + '/' + formatMoney_(amount);
}

/** Two big email-safe buttons. */
function payButtonsHtml_(amount, id) {
  var amt = '$' + formatMoney_(amount);
  var btn = function (href, bg, fg, label) {
    return '<a href="' + esc_(href) + '" style="display:inline-block;margin:0 8px 8px 0;padding:13px 22px;border-radius:999px;background:' + bg + ';color:' + fg + ';font-weight:bold;font-size:15px;text-decoration:none;">' + esc_(label) + '</a>';
  };
  return '<div style="margin:16px 0 6px;">' +
    btn(venmoUrl_(amount, id), '#0074de', '#ffffff', 'Pay ' + amt + ' on Venmo') +
    btn(cashUrl_(amount), '#00d632', '#0d0410', 'Pay ' + amt + ' on Cash App') +
    '</div>' +
    '<div style="font-size:14px;margin:4px 0 8px;"><b>Apple Pay:</b> on an iPhone, open Messages, text ' + esc_(applePhoneText_()) + ', tap + then Apple Cash and send ' + esc_('$' + formatMoney_(amount)) + ' with ' + esc_(id) + ' in the message.</div>' +
    '<div style="font-size:12px;color:#6b7280;margin-bottom:12px;">Venmo shows ' + esc_(PAY.venmoName) + ' (@' + esc_(PAY.venmo) + '). Cash App is $' + esc_(PAY.cashtag) + '. On Cash App (phone only), add <b>' + esc_(id) + '</b> as the note.</div>';
}
function payLinksText_(amount, id) {
  return 'Pay $' + formatMoney_(amount) + ' on Venmo: ' + venmoUrl_(amount, id) + '\n' +
    'Pay $' + formatMoney_(amount) + ' on Cash App: ' + cashUrl_(amount) + ' (add ' + id + ' as the note)\n' +
    'Apple Pay: on an iPhone, text ' + applePhoneText_() + ' in Messages, tap + then Apple Cash and send $' + formatMoney_(amount) + ' with ' + id + ' in the message';
}

/** Items box shared by the confirmation, final total and receipt emails. */
function orderBoxHtml_(title, lines, extraRows, totalText, address) {
  return '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;margin:16px 0;">' +
    '<div style="font-weight:bold;margin-bottom:6px;">' + esc_(title) + '</div>' +
    lines.map(function (l) { return '<div>' + esc_(l) + '</div>'; }).join('') +
    (extraRows || []).map(function (r) { return '<div style="margin-top:6px;">' + esc_(r) + '</div>'; }).join('') +
    (totalText ? '<div style="margin-top:8px;font-weight:bold;">Total: ' + esc_(totalText) + '</div>' : '') +
    (address ? '<div style="margin-top:8px;"><b>Deliver to:</b><br>' + esc_(address).replace(/\n/g, '<br>') + '</div>' : '') +
    '</div>';
}

// ---- signed links for the owners' buttons ----
function secret_() {
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty('ACTION_SECRET');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('ACTION_SECRET', k); }
  return k;
}
function sig_(action, id) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(action + '|' + id, secret_())).replace(/=+$/, '').substring(0, 24);
}
function actionUrl_(action, id) {
  return WEB_APP_URL + '?a=' + action + '&id=' + encodeURIComponent(id) + '&k=' + sig_(action, id);
}
function safeEqual_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var x = 0;
  for (var i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

/** The one owner alert per order (email to the shop inboxes + texts), built from the sheet row so it always shows the latest payment info. */
function alertOwnersById_(id) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(LOCK_WAIT_MS); } catch (e) { console.log('alert lock: ' + e); return; }
  var o;
  try {
    var sheet = getSheet_('order'), row = findOrderRow_(sheet, id);
    if (!row) return;
    o = readOrder_(sheet, row);
    if (o.alerted !== 'waiting') return;        // only rows still waiting; never alert twice
    sheet.getRange(row, COL.alerted).setValue(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MMM d h:mm a'));
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  try { sendOwnerAlert_(o); }
  catch (err) {
    // the alert didn't go out (daily email limit?): put the row back to waiting so the 5 minute check retries
    console.log('Owner alert failed, will retry: ' + err);
    var l2 = LockService.getScriptLock();
    try { l2.waitLock(LOCK_WAIT_MS); var sh = getSheet_('order'), r2 = findOrderRow_(sh, id); if (r2) sh.getRange(r2, COL.alerted).setValue('waiting'); SpreadsheetApp.flush(); } catch (e2) { console.log(e2); } finally { try { l2.releaseLock(); } catch (_) {} }
  }
}

function payHeadline_(o) {
  var amt = '$' + formatMoney_(o.due);
  if (/^Needs shipping/.test(o.status)) return 'shipping quote needed';
  if (/^Customer says sent/.test(o.status)) return 'customer says they sent ' + amt + ' on ' + o.pay;
  if (/drop off/.test(o.status)) return 'paying ' + amt + ' at drop off';
  return 'no payment reported yet';
}
function ownerTip_(o) {
  var amt = '$' + formatMoney_(o.due);
  if (/^Needs shipping/.test(o.status)) return 'Outside Albuquerque and Rio Rancho. Tap Add shipping to email the customer their final total with pay buttons.';
  if (/^Customer says sent/.test(o.status)) return 'Open ' + o.pay + ' and look for ' + amt + (o.payer ? ' from ' + o.payer : ' from ' + o.name) + ' (note ' + o.id + '). Once it shows, tap Mark paid to email the receipt.';
  if (/drop off/.test(o.status)) return 'They\'ll pay with cash or Apple Pay at drop off. Tap Mark paid after you collect it to email a receipt.';
  return 'They placed the order ' + ALERT_WAIT_MIN + '+ minutes ago and haven\'t said how they paid. Check Venmo, Cash App and Apple Cash for ' + amt + ' with note ' + o.id + ', or text them to sort out payment.';
}
function sendOwnerAlert_(o) {
  var subject = 'New order ' + o.id + ': ' + (o.name || o.email) + ' ($' + formatMoney_(o.due) + ', ' + payHeadline_(o) + ')';
  var b = function (href, bg, label) {
    return '<a href="' + esc_(href) + '" style="display:inline-block;margin:0 8px 8px 0;padding:12px 20px;border-radius:999px;background:' + bg + ';color:#ffffff;font-weight:bold;font-size:14px;text-decoration:none;">' + esc_(label) + '</a>';
  };
  var ship = /^Needs shipping/.test(o.status);
  var rows = [
    ['Order #', '<b>' + esc_(o.id) + '</b>'], ['Payment', esc_(o.status) + (o.payer ? '<br>Sent by: ' + esc_(o.payer) : '')],
    ['Name', esc_(o.name)], ['Email', '<a href="mailto:' + esc_(o.email) + '">' + esc_(o.email) + '</a>'], ['Phone', esc_(o.phone)],
    ['Deliver to', esc_(o.address).replace(/\n/g, '<br>')], ['Notes', esc_(o.message).replace(/\n/g, '<br>')],
    ['Items', o.items.map(esc_).join('<br>')], ['Total', '$' + esc_(formatMoney_(o.due))]
  ].filter(function (r) { return r[1] !== ''; });
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:600px;">' +
    '<h2 style="margin:0 0 12px;color:#b45309;">' + esc_(subject) + '</h2>' +
    '<p style="font-size:14px;margin:0 0 10px;">' + esc_(ownerTip_(o)) + '</p><div style="margin:0 0 14px;">' +
    (ship ? b(actionUrl_('ship', o.id), '#7c3aed', 'Add shipping and send total') : '') + b(actionUrl_('paid', o.id), '#15803d', 'Mark paid and send receipt') + '</div>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px;">' + rows.map(function (r) {
      return '<tr><td style="padding:8px 12px;border:1px solid #e5e7eb;background:#fffbeb;font-weight:bold;white-space:nowrap;vertical-align:top;">' + r[0] + '</td><td style="padding:8px 12px;border:1px solid #e5e7eb;vertical-align:top;">' + r[1] + '</td></tr>';
    }).join('') + '</table><p style="font-size:12px;color:#6b7280;margin-top:16px;">Hit reply to write back to the customer. Every order is also in the "Jerky Fixx Website Leads" sheet.</p></div>';
  var text = subject + '\n\n' + ownerTip_(o) + '\n\n' + o.items.join('\n') + '\nTotal: $' + formatMoney_(o.due) + '\n' + o.name + ' ' + o.phone + '\n' + o.address +
    (ship ? '\n\nAdd shipping and send total: ' + actionUrl_('ship', o.id) : '') + '\nMark paid and send receipt: ' + actionUrl_('paid', o.id);
  MailApp.sendEmail({ to: NOTIFY_EMAILS.join(','), subject: subject.replace(/[\r\n]+/g, ' '), body: text, htmlBody: html, replyTo: o.email, name: SENDER_NAME });
  if (MailApp.getRemainingDailyQuota() > SMS_TO.length + 10) {
    try { textOrder_(o.name, o.phone, o.address, o.items.join(', '), '$' + formatMoney_(o.due) + ' ' + o.id + ' ' + payHeadline_(o).toUpperCase()); } catch (err) { console.log('Order text failed: ' + err); }
  }
}

/** Time trigger (every 5 minutes, made by setupPayOnline): alert the owners about local orders that got no payment word within ALERT_WAIT_MIN minutes. */
function flushPendingAlerts() {
  var sheet = getSheet_('order'), last = sheet.getLastRow();
  if (last < 2 || sheet.getLastColumn() < COL.alerted) return;
  var first = Math.max(2, last - 199), n = last - first + 1;
  var when = sheet.getRange(first, 1, n, 1).getValues(), ids = sheet.getRange(first, COL.id, n, 1).getDisplayValues(), al = sheet.getRange(first, COL.alerted, n, 1).getDisplayValues();
  var cutoff = Date.now() - ALERT_WAIT_MIN * 60000;
  for (var i = 0; i < n; i++) {
    if (al[i][0] !== 'waiting' || !ids[i][0]) continue;
    var t = when[i][0] && typeof when[i][0].getTime === 'function' ? when[i][0].getTime() : 0;
    if (t && t <= cutoff) { try { alertOwnersById_(ids[i][0]); } catch (e) { console.log('flush ' + ids[i][0] + ': ' + e); } }
  }
}

// ---- finding and reading an order row ----
function findOrderRow_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2 || sheet.getLastColumn() < COL.id) return 0;
  var hit = sheet.getRange(2, COL.id, last - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}
function readOrder_(sheet, row) {
  var v = sheet.getRange(row, 1, 1, COL.alerted).getDisplayValues()[0];
  var money = function (x) { return parseMoney_(x); };
  var o = {
    row: row, name: v[COL.name - 1], email: v[COL.email - 1], phone: v[COL.phone - 1], address: v[COL.address - 1],
    items: String(v[COL.items - 1] || '').split('\n').filter(String), total: money(v[COL.total - 1]),
    id: v[COL.id - 1], pay: v[COL.pay - 1], status: v[COL.status - 1], payer: v[COL.payer - 1],
    paidAt: v[COL.paidAt - 1], ship: money(v[COL.ship - 1]), final: money(v[COL.final - 1]),
    message: v[COL.message - 1], alerted: v[COL.alerted - 1]
  };
  o.due = o.final !== null ? o.final : o.total;
  o.payKey = Object.keys(PAY_METHODS).filter(function (k) { return PAY_METHODS[k] === o.pay; })[0] || '';
  return o;
}

/** form=payment from the pay sheet: "I sent it" or "I'll pay at drop off". */
function handlePayment_(p) {
  var id = cleanId_(p.id), email = clean_(p.email, LIMITS.email).toLowerCase();
  var status = String(p.status || '');
  if (!id || (status !== 'sent' && status !== 'dropoff')) return { ok: false, error: 'Unknown order.' };
  var pay = PAY_METHODS.hasOwnProperty(p.pay) ? String(p.pay) : '';
  var payer = clean_(p.payer, LIMITS.name);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(LOCK_WAIT_MS); } catch (e) { return { ok: false, error: 'Busy, try again.' }; }
  var o;
  try {
    var sheet = getSheet_('order'), row = findOrderRow_(sheet, id);
    if (!row) return { ok: true };            // quietly ignore anything that isn't a real order
    o = readOrder_(sheet, row);
    if (String(o.email).toLowerCase() !== email) return { ok: true };
    if (/^Paid/.test(o.status)) return { ok: true };
    if ((status === 'sent' && /^Customer says sent/.test(o.status) && (!pay || PAY_METHODS[pay] === o.pay)) || (status === 'dropoff' && /drop off/.test(o.status))) return { ok: true };
    if (pay) sheet.getRange(row, COL.pay).setValue(PAY_METHODS[pay]);
    if (status === 'sent') {
      sheet.getRange(row, COL.status).setValue('Customer says sent on ' + (PAY_METHODS[pay] || o.pay) + ', check the app');
      if (payer) sheet.getRange(row, COL.payer).setValue(payer);
    } else {
      sheet.getRange(row, COL.status).setValue('Pay at drop off');
    }
    SpreadsheetApp.flush();
    o = readOrder_(sheet, row);
  } finally { lock.releaseLock(); }

  // Not alerted yet: this IS the one owner alert, now with the method they really used.
  if (o.alerted === 'waiting') { try { alertOwnersById_(id); } catch (errA) { console.log('Owner alert failed: ' + errA); } return { ok: true }; }
  // Already alerted: at most 2 short update emails per order, so nobody can drain the daily email quota.
  var cache = CacheService.getScriptCache(), ck = 'upd_' + id, cnt = +(cache.get(ck) || 0);
  if (cnt >= 2) return { ok: true };
  cache.put(ck, String(cnt + 1), 21600);

  // One email to the shop inbox only (keeps the daily email quota for orders).
  try {
    var amt = '$' + formatMoney_(o.due);
    var subject = status === 'sent'
      ? id + ': ' + o.name + ' says they sent ' + amt + ' on ' + (PAY_METHODS[pay] || o.pay)
      : id + ': ' + o.name + ' will pay ' + amt + ' at drop off';
    var tip = status === 'sent'
      ? 'Open ' + (PAY_METHODS[pay] || 'the app') + ' and look for ' + amt + (payer ? ' from ' + payer : ' from ' + o.name) + (pay === 'venmo' ? ' with the note ' + id : '') + '. If it\'s there, tap Mark paid to email the receipt.'
      : 'They changed to cash or Apple Pay at drop off. Tap Mark paid after you collect it if you want to email a receipt.';
    MailApp.sendEmail({
      to: NOTIFY_EMAILS[0],
      subject: subject,
      body: subject + '\n\n' + tip + '\n\nMark paid and send receipt: ' + actionUrl_('paid', id),
      htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:560px;"><h2 style="margin:0 0 10px;color:#b45309;">' + esc_(subject) + '</h2><p style="font-size:15px;">' + esc_(tip) + '</p>' +
        '<a href="' + esc_(actionUrl_('paid', id)) + '" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#15803d;color:#fff;font-weight:bold;text-decoration:none;">Mark paid and send receipt</a></div>',
      replyTo: o.email,
      name: SENDER_NAME
    });
  } catch (err) { console.log('Payment note email failed: ' + err); }
  // No extra texts here: Venmo and Cash App already notify the owners when money lands, and this saves the daily email quota.
  return { ok: true };
}

/** The owners' buttons: ?a=paid|ship&id=JF-XXXXX&k=signature (&go=1 to do it). Emails go out after the sheet lock is released. */
function handleAction_(q) {
  var a = String(q.a || ''), id = cleanId_(q.id);
  if (!id || (a !== 'paid' && a !== 'ship') || !safeEqual_(q.k, sig_(a, id))) return page_('Link not valid', '<p>This link doesn\'t look right. Open the button from the order email again.</p>');
  var base = WEB_APP_URL + '?a=' + a + '&id=' + encodeURIComponent(id) + '&k=' + encodeURIComponent(q.k);
  var send = null, done = null;
  var lock = LockService.getScriptLock();
  try { lock.waitLock(LOCK_WAIT_MS); } catch (e) { return page_('Busy', '<p>Try again in a moment.</p>'); }
  try {
    var sheet = getSheet_('order'), row = findOrderRow_(sheet, id);
    if (!row) return page_('Order not found', '<p>' + esc_(id) + ' isn\'t in the Orders sheet.</p>');
    var o = readOrder_(sheet, row);
    var summary = '<p><b>' + esc_(id) + '</b> · ' + esc_(o.name) + '<br>' + o.items.map(esc_).join('<br>') +
      '<br>Items: $' + esc_(formatMoney_(o.total)) + (o.ship !== null ? '<br>Shipping: $' + esc_(formatMoney_(o.ship)) : '') +
      '<br><b>Total due: $' + esc_(formatMoney_(o.due)) + '</b><br>Pay with: ' + esc_(o.pay) + '<br>Status: ' + esc_(o.status) + (o.payer ? '<br>Sent by: ' + esc_(o.payer) : '') + '</p>';

    if (a === 'paid') {
      if (/^Paid/.test(o.status)) return page_('Already paid', summary + '<p>Marked paid ' + esc_(o.paidAt) + '. The receipt already went out.</p>');
      if (String(q.go) !== '1') {
        var shipWarn = /^Needs shipping quote/.test(o.status) ? '<p style="color:#b91c1c;"><b>Heads up:</b> this order is outside Albuquerque and Rio Rancho and no shipping has been added yet. If it ships, use <a href="' + esc_(actionUrl_('ship', id)) + '">Add shipping</a> first.</p>' : '';
        return page_('Mark ' + id + ' paid?', summary + shipWarn + '<p>Only tap this after you see $' + esc_(formatMoney_(o.due)) + ' in Venmo, Cash App or Apple Cash (or you collected it at drop off). The customer gets a receipt email.</p>' +
          '<p><a class="b g" href="' + esc_(base + '&go=1') + '">Yes, mark paid and send receipt</a></p>');
      }
      var when = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MMM d, yyyy h:mm a');
      sheet.getRange(row, COL.status).setValue('Paid');
      sheet.getRange(row, COL.paidAt).setValue(when);
      SpreadsheetApp.flush();
      o.status = 'Paid'; o.paidAt = when;
      send = function () { sendReceipt_(o); };
      done = page_('Paid ✓', '<p><b>' + esc_(id) + '</b> is marked paid and the receipt went to ' + esc_(o.email) + '.</p><p>Next: text ' + esc_(o.name) + ' at ' + esc_(o.phone) + (o.ship !== null ? ' when it ships.' : ' to set up drop off.') + '</p>');
    } else {
      // a === 'ship'
      if (/^Paid/.test(o.status)) return page_('Already paid', summary);
      if (String(q.go) !== '1') {
        return page_('Shipping for ' + id, summary + '<p>Deliver to:<br>' + esc_(o.address).replace(/\n/g, '<br>') + '</p>' +
          '<form method="get" action="' + esc_(WEB_APP_URL) + '" target="_top"><input type="hidden" name="a" value="ship"><input type="hidden" name="id" value="' + esc_(id) + '"><input type="hidden" name="k" value="' + esc_(q.k) + '"><input type="hidden" name="go" value="1">' +
          '<label>Shipping cost ($)<br><input name="ship" type="number" min="0" max="500" step="0.01" inputmode="decimal" required></label>' +
          '<p><button class="b" type="submit">Email the customer their final total</button></p></form>');
      }
      var ship = parseMoney_(q.ship);
      if (ship === null || ship > 500) return page_('Check the amount', '<p>Type a shipping cost between 0 and 500.</p><p><a href="' + esc_(base) + '">Try again</a></p>');
      var final = Math.round(((o.total || 0) + ship) * 100) / 100;
      // A reload of the "Sent" page must not email the customer again.
      if (/^Final total sent/.test(o.status) && o.ship !== null && Math.abs(o.ship - ship) < 0.005 && String(q.resend) !== '1') {
        return page_('Already sent', summary + '<p>' + esc_(o.name) + ' already got this total. <a href="' + esc_(base + '&go=1&ship=' + formatMoney_(ship) + '&resend=1') + '">Send it again</a></p>');
      }
      sheet.getRange(row, COL.ship).setValue('$' + formatMoney_(ship));
      sheet.getRange(row, COL.final).setValue('$' + formatMoney_(final));
      sheet.getRange(row, COL.status).setValue('Final total sent, waiting for payment');
      SpreadsheetApp.flush();
      o.ship = ship; o.final = final; o.due = final;
      send = function () { sendFinalTotal_(o); };
      done = page_('Sent ✓', '<p>Want them to see it fast? Text ' + esc_(o.name) + ' at ' + esc_(o.phone) + ': "Your Jerky Fixx total is $' + esc_(formatMoney_(final)) + ', the pay buttons are in your email."</p><p>' + esc_(o.name) + ' got their final total of <b>$' + esc_(formatMoney_(final)) + '</b> ($' + esc_(formatMoney_(o.total)) + ' + $' + esc_(formatMoney_(ship)) + ' shipping) with Venmo, Cash App and Apple Pay instructions.</p>' +
        '<p>When the money lands: <a class="b g" href="' + esc_(actionUrl_('paid', id)) + '">Mark paid and send receipt</a></p>');
    }
  } finally { lock.releaseLock(); }
  try { send(); } catch (err) {
    console.log('Action email failed: ' + err);
    return page_('Saved, but the email didn\'t send', '<p>The sheet is updated, but the email to the customer didn\'t go out (maybe the daily email limit). Reply to them by hand.</p>');
  }
  return done;
}

/** Run once from the Apps Script editor after pasting this code (before redeploying): makes the signing key and adds the Orders columns. */
function setupPayOnline() {
  secret_();
  getSheet_('order');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'flushPendingAlerts') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('flushPendingAlerts').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('FLUSH_ON', '1');
  console.log('Pay online is set up. Email quota left today: ' + MailApp.getRemainingDailyQuota());
}

/** Final total (with shipping) to a customer outside the drop off area. */
function sendFinalTotal_(o) {
  var firstName = (String(o.name).split(' ')[0]) || 'friend';
  var amt = '$' + formatMoney_(o.final);
  var intro = 'Your shipping cost is $' + formatMoney_(o.ship) + ', so your final total is ' + amt + '. Tap a button to pay. Venmo fills in the amount and your order number. On Cash App (phone only), the amount fills in too, just add ' + o.id + ' as the note. We\'ll email a receipt as soon as it lands.';
  MailApp.sendEmail({
    to: o.email,
    subject: 'Your Jerky Fixx total for order ' + o.id + ': ' + amt,
    body: 'Hey ' + firstName + ',\n\n' + intro + '\n\n' + payLinksText_(o.final, o.id) + '\n\n' + o.items.join('\n') + '\nShipping: $' + formatMoney_(o.ship) + '\nTotal: ' + amt + '\n\nStay snacky,\nThe Jerky Fixx crew',
    htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:560px;"><h2 style="margin:0 0 4px;color:#b45309;">Hey ' + esc_(firstName) + ', here\'s your total</h2>' +
      '<div style="font-size:13px;color:#6b7280;margin-bottom:12px;">Order <b style="color:#1f2937;">' + esc_(o.id) + '</b></div><p style="font-size:15px;line-height:1.5;">' + esc_(intro) + '</p>' +
      payButtonsHtml_(o.final, o.id) + orderBoxHtml_('Your order', o.items, ['Shipping: $' + formatMoney_(o.ship)], amt, o.address) +
      '<p style="font-size:15px;">Questions? Just reply to this email.</p><p style="font-size:15px;">Stay snacky,<br>The Jerky Fixx crew</p></div>',
    replyTo: CUSTOMER_REPLY_TO,
    name: SENDER_NAME
  });
}

/** "Payment received" receipt to the customer. */
function sendReceipt_(o) {
  var firstName = (String(o.name).split(' ')[0]) || 'friend';
  var amt = '$' + formatMoney_(o.due);
  var how = o.pay && o.pay !== 'Not chosen' ? o.pay : 'your payment';
  var next = o.ship !== null ? 'We\'ll text you when your order ships.' : 'Your dealer will text you to set up drop off and sends a photo once it\'s delivered.';
  var extra = o.ship !== null ? ['Shipping: $' + formatMoney_(o.ship)] : [];
  MailApp.sendEmail({
    to: o.email,
    subject: 'Payment received: Jerky Fixx order ' + o.id,
    body: 'Hey ' + firstName + ', we got your ' + amt + ' (' + how + '). Thank you!\n\nOrder ' + o.id + '\n' + o.items.join('\n') + (extra.length ? '\n' + extra.join('\n') : '') + '\nTotal paid: ' + amt + '\nPaid: ' + o.paidAt + '\n\n' + next + '\n\nStay snacky,\nThe Jerky Fixx crew',
    htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:560px;"><h2 style="margin:0 0 4px;color:#15803d;">Payment received, thank you!</h2>' +
      '<div style="font-size:13px;color:#6b7280;margin-bottom:12px;">Order <b style="color:#1f2937;">' + esc_(o.id) + '</b> · Paid ' + esc_(o.paidAt) + ' · ' + esc_(how) + '</div>' +
      '<p style="font-size:15px;line-height:1.5;">Hey ' + esc_(firstName) + ', we got your ' + esc_(amt) + '. ' + esc_(next) + '</p>' +
      orderBoxHtml_('Receipt', o.items, extra, amt + ' paid', o.address) +
      '<p style="font-size:15px;">Questions? Just reply to this email.</p><p style="font-size:15px;">Stay snacky,<br>The Jerky Fixx crew</p></div>',
    replyTo: CUSTOMER_REPLY_TO,
    name: SENDER_NAME
  });
}

/** Small mobile friendly page for the owners' buttons. */
function page_(title, body) {
  var html = '<!doctype html><html><head><base target="_top"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    'body{font:16px/1.5 Arial,Helvetica,sans-serif;color:#1f2937;margin:0;padding:24px;max-width:520px}h1{font-size:22px;color:#b45309;margin:0 0 12px}' +
    '.b{display:inline-block;padding:14px 22px;border-radius:999px;background:#7c3aed;color:#fff;font-weight:bold;text-decoration:none;border:0;font-size:16px;cursor:pointer}.g{background:#15803d}' +
    'input[type=number]{font-size:18px;padding:10px;border:1px solid #d1d5db;border-radius:10px;width:160px;margin-top:6px}</style></head><body>' +
    '<h1>' + esc_(title) + '</h1>' + body + '</body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Jerky Fixx: ' + title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ===================== OUTPUT =====================

/** JSON response helper. */
function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ===================== TESTING (run from the editor) =====================

/**
 * Pick "testOrder" in the editor's function menu and press Run.
 * It writes a sample row to "Orders" and sends REAL emails (to both
 * Jerky Fixx inboxes, plus a confirmation to the address below).
 * It is also a handy way to trigger the Google permission prompt.
 */
function testOrder() {
  var result = doPost({
    parameter: {
      form: 'order',
      name: 'Test Customer',
      email: 'dyadmarketects@gmail.com', // change to test the customer email
      phone: '505-555-0100',
      message: 'Test order, please ignore.',
      items: JSON.stringify([{ name: 'Hot Cheetos', size: 'Large', qty: 2, price: 40 }]),
      total: '40',
      id: 'JF-TEST1',
      pay: 'venmo',
      address: '1 Test St\nAlbuquerque, NM 87110',
      page: 'https://jerkyfixx.com/',
      hp: '',
      t: '5000',
      consent: 'yes'
    }
  });
  console.log(result.getContent());
}


// ===================== TEXTS =====================

/** Sends a short order text to every phone in SMS_TO. */
function textOrder_(name, phone, address, items, total) {
  var body = 'JERKY FIXX ORDER ' + total + '\n' + name + ' ' + phone + '\n' + items + '\n' + String(address || '').replace(/\n/g, ', ');
  SMS_TO.forEach(function (to) { MailApp.sendEmail({ to: to, subject: 'New order', body: body.slice(0, 600) }); });
}

/** Run once from the editor: texts every order already in the Orders tab. */
function textExistingOrders() {
  var sh = getSheet_('order'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    if (!v[i][1]) continue;
    textOrder_(v[i][1], v[i][3], v[i][4], String(v[i][7]).replace(/\n/g, ', '), v[i][8]);
  }
}
