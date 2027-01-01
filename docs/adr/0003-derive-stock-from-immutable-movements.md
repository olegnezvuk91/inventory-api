# Derive stock from immutable movements

The stock of a product is the sum of its movements: receipts add, write-offs subtract. It is not stored anywhere. Movements are never changed or deleted, so the history shows who recorded what, and a mistake is corrected with an opposite movement.

We chose this over a stored `stock` column with `CHECK (stock >= 0)`. The column makes reads cheaper and lets the database itself reject negative stock, but it is a second source of truth that can drift from the history. We expect the history of a small shop to stay small enough to sum on each read with an index on the product. We have not measured this.

## Consequences

- The database does not enforce the rules about stock on its own. Every write that depends on the stock must check it and write in one `immediate` transaction, so that no other write can come between them. This applies to write-offs (no negative stock), receipts (the maximum stock) and the deactivation of a product (zero stock).
- Quantities are stored as an integer number of thousandths of the unit, so that sums are exact.
- The unit of a product cannot change after its first movement, because that would change the meaning of its whole history.
- A mistaken receipt cannot be fully corrected if part of it has already been written off, because the stock would become negative.
- A client that repeats a request after a lost response can record the same movement twice. We accept this risk instead of supporting idempotency keys. Before repeating the request, the client should check the history of the product. A duplicate is corrected with an opposite movement.
- If sums become too slow, a stored stock can be added later and filled from the movements.
