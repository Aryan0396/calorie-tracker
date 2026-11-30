# Bundled starter food data

`starterFoods.ts` contains the offline starter catalog. Each record has a stable ID, category, measurement type, nutrition basis, source identifier, source URL, and license/provenance note.

## Sources and preparation

- **USDA SR Legacy, April 2018:** Natural foods and raw/cooked variants are selected from the official [USDA FoodData Central CSV release](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip). Values use USDA nutrient IDs 1008 (energy), 1003 (protein), 1005 (carbohydrate), and 1004 (total fat). The release is CC0 1.0; the FDC ID is retained on every record.
- **USDA FNDDS 2021–2023:** Prepared foods and selected protein products use the official [FoodData Central JSON release](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip). The original FDC ID and food code are retained; the release is CC0 1.0.
- **IFCT 2017:** Poha and paneer use values attributed to the ICMR-NIN [Indian Food Composition Tables](https://www.nin.res.in/ebooks/IFCT2017.pdf). Source-specific reuse terms are not stated in the cited table, so the entries carry that notice and preserve the original source attribution.
- **Open Food Facts:** Selected branded protein powders, protein cereal, high-protein porridge, and a high-protein oat flapjack are stored separately in `openFoodFactsFoods.ts`. Each record keeps its barcode, product page, API verification URL, source attribution, and license. These product-specific nutrition values are user-contributed label records, not generic estimates. The Open Food Facts database is under ODbL 1.0 and individual contents under DbCL 1.0; attribution and share-alike obligations apply when redistributing an adapted database. See the [official license documentation](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/).

USDA source calories are retained rather than recalculated from macros. Liquid milk values are converted from the USDA per-100-g record to per-100-ml using the USDA portion weight for a 240 ml cup (244 g for whole/2% milk and 245 g for skim milk).

Do not replace missing nutrient values with zero. When extending the catalog, keep raw and cooked forms distinct, preserve the source record ID and source/license information, and use stable unique IDs.

The USDA releases did not provide suitable records for casein, pea, rice, blended-plant, or yeast protein powders; product-specific entries for these categories now come from the separate Open Food Facts subset instead. Open Food Facts records are community contributed and may be incomplete or inaccurate, so users should check the product's nutrition label. Do not treat a branded product's values as representative of an entire protein type.
