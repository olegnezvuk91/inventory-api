# 04: Record write-offs

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 03 (View movement history)

**User stories:** 22, 24–31, 33–35, 43, 46–48

## What to build

Every employee can record a write-off when a product leaves the warehouse for any reason, including a sale. The stock shrinks by exactly that quantity and can reach zero, but it is never negative. A write-off larger than the stock is rejected as a whole. With receipts and write-offs, employees can correct a mistake with an opposite movement.

## Acceptance criteria

### Record a write-off

- [ ] `POST /products/:id/write-offs` by an admin or staff returns `201` with exactly the fields of a movement and the type `write_off`. The quantity is positive. The response has no new stock.
- [ ] The stock shrinks by the quantity, and the history contains the same movement.
- [ ] The rules for the quantity, the note, unknown fields, an unknown product and an invalid `id` are the same as for a receipt.
- [ ] The whole stock can be written off, and the stock is then exactly 0. Receipts of `0.1` and `0.2` followed by a write-off of `0.3` give a stock of exactly 0.
- [ ] A write-off larger than the stock, also by `0.001` or for a product without movements, returns `409` with `INSUFFICIENT_STOCK`. The message contains the current stock and the unit. Neither the stock nor the history changes.
- [ ] A mistaken movement can be corrected with an opposite movement and a note. Both stay in the history.

### Access and simultaneous requests

- [ ] Without a session, the endpoint returns `401`.
- [ ] While the body of one write-off arrives, another one is recorded, and together they are larger than the stock. The first to be recorded succeeds, the later one returns `INSUFFICIENT_STOCK`, and the stock is not negative.
- [ ] If the employee logs out or is deactivated while the body arrives, the request returns `401`, and nothing is recorded.
- [ ] Code review confirms that one `immediate` transaction reads the session again, checks the product, the quantity and the stock, and writes.

### Documentation

- [ ] The README describes the endpoint and `INSUFFICIENT_STOCK`, and explains how to correct a mistake or a duplicate with an opposite movement.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create a product in `kg` and record receipts of `0.1` and `0.2`.

1. As staff, `POST /products/1/write-offs` with `{"quantity":0.301}` → `409 INSUFFICIENT_STOCK`, the message contains `0.3` and `kg`.
2. `GET /products/1` and `GET /products/1/movements` → the stock is `0.3`, and there are two movements.
3. `{"quantity":0.3,"note":"Sale"}` → `201`, `type` is `write_off`, `quantity` is `0.3`.
4. `GET /products/1` → `stock` is exactly 0.
5. `POST /products/1/receipts` with `{"quantity":0.3,"note":"Correction: the sale was cancelled"}` → `201`, and the stock is `0.3` again.
6. `GET /products/1/movements` → four movements, the correction first.
7. `{"quantity":0}` and `{"quantity":0.0001}` for a write-off → `400` each.
8. Without a cookie, `POST /products/1/write-offs` → `401`.
