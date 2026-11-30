import { starterFoods } from '../data/starterFoods'
import { openFoodFactsFoods } from '../data/openFoodFactsFoods'
import { database } from './database'

export async function initializeStarterFoods(): Promise<void> {
  const bundledFoods = [...starterFoods, ...openFoodFactsFoods]
  await database.transaction('rw', database.foods, async () => {
    const existing = await database.foods.bulkGet(bundledFoods.map((food) => food.id))
    const missing = bundledFoods.filter((_, index) => existing[index] === undefined)

    if (missing.length > 0) {
      await database.foods.bulkAdd(missing)
    }
  })
}
