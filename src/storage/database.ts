import Dexie, { type Table } from 'dexie'
import type { DailyTargets, FoodLogEntry, FoodRecord } from '../domain/models'

class TrackerDatabase extends Dexie {
  logs!: Table<FoodLogEntry, string>
  foods!: Table<FoodRecord, string>
  settings!: Table<DailyTargets, string>

  constructor() {
    super('macro-tracker')
    this.version(1).stores({
      logs: 'id, date, meal, [date+meal]',
      foods: 'id, name, brand, category, source',
      settings: 'id',
    })
  }
}

export const database = new TrackerDatabase()
