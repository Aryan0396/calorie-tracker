import { foodBarcodeKey, foodDuplicateKey, type DuplicateStrategy } from '../domain/foodImport'
import { MEALS, type DailyTargets, type FoodLogEntry, type FoodRecord, type Meal, type Nutrition } from '../domain/models'
import { database } from './database'

export type AppTheme = 'dark' | 'light'

export interface TrackerBackup {
  format: 'macro-tracker-backup'
  version: 1
  exportedAt: string
  logs: FoodLogEntry[]
  foods: FoodRecord[]
  settings: DailyTargets
  preferences: { theme: AppTheme }
}

export interface BackupRestoreResult {
  addedLogs: number
  skippedLogs: number
  addedFoods: number
  skippedFoods: number
  theme: AppTheme
}

const BACKUP_DEFAULT_TARGETS: DailyTargets = {
  id: 'daily',
  calories: 2100,
  protein: 130,
  carbs: 250,
  fat: 60,
  defaultMeal: 'Breakfast',
}

export interface FoodImportResult {
  added: number
  updated: number
  skipped: number
  protectedCustom: number
  idConflicts: number
}

export async function importFoodRecords(
  records: FoodRecord[],
  strategy: DuplicateStrategy,
  replaceCustomFoods: boolean,
): Promise<FoodImportResult> {
  return database.transaction('rw', database.foods, async () => {
    const currentFoods = await database.foods.toArray()
    const byId = new Map(currentFoods.map((food) => [food.id, food]))
    const bySignature = new Map<string, FoodRecord>()
    const byBarcode = new Map<string, FoodRecord>()
    for (const food of currentFoods) {
      const signature = foodDuplicateKey(food)
      const signatureMatch = bySignature.get(signature)
      if (!signatureMatch || (food.origin === 'custom' && signatureMatch.origin !== 'custom')) {
        bySignature.set(signature, food)
      }
      const barcode = foodBarcodeKey(food)
      const barcodeMatch = barcode ? byBarcode.get(barcode) : undefined
      if (barcode && (!barcodeMatch || (food.origin === 'custom' && barcodeMatch.origin !== 'custom'))) {
        byBarcode.set(barcode, food)
      }
    }

    const result: FoodImportResult = { added: 0, updated: 0, skipped: 0, protectedCustom: 0, idConflicts: 0 }
    const pending = new Map<string, FoodRecord>()

    for (const record of records) {
      const signature = foodDuplicateKey(record)
      const barcode = foodBarcodeKey(record)
      const existingById = byId.get(record.id)
      const existingBySignature = bySignature.get(signature)
      const existingByBarcode = barcode ? byBarcode.get(barcode) : undefined

      if (existingById && existingBySignature && existingById.id !== existingBySignature.id) {
        result.skipped += 1
        result.idConflicts += 1
        continue
      }
      if (existingById && existingByBarcode && existingById.id !== existingByBarcode.id) {
        result.skipped += 1
        result.idConflicts += 1
        continue
      }
      if (existingBySignature && existingByBarcode && existingBySignature.id !== existingByBarcode.id) {
        result.skipped += 1
        result.idConflicts += 1
        continue
      }

      const existing = existingById ?? existingByBarcode ?? existingBySignature
      if (existing) {
        if (existing.origin === 'custom' && !replaceCustomFoods) {
          result.skipped += 1
          result.protectedCustom += 1
          continue
        }
        if (strategy === 'skip') {
          result.skipped += 1
          continue
        }

        const updated: FoodRecord = { ...existing, ...record, id: existing.id, origin: existing.origin }
        pending.set(updated.id, updated)
        byId.set(updated.id, updated)
        bySignature.set(signature, updated)
        if (barcode) byBarcode.set(barcode, updated)
        result.updated += 1
        continue
      }

      const imported: FoodRecord = {
        ...record,
        origin: record.origin === 'custom' ? 'custom' : 'imported',
      }
      pending.set(imported.id, imported)
      byId.set(imported.id, imported)
      bySignature.set(signature, imported)
      if (barcode) byBarcode.set(barcode, imported)
      result.added += 1
    }

    if (pending.size > 0) await database.foods.bulkPut([...pending.values()])
    return result
  })
}

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value)
  const safeText = /^[\t\r\n=+@\-]/.test(text) ? `'${text}` : text
  return `"${safeText.replace(/"/g, '""')}"`
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function foodsToCsv(foods: FoodRecord[]): string {
  const headers = [
    'id', 'food_name', 'brand', 'category', 'measurement_type', 'nutrition_basis',
    'calories', 'protein', 'carbs', 'fat', 'calories_estimated', 'source',
    'source_url', 'verification_url', 'license', 'barcode', 'description',
    'fdc_id', 'food_code', 'fiber_g', 'sugars_g', 'saturated_fat_g', 'sodium_mg',
    'potassium_mg', 'original_serving_size', 'original_serving_unit', 'origin',
  ]
  return toCsv(headers, foods.map((food) => [
    food.id, food.name, food.brand, food.category, food.measurementType, food.nutritionBasis,
    food.nutrition.calories, food.nutrition.protein, food.nutrition.carbs, food.nutrition.fat,
    food.caloriesEstimated ?? false, food.source, food.sourceUrl, food.verificationUrl,
    food.license, food.barcode, food.description, food.fdcId, food.foodCode,
    food.additionalNutrientsPer100?.fiberG, food.additionalNutrientsPer100?.sugarsG,
    food.additionalNutrientsPer100?.saturatedFatG, food.additionalNutrientsPer100?.sodiumMg,
    food.additionalNutrientsPer100?.potassiumMg, food.originalServingSize,
    food.originalServingUnit, food.origin,
  ]))
}

export function logsToCsv(logs: FoodLogEntry[]): string {
  const headers = [
    'id', 'food_id', 'date', 'meal', 'food_name', 'measurement_type', 'quantity', 'servings',
    'calories', 'protein', 'carbs', 'fat', 'calories_per_100', 'protein_per_100',
    'carbs_per_100', 'fat_per_100', 'calories_estimated', 'created_at',
  ]
  return toCsv(headers, logs.map((entry) => [
    entry.id, entry.foodId, entry.date, entry.meal, entry.foodName, entry.measurementType,
    entry.quantity, entry.servings, entry.nutrition.calories, entry.nutrition.protein,
    entry.nutrition.carbs, entry.nutrition.fat, entry.nutritionPer100.calories,
    entry.nutritionPer100.protein, entry.nutritionPer100.carbs, entry.nutritionPer100.fat,
    entry.caloriesEstimated ?? false, new Date(entry.createdAt).toISOString(),
  ]))
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const file = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const SAMPLE_FOOD_CSV = [
  'food_name,brand,category,measurement_type,nutrition_basis,calories,protein,carbs,fat,source,source_url,license,barcode,description',
  'Banana,,Fruit,solid,per100g,89,1.1,22.8,0.3,USDA,,,,',
  'Milk,,Dairy,liquid,per100ml,61,3.2,4.8,3.3,USDA,,,,',
].join('\r\n')

export async function exportFoodDatabase(format: 'csv' | 'json'): Promise<void> {
  const foods = await database.foods.toArray()
  const timestamp = new Date().toISOString().slice(0, 10)
  const content = format === 'csv'
    ? foodsToCsv(foods)
    : JSON.stringify({ format: 'macro-tracker-foods', version: 1, exportedAt: new Date().toISOString(), foods }, null, 2)
  downloadTextFile(`macro-tracker-foods-${timestamp}.${format}`, content, format === 'csv' ? 'text/csv' : 'application/json')
}

export async function exportFoodLogs(format: 'csv' | 'json'): Promise<void> {
  const logs = await database.logs.toArray()
  const timestamp = new Date().toISOString().slice(0, 10)
  const content = format === 'csv'
    ? logsToCsv(logs)
    : JSON.stringify({ format: 'macro-tracker-logs', version: 1, exportedAt: new Date().toISOString(), logs }, null, 2)
  downloadTextFile(`macro-tracker-logs-${timestamp}.${format}`, content, format === 'csv' ? 'text/csv' : 'application/json')
}

export async function exportCompleteBackup(theme: AppTheme): Promise<void> {
  const [allLogs, allFoods, savedTargets] = await database.transaction(
    'r',
    database.logs,
    database.foods,
    database.settings,
    () => Promise.all([
      database.logs.toArray(),
      database.foods.toArray(),
      database.settings.get('daily'),
    ]),
  )
  const backup: TrackerBackup = {
    format: 'macro-tracker-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    logs: allLogs,
    foods: allFoods.flatMap((food) => {
      if (food.origin === 'custom' || food.origin === 'imported') return [food]
      return food.fdcId === undefined ? [] : [{ ...food, origin: 'imported' as const }]
    }),
    settings: savedTargets ?? BACKUP_DEFAULT_TARGETS,
    preferences: { theme },
  }
  const timestamp = new Date().toISOString().slice(0, 10)
  downloadTextFile(
    `macro-tracker-backup-${timestamp}.json`,
    JSON.stringify(backup, null, 2),
    'application/json',
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isNutrition(value: unknown): value is Nutrition {
  return isObject(value)
    && isNonNegativeNumber(value.calories)
    && isNonNegativeNumber(value.protein)
    && isNonNegativeNumber(value.carbs)
    && isNonNegativeNumber(value.fat)
}

function isMeal(value: unknown): value is Meal {
  return typeof value === 'string' && MEALS.includes(value as Meal)
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isFoodRecord(value: unknown): value is FoodRecord {
  if (!isObject(value)
    || !isNonEmptyString(value.id)
    || !isNonEmptyString(value.name)
    || !isNonEmptyString(value.category)
    || !isNonEmptyString(value.source)
    || (value.origin !== 'custom' && value.origin !== 'imported')
    || (value.measurementType !== 'solid' && value.measurementType !== 'liquid')
    || (value.nutritionBasis !== (value.measurementType === 'solid' ? 'per100g' : 'per100ml'))
    || !isNutrition(value.nutrition)) return false

  if (value.fdcId !== undefined && (!Number.isSafeInteger(value.fdcId) || (value.fdcId as number) <= 0)) return false
  if (value.originalServingSize !== undefined && (!isNonNegativeNumber(value.originalServingSize) || value.originalServingSize === 0)) return false
  if (value.originalServingUnit !== undefined
    && value.originalServingUnit !== (value.measurementType === 'solid' ? 'g' : 'ml')) return false
  if (value.caloriesEstimated !== undefined && typeof value.caloriesEstimated !== 'boolean') return false
  for (const key of ['brand', 'sourceUrl', 'verificationUrl', 'license', 'foodCode', 'barcode', 'description']) {
    if (value[key] !== undefined && typeof value[key] !== 'string') return false
  }
  if (value.additionalNutrientsPer100 !== undefined) {
    if (!isObject(value.additionalNutrientsPer100)) return false
    for (const nutrient of Object.values(value.additionalNutrientsPer100)) {
      if (!isNonNegativeNumber(nutrient)) return false
    }
  }
  return true
}

function isFoodLogEntry(value: unknown): value is FoodLogEntry {
  if (!isObject(value)
    || !isNonEmptyString(value.id)
    || !isCalendarDate(value.date)
    || !isMeal(value.meal)
    || !isNonEmptyString(value.foodName)
    || (value.measurementType !== 'solid' && value.measurementType !== 'liquid')
    || !isNonNegativeNumber(value.quantity)
    || value.quantity === 0
    || !isNonNegativeNumber(value.servings)
    || value.servings === 0
    || !isNutrition(value.nutrition)
    || !isNutrition(value.nutritionPer100)
    || typeof value.createdAt !== 'number'
    || !Number.isFinite(value.createdAt)
    || value.createdAt < 0) return false

  if (value.foodId !== undefined && typeof value.foodId !== 'string') return false
  return value.caloriesEstimated === undefined || typeof value.caloriesEstimated === 'boolean'
}

function isDailyTargets(value: unknown): value is DailyTargets {
  return isObject(value)
    && value.id === 'daily'
    && isNonNegativeNumber(value.calories)
    && value.calories > 0
    && isNonNegativeNumber(value.protein)
    && value.protein > 0
    && isNonNegativeNumber(value.carbs)
    && value.carbs > 0
    && isNonNegativeNumber(value.fat)
    && value.fat > 0
    && isMeal(value.defaultMeal)
}

export function parseTrackerBackup(text: string): TrackerBackup {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON.')
  }

  if (!isObject(value) || value.format !== 'macro-tracker-backup') {
    throw new Error('This is not a Macro Tracker backup file.')
  }
  if (value.version !== 1) {
    throw new Error('This backup version is not supported by this app.')
  }
  if (typeof value.exportedAt !== 'string' || Number.isNaN(Date.parse(value.exportedAt))) {
    throw new Error('The backup is missing a valid export date.')
  }
  if (!Array.isArray(value.logs) || !value.logs.every(isFoodLogEntry)) {
    throw new Error('The backup contains missing or invalid food logs. Nothing was restored.')
  }
  if (!Array.isArray(value.foods) || !value.foods.every(isFoodRecord)) {
    throw new Error('The backup contains missing or invalid custom/imported foods. Nothing was restored.')
  }
  if (!isDailyTargets(value.settings)) {
    throw new Error('The backup contains missing or invalid daily targets. Nothing was restored.')
  }
  if (!isObject(value.preferences) || (value.preferences.theme !== 'dark' && value.preferences.theme !== 'light')) {
    throw new Error('The backup contains missing or invalid appearance settings. Nothing was restored.')
  }

  return value as unknown as TrackerBackup
}

function logDuplicateKey(entry: FoodLogEntry): string {
  return JSON.stringify([
    entry.date,
    entry.meal,
    entry.foodId ?? '',
    entry.foodName.trim().toLocaleLowerCase(),
    entry.measurementType,
    entry.quantity,
    entry.servings,
    entry.nutrition,
    entry.nutritionPer100,
    entry.caloriesEstimated ?? false,
    entry.createdAt,
  ])
}

export async function restoreTrackerBackup(backup: TrackerBackup): Promise<BackupRestoreResult> {
  return database.transaction('rw', database.logs, database.foods, database.settings, async () => {
    const [existingLogs, existingFoods] = await Promise.all([
      database.logs.toArray(),
      database.foods.toArray(),
    ])
    const logIds = new Set(existingLogs.map((entry) => entry.id))
    const logKeys = new Set(existingLogs.map(logDuplicateKey))
    const addedLogs: FoodLogEntry[] = []
    let skippedLogs = 0

    for (const entry of backup.logs) {
      const key = logDuplicateKey(entry)
      if (logIds.has(entry.id) || logKeys.has(key)) {
        skippedLogs += 1
        continue
      }
      logIds.add(entry.id)
      logKeys.add(key)
      addedLogs.push(entry)
    }

    const foodIds = new Set(existingFoods.map((food) => food.id))
    const foodSignatures = new Set(existingFoods.map(foodDuplicateKey))
    const foodBarcodes = new Set(existingFoods.map(foodBarcodeKey).filter(Boolean))
    const fdcIds = new Set(existingFoods.flatMap((food) => food.fdcId === undefined ? [] : [food.fdcId]))
    const addedFoods: FoodRecord[] = []
    let skippedFoods = 0

    for (const food of backup.foods) {
      const signature = foodDuplicateKey(food)
      const barcode = foodBarcodeKey(food)
      if (foodIds.has(food.id)
        || foodSignatures.has(signature)
        || (barcode !== '' && foodBarcodes.has(barcode))
        || (food.fdcId !== undefined && fdcIds.has(food.fdcId))) {
        skippedFoods += 1
        continue
      }
      foodIds.add(food.id)
      foodSignatures.add(signature)
      if (barcode) foodBarcodes.add(barcode)
      if (food.fdcId !== undefined) fdcIds.add(food.fdcId)
      addedFoods.push(food)
    }

    if (addedLogs.length > 0) await database.logs.bulkAdd(addedLogs)
    if (addedFoods.length > 0) await database.foods.bulkAdd(addedFoods)
    await database.settings.put(backup.settings)

    return {
      addedLogs: addedLogs.length,
      skippedLogs,
      addedFoods: addedFoods.length,
      skippedFoods,
      theme: backup.preferences.theme,
    }
  })
}
