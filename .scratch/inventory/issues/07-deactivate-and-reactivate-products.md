# 07: Deactivate and reactivate products

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 04 (Record write-offs), 05 (Limit the maximum stock), 06 (Change products)

**User stories:** 8, 11–15, 18, 20, 32, 44, 46, 48

## What to build

An admin can deactivate a product that the shop no longer uses, if its stock is zero, and can reactivate it later with its old history. A deactivated product stays visible and keeps its SKU, but gets no new movements. So no goods are hidden in the warehouse.

This is the last ticket of the feature, so it ends with a check of the whole spec.

## Acceptance criteria

### Deactivate and reactivate

- [ ] `PATCH /products/:id` also accepts `isActive`. `false` deactivates a product with zero stock, with or without movements. `true` reactivates it. Repeating the current value is accepted.
- [ ] A value that is not `true` or `false` returns `400`.
- [ ] Deactivating a product with stock returns `409` with `PRODUCT_HAS_STOCK`, and no field of the request is changed.
- [ ] A deactivated product stays in `GET /products`, in the order by `id`, with `isActive` `false` and its stock. `GET /products/:id` and its history still work.
- [ ] The name and the SKU of a deactivated product can be changed.
- [ ] The SKU of a deactivated product stays taken, both for a new product and for a change of another one: `409` with `SKU_TAKEN`.
- [ ] After reactivation, the old history is unchanged, and new movements are accepted.

### Movements of a deactivated product

- [ ] A receipt and a write-off return `409` with `PRODUCT_DEACTIVATED`, and nothing is recorded.
- [ ] A write-off returns `PRODUCT_DEACTIVATED`, not `INSUFFICIENT_STOCK`, although the stock is 0.
- [ ] A receipt of the maximum quantity returns `PRODUCT_DEACTIVATED`. Code review confirms that the active flag is checked before the maximum stock. A test cannot show the priority over `STOCK_LIMIT_EXCEEDED` with valid data: a deactivated product has zero stock, and one receipt cannot exceed the maximum from zero.

### Order of errors in `PATCH`

- [ ] A request that breaks all three rules returns `UNIT_LOCKED`, and nothing changes.
- [ ] A request that deactivates a product with stock and uses a taken SKU returns `PRODUCT_HAS_STOCK`, and nothing changes.

### Simultaneous requests

- [ ] A deactivation is completed while a receipt arrives: the receipt returns `PRODUCT_DEACTIVATED`, and the stock stays 0.
- [ ] A receipt is recorded while a deactivation arrives: the deactivation returns `PRODUCT_HAS_STOCK`, and the product stays active.
- [ ] Code review confirms that the stock and the active flag are checked in the same `immediate` transaction as the write.

### Documentation

- [ ] The README describes `isActive`, the rules for a deactivated product, `PRODUCT_HAS_STOCK`, `PRODUCT_DEACTIVATED` and the order of errors in `PATCH`.

### Final check of the inventory spec

Check each group of acceptance criteria in the spec against the finished code and its tests, not against the checkboxes of the earlier tickets. Report the test that covers each criterion.

- [ ] **Access** (01, 02, 03, 04, 06)
- [ ] **Employees** (01)
- [ ] **Products** (01, 06, 07)
- [ ] **List of products** (01, 02, 07)
- [ ] **Order of errors in `PATCH`** (06, 07)
- [ ] **Unit** (06)
- [ ] **Deactivation** (07)
- [ ] **Quantity** (02, 04)
- [ ] **Recording a movement** (02, 03, 04)
- [ ] **Note** (02, 04)
- [ ] **Write-offs** (04)
- [ ] **Maximum stock** (05)
- [ ] **History** (03)
- [ ] **Races** (02, 04, 05, 06, 07)
- [ ] All 48 user stories are met.
- [ ] Every write uses one `immediate` transaction, and products depend on movements without a cycle.
- [ ] The README covers all inventory endpoints, rules and error codes of the spec and the risk of a repeated request.
- [ ] Nothing from the "Out of Scope" section was added.
- [ ] The full test suite, lint, typecheck and format check pass.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create a product in `kg` with the SKU `FL-1` and a receipt of 2, and a product in `pcs` with the SKU `SU-1`.

1. As the admin, `PATCH /products/1` with `{"isActive":false,"sku":"SU-1"}` → `409 PRODUCT_HAS_STOCK`.
2. `{"isActive":false,"sku":"SU-1","unit":"pcs"}` → `409 UNIT_LOCKED`.
3. Write off 2. Then `{"isActive":false}` → `200`, `isActive` is `false`.
4. As staff, `POST /products/1/receipts` and `POST /products/1/write-offs` with `{"quantity":1}` → `409 PRODUCT_DEACTIVATED` each.
5. As staff, `GET /products` → product 1 is in the list with `isActive` `false` and `stock` 0. `GET /products/1/movements` → two movements.
6. As the admin, `POST /products` with the SKU `fl-1` → `409 SKU_TAKEN`.
7. `PATCH /products/1` with `{"isActive":true}` → `200`. Then a receipt of 1 → `201`, and the history has three movements.
8. As staff, `PATCH /products/1` with `{"isActive":false}` → `403`.
9. Repeat the main path of the feature on a new temporary database: create a product, record a receipt, record a write-off, view the stock and the history, change the name, write off the rest, deactivate the product and reactivate it.
