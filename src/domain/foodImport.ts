import type { AdditionalNutrientsPer100, FoodRecord, MeasurementType, Nutrition } from './models'

export interface FoodImportIssue {
  row: number
  message: string
}

export interface ParsedFoodImport {
  records: FoodRecord[]
  issues: FoodImportIssue[]
  totalRows: number
}

export type DuplicateStrategy = 'skip' | 'update'

interface CsvRow {
  values: string[]
  rowNumber: number
}

function parseCsvRows(text: string): CsvRow[] {
  const rows: CsvRow[] = []
  let values: string[] = []
  let value = ''
  let quoted = false
  let rowNumber = 1
  let recordStart = 1

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        value += character
        if (character === '\n') rowNumber += 1
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true
    } else if (character === ',') {
      values.push(value)
      value = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      values.push(value)
      if (values.some((cell) => cell.trim() !== '')) rows.push({ values, rowNumber: recordStart })
      values = []
      value = ''
      rowNumber += 1
      recordStart = rowNumber
    } else {
      value += character
    }
  }

  if (quoted) throw new Error('CSV contains an unclosed quoted field.')
  values.push(value)
  if (values.some((cell) => cell.trim() !== '')) rows.push({ values, rowNumber: recordStart })
  return rows
}

function normalizedKey(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[\s-]+/g, '_')
}

function readNutrition(value: Record<string, unknown>, rowNumber: number): {
  nutrition: Nutrition
  caloriesEstimated: boolean
} {
  const nested = value.nutrition && typeof value.nutrition === 'object'
    ? value.nutrition as Record<string, unknown>
    : value
  const readNumber = (key: string, required: boolean): number | undefined => {
    const raw = nested[key]
    if (raw === undefined || raw === null || raw === '') {
      if (!required) return undefined
      throw new Error(`Row ${rowNumber}: ${key} is required.`)
    }
    const number = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`Row ${rowNumber}: ${key} must be a non-negative number.`)
    }
    return number
  }

  const protein = readNumber('protein', true)!
  const carbs = readNumber('carbs', true)!
  const fat = readNumber('fat', true)!
  const suppliedCalories = readNumber('calories', false)
  const estimateFlag = value.caloriesEstimated ?? value.calories_estimated
  const existingEstimate = estimateFlag === true || (
    typeof estimateFlag === 'string' && estimateFlag.trim().toLowerCase() === 'true'
  )
  const caloriesEstimated = suppliedCalories === undefined || existingEstimate

  return {
    nutrition: {
      calories: suppliedCalories ?? protein * 4 + carbs * 4 + fat * 9,
      protein,
      carbs,
      fat,
    },
    caloriesEstimated,
  }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function readAdditionalNutrients(fields: Record<string, unknown>, rowNumber: number): AdditionalNutrientsPer100 | undefined {
  const nested = fields.additionalnutrientsper100
  const nestedFields = nested && typeof nested === 'object'
    ? nested as Record<string, unknown>
    : {}
  const columns = [
    ['fiber_g', 'fiber', 'fiberG'],
    ['sugars_g', 'sugars', 'sugarsG'],
    ['saturated_fat_g', 'saturated_fat', 'saturatedFatG'],
    ['sodium_mg', 'sodium', 'sodiumMg'],
    ['potassium_mg', 'potassium', 'potassiumMg'],
  ] as const
  const additional: AdditionalNutrientsPer100 = {}

  for (const [csvColumn, shortColumn, property] of columns) {
    const raw = fields[csvColumn] ?? fields[shortColumn] ?? nestedFields[property]
    if (raw === undefined || raw === null || raw === '') continue
    const number = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`Row ${rowNumber}: ${csvColumn} must be a non-negative number.`)
    }
    additional[property] = number
  }

  return Object.keys(additional).length > 0 ? additional : undefined
}

function recordFromObject(value: unknown, rowNumber: number): FoodRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Row ${rowNumber}: expected a food object.`)
  }
  const input = value as Record<string, unknown>
  const fields: Record<string, unknown> = {}
  for (const [key, fieldValue] of Object.entries(input)) fields[normalizedKey(key)] = fieldValue

  const name = stringValue(fields.name ?? fields.food_name)
  const category = stringValue(fields.category)
  const measurementText = stringValue(fields.measurement_type ?? fields.measurementtype).toLowerCase()
  if (!name) throw new Error(`Row ${rowNumber}: food_name is required.`)
  if (!category) throw new Error(`Row ${rowNumber}: category is required.`)
  if (measurementText !== 'solid' && measurementText !== 'liquid') {
    throw new Error(`Row ${rowNumber}: measurement_type must be "solid" or "liquid".`)
  }

  const measurementType: MeasurementType = measurementText
  const expectedBasis = measurementType === 'solid' ? 'per100g' : 'per100ml'
  const basis = stringValue(fields.nutrition_basis ?? fields.nutritionbasis) || expectedBasis
  if (basis !== 'per100g' && basis !== 'per100ml') {
    throw new Error(`Row ${rowNumber}: nutrition_basis must be "per100g" or "per100ml".`)
  }
  if (basis !== expectedBasis) {
    throw new Error(`Row ${rowNumber}: nutrition_basis does not match measurement_type.`)
  }

  const { nutrition, caloriesEstimated } = readNutrition(input, rowNumber)
  const recordId = stringValue(fields.id ?? fields.food_id)
  let fdcId: number | undefined
  const rawFdcId = fields.fdc_id ?? fields.fdcid
  if (rawFdcId !== undefined && rawFdcId !== null && rawFdcId !== '') {
    fdcId = typeof rawFdcId === 'number' ? rawFdcId : Number(rawFdcId)
    if (!Number.isSafeInteger(fdcId) || fdcId <= 0) {
      throw new Error(`Row ${rowNumber}: fdc_id must be a positive integer.`)
    }
  }
  const additionalNutrientsPer100 = readAdditionalNutrients(fields, rowNumber)
  const origin = fields.origin === 'custom' ? 'custom' : 'imported'
  const originalServingRaw = fields.original_serving_size ?? fields.originalservingsize
  let originalServingSize: number | undefined
  if (originalServingRaw !== undefined && originalServingRaw !== null && originalServingRaw !== '') {
    originalServingSize = typeof originalServingRaw === 'number' ? originalServingRaw : Number(originalServingRaw)
    if (!Number.isFinite(originalServingSize) || originalServingSize <= 0) {
      throw new Error(`Row ${rowNumber}: original_serving_size must be greater than zero.`)
    }
  }
  const originalServingUnit = stringValue(fields.original_serving_unit ?? fields.originalservingunit)
  if (originalServingUnit && originalServingUnit !== (measurementType === 'solid' ? 'g' : 'ml')) {
    throw new Error(`Row ${rowNumber}: original_serving_unit does not match measurement_type.`)
  }

  return {
    id: recordId || `import-${crypto.randomUUID()}`,
    name,
    ...(stringValue(fields.brand) ? { brand: stringValue(fields.brand) } : {}),
    category,
    measurementType,
    nutritionBasis: basis,
    nutrition,
    ...(additionalNutrientsPer100 ? { additionalNutrientsPer100 } : {}),
    ...(fdcId !== undefined ? { fdcId } : {}),
    ...(originalServingSize !== undefined ? { originalServingSize } : {}),
    ...(originalServingUnit
      ? { originalServingUnit: measurementType === 'solid' ? 'g' as const : 'ml' as const }
      : {}),
    caloriesEstimated,
    origin,
    source: stringValue(fields.source) || 'Imported dataset',
    ...(stringValue(fields.source_url ?? fields.sourceurl) ? { sourceUrl: stringValue(fields.source_url ?? fields.sourceurl) } : {}),
    ...(stringValue(fields.verification_url ?? fields.verificationurl) ? { verificationUrl: stringValue(fields.verification_url ?? fields.verificationurl) } : {}),
    ...(stringValue(fields.license) ? { license: stringValue(fields.license) } : {}),
    ...(stringValue(fields.barcode) ? { barcode: stringValue(fields.barcode) } : {}),
    ...(stringValue(fields.description) ? { description: stringValue(fields.description) } : {}),
  }
}

function csvObject(headers: string[], values: string[]): Record<string, unknown> {
  return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
}

export function parseFoodImport(text: string, format: 'csv' | 'json'): ParsedFoodImport {
  if (format === 'json') {
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error('The selected JSON file is not valid JSON.')
    }
    const source = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { foods?: unknown }).foods)
        ? (data as { foods: unknown[] }).foods
        : null
    if (!source) throw new Error('JSON must contain an array of food records or a "foods" array.')
    const records: FoodRecord[] = []
    const issues: FoodImportIssue[] = []
    source.forEach((row, index) => {
      try {
        records.push(recordFromObject(row, index + 1))
      } catch (error) {
        issues.push({ row: index + 1, message: error instanceof Error ? error.message : 'Invalid food record.' })
      }
    })
    return { records, issues, totalRows: source.length }
  }

  const rows = parseCsvRows(text.replace(/^\uFEFF/, ''))
  if (rows.length < 2) throw new Error('CSV must include a header row and at least one food row.')
  const headers = rows[0].values.map(normalizedKey)
  if (headers.some((header) => !header)) throw new Error('CSV header contains an empty column name.')

  const records: FoodRecord[] = []
  const issues: FoodImportIssue[] = []
  const dataRows = rows.slice(1)
  for (const row of dataRows) {
    if (row.values.length !== headers.length) {
      issues.push({ row: row.rowNumber, message: 'Column count does not match the header.' })
      continue
    }
    try {
      records.push(recordFromObject(csvObject(headers, row.values), row.rowNumber))
    } catch (error) {
      issues.push({ row: row.rowNumber, message: error instanceof Error ? error.message : 'Invalid food record.' })
    }
  }
  return { records, issues, totalRows: dataRows.length }
}

export function foodDuplicateKey(food: Pick<FoodRecord, 'name' | 'brand' | 'measurementType'>): string {
  return [
    food.name.normalize('NFKC').trim().toLocaleLowerCase(),
    (food.brand ?? '').normalize('NFKC').trim().toLocaleLowerCase(),
    food.measurementType,
  ].join('|')
}

export function foodBarcodeKey(food: Pick<FoodRecord, 'barcode'>): string {
  return food.barcode?.trim().toLocaleLowerCase().replace(/[\s-]/g, '') ?? ''
}
