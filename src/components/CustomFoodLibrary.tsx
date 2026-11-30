import type { FoodRecord } from '../domain/models'

interface CustomFoodLibraryProps {
  foods: FoodRecord[]
  onCreate: () => void
  onEdit: (food: FoodRecord) => void
  onDelete: (food: FoodRecord) => void
}

function caloriesPer100(food: FoodRecord): number {
  return Math.round(food.nutrition.calories)
}

export default function CustomFoodLibrary({ foods, onCreate, onEdit, onDelete }: CustomFoodLibraryProps) {
  return (
    <section className="custom-food-library" aria-labelledby="custom-food-library-title">
      <div className="library-heading">
        <div>
          <h3 id="custom-food-library-title">Custom foods</h3>
          <p>Save foods you use often. They stay on this device.</p>
        </div>
        <button className="button button-quiet" type="button" onClick={onCreate}>+ Create</button>
      </div>
      {foods.length === 0 ? (
        <p className="custom-food-empty">No custom foods yet.</p>
      ) : (
        <ul className="custom-food-list">
          {foods.map((food) => (
            <li key={food.id}>
              <span className="custom-food-summary">
                <strong>{food.name}</strong>
                <small>{food.brand ? `${food.brand} · ` : ''}{caloriesPer100(food)} kcal per 100 {food.measurementType === 'solid' ? 'g' : 'ml'}</small>
              </span>
              <span className="custom-food-actions">
                <button type="button" onClick={() => onEdit(food)}>Edit</button>
                <button className="delete-action" type="button" onClick={() => onDelete(food)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
