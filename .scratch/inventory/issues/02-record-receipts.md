# 02: Record receipts

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 01 (Create and view products)

**User stories:** 18, 21–23, 27–29, 31, 33–35, 46–48

## What to build

Every employee can record a receipt when a product enters the warehouse. The stock of the product grows by exactly the received quantity. The receipt is permanent and keeps the employee who recorded it, the time and an optional note. The stock is calculated from the movements, as ADR-0003 describes.

The movements feature owns the calculation of the stock. The dependency goes only from products to movements.

## Acceptance criteria

### Record a receipt

- [ ] `POST /products/:id/receipts` by an admin or staff returns `201` with exactly `id`, `type`, `quantity`, `note`, `createdAt` and `employee` with `id` and `name`. The type is `receipt`. The response has no email and no new stock.
- [ ] The employee is the one from the session, and the time is set by the server.
- [ ] `GET /products` and `GET /products/:id` show the new stock. The stock of other products does not change.
- [ ] An unknown product returns `404`, and an invalid `id` returns `400`.
- [ ] Unknown fields, including `createdAt`, `employee` and `unit`, return `400`, and the stock does not change.

### Quantity

- [ ] 0, negative numbers, strings, a missing quantity and more than 1,000,000 return `400`.
- [ ] For `kg`, `l` and `m`, more than 3 decimal places return `400` and are never rounded. `0.001`, `1.001`, `999999.999` and `1000000` are accepted for `kg` and returned unchanged.
- [ ] For `pcs`, a fraction returns `400`, and a whole number is accepted.
- [ ] Receipts of `0.1` and `0.2` give a stock of exactly `0.3`.
- [ ] The precision rule applies to the number after JSON parsing. There is no custom JSON parser.
- [ ] Code review confirms that quantities are stored, summed and compared only as integer thousandths, with an internal name that says so, for example `quantityThousandths`.

### Note

- [ ] Spaces around the note are removed. 500 characters are accepted and 501 return `400`, counted after that.
- [ ] A missing, `null`, empty or blank note is returned as `null`.

### Access and simultaneous requests

- [ ] Without a session, the endpoint returns `401`.
- [ ] If the employee logs out or is deactivated while the body arrives, the request returns `401`, and nothing is recorded.
- [ ] Code review confirms that one `immediate` transaction reads the session again, checks the product and that the quantity fits its current unit, and writes.
- [ ] There is no endpoint that changes or deletes a movement.

### Documentation

- [ ] The README describes the endpoint and the rules for the quantity and the note. It warns that repeating a request after a lost response can record the movement twice.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create one product in `kg` and one in `pcs`.

1. As staff, `POST /products/1/receipts` with `{"quantity":0.1,"note":" Initial stock "}` → `201`, `type` is `receipt`, `note` is `Initial stock`, `employee` is the staff employee without an email.
2. As the admin, the same endpoint with `{"quantity":0.2}` → `201`, `note` is `null`.
3. `GET /products/1` → `stock` is exactly `0.3`.
4. `{"quantity":1.0001}`, `{"quantity":0}`, `{"quantity":"5"}` and `{"quantity":1000001}` → `400` each.
5. `POST /products/2/receipts` with `{"quantity":1.5}` → `400`, with `{"quantity":10}` → `201`.
6. `{"quantity":1,"notes":"typo"}` → `400`.
7. `POST /products/999/receipts` with `{"quantity":1}` → `404`.
8. Without a cookie, `POST /products/1/receipts` → `401`.
9. `GET /products` → the stocks are `0.3` and `10`, so the rejected requests changed nothing.
