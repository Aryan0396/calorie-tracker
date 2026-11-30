# Macro Tracker

Macro Tracker is a lightweight calorie and macronutrient tracker for recording meals, monitoring daily nutrition goals, and managing food data. It is built as a responsive web app and stores personal data locally in the browser.

## Project overview

Many nutrition apps combine tracking with accounts, subscriptions, and extensive social features. Macro Tracker focuses on the everyday task: find or create a food, log its amount, and see how it contributes to the day's calories and macros.

The app includes a bundled food catalog so it can be used without connecting to an external food database. Users can also add custom foods and import larger catalogs for local use.

## Features

- **Daily food diary:** Log food by date and meal, edit or delete entries, adjust quantities and servings, and move or copy entries between meals.
- **Nutrition goals:** Track calories, protein, carbohydrates, and fat against editable daily targets.
- **Serving calculations:** Nutrition values are stored per 100 g or 100 ml and recalculated for the selected quantity and servings.
- **Food search:** Search is case-insensitive, ignores punctuation, supports reordered and partial terms, ranks matches, and can be filtered by category.
- **Built-in food catalog:** Includes selected USDA SR Legacy and FNDDS records, selected Indian Food Composition Tables values, and branded product entries from Open Food Facts. Catalog data is bundled for offline access.
- **USDA data conversion:** The Python converter reads USDA FoodData Central Foundation Foods and SR Legacy CSV releases and produces CSV files for the app's food importer. Conversion does not import data automatically.
- **Custom foods:** Create, edit, and reuse personal food entries.
- **Food database import and export:** Import CSV or JSON food records with validation and duplicate-handling options; export the food catalog as CSV or JSON.
- **Food log export:** Export food logs as CSV or JSON.
- **Complete backup and restore:** Download a JSON backup containing logs, custom/imported foods, daily targets, and theme. Restore validates the file, merges logs and user-added foods, skips duplicates, and asks before replacing goals and theme.
- **Dark and light themes:** Dark theme is the default; the selected theme is saved locally.
- **Responsive interface:** Layouts adapt to mobile, tablet, and desktop browser widths.
- **PWA and offline shell:** A web app manifest, application icons, and a production service worker support installation where browsers allow it. After the app shell and static assets are cached, they can be loaded offline.

## Technology stack

- React 19
- TypeScript 5.7
- Vite 6
- Tailwind CSS 4
- Dexie 4 and `dexie-react-hooks`
- Browser IndexedDB for food records, logs, and daily targets
- Python 3 standard library for the optional USDA CSV converter

## How it works

The React application in `src/App.tsx` coordinates the dashboard, date selection, food logging, and settings. Reusable UI is in `src/components/`. Nutrition calculations, food models, search ranking, and food-import validation are kept in `src/domain/`.

`src/storage/database.ts` defines the Dexie database and its IndexedDB tables for foods, logs, and settings. `src/storage/initialize.ts` adds missing bundled foods without replacing existing records. `src/storage/dataTransfer.ts` handles food/log exports, complete backups, validation, and merge-based restoration. `dexie-react-hooks` keeps views updated as IndexedDB data changes.

The starter catalog is stored separately from the UI in `src/data/`. The USDA converter in `scripts/convert_usda_fdc.py` reads extracted source CSV files and writes app-importable files under `usda-data/converted/`.

The production service worker in `public/sw.js` caches the application shell and static assets. It does not store or synchronize food logs; those remain in IndexedDB.

## Getting started

### Requirements

- Node.js 20.19+ or 22.12+
- npm

### Install and run

From the project root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. To stop the development server, press `Ctrl+C` in the terminal.

### Production build

Build and type-check the application:

```sh
npm run build
```

Vite writes the static production site to `dist/`. Preview that build locally with:

```sh
npm run preview
```

## Project structure

```text
public/                  PWA manifest, service worker, and app icons
scripts/                 USDA FoodData Central CSV converter
src/
  components/            Food picker, custom-food forms, and data management UI
  data/                  Bundled starter food records and source notes
  domain/                Nutrition models, calculations, search, and import validation
  storage/               Dexie database, starter-data initialization, and data transfer
  App.tsx                Main dashboard and application flows
usda-data/               USDA source data documentation and converted CSV output
index.html               Vite application entry document and web metadata
vite.config.ts           Vite, React, and Tailwind CSS configuration
```

## Privacy and data storage

Food records (the bundled catalog, custom foods, and imports), food logs, and goals are stored in IndexedDB in the current browser profile. The theme preference is stored in local browser storage. The app has no accounts, authentication, server database, or cloud synchronization; data does not automatically move between browsers or devices.

The site's origin matters: data saved at `localhost` is separate from data saved at a deployed website URL. Use **Settings → Food database & data → Backup & restore** to export a backup before moving to another browser or origin. Restoring merges logs and user-added foods, skips duplicate records, and replaces goals and theme only after confirmation. Existing food records are not overwritten or deleted. Exported backup files are saved by the browser wherever downloads are configured.

The service worker caches static application files for offline loading. It does not sync, clear, or migrate IndexedDB data. Clearing browser site data can remove locally stored records; keep a backup if the data matters.

## Deployment

This is a static Vite application and can be hosted on Cloudflare Pages:

1. Connect the project repository to Cloudflare Pages.
2. Set the build command to `npm run build`.
3. Set the build output directory to `dist`.
4. Deploy and use the HTTPS URL provided by Pages.

No application server or environment secrets are required. HTTPS is necessary for service-worker support and normal PWA installation outside `localhost`. Whether an install option appears depends on the browser and device. No live deployment is included with this repository documentation.

## Future improvements

These are ideas, not features currently included:

- Add automated unit and browser tests for search, calculations, data imports, and backup restoration.
- Expand the food catalog with additional carefully sourced records and documented redistribution terms.
- Evaluate native app packaging for Android and iOS if there is a need beyond browser-based PWA installation.

## Acknowledgements and data attribution

- **USDA FoodData Central:** Selected SR Legacy and FNDDS records are used in the bundled catalog. The optional converter supports USDA Foundation Foods and SR Legacy CSV releases and preserves FDC identifiers and source metadata. See [USDA FoodData Central](https://fdc.nal.usda.gov/) and the source-specific notes in [`src/data/README.md`](src/data/README.md) and [`usda-data/README.md`](usda-data/README.md).
- **Open Food Facts contributors:** Selected branded food records are included with product and verification links. Open Food Facts uses ODbL 1.0 for its database and DbCL 1.0 for individual contents; attribution and share-alike requirements may apply when redistributing adapted database material. See the [Open Food Facts license guidance](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/).
- **Indian Food Composition Tables (IFCT 2017):** Selected entries are attributed to the ICMR-NIN [Indian Food Composition Tables](https://www.nin.res.in/ebooks/IFCT2017.pdf). As noted in the catalog documentation, reuse terms for the cited table entries are not specified there.

Branded product values are sourced from product label records and may differ by formulation or region. Check the package label when accuracy is important.
