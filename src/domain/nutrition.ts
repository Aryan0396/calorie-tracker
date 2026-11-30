import type { Nutrition } from './models'

export function calculateNutrition(
  nutritionPer100: Nutrition,
  quantity: number,
  servings: number,
): Nutrition {
  const factor = (quantity * servings) / 100

  return {
    calories: nutritionPer100.calories * factor,
    protein: nutritionPer100.protein * factor,
    carbs: nutritionPer100.carbs * factor,
    fat: nutritionPer100.fat * factor,
  }
}

export function sumNutrition(values: Nutrition[]): Nutrition {
  return values.reduce(
    (total, value) => ({
      calories: total.calories + value.calories,
      protein: total.protein + value.protein,
      carbs: total.carbs + value.carbs,
      fat: total.fat + value.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )
}
