export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const

export type Meal = (typeof MEALS)[number]
export type MeasurementType = 'solid' | 'liquid'
export type NutritionBasis = 'per100g' | 'per100ml'

export interface Nutrition {
  calories: number
  protein: number
  carbs: number
  fat: number
}

export interface AdditionalNutrientsPer100 {
  fiberG?: number
  sugarsG?: number
  saturatedFatG?: number
  sodiumMg?: number
  potassiumMg?: number
}

export interface FoodLogEntry {
  id: string
  foodId?: string
  date: string
  meal: Meal
  foodName: string
  measurementType: MeasurementType
  quantity: number
  servings: number
  nutritionPer100: Nutrition
  nutrition: Nutrition
  caloriesEstimated?: boolean
  createdAt: number
}

export interface DailyTargets {
  id: 'daily'
  calories: number
  protein: number
  carbs: number
  fat: number
  defaultMeal: Meal
}

export interface FoodRecord {
  id: string
  name: string
  brand?: string
  category: string
  measurementType: MeasurementType
  nutritionBasis: NutritionBasis
  nutrition: Nutrition
  additionalNutrientsPer100?: AdditionalNutrientsPer100
  originalServingSize?: number
  originalServingUnit?: 'g' | 'ml'
  origin?: 'custom' | 'imported'
  caloriesEstimated?: boolean
  source: string
  sourceUrl?: string
  verificationUrl?: string
  license?: string
  fdcId?: number
  foodCode?: string
  barcode?: string
  description?: string
}
