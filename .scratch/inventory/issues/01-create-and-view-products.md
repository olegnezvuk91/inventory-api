# 01: Create and view products

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** None (can start immediately)

**User stories:** 1–7, 16–19, 21, 47, 48

## What to build

An admin creates a product with a name, a SKU and a unit. Every employee can see all products or one product, each with its stock. There are no movements yet, so the stock is always 0.

The parsing of an `id` in a path is shared between employees and products instead of being copied. Do this first. The employee endpoints keep their current behavior exactly.

## Acceptance criteria

### Shared `id`

- [ ] The existing tests of the employee endpoints pass without changes: same accepted values, status, error code, message and order of checks.

### Create a product

- [ ] `POST /products` by an admin returns `201` with `id`, `name`, `sku`, `unit`, `isActive`, `stock` and `createdAt`. The product is active and its stock is 0.
- [ ] Spaces around the name are removed. Names of 1 and 200 characters are accepted. An empty or blank name and one of 201 characters return `400`. Two products can have the same name.
- [ ] Spaces around the SKU are removed, and it is stored and returned in upper case. SKUs of 1 and 50 characters are accepted. An empty SKU and one of 51 characters return `400`.
- [ ] A SKU accepts only Latin letters, digits, `-`, `_`, `.` and `/`. Cyrillic letters and spaces inside it return `400`.
- [ ] A SKU that another product has, also in another letter case, returns `409` with `SKU_TAKEN` and creates nothing.
- [ ] The unit is `pcs`, `kg`, `l` or `m`. Another value returns `400`.
- [ ] A missing field and an unknown field, including `isActive` and `stock`, return `400` and create nothing.

### View products

- [ ] `GET /products` returns an array of all products ordered by `id`, including those with zero stock, without pagination.
- [ ] `GET /products/:id` returns the product in the same form. An unknown `id` returns `404`, and an invalid one returns `400`.

### Access and simultaneous requests

- [ ] Without a session, all three endpoints return `401`.
- [ ] Staff can use both `GET` endpoints. `POST /products` returns `403` for staff, also with an invalid body.
- [ ] If the admin logs out or is deactivated while the body arrives, the request returns `401`. If they lose the role, it returns `403`. Nothing is created.
- [ ] Code review confirms that the write uses one `immediate` transaction that reads the session and the role again.

### Documentation

- [ ] The README describes the three endpoints, the product rules and `SKU_TAKEN`. It no longer says that there are no inventory endpoints.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report.

1. Without a cookie, `GET /products` → `401`.
2. As the admin, `POST /products` with `{"name":"Flour","sku":" fl-1 ","unit":"kg"}` → `201`, `sku` is `FL-1`, `stock` is 0.
3. As the admin, the same request with the SKU `FL-1` → `409 SKU_TAKEN`.
4. As the admin, a SKU with the Cyrillic letter `А` → `400 VALIDATION_ERROR`.
5. As the admin, an extra field `"stock":5` → `400 VALIDATION_ERROR`.
6. As staff, `POST /products` → `403 FORBIDDEN`.
7. As staff, `GET /products` and `GET /products/1` → `200`.
8. As staff, `GET /products/999` → `404`, `GET /products/abc` → `400`.
9. As the admin, `GET /employees/abc` → `400` with the same message as before this ticket.
