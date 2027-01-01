# 03: View movement history

Status: ready-for-agent

**Spec:** [Inventory](../spec.md)

**Blocked by:** 02 (Record receipts)

**User stories:** 35, 37–42, 47

## What to build

Every employee can see the movements of one product, from the newest to the oldest, with the employee who recorded each of them. A long history is read in pages, and new movements do not shift the older pages.

## Acceptance criteria

### History

- [ ] `GET /products/:id/movements` returns an array of the movements of that product only, ordered by `id` from the newest to the oldest.
- [ ] Each movement has the same fields and values as the recorded movement, except `employee.name`, which always shows the current name of the employee.
- [ ] `employee` has the current name of the employee, also after the name has changed and after the employee has been deactivated. There is no email.
- [ ] A product without movements returns an empty array.
- [ ] An unknown product returns `404`, and an invalid `id` returns `400`.

### Pages

- [ ] Without `limit`, at most 50 movements are returned. `limit` accepts 1 to 200.
- [ ] `before` returns only movements with a smaller `id`. An empty array means that there are no more movements.
- [ ] If new movements are recorded between two pages, the next page with `before` neither repeats nor misses an older movement.
- [ ] `limit` of 0, 201, `1.5` or `abc`, and `before` of 0, `-1` or `abc`, return `400`.

### Access

- [ ] Without a session, the endpoint returns `401`. An admin and staff can read the history.

### Documentation

- [ ] The README describes the endpoint and the pages. It explains how to check the history for a duplicate before repeating a request.

## Manual API checks

Setup: start the server with `COOKIE_SECURE=false` and a temporary `DATABASE_PATH`, apply the migrations, create an admin and a staff employee, and log in as each of them with a separate cookie file, as the README describes. Mask passwords and tokens in the report. Create two products and record three receipts for the first one, by both employees.

1. As staff, `GET /products/1/movements` → `200`, three movements, the newest first, without emails.
2. `GET /products/2/movements` → `200`, `[]`.
3. `GET /products/1/movements?limit=2` → the two newest movements.
4. Record one more receipt. Then `GET /products/1/movements?limit=2&before=<id of the last movement from step 3>` → only the oldest movement.
5. The same request with `before=<id of the oldest movement>` → `[]`.
6. `?limit=0`, `?limit=201` and `?before=abc` → `400` each.
7. As the admin, rename and deactivate the staff employee. `GET /products/1/movements` as the admin → their movements show the new name.
8. `GET /products/999/movements` → `404`. Without a cookie, `GET /products/1/movements` → `401`.
