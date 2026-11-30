# USDA FoodData Central conversion

This folder contains a converter for the USDA FoodData Central Foundation Foods and SR Legacy CSV releases. It creates CSV files accepted by the app's existing food database importer. Conversion is a separate step; the generated foods are **not** imported into the app automatically.

The original USDA download folders are read-only inputs. The converter reads their CSV files and writes only to `usda-data\converted\`.

## Nutrient mapping

The converter checks the nutrient IDs against each release's `nutrient.csv` before processing:

| USDA nutrient ID | USDA nutrient | Unit | App CSV column |
| --- | --- | --- | --- |
| 1008 | Energy | kcal | `calories` (SR Legacy fallback) |
| 2048 | Energy (Atwater Specific Factors) | kcal | `calories` (Foundation preference) |
| 2047 | Energy (Atwater General Factors) | kcal | `calories` (Foundation fallback) |
| 1003 | Protein | g | `protein` |
| 1005 | Carbohydrate, by difference | g | `carbs` |
| 1004 | Total lipid (fat) | g | `fat` |
| 1079 | Fiber, total dietary | g | `fiber_g` |
| 2000 | Total sugars | g | `sugars_g` |
| 1258 | Fatty acids, total saturated | g | `saturated_fat_g` |
| 1093 | Sodium, Na | mg | `sodium_mg` |
| 1092 | Potassium, K | mg | `potassium_mg` |

Foundation Foods uses energy ID 2048 when available, then 2047, then 1008. SR Legacy uses 1008. Calories are the USDA-supplied value, not recalculated from macros. Only foods with an energy value and all three core macros are exported. Missing optional nutrients are left blank, not changed to zero. A food with a negative selected nutrient value is excluded as invalid; the converter reports exclusions. All amounts are retained per 100 g. USDA liquid foods are also exported with a gram basis because the CSV does not assume a density-based ml conversion.

The `fdc_id` column preserves the USDA food ID, and `id` is a stable app record ID derived from the dataset and FDC ID. Source, release, USDA food link, and USDA's CC0 1.0 license attribution are included in each row.

Records are selected from `food.csv` using its `data_type` value (`foundation_food` or `sr_legacy_food`), then joined to `food_nutrient.csv` by `fdc_id`. Food categories are joined from `food_category.csv`. The converter validates the needed columns and nutrient definitions in `nutrient.csv`. It retains only selected food records and target nutrients in memory; it does not load the large USDA tables wholesale.

If the same normalized food name occurs in both datasets, Foundation Foods is kept and the SR Legacy name duplicate is omitted. Duplicate names within a release are also omitted. The app can still detect overlap with its built-in and personal food records during import.

## Convert on Windows

Run these commands from the project root in PowerShell:

```powershell
python --version
python scripts\convert_usda_fdc.py
```

The project expects the extracted directories at:

```text
usda-data\FoodData_Central_foundation_food_csv_2026-10-29\
usda-data\FoodData_Central_sr_legacy_food_csv_2018-04\
```

The converter creates or replaces only these output files:

```text
usda-data\converted\foundation-foods.csv
usda-data\converted\sr-legacy-foods.csv
```

To use other input or output folder locations, pass `--foundation-dir`, `--sr-legacy-dir`, or `--output-dir` with a path. For example:

```powershell
python scripts\convert_usda_fdc.py --output-dir "D:\nutrition\converted"
```

The script uses only the Python standard library. If a required input file is missing or its nutrient definitions differ from the expected USDA definitions, conversion stops with an error instead of guessing.

## Import into the app

1. Run the converter and confirm it reports the number of records written to both output CSVs.
2. Open the app and go to **Settings → Import Food Database**.
3. Choose `usda-data\converted\foundation-foods.csv`, inspect the validation preview, and import with **Skip duplicates** selected. Leave custom-food replacement disabled.
4. Repeat for `usda-data\converted\sr-legacy-foods.csv`.
5. Search for a few imported foods and verify their USDA source and nutrition values.

Importing one file does not delete or replace existing foods. Skipping duplicates is recommended to preserve the app's built-in entries and custom foods. Do not choose an update/replace option unless you have reviewed the preview and intend to update a matching existing record. The converter's output files remain available to import again later.
