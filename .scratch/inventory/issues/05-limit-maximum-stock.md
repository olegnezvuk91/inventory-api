# 05: Limit the maximum stock

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 04 (Record write-offs)

**User stories:** 22, 36, 48

## What to build

The stock of one product is at most 10^12 units (10^15 thousandths), so that it always stays exact. A receipt that would take the stock above the maximum is rejected as a whole. A receipt that reaches exactly the maximum is accepted.

## Acceptance criteria

The tests start from a product in `kg` with 999,999 receipts of 1,000,000, so with a stock of 999,999,000,000. They insert these receipts directly into the test database in bulk. The inserted receipts satisfy the schema and all movement rules, including the maximum quantity of one receipt. All checks go through HTTP.

- [ ] A receipt of `1000000` is accepted, and the stock is exactly `1000000000000`.
- [ ] At the maximum, a receipt of `0.001` returns `409` with `STOCK_LIMIT_EXCEEDED`. Neither the stock nor the history changes.
- [ ] After a write-off of `0.001` from the maximum, the stock is exactly `999999999999.999`. Then a receipt of `0.002` is rejected as a whole, and a receipt of `0.001` is accepted.
- [ ] While the body of one receipt arrives, another one is recorded, and together they would take the stock above the maximum. The first to be recorded succeeds, and the later one returns `STOCK_LIMIT_EXCEEDED`.
- [ ] Code review confirms that the check is in the same `immediate` transaction as the write and compares integer thousandths.
- [ ] The README describes the maximum and `STOCK_LIMIT_EXCEEDED`.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create a product in `kg`. Stop the server and fill the temporary database with the 999,999 receipts from above, with a temporary script that is not committed. Never do this with the working database. Start the server again.

1. `GET /products/1` → `stock` is `999999000000`.
2. `POST /products/1/receipts` with `{"quantity":1000000}` → `201`, and the stock is `1000000000000`.
3. `{"quantity":0.001}` → `409 STOCK_LIMIT_EXCEEDED`.
4. `GET /products/1/movements?limit=1` → the newest movement is still the one from step 2.
5. `POST /products/1/write-offs` with `{"quantity":0.001}` → `201`, and the stock is `999999999999.999`.
6. `POST /products/1/receipts` with `{"quantity":0.002}` → `409`, with `{"quantity":0.001}` → `201`.
7. Delete the temporary database.
