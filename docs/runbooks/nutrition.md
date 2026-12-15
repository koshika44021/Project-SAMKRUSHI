# Runbook: nutrient values (release m2, M2-4)

ADR-0020; decisions 69, 84–85, 88, 90, 96–99. The app shows only values that staff have approved.

## Matching and approving (super_admin, operations_admin)

1. Open **Products & availability › Nutrition**. The cards show how many products are approved, in draft, not matched yet, and how many piece or bunch sizes have no weight.
2. Click the pencil on a product. Search the IFCT food by its English name, its code (for example `C033`) or a local name (Palak, Palakura), and pick the closest match. The values are copied from IFCT; staff can't change them.
3. For foods not in IFCT (milk, curd), switch to **Supplier label** and type the values per 100 g from the label. Energy, protein, fat and carbohydrate are required; leave a value empty when the label doesn't give it.
4. For sizes sold by piece or bunch, weigh a few and enter the average in grams. Without a weight the app shows no values for that size.
5. Give a reason (for example "checked against the IFCT 2017 PDF"), then **Approve values**. **Save draft** keeps the values out of the app.
6. A later change makes the values a draft again: the app stops showing them until someone approves them.

Every step is in Audit history with the reason and the request id.

## What customers see

Product detail shows energy, protein, carbs and fibre for the selected size, the "High in …" highlights, all 13 values, the IFCT citation and "A guide only, not medical advice." Highlights carry a DEV tag until the founders approve the thresholds and wording in ADR-0020 §5 (decision 96). There are no "Low in" highlights (decision 98).

## Production gate

- IFCT 2017 may be stored for a product only with NIN's written permission (decision 69). Until it is recorded, hosted projects have no IFCT data and no approved values, so the app shows none.
- `pnpm dev:ifct` loads the IFCT foods and the DEV products' values on a **local** stack only, and refuses any other database. Enabling the import for a hosted project is a code change made after the permission is recorded.

## Local development

- After `pnpm db:reset`, run `pnpm dev:storefront` and then `pnpm dev:ifct`. The second run changes nothing.
- The IFCT data comes from the npm packages `@ifct2017/compositions` 2.0.9 and `@ifct2017/representations` 2.0.11 (pinned). Spot-check values against the IFCT 2017 book; the script prints three foods for that.
