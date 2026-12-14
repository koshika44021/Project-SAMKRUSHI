# Runbook: reports, expenses, System health and policies (Phase 9)

Design: [ADR-0017](../adr/0017-notifications-reports-production-readiness.md) §2–§4. Contract: [notifications and reports API](../api-contracts/notifications.md). Prototype definitions: business decisions 53–56 (**confirm with the founders and the accountant before relying on them**).

## Reports (finance_admin, super_admin)

**Reports** in the admin. Pick a report, a date range (IST dates, at most one year) and **Show**. **Download CSV** exports exactly the rows shown, with a totals row where the report has one. Money in the CSV is rupees with two decimals.

| Report                  | What it shows                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Daily sales             | Per delivery date: delivered orders, items sold, discounts, delivery fees, refunds after delivery, net sales, product cost, expenses and estimated contribution    |
| Product sales           | Per product: packs per SKU, quantity, sales, product cost, cost-missing lines, gross margin                                                                        |
| Refunds & cancellations | Per day: cancellations (by customer, by staff, expired unpaid) and their value, returns, refunds processed and failed; open refunds now; refunded amount by source |
| Payments                | Per day: online captures, refunds, net online, COD collected, gateway fees (recorded); open payment exceptions and payments awaiting confirmation                  |
| Wastage & damage        | Stock written off in Inventory & Batches (wastage, damage, samples, count decreases), per day and product, with cost                                               |
| Supplier purchases      | Per supplier: purchase orders and ordered value (by expected date), posted receipts and accepted value (by posting date), lines with rejects                       |
| Repeat customers        | Counts only: customers with a delivered order, repeat customers and rate, new vs returning, 1 / 2 / 3+ order distribution                                          |

**Definitions** (also printed under each report):

- A sale counts on the **delivery date** (Asia/Kolkata), delivered orders only (decision 53).
- **Net sales** = items sold − discounts + delivery fees − refunds after delivery. Items removed at packing are already out of "items sold".
- **Product cost** = the purchase-order cost of the batches the packed stock came from. Stock from a batch without a cost counts as **cost missing**; its cost is never guessed. Record the agreed cost on every PO to make margins meaningful.
- **Contribution (estimated)** = net sales − product cost − expenses recorded for that day. It is not profit (no salaries, rent or tax).
- **Payments:** settlement files are not imported. Reconcile against the Razorpay dashboard.

**Opening a CSV in Excel:** text that starts with `=`, `+`, `-` or `@` (not numbers such as `-50.00`) is prefixed with `'` so a spreadsheet never runs it as a formula.

## Expenses (finance_admin, super_admin)

**Reports › Expenses.** Record one total per day and category (packaging, labour, delivery, payment gateway fees, other) at the end of the day (decision 54).

- Entries can't be edited or deleted. To fix a mistake, record a **negative** amount on the same date and category with a note.
- Daily sales subtracts the expenses of each day from its contribution. Gateway fees also show on the Payments report.

## System health (super_admin, operations, finance)

**System health** shows counts only, worst first; the **Overview** shows a badge when anything needs attention. What to do for each check: [incidents runbook](incidents.md).

## Policies and the public legal pages (super_admin)

**Settings › Policies** publishes the text of the privacy policy, terms, refund policy, cancellation policy and delivery policy (decision 55).

1. Paste the **approved** text (founders/legal). Simple formatting: `# ` heading, `## ` subheading, `- ` list item, a blank line between paragraphs. HTML is shown as text.
2. Add who approved it, then **Publish**. It appears at once on the public page; the previous version is kept as history and can't be edited.
3. Public pages: `/privacy-policy`, `/terms`, `/refunds-and-cancellations` (refund + cancellation), `/delivery-policy`, `/contact`, plus `/delete-account`. Until a policy is published its page says **"Content pending founder/legal approval"**.
4. The app's policy screens open these pages (`EXPO_PUBLIC_WEB_BASE_URL`).

`/contact` shows the support phone, email and hours from the `support.contacts` setting (edited in **Settings › Store & contacts**, see the [deployment runbook](deployment.md)); the business and grievance-officer details are pending founder/legal content.
