import { useState, type FormEvent } from 'react'
import type { FoodRecord, MeasurementType, Nutrition } from '../domain/models'

interface CustomFoodFormProps {
  food?: FoodRecord
  onSave: (food: FoodRecord) => Promise<void>
  onClose: () => void
}

function createId(): string {
  return `custom-${crypto.randomUUID()}`
}

export default function CustomFoodForm({ food, onSave, onClose }: CustomFoodFormProps) {
  const [name, setName] = useState(food?.name ?? '')
  const [brand, setBrand] = useState(food?.brand ?? '')
  const [measurementType, setMeasurementType] = useState<MeasurementType>(food?.measurementType ?? 'solid')
  const [servingSize, setServingSize] = useState(food?.originalServingSize ?? 100)
  const [protein, setProtein] = useState(food ? food.nutrition.protein * (food.originalServingSize ?? 100) / 100 : 0)
  const [carbs, setCarbs] = useState(food ? food.nutrition.carbs * (food.originalServingSize ?? 100) / 100 : 0)
  const [fat, setFat] = useState(food ? food.nutrition.fat * (food.originalServingSize ?? 100) / 100 : 0)
  const [calories, setCalories] = useState<string>(
    food && !food.caloriesEstimated
      ? String(food.nutrition.calories * (food.originalServingSize ?? 100) / 100)
      : '',
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const servingCalories = calories === ''
    ? protein * 4 + carbs * 4 + fat * 9
    : Number(calories)
  const factor = 100 / servingSize
  const unit = measurementType === 'solid' ? 'g' : 'ml'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Enter a food name before saving.')
      return
    }
    setError('')
    setSaving(true)

    const record: FoodRecord = {
      id: food?.id ?? createId(),
      name: name.trim(),
      ...(brand.trim() ? { brand: brand.trim() } : {}),
      category: 'Custom foods',
      measurementType,
      nutritionBasis: measurementType === 'solid' ? 'per100g' : 'per100ml',
      nutrition: {
        calories: servingCalories * factor,
        protein: protein * factor,
        carbs: carbs * factor,
        fat: fat * factor,
      } satisfies Nutrition,
      originalServingSize: servingSize,
      originalServingUnit: unit,
      origin: 'custom',
      caloriesEstimated: calories === '',
      source: 'Custom food',
    }

    try {
      await onSave(record)
      onClose()
    } catch {
      setError('Could not save this custom food. Your existing foods have not changed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop custom-food-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="custom-food-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">{food ? 'PERSONAL FOOD LIBRARY' : 'SAVE FOR NEXT TIME'}</p>
            <h2 id="custom-food-title">{food ? 'Edit custom food' : 'Create custom food'}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close custom food form">×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <label className="field">
            <span>Food name</span>
            <input autoFocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. My plant protein" />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Brand <small>optional</small></span>
              <input maxLength={80} value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Brand name" />
            </label>
            <label className="field">
              <span>Measure</span>
              <select value={measurementType} onChange={(event) => setMeasurementType(event.target.value as MeasurementType)}>
                <option value="solid">Grams (g)</option>
                <option value="liquid">Millilitres (ml)</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span>Label serving size ({unit})</span>
            <input type="number" min="0.1" step="any" required value={servingSize} onChange={(event) => setServingSize(Number(event.target.value))} />
          </label>
          <p className="field-hint">Enter the nutrition shown on the package for this serving. Values are saved per 100 {unit}.</p>
          <div className="nutrition-inputs">
            <label className="field">
              <span>Protein <small>/ serving, g</small></span>
              <input type="number" min="0" step="any" required value={protein} onChange={(event) => setProtein(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Carbs <small>/ serving, g</small></span>
              <input type="number" min="0" step="any" required value={carbs} onChange={(event) => setCarbs(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Fat <small>/ serving, g</small></span>
              <input type="number" min="0" step="any" required value={fat} onChange={(event) => setFat(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Calories <small>/ serving, kcal</small></span>
              <input type="number" min="0" step="any" value={calories} onChange={(event) => setCalories(event.target.value)} placeholder="Calculate from macros" />
            </label>
          </div>
          <p className="field-hint" aria-live="polite">
            {calories === ''
              ? `Estimated calories: ${Math.round(servingCalories)} kcal per serving (4/4/9 calculation).`
              : `Using supplied calories: ${Math.round(servingCalories)} kcal per serving.`}
          </p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving || !Number.isFinite(factor)}>
              {saving ? 'Saving…' : food ? 'Save changes' : 'Save custom food'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
