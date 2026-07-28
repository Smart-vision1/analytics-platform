/**
 * Analytics — Sales Data Loader v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * PURPOSE: Dumps raw sales report rows into raw_sales_import table in Supabase.
 * Does NO processing. No FY derivation, no category matching, no attribution.
 * All processing happens in the Analytics engine (Admin Panel → Run Engine).
 *
 * SETUP (first time):
 *   1. Extensions → Apps Script → paste this file
 *   2. Analytics → Setup → enter Supabase URL + anon key
 *   3. Existing credentials carry over automatically (same property keys)
 *
 * USAGE:
 *   TEST run  → Analytics → Dump to Raw (TEST — 50 rows)
 *   FULL run  → Analytics → Dump to Raw (FULL — all rows)
 *
 * NEXT STEP AFTER DUMP:
 *   Admin Panel → Data Uploads → Run Engine
 *
 * SHEET CONFIG:
 *   SHEET_NAME = 'FY 26 - 27 Raw Data'   ← change if tab name differs
 *   HEADER_ROW = 1
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ── Constants ──────────────────────────────────────────────────────────────
var SHEET_NAME = 'FY 26 - 27 Raw Data';
var HEADER_ROW = 1;
var BATCH_SIZE = 25;
var LOG_SHEET  = 'Upload Log';

// ── Column Map ──────────────────────────────────────────────────────────────
var COL_MAP = [
  { index: 0, field: 'enrollment_date' },
  { index: 1, field: 'package_unlock_date' },
  { index: 2, field: 'crm_ls_admin' },
  { index: 3, field: 'centre_name_raw' },
  { index: 4, field: 'pos_raw' },
  { index: 5, field: 'pos_city' },
  { index: 6, field: 'sales_person' },
  { index: 7, field: 'sales_group' },
  { index: 8, field: 'student_name' },
  { index: 9, field: 'email_id' },
  { index: 10, field: 'contact_no' },
  { index: 11, field: 'state' },
  { index: 12, field: 'course_category' },
  { index: 13, field: 'offering_type' },
  { index: 14, field: 'sub_category' },
  { index: 15, field: 'user_id' },
  { index: 16, field: 'lead_source' },
  { index: 17, field: 'lead_medium' },
  { index: 18, field: 'lead_campaign' },
  { index: 19, field: 'package_id_raw' },
  { index: 20, field: 'course_name' },
  { index: 21, field: 'course_start_date' },
  { index: 22, field: 'course_end_date' },
  { index: 23, field: 'package_status' },
  { index: 24, field: 'financing_setup_status' },
  { index: 25, field: 'financing_setup_date' },
  { index: 26, field: 'package_amount' },
  { index: 27, field: 'coupon_code' },
  { index: 28, field: 'coupon_discount_amt' },
  { index: 29, field: 'wallet_discount' },
  { index: 30, field: 'full_payment_discount' },
  { index: 31, field: 'early_bird_amount' },
  { index: 32, field: 'total_discount_pct' },
  { index: 33, field: 'total_discount' },
  { index: 34, field: 'amount_without_gst' },
  { index: 35, field: 'gst' },
  { index: 36, field: 'gst_type' },
  { index: 37, field: 'gstin' },
  { index: 38, field: 'care_plan_amount' },
  { index: 39, field: 'care_plan_gst' },
  { index: 40, field: 'net_amount' },
  { index: 41, field: 'installment' },
  { index: 42, field: 'total_amount_received' },
  { index: 43, field: 'total_overdue_amount' },
  { index: 44, field: 'outstanding_not_overdue' },
  { index: 45, field: 'total_outstanding_amount' },
  { index: 46, field: 'emi1_amount' },
  { index: 47, field: 'emi1_due_date' },
  { index: 48, field: 'emi1_receipt_date' },
  { index: 49, field: 'emi1_payment_mode' },
  { index: 50, field: 'emi1_notes' },
  { index: 51, field: 'emi2_amount' },
  { index: 52, field: 'emi2_due_date' },
  { index: 53, field: 'emi2_receipt_date' },
  { index: 54, field: 'emi2_payment_mode' },
  { index: 55, field: 'emi3_amount' },
  { index: 56, field: 'emi3_due_date' },
  { index: 57, field: 'emi3_receipt_date' },
  { index: 58, field: 'emi3_payment_mode' },
  { index: 59, field: 'emi4_amount' },
  { index: 60, field: 'emi4_due_date' },
  { index: 61, field: 'emi4_receipt_date' },
  { index: 62, field: 'emi4_payment_mode' }
];

// ── Menu ────────────────────────────────────────────────────────────────────
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Analytics')
    .addItem('⚙️ Setup (first time only)', 'setup')
    .addSeparator()
    .addItem('📤 Dump to Raw (TEST — 50 rows)', 'dumpTestRows')
    .addItem('📤 Dump to Raw (FULL — all rows)', 'dumpAllRows')
    .addSeparator()
    .addItem('🔍 Preview rows (no upload)', 'previewRows')
    .addToUi();
}

// ── Setup ───────────────────────────────────────────────────────────────────
function setup() {
  var ui   = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();

  var urlResp = ui.prompt(
    'Analytics Setup (1/2)',
    'Enter your Supabase Project URL\n(e.g. https://xxxxxxxxxxx.supabase.co)',
    ui.ButtonSet.OK_CANCEL
  );
  if (urlResp.getSelectedButton() !== ui.Button.OK) return;
  var url = urlResp.getResponseText().trim().replace(/\/$/, '');

  var keyResp = ui.prompt(
    'Analytics Setup (2/2)',
    'Enter your Supabase anon key\n(Settings → API → Project API keys → anon / public)',
    ui.ButtonSet.OK_CANCEL
  );
  if (keyResp.getSelectedButton() !== ui.Button.OK) return;
  var key = keyResp.getResponseText().trim();

  if (!url || !key) {
    ui.alert('Setup cancelled — both fields are required.');
    return;
  }

  props.setProperties({ SUPABASE_URL: url, SUPABASE_KEY: key });
  ui.alert('✅ Setup complete!\n\nYou can now dump your sheet data to raw_sales_import.');
}

// ── Row Conversion ──────────────────────────────────────────────────────────
function rowToRawObject_(rawRow, uploadedBy, isTest) {
  var packageUnlockDate = rawRow[1];
  var netAmount = rawRow[40];
  var isEmptyDate = (packageUnlockDate === '' || packageUnlockDate === null || packageUnlockDate === undefined);
  var isEmptyNet = (netAmount === '' || netAmount === null || netAmount === undefined);
  if (isEmptyDate && isEmptyNet) {
    return null;
  }

  var obj = {};
  for (var i = 0; i < COL_MAP.length; i++) {
    var entry = COL_MAP[i];
    var val = rawRow[entry.index];
    
    if (val === '' || val === null || val === undefined) {
      val = null;
    } else if (val instanceof Date) {
      if (!isNaN(val.getTime())) {
        val = val.toISOString();
      } else {
        val = null;
      }
    } else if (typeof val === 'number') {
      val = val.toString();
    }
    
    if (typeof val === 'string') {
      val = val.trim();
      if (val === '') {
        val = null;
      }
    }
    
    obj[entry.field] = val;
  }

  obj['ingested_by'] = uploadedBy;
  obj['upload_source'] = isTest ? 'test_run' : 'gas_sheet';
  obj['process_status'] = 'pending';

  return obj;
}

// ── Sheet Reader ────────────────────────────────────────────────────────────
function getSheetRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    SpreadsheetApp.getUi().alert('Sheet "' + SHEET_NAME + '" not found.');
    return [];
  }
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= HEADER_ROW) return [];
  var dataRange = sheet.getRange(HEADER_ROW + 1, 1, lastRow - HEADER_ROW, lastCol);
  return dataRange.getValues();
}

// ── Preview ─────────────────────────────────────────────────────────────────
function previewRows() {
  var allRows = getSheetRows_();
  if (!allRows || allRows.length === 0) {
    return;
  }
  
  var validObjects = [];
  var uploadedBy = Session.getActiveUser().getEmail() || 'apps_script';
  
  for (var i = 0; i < allRows.length; i++) {
    var obj = rowToRawObject_(allRows[i], uploadedBy, true);
    if (obj !== null) {
      validObjects.push(obj);
      if (validObjects.length === 5) {
        break;
      }
    }
  }
  
  if (validObjects.length === 0) {
    SpreadsheetApp.getUi().alert('No valid rows found.');
    return;
  }
  
  var msg = 'Preview — first 5 valid rows:\n\n';
  for (var j = 0; j < validObjects.length; j++) {
    var obj = validObjects[j];
    msg += (j + 1) + '. ' + 
      (obj.package_unlock_date || '—') + ' | ' + 
      (obj.course_category || '—') + ' | ' + 
      (obj.final_pos || '—') + ' | ' + 
      (obj.attribution_type_raw || '—') + ' | ' + 
      '₹' + (obj.net_amount || '0') + ' | ' + 
      (obj.installment || '—') + '\n';
  }
  msg += '\nSheet: ' + SHEET_NAME + ' | Total data rows in sheet: ' + allRows.length;
  SpreadsheetApp.getUi().alert(msg);
}

// ── Core Dump Function ──────────────────────────────────────────────────────
function dumpRows_(isTest) {
  var props = PropertiesService.getScriptProperties().getProperties();
  if (!props.SUPABASE_URL || !props.SUPABASE_KEY) {
    SpreadsheetApp.getUi().alert('Not configured. Run Analytics → Setup first.');
    return;
  }

  var ui = SpreadsheetApp.getUi();
  var promptText = isTest
    ? 'This will dump the first 50 rows from ' + SHEET_NAME + ' to raw_sales_import with upload_source=\'test_run\'. These rows will NOT appear in dashboards until the engine processes them. Proceed?'
    : 'This will dump ALL rows from ' + SHEET_NAME + ' to raw_sales_import. Rows will NOT appear in dashboards until the engine is run from the Admin Panel. Proceed?';
  var confirm = ui.alert('Confirm Dump', promptText, ui.ButtonSet.YES_NO);
  if (confirm !== ui.Button.YES) return;

  var uploadedBy = Session.getActiveUser().getEmail() || 'apps_script';
  var allRows = getSheetRows_();
  if (!allRows || allRows.length === 0) return;

  var converted = [];
  for (var i = 0; i < allRows.length; i++) {
    var obj = rowToRawObject_(allRows[i], uploadedBy, isTest);
    if (obj !== null) {
      converted.push(obj);
    }
  }

  if (isTest) {
    converted = converted.slice(0, 50);
  }

  var packageIds = [];
  var seenIds = {};
  for (var k = 0; k < converted.length; k++) {
    var pid = converted[k].package_id_raw;
    if (pid && !seenIds[pid]) {
      seenIds[pid] = true;
      packageIds.push(pid);
    }
  }

  var alreadyExists = {};
  if (packageIds.length > 0) {
    var idChunks = chunk_(packageIds, 100);
    for (var c = 0; c < idChunks.length; c++) {
      try {
        var chunk = idChunks[c];
        var filterVal = '("' + chunk.join('","') + '")';
        var path = 'raw_sales_import?select=package_id_raw&package_id_raw=in.' + filterVal;
        var checkResp = supabaseGet_(props, path);
        if (checkResp && Array.isArray(checkResp)) {
          for (var r = 0; r < checkResp.length; r++) {
            alreadyExists[checkResp[r].package_id_raw] = true;
          }
        }
      } catch (err) {
        Logger.log('Deduplication check error for chunk ' + c + ': ' + err.message);
      }
    }
  }

  var uploadBatch = [];
  var dupCount = 0;
  for (var m = 0; m < converted.length; m++) {
    var rowObj = converted[m];
    if (rowObj.package_id_raw && alreadyExists[rowObj.package_id_raw]) {
      dupCount++;
    } else {
      uploadBatch.push(rowObj);
    }
  }

  var inserted = 0;
  var lastError = null;
  if (uploadBatch.length > 0) {
    var uploadChunks = chunk_(uploadBatch, BATCH_SIZE);
    var url = props.SUPABASE_URL + '/rest/v1/raw_sales_import';
    var headers = {
      'apikey': props.SUPABASE_KEY,
      'Authorization': 'Bearer ' + props.SUPABASE_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal'
    };
    
    for (var b = 0; b < uploadChunks.length; b++) {
      try {
        var batchChunk = uploadChunks[b];
        var payload = JSON.stringify(batchChunk);
        
        var resp = UrlFetchApp.fetch(url, {
          method: 'post',
          headers: headers,
          payload: payload,
          muteHttpExceptions: true
        });
        
        var responseCode = resp.getResponseCode();
        if (responseCode === 200 || responseCode === 201) {
          inserted += batchChunk.length;
        } else {
          var errorText = resp.getContentText();
          if (!lastError) {
            lastError = '(' + responseCode + ') ' + errorText;
          }
          Logger.log('Insert failed for batch ' + b + ' (' + responseCode + '): ' + errorText);
        }
      } catch (err) {
        if (!lastError) {
          lastError = err.message;
        }
        Logger.log('Network/Fetch error for batch ' + b + ': ' + err.message);
      }
    }
  }

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var logSheet = ss.getSheetByName(LOG_SHEET);
    if (!logSheet) {
      logSheet = ss.insertSheet(LOG_SHEET);
      logSheet.appendRow(['Timestamp', 'Uploaded By', 'Mode', 'Sheet Rows', 'Converted', 'Duplicates', 'Inserted', 'Error']);
      logSheet.getRange(1, 1, 1, 8).setFontWeight('bold');
    }
    logSheet.appendRow([
      new Date().toLocaleString(),
      uploadedBy,
      isTest ? 'TEST' : 'FULL',
      allRows.length,
      converted.length,
      dupCount,
      inserted,
      lastError || 'None'
    ]);
  } catch (e) {
    Logger.log('Failed to log to log sheet: ' + e.message);
  }

  var modeText = isTest ? 'TEST (50 rows)' : 'FULL';
  var completionMsg = '✅ Dump complete!\n\n' +
    '• Rows in sheet: ' + allRows.length + '\n' +
    '• Converted: ' + converted.length + '\n' +
    '• Duplicates skipped: ' + dupCount + '\n' +
    '• Inserted to raw_sales_import: ' + inserted + '\n' +
    '• Mode: ' + modeText + '\n\n' +
    'Next step: Go to Analytics Admin Panel → Data Uploads → Run Engine\nto process these rows into the sales table.';
  if (lastError) {
    completionMsg += '\n\n❌ Insert error: ' + lastError;
  }
  SpreadsheetApp.getUi().alert(completionMsg);
}

// ── Public Entry Points ─────────────────────────────────────────────────────
function dumpTestRows() { dumpRows_(true); }
function dumpAllRows()  { dumpRows_(false); }

// ── Supabase Helpers ────────────────────────────────────────────────────────
function supabaseHeaders_(props) {
  return {
    'apikey':        props.SUPABASE_KEY,
    'Authorization': 'Bearer ' + props.SUPABASE_KEY,
    'Content-Type':  'application/json',
  };
}

function supabaseGet_(props, path) {
  var url = props.SUPABASE_URL + '/rest/v1/' + path;
  var resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: supabaseHeaders_(props),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() !== 200) throw new Error('GET ' + path + ' → ' + resp.getContentText());
  return JSON.parse(resp.getContentText());
}

function chunk_(arr, size) {
  var result = [];
  for (var i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result;
}
