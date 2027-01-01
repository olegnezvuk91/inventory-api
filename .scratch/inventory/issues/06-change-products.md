# 06: Change products

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 02 (Record receipts), 04 (Record write-offs)

**User stories:** 8–11, 16, 17, 45–48

## What to build

An admin can change the name and the SKU of a product at any time, and its unit until the first movement. After that the unit is locked, so that the history keeps its meaning. A request changes either all of its fields or none. Deactivation comes in ticket 07.

## Acceptance criteria

### Change a product

- [ ] `PATCH /products/:id` by an admin with any of `name`, `sku` and `unit` returns `200` with the changed product and its current stock. Fields that are not in the body do not change.
- [ ] The rules for each field are the same as for a new product. The name and the SKU can be changed after movements too.
- [ ] A SKU of another product, also in another letter case, returns `409` with `SKU_TAKEN`. Repeating the product's own SKU is accepted.
- [ ] The unit can be changed while the product has no movements. After the first movement, another unit returns `409` with `UNIT_LOCKED`, also when the stock is 0. Repeating the current unit is accepted.
- [ ] An empty body object and an unknown field, including `stock`, return `400`.
- [ ] A request with a valid name and a locked unit or a taken SKU changes nothing.
- [ ] A request with a locked unit and a taken SKU returns `UNIT_LOCKED`.
- [ ] An unknown product returns `404`, and an invalid `id` returns `400` for an admin.

### Access

- [ ] Without a session, the endpoint returns `401`.
- [ ] Staff get `403`, also with an invalid body or `id`. `PATCH /products/%zz` returns `403` for staff and `400` for an admin.

### Simultaneous requests

- [ ] The first movement is recorded while a change of the unit arrives: the change returns `UNIT_LOCKED`.
- [ ] The unit changes from `kg` to `pcs` while a first receipt of `1.5` arrives: the receipt returns `400`, and nothing is recorded.
- [ ] If the admin loses the role while the body arrives, the request returns `403`. If they log out or are deactivated, it returns `401`. Nothing changes.
- [ ] Code review confirms that one `immediate` transaction reads the session and the role again, checks the unit and writes.

### Documentation

- [ ] The README describes the endpoint, the rule for the unit and `UNIT_LOCKED`.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create two products in `kg` with the SKUs `FL-1` and `SU-1`.

1. As the admin, `PATCH /products/1` with `{"name":"Wheat flour","unit":"pcs"}` → `200`, both fields are changed.
2. `{"unit":"kg"}` → `200`. Then record a receipt of `1.5`.
3. `{"name":"Changed","unit":"pcs"}` → `409 UNIT_LOCKED`. `GET /products/1` → the name and the unit are the same as before.
4. `{"unit":"kg","sku":"fl-2"}` → `200`, `sku` is `FL-2`, `stock` is `1.5`.
5. `{"sku":"su-1"}` → `409 SKU_TAKEN`.
6. `{}` and `{"stock":5}` → `400` each.
7. `PATCH /products/999` with `{"name":"X"}` → `404`.
8. `PATCH /products/%zz` with `{"name":"X"}` → `403` as staff, `400` as the admin.
9. Without a cookie, `PATCH /products/1` → `401`.
