# ADR-0020: Nutrient values (release m2, phase M2-4)

- **Status:** Accepted. The highlight thresholds and wording in section 5 are proposals: highlights show a DEV label until the founders approve them (decision 96). The disclaimer is approved (decision 99) and "Low in" highlights are dropped (decision 98).
- **Date:** 2026-12-14
- **Deciders:** Founders (decisions 69, 70, 84, 85, 88, 90, 96–99; the nutrient designs approved on 2026-12-12); engineering (design)

## Context

M2 spec §4 shows nutrient values for every product. The approved designs are flow C in `docs/ui/m2-app/` (product detail, all nutrients, size dropdown, "About these values") and flow D in `docs/ui/m2-admin/` (the Nutrition view of Products & availability and its edit drawer).

- **Source:** IFCT 2017, Indian Food Composition Tables (ICMR–National Institute of Nutrition, Hyderabad). The digitised tables come from the community project `ifct2017`, published on npm as `@ifct2017/compositions` 2.0.9 (542 foods, 421 columns). Units come from `@ifct2017/representations`: the values are stored in grams, and energy in kJ.
- **Permission:** NIN's written permission is needed to store the data electronically for a product. Dev and test load the real values; production stays blocked until the permission letter is recorded (decision 69). The founders get it and every other clearance (decision 90).
- **Gaps:** IFCT 2017 has no vitamin B12 column. Foods not in IFCT (milk, curd) use the supplier's label (M2 spec §4.3).
- **Sizes:** `product_skus.pack_quantity` is in the product's base unit. Mass sizes (g, kg) convert to grams exactly; piece and bunch sizes need an approximate weight.
- **User answers (2026-12-14):** the highlight rule follows the FSSAI nutrient-claim conditions, with the exact numbers written here for approval and a DEV label until then (decision 96). Staff enter the approximate weight of each piece or bunch size, and dev data uses DEV weights (decision 97).

## Decision

### 1. IFCT reference data

- Table `public.ifct_foods`: `code` (primary key, for example `C033`), `name`, `scientific_name`, `local_names`, `food_group`, `data_version`, `loaded_at` and, per 100 g of edible portion, `energy_kj`, `protein_g`, `fat_g`, `carbohydrate_g`, `fibre_g`, `calcium_mg`, `iron_mg`, `magnesium_mg`, `potassium_mg`, `vitamin_c_mg`, `folate_ug`, `beta_carotene_ug`.
- Columns used: `enerc` (energy), `protcnt` (protein), `fatce` (total fat), `choavldf` (available carbohydrate by difference), `fibtg` (total dietary fibre), `ca`, `fe`, `mg`, `k`, `vitc`, `folsum` (total folates) and `cartb` (β-carotene). The import converts each value from grams to the unit in the column name.
- `pnpm dev:ifct` (`scripts/ifct-import.mjs`) loads it from the npm package's CSV. It runs only against the local database. Loading a hosted database needs a code change, made when NIN's permission is recorded.
- Staff with the catalog view (`viewCatalog`) read it; customers can't. It isn't audited (like `units`): only the import script writes it, and each row keeps `data_version` and `loaded_at`.

### 2. Product nutrition

- Table `public.product_nutrition`, one row per product: `product_id`, `source` (`ifct_2017` or `supplier_label`), `ifct_code` (required for `ifct_2017`), the 13 values per 100 g of edible portion (`energy_kcal`, `protein_g`, `fat_g`, `carbohydrate_g`, `fibre_g`, `calcium_mg`, `iron_mg`, `magnesium_mg`, `potassium_mg`, `vitamin_c_mg`, `folate_ug`, `beta_carotene_ug`, `vitamin_b12_ug`), `data_version`, `status` (`draft` or `approved`), `approved_by`, `approved_at`, `approval_reason`, `version`, `updated_by` and the timestamps. A null value means "not reported" and shows as "—".
- Energy in kcal is kJ ÷ 4.184 (M2 spec §4.5), to one decimal.
- For `ifct_2017`, the database copies the values from `ifct_foods`; staff can't type them. For `supplier_label`, staff type the values from the label.
- `admin_save_product_nutrition(p_product_id, p_expected_version, p_source, p_ifct_code, p_values, p_reason, p_request_id)` saves a draft. `admin_approve_product_nutrition(p_product_id, p_expected_version, p_reason, p_request_id)` approves it. Both need a reason of at least 3 characters and are for super_admin and operations_admin. Label values arrive as a JSON object (`energyKcal`, `proteinG` … `vitaminB12Ug`); energy, protein, fat and carbohydrate are required.
- A dev script (service role) may approve without a staff approver; `approved_by` is then empty and the audit log names the actor.
- Saving a draft over approved values takes them out of the app until they are approved again, so customers never see values nobody approved.
- The table has the audit trigger (no personal data, so nothing is redacted), RLS for the catalog view roles, and no client writes.

### 3. Weight per size

- New column `product_skus.approx_net_grams` (more than 0, at most 100,000, one decimal), allowed only for sizes of piece and bunch products. A mass size's weight is its quantity in grams.
- `admin_set_sku_net_weight(p_sku_id, p_expected_version, p_grams, p_reason, p_request_id)` sets or clears it (super_admin, operations_admin; `product_skus` is already audited). The SKU trigger also refuses a weight on a mass size.
- A piece or bunch size without a weight shows no values; the dashboard lists it as "Weight missing".
- The dev seed gives the DEV catalog's piece and bunch sizes DEV weights (decision 97).

### 4. Catalog contract

- `get-catalog` and `get-product-detail` return, per product, `nutrition` (approved values only, else null): `source`, `ifctCode`, `ifctName`, `dataVersion` and `per100g` with the 13 values as decimal strings or null. Per size they return `netGrams` (decimal string or null) and `netGramsApprox` (true for piece and bunch sizes).
- Shared helpers in `packages/shared/src/nutrition.ts`: the nutrient list with names and units, `nutrientsForSize(per100g, netGrams)` (value per 100 g × net grams ÷ 100), `nutritionHighlights(per100g)` (section 5), and formatting.
- The app scales the values itself, at once, when the size changes (M2 spec §4.6).

### 5. Highlight rule (DEV until approved; decision 96)

Basis: FSSAI (Advertising and Claims) Regulations, 2018, Schedule I, Version III of 04.10.2022, using the conditions per 100 g for solids. "RDA" is the current ICMR–NIN value, or the Codex/WHO value where India has none (regulation 2(1)(n)).

**High in** (green double arrow up) uses only the Schedule I "High" or "Rich" condition:

| Nutrient      | Schedule I condition (per 100 g) | Threshold | Reference value                                                                    |
| ------------- | -------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| Protein       | 20 % of RDA                      | 10.8 g    | 54.0 g a day, sedentary adult man (ICMR–NIN 2020, brief note Table 2a)             |
| Dietary fibre | 6 g                              | 6 g       | —                                                                                  |
| Calcium       | 30 % of RDA                      | 300 mg    | 1,000 mg (ICMR–NIN 2020 RDA, men, brief note Table 3)                              |
| Iron          | 30 % of RDA                      | 5.7 mg    | 19 mg (same table)                                                                 |
| Magnesium     | 30 % of RDA                      | 132 mg    | 440 mg (same table)                                                                |
| Potassium     | 30 % of RDA                      | 1,050 mg  | 3,500 mg, Codex NRV-NCD (CXG 2-1985); the 2020 brief note gives no potassium RDA   |
| Vitamin C     | 30 % of RDA                      | 24 mg     | 80 mg (same table)                                                                 |
| Folate        | 30 % of RDA                      | 90 µg     | 300 µg DFE (same table)                                                            |
| Vitamin A     | 30 % of RDA                      | 300 µg    | 1,000 µg (same table); β-carotene counts at 1 µg retinol = 6 µg β-carotene (Codex) |

So vitamin A is "high" at 1,800 µg of β-carotene per 100 g or more.

**No "Low in" highlights** (decision 98, 2026-12-14). The Schedule I "Low" conditions (energy at most 40 kcal and fat at most 3 g per 100 g) applied to nearly every vegetable, so the founders removed them as noise. This replaces the grey down arrow of decision 88 and the "Low in fat" chips in the designs.

Not used: the lower "Source" tier, sugars and sodium (not stored) and vitamin B12 (not in IFCT). Product detail lists every highlight, the strongest first; cards show up to three.

**For the founders to approve** (until then highlights carry a DEV tag in the app and the dashboard):

1. The thresholds above, including the reference group (a sedentary adult man) and the β-carotene factor.
2. The wording. Regulation 9(1) says a claim for a food that is high or low in a nutrient by nature puts "natural" or "naturally" before the nutrient. Fresh produce is that kind of food, so the advisers may want "Naturally high in vitamin C" instead of "High in vitamin C".
3. Liquids (milk, M2-6) have their own Schedule I conditions per 100 ml; they are added with milk.

### 6. Display in the app (flow C)

- **Product detail:** the key values (energy, protein, carbs, fibre) as small tags under the name, for the selected size; the highlights row; the size dropdown instead of size boxes (decision 85); "All nutrients" opens a grid of the 13 values ("—" where not reported); the citation and disclaimer line with "About these values", which opens the sheet from design 18.
- **Cards and rows:** product cards (Home, Categories, Search, listings) show the key values and up to three highlights in small type. Cart, pack and order rows get one line (energy, protein and the first highlight) with the M2-5 pack screens, which restyle those rows and add the data they need (amended 2026-12-14).
- **Citation:** "IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for <size>" for IFCT values, and "Supplier label" for label values.
- **Disclaimer (approved, decision 99):** "A guide only, not medical advice.", and the five rows of the "About these values" sheet ("The arrows" now explains only the green arrow).
- A product without approved values shows none of this.

### 7. Dashboard (flow D)

- Products & availability gets a Nutrition view: cards for approved (of all products), drafts, not matched and weight missing; category tabs; search across products and IFCT foods; status and highlight filters; a table with product, IFCT food, kcal per 100 g, highlights, weight per size, status and an edit button; the "IFCT 2017 · loaded <date>" badge; and the production banner (decision 69).
- The edit drawer: IFCT food search by name, code or local name; the values side by side (IFCT 2017 and in the app); the weight of each piece or bunch size; the highlights preview; the reason; "Save draft" and "Approve values". The source can switch to "Supplier label" for foods not in IFCT.
- The catalog view roles see the view; super_admin and operations_admin edit and approve.

### 8. Production gate

- The migrations create the tables empty. Only the dev script loads `ifct_foods`, so a hosted project has no IFCT data and no approved values until the permission is recorded and the import is enabled for it.
- The launch checklist gets the NIN permission item and the approval of section 5.

### 9. Tests

- pgTAP: tables, RLS and grants, role-matrix rows for `ifct_foods` and `product_nutrition`; the RPC rules (roles, versions, values copied from IFCT, label values checked, approval reason, a draft leaves the catalog, weights only for piece and bunch sizes); catalog output (approved values only, net grams).
- Shared unit tests: scaling, every threshold at its boundary, formatting.
- Integration: `get-catalog` and `get-product-detail` return approved nutrition and net grams.
- Admin E2E: the Nutrition view, matching and approving in the drawer, a piece weight.
- Mobile unit tests and a Maestro flow: the values on product detail, all nutrients, the size change and the "About these values" sheet.

## Consequences

- Two new tables, one new column, three staff RPCs and changes to the two catalog functions and their shared contracts.
- Without NIN's permission, production has no nutrient values at all; nothing else depends on them.
- When the founders approve section 5, the DEV tags come off with a small code change and a decision record. The disclaimer needs no change (decision 99).

## References

M2 spec §4; decisions 69, 70, 84, 85, 88, 90, 96–99; [FSSAI (Advertising and Claims) Regulations, 2018, compendium Version III](https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Advertising_Claims_Regulations_04_10_2022.pdf) (Schedule I, regulations 2(1)(n) and 9(1)); [ICMR–NIN 2020 brief note on nutrient requirements](https://www.nin.res.in/rdabook/brief_note.pdf) (Tables 2a, 3, 4); [Codex Guidelines on Nutrition Labelling CXG 2-1985](https://www.fao.org/input/download/standards/34/CXG_002e_2015.pdf) (NRVs, β-carotene factor); `@ifct2017/compositions` 2.0.9 on npm; designs `docs/ui/m2-app/` flow C and `docs/ui/m2-admin/` flow D.
