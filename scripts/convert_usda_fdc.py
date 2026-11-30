#!/usr/bin/env python3
"""Convert USDA Foundation Foods and SR Legacy CSV releases for Macro Tracker."""

from __future__ import annotations

import argparse
import csv
import sys
import unicodedata
from pathlib import Path
from typing import Dict, Iterable, List, Mapping, MutableMapping, Optional, Sequence, Set, Tuple


ROOT = Path(__file__).resolve().parents[1]
FOUNDATION_DEFAULT = ROOT / "usda-data" / "FoodData_Central_foundation_food_csv_2026-10-29"
SR_LEGACY_DEFAULT = ROOT / "usda-data" / "FoodData_Central_sr_legacy_food_csv_2018-04"
OUTPUT_DEFAULT = ROOT / "usda-data" / "converted"

CORE_NUTRIENTS = {"1003", "1004", "1005"}
OPTIONAL_NUTRIENTS = {
    "1079": "fiber_g",
    "2000": "sugars_g",
    "1258": "saturated_fat_g",
    "1093": "sodium_mg",
    "1092": "potassium_mg",
}
FOUNDATION_ENERGY_PRIORITY = ("2048", "2047", "1008")
SR_LEGACY_ENERGY_PRIORITY = ("1008",)
NUTRIENT_METADATA = {
    "1003": ({"Protein"}, "G"),
    "1004": ({"Total lipid (fat)"}, "G"),
    "1005": ({"Carbohydrate, by difference"}, "G"),
    "1008": ({"Energy"}, "KCAL"),
    "1079": ({"Fiber, total dietary"}, "G"),
    "1092": ({"Potassium, K"}, "MG"),
    "1093": ({"Sodium, Na"}, "MG"),
    "1258": ({"Fatty acids, total saturated"}, "G"),
    "2000": ({"Total Sugars", "Sugars, Total"}, "G"),
    "2047": ({"Energy (Atwater General Factors)"}, "KCAL"),
    "2048": ({"Energy (Atwater Specific Factors)"}, "KCAL"),
}
OUTPUT_FIELDS = [
    "id",
    "fdc_id",
    "food_name",
    "category",
    "measurement_type",
    "nutrition_basis",
    "calories",
    "protein",
    "carbs",
    "fat",
    "fiber_g",
    "sugars_g",
    "saturated_fat_g",
    "sodium_mg",
    "potassium_mg",
    "calories_estimated",
    "source",
    "source_url",
    "license",
]


class ConversionError(Exception):
    """Raised when an input release is incomplete or internally inconsistent."""


def open_csv(path: Path):
    try:
        return path.open("r", encoding="utf-8-sig", newline="")
    except OSError as error:
        raise ConversionError(f"Cannot open required USDA file: {path}") from error


def require_files(directory: Path, names: Sequence[str]) -> None:
    if not directory.is_dir():
        raise ConversionError(f"USDA dataset directory does not exist: {directory}")
    missing = [name for name in names if not (directory / name).is_file()]
    if missing:
        raise ConversionError(
            f"{directory} is missing required file(s): {', '.join(missing)}"
        )


def read_categories(directory: Path) -> Dict[str, str]:
    categories: Dict[str, str] = {}
    with open_csv(directory / "food_category.csv") as handle:
        reader = csv.DictReader(handle)
        if not {"id", "description"}.issubset(reader.fieldnames or []):
            raise ConversionError("food_category.csv must contain id and description columns.")
        for row in reader:
            category_id = (row.get("id") or "").strip()
            description = (row.get("description") or "").strip()
            if category_id and description:
                categories[category_id] = description
    return categories


def verify_nutrient_definitions(directory: Path) -> None:
    definitions: Dict[str, Tuple[str, str]] = {}
    with open_csv(directory / "nutrient.csv") as handle:
        reader = csv.DictReader(handle)
        if not {"id", "name", "unit_name"}.issubset(reader.fieldnames or []):
            raise ConversionError("nutrient.csv must contain id, name, and unit_name columns.")
        for row in reader:
            nutrient_id = (row.get("id") or "").strip()
            if nutrient_id in NUTRIENT_METADATA:
                definitions[nutrient_id] = (
                    (row.get("name") or "").strip(),
                    (row.get("unit_name") or "").strip().upper(),
                )

    for nutrient_id, (expected_names, expected_unit) in NUTRIENT_METADATA.items():
        actual = definitions.get(nutrient_id)
        if actual is None:
            raise ConversionError(
                f"nutrient.csv has no definition for required nutrient ID {nutrient_id}."
            )
        if actual[0] not in expected_names or actual[1] != expected_unit:
            raise ConversionError(
                f"Unexpected nutrient definition for ID {nutrient_id}: "
                f"{actual[0]!r} ({actual[1]}), expected {sorted(expected_names)} "
                f"({expected_unit})."
            )


def load_foods(
    directory: Path,
    data_type: str,
    dataset_key: str,
    categories: Mapping[str, str],
) -> Dict[str, MutableMapping[str, object]]:
    foods: Dict[str, MutableMapping[str, object]] = {}
    with open_csv(directory / "food.csv") as handle:
        reader = csv.DictReader(handle)
        required = {"fdc_id", "data_type", "description", "food_category_id"}
        if not required.issubset(reader.fieldnames or []):
            raise ConversionError(
                "food.csv must contain fdc_id, data_type, description, and food_category_id."
            )
        for row in reader:
            if (row.get("data_type") or "").strip().casefold() != data_type:
                continue
            fdc_id = (row.get("fdc_id") or "").strip()
            name = (row.get("description") or "").strip()
            if not fdc_id or not name:
                continue
            if fdc_id in foods:
                raise ConversionError(
                    f"food.csv contains duplicate FDC ID {fdc_id} for {dataset_key}."
                )
            category_id = (row.get("food_category_id") or "").strip()
            foods[fdc_id] = {
                "fdc_id": fdc_id,
                "name": name,
                "category": categories.get(category_id, "Uncategorized"),
                "dataset": dataset_key,
                "nutrients": {},
            }
    return foods


def add_nutrients(directory: Path, foods: MutableMapping[str, MutableMapping[str, object]]) -> int:
    selected_ids = set(foods)
    invalid_food_ids: Set[str] = set()
    wanted_nutrients = CORE_NUTRIENTS | set(OPTIONAL_NUTRIENTS) | {
        "1008",
        "2047",
        "2048",
    }
    with open_csv(directory / "food_nutrient.csv") as handle:
        reader = csv.DictReader(handle)
        required = {"fdc_id", "nutrient_id", "amount"}
        if not required.issubset(reader.fieldnames or []):
            raise ConversionError(
                "food_nutrient.csv must contain fdc_id, nutrient_id, and amount columns."
            )
        for row in reader:
            fdc_id = (row.get("fdc_id") or "").strip()
            nutrient_id = (row.get("nutrient_id") or "").strip()
            amount = (row.get("amount") or "").strip()
            if fdc_id not in selected_ids or nutrient_id not in wanted_nutrients or not amount:
                continue
            try:
                numeric_amount = float(amount)
            except ValueError as error:
                raise ConversionError(
                    f"Non-numeric amount for nutrient {nutrient_id}, FDC ID {fdc_id}: {amount!r}."
                ) from error
            if numeric_amount < 0:
                invalid_food_ids.add(fdc_id)
                foods[fdc_id]["invalid_nutrient"] = True
                continue

            nutrient_values = foods[fdc_id]["nutrients"]
            assert isinstance(nutrient_values, dict)
            previous = nutrient_values.get(nutrient_id)
            if previous is not None and previous != amount:
                raise ConversionError(
                    f"Conflicting duplicate nutrient rows for nutrient {nutrient_id}, "
                    f"FDC ID {fdc_id}: {previous!r} and {amount!r}."
                )
            nutrient_values[nutrient_id] = amount
    return len(invalid_food_ids)


def energy_nutrient_id(food: Mapping[str, object]) -> Optional[str]:
    nutrients = food["nutrients"]
    assert isinstance(nutrients, dict)
    priority = (
        FOUNDATION_ENERGY_PRIORITY
        if food["dataset"] == "foundation"
        else SR_LEGACY_ENERGY_PRIORITY
    )
    return next((nutrient_id for nutrient_id in priority if nutrient_id in nutrients), None)


def has_core_nutrition(food: Mapping[str, object]) -> bool:
    if food.get("invalid_nutrient"):
        return False
    nutrients = food["nutrients"]
    assert isinstance(nutrients, dict)
    return energy_nutrient_id(food) is not None and CORE_NUTRIENTS.issubset(nutrients)


def duplicate_key(food: Mapping[str, object]) -> str:
    name = unicodedata.normalize("NFKC", str(food["name"]))
    name = " ".join(name.split()).casefold()
    return name


def complete_foods(
    foods: Mapping[str, MutableMapping[str, object]],
) -> Tuple[List[MutableMapping[str, object]], int]:
    complete = [food for food in foods.values() if has_core_nutrition(food)]
    skipped_missing = len(foods) - len(complete)
    return sorted(complete, key=lambda food: (str(food["name"]).casefold(), int(str(food["fdc_id"])))), skipped_missing


def write_dataset(
    output_path: Path,
    foods: Iterable[Mapping[str, object]],
    dataset_label: str,
    release: str,
    existing_names: Set[str],
) -> Tuple[int, int]:
    written = 0
    duplicate_count = 0
    with output_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=OUTPUT_FIELDS, extrasaction="ignore")
        writer.writeheader()
        for food in foods:
            key = duplicate_key(food)
            if key in existing_names:
                duplicate_count += 1
                continue

            nutrients = food["nutrients"]
            assert isinstance(nutrients, dict)
            selected_energy = energy_nutrient_id(food)
            if selected_energy is None:
                continue
            fdc_id = str(food["fdc_id"])
            source = f"USDA FoodData Central {dataset_label} ({release}; FDC {fdc_id})"
            row: Dict[str, object] = {
                "id": f"usda-{food['dataset']}-{fdc_id}",
                "fdc_id": fdc_id,
                "food_name": food["name"],
                "category": food["category"],
                "measurement_type": "solid",
                "nutrition_basis": "per100g",
                "calories": nutrients[selected_energy],
                "protein": nutrients["1003"],
                "carbs": nutrients["1005"],
                "fat": nutrients["1004"],
                "calories_estimated": "false",
                "source": source,
                "source_url": f"https://fdc.nal.usda.gov/food-details/{fdc_id}/nutrients",
                "license": "CC0 1.0 Universal (USDA FoodData Central)",
            }
            for nutrient_id, output_name in OPTIONAL_NUTRIENTS.items():
                row[output_name] = nutrients.get(nutrient_id, "")
            writer.writerow(row)
            existing_names.add(key)
            written += 1
    return written, duplicate_count


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Stream USDA Foundation Foods and SR Legacy CSVs into app-importable CSV files."
    )
    parser.add_argument("--foundation-dir", type=Path, default=FOUNDATION_DEFAULT)
    parser.add_argument("--sr-legacy-dir", type=Path, default=SR_LEGACY_DEFAULT)
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DEFAULT)
    return parser.parse_args()


def convert(arguments: argparse.Namespace) -> None:
    require_files(
        arguments.foundation_dir,
        ("food.csv", "food_category.csv", "food_nutrient.csv", "nutrient.csv"),
    )
    require_files(
        arguments.sr_legacy_dir,
        ("food.csv", "food_category.csv", "food_nutrient.csv", "nutrient.csv"),
    )
    verify_nutrient_definitions(arguments.foundation_dir)
    verify_nutrient_definitions(arguments.sr_legacy_dir)

    foundation = load_foods(
        arguments.foundation_dir,
        "foundation_food",
        "foundation",
        read_categories(arguments.foundation_dir),
    )
    sr_legacy = load_foods(
        arguments.sr_legacy_dir,
        "sr_legacy_food",
        "sr-legacy",
        read_categories(arguments.sr_legacy_dir),
    )
    if not foundation:
        raise ConversionError("No data_type=foundation_food records were found in food.csv.")
    if not sr_legacy:
        raise ConversionError("No data_type=sr_legacy_food records were found in food.csv.")

    # Keep only selected food records and their target nutrient values in memory.
    foundation_invalid = add_nutrients(arguments.foundation_dir, foundation)
    sr_legacy_invalid = add_nutrients(arguments.sr_legacy_dir, sr_legacy)
    foundation_complete, foundation_missing = complete_foods(foundation)
    sr_legacy_complete, sr_legacy_missing = complete_foods(sr_legacy)

    arguments.output_dir.mkdir(parents=True, exist_ok=True)
    foundation_path = arguments.output_dir / "foundation-foods.csv"
    sr_legacy_path = arguments.output_dir / "sr-legacy-foods.csv"
    foundation_release = arguments.foundation_dir.name.rsplit("_", 1)[-1]
    sr_legacy_release = "2018-04"

    names_written: Set[str] = set()
    foundation_written, foundation_duplicates = write_dataset(
        foundation_path,
        foundation_complete,
        "Foundation Foods",
        foundation_release,
        names_written,
    )
    sr_legacy_written, sr_legacy_duplicates = write_dataset(
        sr_legacy_path,
        sr_legacy_complete,
        "SR Legacy",
        sr_legacy_release,
        names_written,
    )

    print(f"Foundation Foods: {len(foundation)} source records; {foundation_written} written; "
          f"{foundation_missing} missing required nutrition or containing negative nutrient values "
          f"({foundation_invalid} with negative values); "
          f"{foundation_duplicates} duplicate name(s) removed.")
    print(f"SR Legacy: {len(sr_legacy)} source records; {sr_legacy_written} written; "
          f"{sr_legacy_missing} missing required nutrition or containing negative nutrient values "
          f"({sr_legacy_invalid} with negative values); "
          f"{sr_legacy_duplicates} duplicate name(s) removed.")
    print(f"Output directory: {arguments.output_dir}")
    print(f"Files: {foundation_path.name}, {sr_legacy_path.name}")


def main() -> int:
    try:
        convert(parse_arguments())
    except ConversionError as error:
        print(f"USDA conversion failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
