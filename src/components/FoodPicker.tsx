import { useMemo, useState } from 'react'
import { searchFoods } from '../domain/foodSearch'
import type { FoodRecord, Meal } from '../domain/models'

interface FoodPickerProps {
  foods: FoodRecord[]
  meal: Meal
  loading: boolean
  error: string
  onChoose: (food: FoodRecord) => void
  onQuickAdd: () => void
  onCreateCustom: () => void
  onClose: () => void
}

function displayNumber(value: number, decimals: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: decimals }).format(value)
}

export default function FoodPicker({
  foods,
  meal,
  loading,
  error,
  onChoose,
  onQuickAdd,
  onCreateCustom,
  onClose,
}: FoodPickerProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [visibleCount, setVisibleCount] = useState(80)
  const categories = useMemo(
    () => [...new Set(foods.map((food) => food.category))].sort((a, b) => a.localeCompare(b)),
    [foods],
  )
  const matches = useMemo(
    () => searchFoods(foods, query, category),
    [foods, query, category],
  )
  const results = matches.slice(0, visibleCount)

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="dialog food-picker" role="dialog" aria-modal="true" aria-labelledby="food-picker-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">ADD TO {meal.toUpperCase()}</p>
            <h2 id="food-picker-title">Find a food</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close food search">×</button>
        </div>
        <div className="food-search-controls">
          <label className="field search-field">
            <span className="sr-only">Search foods</span>
            <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.4" />
              <path d="m16 16 4.2 4.2" />
            </svg>
            <input autoFocus type="search" value={query} onChange={(event) => {
              setVisibleCount(80)
              setQuery(event.target.value)
            }} placeholder="Search foods, brands, or protein…" />
          </label>
          <label className="field category-field">
            <span className="sr-only">Filter by category</span>
            <select value={category} onChange={(event) => {
              setVisibleCount(80)
              setCategory(event.target.value)
            }} aria-label="Filter by category">
              <option value="">All categories</option>
              {categories.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
        </div>
        <div className="search-result-heading">
          <span>{loading ? 'Preparing built-in foods…' : `${matches.length} ${matches.length === 1 ? 'food' : 'foods'}`}</span>
          <span>Nutrition per 100 g/ml</span>
        </div>
        {error ? (
          <p className="catalog-message form-error" role="alert">{error}</p>
        ) : loading ? (
          <p className="catalog-message">Loading the built-in food list…</p>
        ) : results.length === 0 ? (
          <p className="catalog-message">No matching foods. Try another search or use Quick add.</p>
        ) : (
          <div className="food-results" aria-label="Food search results">
            {results.map((food) => {
              const unit = food.nutritionBasis === 'per100ml' ? 'ml' : 'g'
              return (
                <button className="food-result" type="button" key={food.id} onClick={() => onChoose(food)}>
                  <span className="food-result-heading">
                    <span className="food-result-name">{food.name}{food.brand ? <small>{food.brand}</small> : null}</span>
                    <span className="food-category">{food.category}</span>
                  </span>
                  <span className="food-result-nutrition">
                    <strong>{displayNumber(Math.round(food.nutrition.calories), 0)} <small>kcal</small></strong>
                    <span className="food-result-macros">
                      <span className="protein-value">P {displayNumber(food.nutrition.protein, 1)}g</span>
                      <span className="carbs-value">C {displayNumber(food.nutrition.carbs, 1)}g</span>
                      <span className="fat-value">F {displayNumber(food.nutrition.fat, 1)}g</span>
                    </span>
                    <span>per 100 {unit}</span>
                  </span>
                  <span className="food-result-source">{food.source}</span>
                  {food.caloriesEstimated && <span className="food-estimate-note">Estimated calories</span>}
                </button>
              )
            })}
          </div>
        )}
        {!error && matches.length > visibleCount && (
          <button className="button button-quiet show-more-foods" type="button" onClick={() => setVisibleCount((count) => count + 80)}>
            Show more foods ({matches.length - visibleCount} remaining)
          </button>
        )}
        <div className="food-picker-footer">
          <span>Can't find it?</span>
          <div className="food-picker-footer-actions">
            <button className="text-button" type="button" onClick={onQuickAdd}>Quick add</button>
            <button className="text-button" type="button" onClick={onCreateCustom}>Save custom food</button>
          </div>
        </div>
      </section>
    </div>
  )
}
