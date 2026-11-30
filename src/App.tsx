import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import CustomFoodForm from './components/CustomFoodForm'
import CustomFoodLibrary from './components/CustomFoodLibrary'
import DataManagement from './components/DataManagement'
import FoodPicker from './components/FoodPicker'
import { calculateNutrition, sumNutrition } from './domain/nutrition'
import { MEALS, type DailyTargets, type FoodLogEntry, type FoodRecord, type Meal, type Nutrition } from './domain/models'
import { database } from './storage/database'
import { initializeStarterFoods } from './storage/initialize'

const DEFAULT_TARGETS: DailyTargets = {
  id: 'daily',
  calories: 2100,
  protein: 130,
  carbs: 250,
  fat: 60,
  defaultMeal: 'Breakfast',
}

const EMPTY_NUTRITION: Nutrition = { calories: 0, protein: 0, carbs: 0, fat: 0 }

type Theme = 'dark' | 'light'

function readThemePreference(): Theme {
  try {
    return window.localStorage.getItem('macro-tracker-theme') === 'light' ? 'light' : 'dark'
  } catch (error) {
    console.warn('Could not read the saved theme preference.', error)
    return 'dark'
  }
}

function localDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(value)
}

function createId(): string {
  return crypto.randomUUID()
}

interface EntryFormProps {
  date: string
  initialMeal: Meal
  entry?: FoodLogEntry
  food?: FoodRecord
  onClose: () => void
}

function EntryForm({ date, initialMeal, entry, food, onClose }: EntryFormProps) {
  const [foodName, setFoodName] = useState(entry?.foodName ?? food?.name ?? '')
  const [meal, setMeal] = useState<Meal>(entry?.meal ?? initialMeal)
  const [measurementType, setMeasurementType] = useState<'solid' | 'liquid'>(
    entry?.measurementType ?? food?.measurementType ?? 'solid',
  )
  const [quantity, setQuantity] = useState(entry?.quantity ?? 100)
  const [servings, setServings] = useState(entry?.servings ?? 1)
  const [per100, setPer100] = useState<Nutrition>(
    entry?.nutritionPer100 ?? food?.nutrition ?? EMPTY_NUTRITION,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const preview = calculateNutrition(per100, quantity, servings)
  const unit = measurementType === 'solid' ? 'g' : 'ml'
  const caloriesEstimated = entry?.caloriesEstimated ?? food?.caloriesEstimated ?? false

  function updateNutrition(key: keyof Nutrition, value: string) {
    const number = value === '' ? 0 : Number(value)
    if (Number.isFinite(number) && number >= 0) {
      setPer100((current) => ({ ...current, [key]: number }))
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!foodName.trim()) return

    setSaving(true)
    setError('')
    const nextEntry: FoodLogEntry = {
      id: entry?.id ?? createId(),
      foodId: entry?.foodId ?? food?.id,
      date,
      meal,
      foodName: foodName.trim(),
      measurementType,
      quantity,
      servings,
      nutritionPer100: per100,
      nutrition: calculateNutrition(per100, quantity, servings),
      caloriesEstimated: entry?.caloriesEstimated ?? food?.caloriesEstimated,
      createdAt: entry?.createdAt ?? Date.now(),
    }

    try {
      await database.logs.put(nextEntry)
      onClose()
    } catch {
      setError('Could not save this entry. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="entry-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">{entry ? 'UPDATE YOUR LOG' : 'QUICK ADD'}</p>
            <h2 id="entry-title">{entry ? 'Edit food' : 'Add food'}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close dialog">×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <label className="field">
            <span>Food name</span>
            <input autoFocus required maxLength={80} value={foodName} onChange={(event) => setFoodName(event.target.value)} placeholder="e.g. Rolled oats" />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Meal</span>
              <select value={meal} onChange={(event) => setMeal(event.target.value as Meal)}>
                {MEALS.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Measure</span>
              <select value={measurementType} onChange={(event) => setMeasurementType(event.target.value as 'solid' | 'liquid')}>
                <option value="solid">Grams (g)</option>
                <option value="liquid">Millilitres (ml)</option>
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Amount ({unit})</span>
              <input type="number" min="0.1" step="any" required value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Servings</span>
              <input type="number" min="0.1" step="any" required value={servings} onChange={(event) => setServings(Number(event.target.value))} />
            </label>
          </div>
          <p className="field-hint">Enter nutrition per 100 {unit}. Your totals update as you type.</p>
          <div className="nutrition-inputs">
            {([
              ['calories', 'Calories', 'kcal'],
              ['protein', 'Protein', 'g'],
              ['carbs', 'Carbs', 'g'],
              ['fat', 'Fat', 'g'],
            ] as const).map(([key, label, suffix]) => (
              <label className="field" key={key}>
                <span>{label} <small>/ 100 {unit}</small></span>
                <div className="input-suffix">
                  <input type="number" min="0" step="any" value={per100[key]} onChange={(event) => updateNutrition(key, event.target.value)} />
                  <span>{suffix}</span>
                </div>
              </label>
            ))}
          </div>
          <div className="nutrition-preview">
            <div><strong>{formatNumber(Math.round(preview.calories))}</strong><span>kcal</span></div>
            <div><strong>{formatNumber(preview.protein, 1)}g</strong><span>protein</span></div>
            <div><strong>{formatNumber(preview.carbs, 1)}g</strong><span>carbs</span></div>
            <div><strong>{formatNumber(preview.fat, 1)}g</strong><span>fat</span></div>
          </div>
          {caloriesEstimated && <p className="field-hint estimate-hint">Calories are estimated from protein, carbs, and fat.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : entry ? 'Save changes' : 'Add to log'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

function App() {
  const [selectedDate, setSelectedDate] = useState(localDate(new Date()))
  const [theme, setTheme] = useState<Theme>(readThemePreference)
  const [dialog, setDialog] = useState<{ entry?: FoodLogEntry; food?: FoodRecord; meal?: Meal } | null>(null)
  const [foodPickerMeal, setFoodPickerMeal] = useState<Meal | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [customFoodEditor, setCustomFoodEditor] = useState<{ food?: FoodRecord; fromPicker: boolean } | null>(null)
  const [catalogReady, setCatalogReady] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const foods = useLiveQuery(() => database.foods.toArray(), [], [])
  const entries = useLiveQuery(
    () => database.logs.where('date').equals(selectedDate).toArray(),
    [selectedDate],
    [],
  )
  const targets = useLiveQuery(
    async () => (await database.settings.get('daily')) ?? DEFAULT_TARGETS,
    [],
    DEFAULT_TARGETS,
  )
  const totals = useMemo(() => sumNutrition(entries.map((entry) => entry.nutrition)), [entries])
  const customFoods = useMemo(() => foods.filter((food) => food.origin === 'custom'), [foods])
  const isToday = selectedDate === localDate(new Date())

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#0b1220' : '#f3f6fb',
    )
    try {
      window.localStorage.setItem('macro-tracker-theme', theme)
    } catch (error) {
      console.warn('Could not save the theme preference.', error)
    }
  }, [theme])

  useEffect(() => {
    let active = true
    initializeStarterFoods()
      .then(() => {
        if (active) setCatalogReady(true)
      })
      .catch(() => {
        if (active) setCatalogError('Could not load the built-in food list. Your existing foods and logs are unchanged.')
      })

    return () => {
      active = false
    }
  }, [])

  function changeDate(offset: number) {
    const date = new Date(`${selectedDate}T12:00:00`)
    date.setDate(date.getDate() + offset)
    setSelectedDate(localDate(date))
  }

  async function updateTargets(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const nextTargets: DailyTargets = {
      id: 'daily',
      calories: Number(formData.get('calories')),
      protein: Number(formData.get('protein')),
      carbs: Number(formData.get('carbs')),
      fat: Number(formData.get('fat')),
      defaultMeal: formData.get('defaultMeal') as Meal,
    }
    setSettingsError('')
    try {
      await database.settings.put(nextTargets)
      setSettingsOpen(false)
    } catch {
      setSettingsError('Could not save settings. Please try again.')
    }
  }

  async function deleteEntry(id: string) {
    try {
      await database.logs.delete(id)
    } catch {
      window.alert('Could not delete this entry. Please try again.')
    }
  }

  async function copyEntry(entry: FoodLogEntry, meal: Meal) {
    try {
      await database.logs.add({ ...entry, id: createId(), meal, createdAt: Date.now() })
    } catch {
      window.alert('Could not copy this entry. Please try again.')
    }
  }

  async function moveEntry(entry: FoodLogEntry, meal: Meal) {
    if (entry.meal === meal) return
    try {
      await database.logs.update(entry.id, { meal })
    } catch {
      window.alert('Could not move this entry. Please try again.')
    }
  }

  async function saveCustomFood(food: FoodRecord) {
    await database.foods.put(food)
    if (customFoodEditor?.fromPicker && foodPickerMeal) {
      setDialog({ meal: foodPickerMeal, food })
      setFoodPickerMeal(null)
    }
  }

  async function deleteCustomFood(food: FoodRecord) {
    if (!window.confirm(`Delete "${food.name}" from your custom foods? Existing food log entries will be kept.`)) return
    try {
      await database.foods.delete(food.id)
    } catch {
      window.alert('Could not delete this custom food. Please try again.')
    }
  }

  async function resetTodayLog() {
    await database.logs.where('date').equals(localDate(new Date())).delete()
  }

  async function clearUserData() {
    await database.transaction('rw', database.logs, database.foods, database.settings, async () => {
      await database.logs.clear()
      await database.settings.clear()
      const userFoodIds = (await database.foods.toArray())
        .filter((food) => food.origin === 'custom' || food.origin === 'imported')
        .map((food) => food.id)
      if (userFoodIds.length > 0) await database.foods.bulkDelete(userFoodIds)
    })
  }

  function chooseFood(food: FoodRecord) {
    if (foodPickerMeal) {
      setDialog({ meal: foodPickerMeal, food })
    }
    setFoodPickerMeal(null)
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Macro Tracker home">
          <span className="brand-mark">m</span>
          <span>macro<span className="brand-light">track</span></span>
        </a>
        <div className="topbar-actions">
          <button
            className="theme-toggle"
            type="button"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            aria-pressed={theme === 'light'}
            onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
          >
            <svg className="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
              {theme === 'dark'
                ? <><circle cx="12" cy="12" r="3.5" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>
                : <path d="M20.2 15.1A8.3 8.3 0 0 1 8.9 3.8 8.6 8.6 0 1 0 20.2 15.1Z" />}
            </svg>
            <span>{theme === 'dark' ? 'Light' : 'Dark'} theme</span>
          </button>
          <button className="settings-button" type="button" onClick={() => setSettingsOpen(true)}>
            <span className="settings-dot" aria-hidden="true">⚙</span>
            <span>Settings</span>
          </button>
        </div>
      </header>

      <div className="dashboard">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">YOUR DAILY CHECK-IN</p>
            <h1>{isToday ? 'Today, made simple.' : 'Your daily overview.'}</h1>
            <p className="date-label">{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          </div>
          <div className="date-controls" aria-label="Choose log date">
            <button className="date-arrow" type="button" onClick={() => changeDate(-1)} aria-label="Previous day">←</button>
            <input type="date" value={selectedDate} max={localDate(new Date())} onChange={(event) => event.target.value && setSelectedDate(event.target.value)} aria-label="Selected date" />
            <button className="date-arrow" type="button" onClick={() => changeDate(1)} disabled={isToday} aria-label="Next day">→</button>
          </div>
        </section>

        <section className="summary-card" aria-label="Daily nutrition progress">
          <div className="calorie-summary">
            <div className="summary-topline">
              <span className="section-label">CALORIES</span>
              <span className="target-label">DAILY GOAL <strong>{formatNumber(targets.calories)}</strong></span>
            </div>
            <div className="calorie-count"><strong>{formatNumber(Math.round(totals.calories))}</strong><span>kcal eaten</span></div>
            <div className="calorie-track" role="progressbar" aria-label="Calorie goal progress" aria-valuenow={Math.round(totals.calories)} aria-valuemin={0} aria-valuemax={targets.calories}>
              <div className="calorie-fill" style={{ width: `${Math.min(100, targets.calories > 0 ? totals.calories / targets.calories * 100 : 0)}%` }} />
            </div>
            <div className="calorie-foot"><span>{formatNumber(Math.round(totals.calories / Math.max(targets.calories, 1) * 100))}% of daily goal</span><strong>{formatNumber(Math.round(targets.calories - totals.calories))} kcal remaining</strong></div>
          </div>
          <div className="macro-summary">
            <MacroProgress label="Protein" value={totals.protein} target={targets.protein} tone="protein" />
            <MacroProgress label="Carbs" value={totals.carbs} target={targets.carbs} tone="carbs" />
            <MacroProgress label="Fat" value={totals.fat} target={targets.fat} tone="fat" />
          </div>
        </section>

        <section className="food-log-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">KEEP YOUR MOMENTUM</p>
              <h2>Food log</h2>
            </div>
            <button className="button button-primary add-main" type="button" onClick={() => setFoodPickerMeal(targets.defaultMeal)}>
              <span aria-hidden="true">+</span> Add food
            </button>
          </div>
          <div className="meal-list">
            {MEALS.map((meal) => {
              const mealEntries = entries.filter((entry) => entry.meal === meal)
              const mealTotals = sumNutrition(mealEntries.map((entry) => entry.nutrition))
              return (
                <section className="meal-card" key={meal}>
                  <div className="meal-heading">
                    <div className="meal-title-wrap">
                      <span className={`meal-marker marker-${meal.toLowerCase()}`} aria-hidden="true" />
                      <h3>{meal}</h3>
                      <span className="meal-calories">{formatNumber(Math.round(mealTotals.calories))} kcal</span>
                    </div>
                    <button className="text-button" type="button" onClick={() => setFoodPickerMeal(meal)}>+ Add food</button>
                  </div>
                  {mealEntries.length === 0 ? (
                    <p className="empty-meal">Nothing logged yet</p>
                  ) : (
                    <div className="entry-list">
                      {mealEntries.map((entry) => (
                        <article className="food-entry" key={entry.id}>
                          <div className="entry-main">
                            <strong>{entry.foodName}</strong>
                            <span>{formatNumber(entry.quantity, 1)} {entry.measurementType === 'solid' ? 'g' : 'ml'} · {formatNumber(entry.servings, 1)} {entry.servings === 1 ? 'serving' : 'servings'}</span>
                          </div>
                          <div className="entry-macros">
                            <strong>{formatNumber(Math.round(entry.nutrition.calories))} <small>kcal</small></strong>
                            <span className="entry-macro-pills">
                              <span className="protein-value">P {formatNumber(entry.nutrition.protein, 1)}g</span>
                              <span className="carbs-value">C {formatNumber(entry.nutrition.carbs, 1)}g</span>
                              <span className="fat-value">F {formatNumber(entry.nutrition.fat, 1)}g</span>
                            </span>
                            {entry.caloriesEstimated && <small className="estimate-hint">Estimated calories</small>}
                          </div>
                          <div className="entry-actions">
                            <button type="button" onClick={() => setDialog({ entry })} aria-label={`Edit ${entry.foodName}`}>Edit</button>
                            <label className="sr-only" htmlFor={`move-${entry.id}`}>{`Move ${entry.foodName}`}</label>
                            <select id={`move-${entry.id}`} value={meal} onChange={(event) => moveEntry(entry, event.target.value as Meal)} aria-label={`Move ${entry.foodName} to another meal`}>
                              {MEALS.map((option) => <option key={option}>{option}</option>)}
                            </select>
                            <details className="more-actions">
                              <summary aria-label={`More actions for ${entry.foodName}`}>···</summary>
                              <div className="more-menu">
                                <span>Copy to</span>
                                {MEALS.filter((option) => option !== meal).map((option) => <button key={option} type="button" onClick={() => copyEntry(entry, option)}>{option}</button>)}
                                <button className="delete-action" type="button" onClick={() => deleteEntry(entry.id)}>Delete</button>
                              </div>
                            </details>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {mealEntries.length > 0 && (
                    <div className="meal-macro-line">Protein {formatNumber(mealTotals.protein, 1)}g <span>·</span> Carbs {formatNumber(mealTotals.carbs, 1)}g <span>·</span> Fat {formatNumber(mealTotals.fat, 1)}g</div>
                  )}
                </section>
              )
            })}
          </div>
        </section>
        <footer className="footer-note">Your progress, your pace. <span>Stored privately on this device.</span></footer>
      </div>

      {dialog && (
        <EntryForm
          date={selectedDate}
          initialMeal={dialog.meal ?? targets.defaultMeal}
          entry={dialog.entry}
          food={dialog.food}
          onClose={() => setDialog(null)}
        />
      )}
      {foodPickerMeal && (
        <FoodPicker
          foods={foods}
          meal={foodPickerMeal}
          loading={!catalogReady && !catalogError}
          error={catalogError}
          onChoose={chooseFood}
          onQuickAdd={() => {
            setDialog({ meal: foodPickerMeal })
            setFoodPickerMeal(null)
          }}
          onCreateCustom={() => setCustomFoodEditor({ fromPicker: true })}
          onClose={() => setFoodPickerMeal(null)}
        />
      )}
      {settingsOpen && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false)
        }}>
          <section className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div className="dialog-heading">
              <div><p className="eyebrow">MAKE IT YOURS</p><h2 id="settings-title">Daily targets</h2></div>
              <button className="icon-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings">×</button>
            </div>
            <p className="settings-intro">Set the goals you want to work toward. You can change them any time.</p>
            <form
              key={`${targets.calories}-${targets.protein}-${targets.carbs}-${targets.fat}-${targets.defaultMeal}`}
              onSubmit={updateTargets}
            >
              <label className="field"><span>Calories <small>kcal per day</small></span><input name="calories" type="number" min="1" step="1" required defaultValue={targets.calories} /></label>
              <div className="form-grid">
                <label className="field"><span>Protein <small>g per day</small></span><input name="protein" type="number" min="1" step="1" required defaultValue={targets.protein} /></label>
                <label className="field"><span>Carbs <small>g per day</small></span><input name="carbs" type="number" min="1" step="1" required defaultValue={targets.carbs} /></label>
              </div>
              <label className="field"><span>Fat <small>g per day</small></span><input name="fat" type="number" min="1" step="1" required defaultValue={targets.fat} /></label>
              <label className="field"><span>Default meal for quick add</span><select name="defaultMeal" defaultValue={targets.defaultMeal}>{MEALS.map((meal) => <option key={meal}>{meal}</option>)}</select></label>
              {settingsError && <p className="form-error" role="alert">{settingsError}</p>}
              <div className="dialog-actions"><button type="button" className="button button-quiet" onClick={() => setSettingsOpen(false)}>Cancel</button><button type="submit" className="button button-primary">Save targets</button></div>
            </form>
            <CustomFoodLibrary
              foods={customFoods}
              onCreate={() => setCustomFoodEditor({ fromPicker: false })}
              onEdit={(food) => setCustomFoodEditor({ food, fromPicker: false })}
              onDelete={deleteCustomFood}
            />
            <DataManagement
              foods={foods}
              theme={theme}
              onThemeChange={setTheme}
              onResetToday={resetTodayLog}
              onClearUserData={clearUserData}
            />
          </section>
        </div>
      )}
      {customFoodEditor && (
        <CustomFoodForm
          food={customFoodEditor.food}
          onSave={saveCustomFood}
          onClose={() => setCustomFoodEditor(null)}
        />
      )}
    </main>
  )
}

interface MacroProgressProps {
  label: string
  value: number
  target: number
  tone: 'protein' | 'carbs' | 'fat'
}

function MacroProgress({ label, value, target, tone }: MacroProgressProps) {
  const percentage = target > 0 ? Math.min(100, (value / target) * 100) : 0
  return (
    <div className="macro-item">
      <div className="macro-label"><span>{label}</span><strong>{formatNumber(value, 1)} <small>/ {formatNumber(target)}g</small></strong></div>
      <div className={`macro-track macro-${tone}`} role="progressbar" aria-label={`${label} progress`} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={target}>
        <div className="macro-fill" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  )
}

export default App
