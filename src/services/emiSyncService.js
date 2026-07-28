import Papa from 'papaparse'

// ── SHA-256 replication matching GAS formula exactly ─────────────────────────
// raw = [userId, dateISO, courseName.toLowerCase().trim(), String(revenue)].join('|')
// package_id = SHA256(raw).slice(0, 32)
async function generatePackageId(userId, dateISO, courseName, revenue) {
  const raw = [userId, dateISO, courseName.toLowerCase().trim(), String(revenue)].join('|')
  const encoded = new TextEncoder().encode(raw)
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded)
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
  return hashHex.slice(0, 32)
}

// ── Value helpers ─────────────────────────────────────────────────────────────
function parseAmt(v) {
  const s = (v ?? '').toString().trim()
  if (!s || s.toLowerCase() === 'na') return null
  const n = parseFloat(s)
  return isNaN(n) ? null : n
}

function parseDate(v) {
  const s = (v ?? '').toString().trim()
  if (!s || ['na', 'unpaid'].includes(s.toLowerCase())) return null
  const d = new Date(s)
  if (isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

function parseText(v) {
  const s = (v ?? '').toString().trim()
  if (!s || s.toLowerCase() === 'na') return null
  return s
}

// ── Main export ───────────────────────────────────────────────────────────────
// onProgress({ stage: 'parsing'|'uploading', batch: N, totalBatches: N })
export async function processEmiCsv(file, supabaseClient, onProgress) {
  onProgress?.({ stage: 'parsing' })

  const text = await file.text()
  const { data: rows } = Papa.parse(text, { skipEmptyLines: true })

  const patches = []
  const errors  = []
  const dataRows = rows.slice(1) // skip header

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i]

    // Skip if NET Amount (col 40) is empty, 0, or not positive
    const netRaw = (row[40] ?? '').toString().trim()
    const netAmt = parseFloat(netRaw)
    if (!netRaw || isNaN(netAmt) || netAmt <= 0) continue

    const userId     = (row[15] ?? '').toString().trim()
    const dateRaw    = (row[1]  ?? '').toString().trim()
    const courseName = (row[20] ?? '').toString().trim()
    const revenue    = parseInt(netAmt, 10)

    // Parse unlock date → YYYY-MM-DD
    let dateISO = ''
    if (dateRaw) {
      const d = new Date(dateRaw)
      if (!isNaN(d.getTime())) dateISO = d.toISOString().slice(0, 10)
    }

    if (!userId || !dateISO || !courseName) {
      errors.push(`Row ${i + 2}: missing userId, date, or courseName — skipped`)
      continue
    }

    let packageId
    try {
      packageId = await generatePackageId(userId, dateISO, courseName, revenue)
    } catch (err) {
      errors.push(`Row ${i + 2}: hash error — ${err.message}`)
      continue
    }

    patches.push({
      package_id:               packageId,
      total_amount_received:    parseAmt(row[42]),
      total_overdue_amount:     parseAmt(row[43]),
      outstanding_not_overdue:  parseAmt(row[44]),
      total_outstanding_amount: parseAmt(row[45]),
      emi1_amount:              parseAmt(row[46]),
      emi1_due_date:            parseDate(row[47]),
      emi1_receipt_date:        parseDate(row[48]),
      emi1_payment_mode:        parseText(row[49]),
      // col 50 (Notes EMI 1) intentionally skipped — not in DB schema
      emi2_amount:              parseAmt(row[51]),
      emi2_due_date:            parseDate(row[52]),
      emi2_receipt_date:        parseDate(row[53]),
      emi2_payment_mode:        parseText(row[54]),
      emi3_amount:              parseAmt(row[55]),
      emi3_due_date:            parseDate(row[56]),
      emi3_receipt_date:        parseDate(row[57]),
      emi3_payment_mode:        parseText(row[58]),
      emi4_amount:              parseAmt(row[59]),
      emi4_due_date:            parseDate(row[60]),
      emi4_receipt_date:        parseDate(row[61]),
      emi4_payment_mode:        parseText(row[62]),
    })
  }

  // ── Batch upload via RPC ──────────────────────────────────────────────────
  const BATCH_SIZE   = 500
  const totalBatches = Math.ceil(patches.length / BATCH_SIZE)
  let updated  = 0
  let notFound = 0

  for (let i = 0; i < patches.length; i += BATCH_SIZE) {
    const batchNum = Math.floor(i / BATCH_SIZE) + 1
    onProgress?.({ stage: 'uploading', batch: batchNum, totalBatches })

    const batch = patches.slice(i, i + BATCH_SIZE)
    const { data, error } = await supabaseClient.rpc('bulk_update_emi', { updates: batch })

    if (error) throw new Error(`Batch ${batchNum}/${totalBatches} failed: ${error.message}`)

    updated  += data?.updated   ?? 0
    notFound += data?.not_found ?? 0
  }

  return { updated, notFound, errors, totalProcessed: patches.length }
}
