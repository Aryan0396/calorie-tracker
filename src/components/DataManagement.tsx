import { useMemo, useState, type ChangeEvent } from 'react'
import { foodBarcodeKey, foodDuplicateKey, parseFoodImport, type DuplicateStrategy, type ParsedFoodImport } from '../domain/foodImport'
import type { FoodRecord } from '../domain/models'
import {
  downloadTextFile,
  exportCompleteBackup,
  exportFoodDatabase,
  exportFoodLogs,
  importFoodRecords,
  parseTrackerBackup,
  restoreTrackerBackup,
  SAMPLE_FOOD_CSV,
  type AppTheme,
  type FoodImportResult,
  type TrackerBackup,
} from '../storage/dataTransfer'

interface DataManagementProps {
  foods: FoodRecord[]
  theme: AppTheme
  onThemeChange: (theme: AppTheme) => void
  onResetToday: () => Promise<void>
  onClearUserData: () => Promise<void>
}

interface ImportPreviewCounts {
  duplicates: number
  customDuplicates: number
  additions: number
}

function inspectDuplicates(records: FoodRecord[], existingFoods: FoodRecord[]): ImportPreviewCounts {
  const existingById = new Map(existingFoods.map((food) => [food.id, food]))
  const existingBySignature = new Map<string, FoodRecord>()
  const existingByBarcode = new Map<string, FoodRecord>()
  for (const food of existingFoods) {
    const signature = foodDuplicateKey(food)
    const barcode = foodBarcodeKey(food)
    const signatureMatch = existingBySignature.get(signature)
    const barcodeMatch = barcode ? existingByBarcode.get(barcode) : undefined
    if (!signatureMatch || (food.origin === 'custom' && signatureMatch.origin !== 'custom')) {
      existingBySignature.set(signature, food)
    }
    if (barcode && (!barcodeMatch || (food.origin === 'custom' && barcodeMatch.origin !== 'custom'))) {
      existingByBarcode.set(barcode, food)
    }
  }
  const seen = new Set<string>()
  const seenBarcodes = new Set<string>()
  let duplicates = 0
  let customDuplicates = 0

  for (const record of records) {
    const signature = foodDuplicateKey(record)
    const barcode = foodBarcodeKey(record)
    const existing = existingById.get(record.id) ?? existingByBarcode.get(barcode) ?? existingBySignature.get(signature)
    if (existing || seen.has(signature) || (barcode !== '' && seenBarcodes.has(barcode))) {
      duplicates += 1
      if (existing?.origin === 'custom') customDuplicates += 1
    } else {
      seen.add(signature)
      if (barcode) seenBarcodes.add(barcode)
    }
  }

  return { duplicates, customDuplicates, additions: records.length - duplicates }
}

function describeImport(result: FoodImportResult, invalidRows: number): string {
  const messages = [`Added ${result.added}`, `updated ${result.updated}`, `skipped ${result.skipped}`]
  if (result.protectedCustom > 0) messages.push(`${result.protectedCustom} custom foods protected`)
  if (result.idConflicts > 0) messages.push(`${result.idConflicts} ID conflicts`)
  if (invalidRows > 0) messages.push(`${invalidRows} invalid rows were not imported`)
  return `${messages.join(', ')}.`
}

export default function DataManagement({ foods, theme, onThemeChange, onResetToday, onClearUserData }: DataManagementProps) {
  const [parsed, setParsed] = useState<ParsedFoodImport | null>(null)
  const [fileName, setFileName] = useState('')
  const [fileError, setFileError] = useState('')
  const [duplicateStrategy, setDuplicateStrategy] = useState<DuplicateStrategy>('skip')
  const [replaceCustomFoods, setReplaceCustomFoods] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [backup, setBackup] = useState<TrackerBackup | null>(null)
  const [backupFileName, setBackupFileName] = useState('')
  const [backupFileError, setBackupFileError] = useState('')

  const duplicateCounts = useMemo(
    () => parsed ? inspectDuplicates(parsed.records, foods) : null,
    [parsed, foods],
  )

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setParsed(null)
    setFileName('')
    setFileError('')
    setStatus('')
    setError('')
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (extension !== 'csv' && extension !== 'json') {
      setFileError('Choose a CSV or JSON file.')
      return
    }
    try {
      const result = parseFoodImport(await file.text(), extension)
      setParsed(result)
      setFileName(file.name)
      setDuplicateStrategy('skip')
      setReplaceCustomFoods(false)
      if (result.records.length === 0) setFileError('No valid food records were found. Review the row errors below.')
    } catch (cause) {
      setFileError(cause instanceof Error ? cause.message : 'Could not read this file.')
    }
  }

  async function handleImport() {
    if (!parsed || parsed.records.length === 0) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const result = await importFoodRecords(parsed.records, duplicateStrategy, replaceCustomFoods)
      setStatus(describeImport(result, parsed.issues.length))
    } catch {
      setError('The import could not be saved. Existing foods and logs were left unchanged.')
    } finally {
      setBusy(false)
    }
  }

  async function handleExport(kind: 'foods' | 'logs', format: 'csv' | 'json') {
    setBusy(true)
    setStatus('')
    setError('')
    try {
      if (kind === 'foods') await exportFoodDatabase(format)
      else await exportFoodLogs(format)
      setStatus(`${kind === 'foods' ? 'Food database' : 'Food logs'} exported as ${format.toUpperCase()}.`)
    } catch {
      setError(`Could not export the ${kind === 'foods' ? 'food database' : 'food logs'}. Please try again.`)
    } finally {
      setBusy(false)
    }
  }

  async function handleExportBackup() {
    setBusy(true)
    setStatus('')
    setError('')
    try {
      await exportCompleteBackup(theme)
      setStatus('Complete backup exported. Keep the JSON file somewhere safe.')
    } catch {
      setError('Could not export a complete backup. Your local data was not changed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleBackupFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setBackup(null)
    setBackupFileName('')
    setBackupFileError('')
    setStatus('')
    setError('')
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.json') || file.size > 50 * 1024 * 1024) {
      setBackupFileError('Choose a JSON backup file no larger than 50 MB.')
      return
    }
    try {
      const parsedBackup = parseTrackerBackup(await file.text())
      setBackup(parsedBackup)
      setBackupFileName(file.name)
    } catch (cause) {
      setBackupFileError(cause instanceof Error ? cause.message : 'Could not read this backup file.')
    }
  }

  async function handleRestoreBackup() {
    if (!backup) return
    const confirmed = window.confirm(
      `Restore "${backupFileName}"?\n\n` +
      `This will merge ${backup.logs.length} food logs and ${backup.foods.length} custom/imported foods into this device. ` +
      'Matching records are skipped; existing logs and foods are never deleted or overwritten. ' +
      'Daily targets and the theme will be replaced by the backup values. Continue?',
    )
    if (!confirmed) return

    setBusy(true)
    setStatus('')
    setError('')
    try {
      const result = await restoreTrackerBackup(backup)
      onThemeChange(result.theme)
      setStatus(
        `Backup restored: ${result.addedLogs} logs and ${result.addedFoods} foods added; ` +
        `${result.skippedLogs} duplicate logs and ${result.skippedFoods} duplicate foods skipped. ` +
        'Daily targets and theme restored.',
      )
      setBackup(null)
      setBackupFileName('')
      setBackupFileError('')
    } catch (cause) {
      const detail = cause instanceof Error ? ` ${cause.message}` : ''
      setError(`Restore failed. The database transaction was rolled back; existing data was left unchanged.${detail}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleResetToday() {
    if (!window.confirm("Delete today's food log? This cannot be undone.")) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      await onResetToday()
      setStatus("Today's food log was cleared.")
    } catch {
      setError("Could not clear today's food log. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  async function handleClearUserData() {
    if (!window.confirm('Clear all food logs, custom/imported foods, and settings on this device? The built-in catalog will remain available.')) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      await onClearUserData()
      setStatus('Local logs, custom/imported foods, and settings were cleared. The built-in food catalog was kept.')
    } catch {
      setError('Could not clear local data. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="data-management" aria-labelledby="data-management-title">
      <div className="data-management-heading">
        <h3 id="data-management-title">Food database &amp; data</h3>
        <p>Import larger catalogs and keep a copy of your local data.</p>
      </div>

      <div className="data-tool-block">
        <h4>Import a food database</h4>
        <p className="data-help">CSV and JSON files are checked locally before anything is added.</p>
        <label className="button button-quiet import-file-button">
          Choose CSV or JSON
          <input type="file" accept=".csv,.json,text/csv,application/json" onChange={handleFileChange} />
        </label>
        {fileName && <p className="selected-file">{fileName}</p>}
        {parsed && duplicateCounts && (
          <div className="import-preview" aria-live="polite">
            <p><strong>{parsed.records.length}</strong> valid of {parsed.totalRows} food rows · <strong>{duplicateCounts.additions}</strong> potential additions · <strong>{duplicateCounts.duplicates}</strong> duplicates</p>
            {duplicateCounts.duplicates > 0 && (
              <>
                <label className="field">
                  <span>When duplicates are found</span>
                  <select value={duplicateStrategy} onChange={(event) => {
                    setDuplicateStrategy(event.target.value as DuplicateStrategy)
                    setReplaceCustomFoods(false)
                  }}>
                    <option value="skip">Skip duplicates (recommended)</option>
                    <option value="update">Update existing foods</option>
                  </select>
                </label>
                {duplicateStrategy === 'update' && duplicateCounts.customDuplicates > 0 && (
                  <label className="custom-overwrite-option">
                    <input type="checkbox" checked={replaceCustomFoods} onChange={(event) => setReplaceCustomFoods(event.target.checked)} />
                    <span>Allow replacing matching custom foods</span>
                  </label>
                )}
              </>
            )}
            {parsed.issues.length > 0 && (
              <details className="import-issues">
                <summary>{parsed.issues.length} invalid row(s)</summary>
                <ul>
                  {parsed.issues.slice(0, 8).map((issue, index) => (
                    <li key={`${issue.row}-${index}`}>Row {issue.row}: {issue.message}</li>
                  ))}
                  {parsed.issues.length > 8 && <li>And {parsed.issues.length - 8} more…</li>}
                </ul>
              </details>
            )}
            <button className="button button-primary import-submit" type="button" disabled={busy || parsed.records.length === 0} onClick={handleImport}>
              {busy ? 'Importing…' : `Import ${parsed.records.length} valid food${parsed.records.length === 1 ? '' : 's'}`}
            </button>
          </div>
        )}
        {fileError && <p className="form-error" role="alert">{fileError}</p>}
        <button className="text-button sample-template-button" type="button" onClick={() => downloadTextFile('macro-tracker-food-template.csv', SAMPLE_FOOD_CSV, 'text/csv')}>
          Download sample CSV template
        </button>
      </div>

      <div className="data-tool-block">
        <h4>Backup &amp; restore</h4>
        <p className="data-help">A complete JSON backup includes food logs, custom/imported foods, daily targets, and theme. It stays on this device until you save or select the file.</p>
        <div className="backup-actions">
          <button className="button button-quiet" type="button" disabled={busy} onClick={handleExportBackup}>Download complete backup</button>
          <label className="button button-quiet import-file-button">
            Choose backup JSON
            <input type="file" accept=".json,application/json" onChange={handleBackupFileChange} />
          </label>
        </div>
        {backupFileName && <p className="selected-file">{backupFileName}</p>}
        {backup && (
          <div className="import-preview" aria-live="polite">
            <p>
              Valid Version {backup.version} backup from {new Date(backup.exportedAt).toLocaleString()}: {' '}
              <strong>{backup.logs.length}</strong> food logs · <strong>{backup.foods.filter((food) => food.origin === 'custom').length}</strong> custom foods · {' '}
              <strong>{backup.foods.filter((food) => food.origin === 'imported').length}</strong> imported foods · daily targets and {backup.preferences.theme} theme.
            </p>
            <p className="data-help">Restore merges logs and user-added foods, skips duplicates, and keeps existing food records (including USDA IDs). Backup goals and theme replace the current values.</p>
            <button className="button button-primary import-submit" type="button" disabled={busy} onClick={handleRestoreBackup}>
              {busy ? 'Restoring…' : 'Review and restore backup'}
            </button>
          </div>
        )}
        {backupFileError && <p className="form-error" role="alert">{backupFileError}</p>}
      </div>

      <div className="data-tool-block">
        <h4>Export data</h4>
        <div className="export-row">
          <span>Food database</span>
          <div>
            <button type="button" onClick={() => handleExport('foods', 'csv')} disabled={busy}>CSV</button>
            <button type="button" onClick={() => handleExport('foods', 'json')} disabled={busy}>JSON</button>
          </div>
        </div>
        <div className="export-row">
          <span>Food logs</span>
          <div>
            <button type="button" onClick={() => handleExport('logs', 'csv')} disabled={busy}>CSV</button>
            <button type="button" onClick={() => handleExport('logs', 'json')} disabled={busy}>JSON</button>
          </div>
        </div>
      </div>

      <div className="data-tool-block destructive-tools">
        <h4>Local data</h4>
        <button className="destructive-button" type="button" disabled={busy} onClick={handleResetToday}>Reset today’s log</button>
        <button className="destructive-button" type="button" disabled={busy} onClick={handleClearUserData}>Clear all app data</button>
      </div>

      {status && <p className="data-status" role="status">{status}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  )
}
