# Inventory

Status: ready-for-agent

## Problem Statement

The shop has an API with employees and login, but it does not track any goods. Nobody can ask the API which products the shop has, how much of each is in the warehouse, or why the quantity changed. When the numbers do not match the shelves, there is no record of what was received, what was written off, or which employee recorded it. Nothing stops someone from writing off more than the shop has.

## Solution

Admins keep a list of products. Every employee can record a receipt when a product enters the warehouse and a write-off when it leaves. The API shows the current stock of every product and the full history of movements of one product, with the employee who recorded each of them.

Movements are permanent. The stock is always the result of the history, and it is never negative: a write-off that is larger than the stock is rejected as a whole.

## User Stories

### Products

1. As an admin, I want to create a product with a name, a SKU and a unit, so that the shop can track it.
2. As an admin, I want a new product to be active and to have zero stock, so that it is ready for its first receipt.
3. As an admin, I want a duplicate SKU to be rejected, so that one SKU always means one product.
4. As an admin, I want the letter case of a SKU and the spaces around it to be ignored, so that `ab-1` and `AB-1` do not become two products.
5. As an admin, I want only Latin letters, digits and a few symbols in a SKU, so that Cyrillic look-alike letters do not create a hidden duplicate.
6. As an admin, I want two products to be able to have the same name, so that I can keep similar products apart by their SKU.
7. As an admin, I want to choose the unit from a fixed list, so that the same unit is not written in several ways.
8. As an admin, I want to change the name or the SKU of a product at any time, so that I can correct mistakes.
9. As an admin, I want to change the unit of a product before its first movement, so that I can correct a mistake in a new product.
10. As an admin, I want a change of the unit after the first movement to be rejected, so that the history does not change its meaning.
11. As an admin, I want to change several fields in one request and have either all or none of them applied, so that a product is never half changed.
12. As an admin, I want to deactivate a product that the shop no longer uses, so that nobody records new movements for it.
13. As an admin, I want deactivation to be rejected while the product has stock, so that no goods are hidden in the warehouse.
14. As an admin, I want to reactivate a product, so that the shop can use it again with its old history.
15. As an admin, I want the SKU of a deactivated product to stay taken, so that an old SKU does not point to two products.
16. As an admin, I want an unknown field or an empty change to be rejected, so that a typing mistake does not pass as a success.
17. As the shop, I want only admins to create and change products, so that the list of products stays under control.

### Stock

18. As an employee, I want to see all products with their current stock in one request, so that I know what is in the warehouse.
19. As an employee, I want products with zero stock in that list, so that I can see what has run out.
20. As an employee, I want deactivated products in that list, marked as such, so that I can still find them and their history.
21. As an employee, I want to see one product with its current stock, so that I can check it before a write-off.
22. As an employee, I want stock in fractions of a kilogram, litre or metre to be exact, so that small errors do not add up.

### Receipts and write-offs

23. As an employee, I want to record a receipt, so that the stock grows when goods arrive.
24. As an employee, I want to record a write-off, so that the stock shrinks when goods leave for any reason, including a sale.
25. As an employee, I want a write-off that is larger than the stock to be rejected with the current stock in the message, so that I can see what is available.
26. As an employee, I want to be able to write off the whole stock, so that it can reach exactly zero.
27. As an employee, I want to record fractions for kilograms, litres and metres, so that weighed and measured goods are correct.
28. As an employee, I want a fraction of a piece to be rejected, so that an impossible quantity is not recorded.
29. As an employee, I want to add an optional note to a movement, so that I can explain it.
30. As an employee, I want to correct a mistake with an opposite movement and a note, so that the stock is right and the history stays complete.
31. As an employee, I want to record the initial stock and the differences found in a stock count as ordinary movements, so that I do not need another procedure.
32. As an employee, I want a movement for a deactivated product to be rejected, so that I do not use the wrong product.
33. As an employee, I want to see the recorded movement in the response, so that I can check what was stored.
34. As the shop, I want the server to set the time and the employee of a movement, so that nobody can record a movement in the past or in the name of someone else.
35. As the shop, I want movements never to be changed or deleted, so that the history can be trusted.
36. As the shop, I want a receipt that would take the stock of a product above the maximum to be rejected as a whole, so that the stock always stays exact.

### History

37. As an employee, I want to see the movements of one product, newest first, so that I can find out why its stock changed.
38. As an employee, I want to see who recorded each movement, so that I know whom to ask.
39. As an employee, I want to load the history in pages, so that a long history stays fast to read.
40. As an employee, I want new movements not to shift the older pages that I am reading, so that I neither miss nor repeat a movement.
41. As an employee, I want movements recorded by a deactivated employee to keep their name, so that the history stays complete.
42. As the shop, I want the history not to show the email of an employee, so that staff see only what they need.

### Simultaneous requests and access

43. As the shop, I want simultaneous write-offs of one product never to make its stock negative, so that the stock can be trusted.
44. As the shop, I want a movement and a deactivation at the same time never to leave a deactivated product with stock, so that no goods are hidden.
45. As the shop, I want a change of the unit and a first movement at the same time never to change the unit of a recorded movement, so that the history keeps its meaning.
46. As the shop, I want an employee who loses access while a request arrives to change nothing, so that deactivation takes effect at once.
47. As the shop, I want all inventory endpoints to require a session, so that outsiders cannot see or change the inventory.
48. As a developer of a client, I want a separate error code for each business rule, so that the client can show the right message.

## Implementation Decisions

ADR-0003 explains why the stock is derived from immutable movements. ADR-0002 covers sessions and the `Origin` check, which apply to the new endpoints without changes.

### Modules

- A new movements feature owns receipts, write-offs, the history and the calculation of the stock.
- A new products feature owns the product rules and the product endpoints. It asks the movements feature for the stock and for whether a product has movements.
- The dependency goes only from products to movements. The movements feature reads the state of a product through the shared database schema, not through the products feature, so there is no cycle.
- The authentication module gets a way to read the session again inside a write transaction without requiring the admin role. The existing recheck for admins stays as it is.
- The parsing of an `id` in a path, including the handling of a malformed one, now exists only for employees. Share it instead of copying it. The employee endpoints keep their current behavior exactly: the same accepted values, status, error code, message and order of checks.
- No new dependency is needed.

### Schema

- **Products**: id, name, SKU (unique, stored in upper case), unit, active flag, creation time. There is no stock column.
- **Movements**: id, product, type, quantity, note (nullable), employee, creation time. The product and the employee are foreign keys. An index on the product supports the stock and the history.
- A quantity is stored as a positive integer number of thousandths of the unit, in an integer column. The type gives the direction. The internal name must say so, for example `quantityThousandths`, so that it is not confused with the `quantity` of the API.
- One generated migration per schema change. Existing data is not affected.
- The API does not record who created or changed a product.

### Product rules

- **Name**: 1 to 200 characters after removing the spaces around it. Not unique.
- **SKU**: required. 1 to 50 characters after removing the spaces around it. Only `A–Z`, `a–z`, `0–9`, `-`, `_`, `.` and `/` are accepted. It is stored and returned in upper case. Uniqueness includes deactivated products.
- **Unit**: `pcs`, `kg`, `l` or `m`.
- The name and the SKU can always be changed, also for a deactivated product. The history refers to the product, so it is not affected.
- The unit can be changed only while the product has no movements. A request that repeats the current unit is not a change and is accepted.
- A product can be deactivated only with zero stock. Reactivation has no conditions.
- There is no deletion.

### Movement rules

- **Quantity**: a JSON number greater than 0 and at most 1,000,000. At most 3 decimal places for `kg`, `l` and `m`. Only whole numbers for `pcs`. The inexact binary form of a valid number such as `1.001` must not cause a rejection.
- **Exact amounts**: the quantity is converted to thousandths once, at validation: multiply by 1000, round to the nearest integer, and accept the result only if dividing it by 1000 gives the received number again. So an extra decimal place is rejected, never rounded away. The rule applies to the number after JSON parsing: digits beyond the precision of a JavaScript number, as in `1.00000000000000000001`, are already lost then and are not detected. There is no custom JSON parser. Sums and comparisons with the stock use only these integers. They are divided by 1000 only to build a response or an error message.
- **Maximum stock**: the stock of one product is at most 10^12 units (10^15 thousandths). A receipt that would take it above the maximum is rejected as a whole and leaves no record. A receipt that reaches exactly the maximum is accepted. Up to this maximum the stock is an exact integer in thousandths, and exact as a JSON number with 3 decimal places, so there is no overflow.
- **Note**: optional, at most 500 characters after removing the spaces around it. A missing, `null` or empty note is stored and returned as `null`.
- The server sets the employee from the session and the time of recording.
- A movement is for exactly one product and is never changed or deleted.
- A write-off larger than the stock is rejected as a whole and leaves no record.
- A product must be active to get a movement.

### API contract

| Method and path                 | Access        | Input                                    | Success                      |
| ------------------------------- | ------------- | ---------------------------------------- | ---------------------------- |
| `POST /products`                | admin         | `name`, `sku`, `unit`                    | `201`, the new product       |
| `GET /products`                 | authenticated | none                                     | `200`, an array of products  |
| `GET /products/:id`             | authenticated | none                                     | `200`, the product           |
| `PATCH /products/:id`           | admin         | any of `name`, `sku`, `unit`, `isActive` | `200`, the changed product   |
| `POST /products/:id/receipts`   | authenticated | `quantity`, optional `note`              | `201`, the new movement      |
| `POST /products/:id/write-offs` | authenticated | `quantity`, optional `note`              | `201`, the new movement      |
| `GET /products/:id/movements`   | authenticated | query: `limit`, `before`                 | `200`, an array of movements |

- A product in a response has `id`, `name`, `sku`, `unit`, `isActive`, `stock` and `createdAt`. All product endpoints use this form.
- A movement in a response has `id`, `type`, `quantity`, `note`, `createdAt` and `employee` with `id` and the current `name`. The type is `receipt` or `write_off`. The quantity is always positive. The response has no new stock.
- `stock` and `quantity` are JSON numbers in the unit of the product, not in thousandths. Times are ISO 8601 in UTC.
- `GET /products` has no pagination, is ordered by `id`, and includes deactivated products and products with zero stock.
- The history is ordered from the newest movement to the oldest by `id`. `limit` is 1 to 200, 50 by default. `before` is a movement `id`: only movements with a smaller `id` are returned. Both are positive integers, and another value returns `400`. An empty array means that there are no more movements.
- All new `POST` and `PATCH` bodies reject unknown fields, including fields that only the server sets. This is stricter than `POST /employees`, which ignores them and does not change.
- An empty `PATCH` body returns `400`.
- Staff get `403` from the admin endpoints before the `id` and the body are checked, as with employees. This includes an `id` that cannot be decoded, such as `%zz`. Express decodes the path before a guard on a single route runs, so such a guard alone is not enough here: unlike `/employees`, `/products` is partly open to staff.

### Errors

The existing error format and the existing codes apply. New or extended cases:

| Status | Code                   | When                                                                                      |
| ------ | ---------------------- | ----------------------------------------------------------------------------------------- |
| `400`  | `VALIDATION_ERROR`     | The body, the `id` or the query is invalid, or the quantity does not fit the unit         |
| `404`  | `NOT_FOUND`            | The product does not exist, also for its movements                                        |
| `409`  | `SKU_TAKEN`            | Another product already has the SKU, active or not                                        |
| `409`  | `UNIT_LOCKED`          | The unit would change after the first movement                                            |
| `409`  | `PRODUCT_HAS_STOCK`    | A product with stock would be deactivated                                                 |
| `409`  | `PRODUCT_DEACTIVATED`  | A movement is for a deactivated product                                                   |
| `409`  | `INSUFFICIENT_STOCK`   | A write-off is larger than the stock. The message contains the current stock and the unit |
| `409`  | `STOCK_LIMIT_EXCEEDED` | A receipt would take the stock above 10^12 units                                          |

For a deactivated product, a movement returns `PRODUCT_DEACTIVATED`, not `INSUFFICIENT_STOCK` or `STOCK_LIMIT_EXCEEDED`.

### Transactions and race conditions

- Every write runs in one `immediate` transaction that reads the session again, and for admin endpoints also the role, and then checks the current state and writes. A lost session returns `401`, a lost admin role returns `403`, and nothing is changed.
- For a movement, the transaction checks that the product exists and is active, that the quantity fits its current unit, for a write-off that the stock is sufficient, and for a receipt that the new stock is not above the maximum.
- For a change of a product, the transaction checks the unit and the stock. If one rule fails, no field is changed. If several rules fail, the first one in this order decides the error: `UNIT_LOCKED`, `PRODUCT_HAS_STOCK`, `SKU_TAKEN`.
- The unique constraint decides about a duplicate SKU, so simultaneous requests cannot create one.

### Documentation

The README describes the new endpoints, rules and error codes, and no longer says that there are no inventory endpoints. It warns that repeating a movement request after a lost response can record the movement twice, and explains how to check the history and correct a duplicate.

## Testing Decisions

A good test sends HTTP requests and checks only the responses and what later requests return. It does not read tables, call internal functions or check how the stock is calculated. The one exception is the setup of the tests for the maximum stock: about a million receipts through HTTP would be too slow, so these tests insert receipts directly into the test database in bulk. The inserted receipts must satisfy the schema and all movement rules, including the maximum quantity of one receipt. The checks still go through HTTP.

### Seams

There is one testing seam, and it already exists: the whole application through HTTP, with a migrated in-memory SQLite database for each test. No new seam is needed. The test helpers get functions that create a product and record a movement through the API, like the existing ones for employees.

Race conditions use the existing helper that holds back the body of one request while another one changes the data. The test shows that the state is checked again at the time of the write.

Locking between two server processes is not tested. Code review must confirm that every write uses an `immediate` transaction.

### Prior art

- The tests of creating, viewing and changing employees, for validation, access and error responses.
- The tests of races between employee updates, for the held request body.

### Acceptance criteria

- **Access**: no session gives `401` on every new endpoint. Staff can read products and history and record movements, but get `403` for creating and changing products, also with an invalid body or `id`. `PATCH /products/%zz` returns `403` for staff and `400` for an admin.
- **Employees**: the existing tests of the employee endpoints pass without changes after the parsing of an `id` is shared.
- **Products**: creation, normalization of the SKU, allowed characters, including the rejection of Cyrillic letters, limits of lengths, duplicates in another letter case and with a deactivated product, unknown fields, empty `PATCH`, and a failed `PATCH` with several fields that changes nothing.
- **List of products**: it includes products with zero stock and deactivated products, ordered by `id`, each with its current stock.
- **Order of errors in `PATCH`**: a request that breaks all three rules returns `UNIT_LOCKED`. One that deactivates a product with stock and uses a taken SKU returns `PRODUCT_HAS_STOCK`. Neither changes anything.
- **Unit**: changes before the first movement, is locked after it, and the same unit is accepted.
- **Deactivation**: rejected with stock, accepted with zero stock, and reversible. Movements are rejected while the product is deactivated. A write-off for a deactivated product, which always has zero stock, returns `PRODUCT_DEACTIVATED`, not `INSUFFICIENT_STOCK`.
- **Quantity**: 0, negative numbers, strings, more than 1,000,000, more than 3 decimal places and fractions of `pcs` are rejected. `0.001`, `1.001`, `999999.999` and `1000000` are accepted for `kg` and returned unchanged. Receipts of `0.1` and `0.2` followed by a write-off of `0.3` give a stock of exactly `0`.
- **Recording a movement**: a receipt and a write-off return `201` with exactly the fields of a movement in the history, without the new stock, and the history then contains the same movement. Unknown fields, including `createdAt` and `employee`, return `400`, and nothing is recorded.
- **Note**: 500 characters are accepted and 501 are rejected, counted after removing the spaces around the note. The note is returned without these spaces. A missing, `null`, empty or blank note is returned as `null`.
- **Write-offs**: the whole stock can be written off. A larger one returns `409` with the current stock, and neither the stock nor the history changes.
- **Maximum stock**, for a product in `kg` with 999,999 receipts of 1,000,000, so with a stock of 999,999,000,000:
  - A receipt of `1000000` is accepted, and the stock is exactly `1000000000000`.
  - At the maximum, a receipt of `0.001` returns `409` with `STOCK_LIMIT_EXCEEDED`, and neither the stock nor the history changes.
  - After a write-off of `0.001`, the stock is exactly `999999999999.999`. Then a receipt of `0.002` is rejected as a whole, and a receipt of `0.001` is accepted.
- **History**: order, default and maximum `limit`, paging with `before` while new movements are added, invalid query values, an unknown product, only movements of that product, the current name of the employee, a deactivated employee, and no email.
- **Races**, each with the held body of one request:
  - Two write-offs that together are larger than the stock: one succeeds, and the later one returns `INSUFFICIENT_STOCK`.
  - Two receipts that together would take the stock above the maximum: one succeeds, and the later one returns `STOCK_LIMIT_EXCEEDED`.
  - A deactivation is completed while a receipt arrives: the receipt returns `PRODUCT_DEACTIVATED`.
  - A receipt is recorded while a deactivation arrives: the deactivation returns `PRODUCT_HAS_STOCK`.
  - The first movement is recorded while a change of the unit arrives: the change returns `UNIT_LOCKED`.
  - The unit changes from `kg` to `pcs` while a first receipt of `1.5` arrives: the receipt returns `400`.
  - The employee logs out or is deactivated while a movement arrives: it returns `401` and is not recorded.
  - The admin loses the role while a change of a product arrives: it returns `403` and changes nothing.

## Out of Scope

- Several warehouses and transfers between them.
- Prices, suppliers, customers and sales.
- Documents with several products in one receipt or write-off.
- Categories or reasons of write-offs, apart from the free-text note.
- A reversal operation or a link between a mistake and its correction.
- Movements with a date in the past.
- Custom units and conversion between units.
- Minimum stock, reorder thresholds and notifications about low stock.
- Search, filters, sorting options and reports.
- Idempotency keys.
- Deletion of products and a history of changes to products.

## Further Notes

- Repeating a request after a lost response can record a movement twice. This risk is accepted, see ADR-0003.
- A mistaken receipt cannot always be fully corrected, see ADR-0003.
- A movement request does not contain the unit. If the unit changes while a first movement arrives and the quantity also fits the new unit, the movement is recorded in the new unit. This can happen only before the first movement of a product. This risk is accepted for this feature.
- The speed of calculating the stock from the history has not been measured. ADR-0003 describes the way out if it becomes too slow.
