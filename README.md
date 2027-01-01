# Inventory API

Inventory API for a small shop. It currently has a health check, login for employees, a change of the own password, endpoints for admins to create, view, change and deactivate employees and reset their passwords, a command that creates the first admin, and endpoints to create, view, change and deactivate products, to record receipts and write-offs and to view the movements of a product.

Stack: Node.js, TypeScript, Express 5, Drizzle ORM and SQLite.

## Requirements

- Node.js 26 or later
- npm

## Install

```sh
npm ci
```

## Configure

The defaults work without any configuration. To override them, copy `.env.example` to `.env` and edit it.

| Variable           | Default               | Description                                                                                                                                     |
| ------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`             | `3000`                | Port that the server listens on                                                                                                                 |
| `DATABASE_PATH`    | `./data/inventory.db` | Path to the SQLite database file                                                                                                                |
| `COOKIE_SECURE`    | `true`                | `true` or `false`. Whether the session cookie is `Secure`. Use `false` only for local HTTP work.                                                |
| `ALLOWED_ORIGIN`   | not set               | The one exact origin of the browser client, for example `https://shop.example`. Lower case, without a path, a trailing slash or a default port. |
| `TRUST_PROXY_HOPS` | `0`                   | How many own proxies are in front of the server, a non-negative integer. `0` ignores `X-Forwarded-For`.                                         |

The login limits need the real address of the client. Without a proxy, keep `TRUST_PROXY_HOPS` at `0`. Behind a proxy, set it to the exact number of proxies that add an address to `X-Forwarded-For`. If the number is too low, all clients share the address of the proxy and its limits. If it is too high, a client can fake its address and avoid the limits.

An invalid value stops the server with an error.

## Run the server

```sh
npm run db:migrate # apply database migrations
npm start          # start the server
npm run dev        # start the server and restart it when files change
```

The server creates the database file and its folder if they do not exist. It does not apply migrations.

Check that the server is running:

```sh
curl -i http://localhost:3000/health
```

The response has the status `200` and the body `{"status":"ok"}`.

Press `Ctrl+C` to stop the server.

## Create the first admin

There is no public registration. Someone with access to the server creates the first admin with a command. Apply the migrations first:

```sh
npm run db:migrate
npm run employee:create-admin
```

The command asks for a name, an email and a password. It needs an interactive terminal: the password is not shown while you type it, and it cannot be passed as an argument.

- The name has 1 to 100 characters. Spaces around it are removed.
- The email is stored in lower case and must not belong to another employee.
- The password has 15 to 128 characters of any kind. It is used exactly as typed, including spaces.

If the data is invalid or the email is taken, the command creates nothing, prints the reason and exits with a non-zero code.

You can run the command again at any time to create another admin, for example if the only admin loses access.

## Log in and use the API

Every endpoint requires a session, except `GET /health` and `POST /auth/login`. An unknown path returns `401` without a session and `404` with one.

| Method and path                 | Access        | Input                                      | Success                              |
| ------------------------------- | ------------- | ------------------------------------------ | ------------------------------------ |
| `GET /health`                   | public        | none                                       | `200`, `{"status":"ok"}`             |
| `POST /auth/login`              | public        | `email`, `password`                        | `200`, the employee, session cookie  |
| `GET /auth/me`                  | authenticated | none                                       | `200`, the logged-in employee        |
| `POST /auth/logout`             | authenticated | none                                       | `204`, the session cookie is cleared |
| `PUT /auth/password`            | authenticated | `currentPassword`, `newPassword`           | `204`                                |
| `POST /employees`               | admin         | `name`, `email`, `role`, `password`        | `201`, the new employee              |
| `GET /employees`                | admin         | none                                       | `200`, an array of all employees     |
| `GET /employees/:id`            | admin         | none                                       | `200`, the employee                  |
| `PATCH /employees/:id`          | admin         | any of `name`, `email`, `role`, `isActive` | `200`, the changed employee          |
| `PUT /employees/:id/password`   | admin         | `password`                                 | `204`                                |
| `POST /products`                | admin         | `name`, `sku`, `unit`                      | `201`, the new product               |
| `GET /products`                 | authenticated | none                                       | `200`, an array of all products      |
| `GET /products/:id`             | authenticated | none                                       | `200`, the product                   |
| `PATCH /products/:id`           | admin         | any of `name`, `sku`, `unit`, `isActive`   | `200`, the changed product           |
| `POST /products/:id/receipts`   | authenticated | `quantity`, optional `note`                | `201`, the new movement              |
| `POST /products/:id/write-offs` | authenticated | `quantity`, optional `note`                | `201`, the new movement              |
| `GET /products/:id/movements`   | authenticated | query: optional `limit`, `before`          | `200`, an array of movements         |

`POST /auth/login` needs a JSON body and `Content-Type: application/json`. The letter case of the email does not matter. The session ends 7 days after login, and use does not extend it. Its token is only in the `HttpOnly` cookie `session`, never in the response body.

An employee can be logged in on several clients at once. `POST /auth/logout` ends only the current session, and its token stops working at once. A login from a client that already has a session replaces that session. A failed login does not change it.

Every request with a method other than `GET`, `HEAD` or `OPTIONS` passes an `Origin` check before anything else, including login and logout. A request with an `Origin` header is accepted only if it is exactly `ALLOWED_ORIGIN`. Another scheme, port or subdomain and `null` are rejected. If `ALLOWED_ORIGIN` is not set, every `Origin` is rejected. Clients that do not send the header, such as curl and Postman, are accepted. The API sends no CORS headers, so a browser client must be served from the same origin as the API.

Login has two limits. Over a limit, it returns `429`:

- 10 failed logins in 15 minutes for one IP address and email. After that, the correct password is rejected too. Only `INVALID_CREDENTIALS` counts as a failed login. Logins that are still being checked count until their result is known, so parallel requests cannot bypass the limit.
- 100 login requests in 15 minutes for one IP address. Successful logins and requests with an invalid body also count. Requests that the `Origin` check rejects do not.

Both limits use fixed windows, not sliding ones. A window starts with the first login request that the limit checks and ends 15 minutes later. Then the full number of attempts is available again. So more attempts than the limit can fall into a short time around the end of a window: for example, 9 failed logins just before it and 10 just after it.

Addresses from the same IPv6 `/56` network count as one address.

The counters are in the memory of one server process (`MemoryStore`):

- A restart resets all limits, also the one for password changes.
- Several server processes do not share the counters. Each one applies the limits separately, so a client can get up to the limit from each of them. Run one process if the limits must be exact.

To try it over local HTTP, start the server with `COOKIE_SECURE=false`. Otherwise the client does not send the cookie back. Write the body to a file first, so that the password does not get into the shell history:

```sh
# login.json: {"email":"olena@shop.example","password":"..."}
curl -i -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -d @login.json http://localhost:3000/auth/login
curl -i -b cookies.txt http://localhost:3000/auth/me
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3000/auth/logout
```

Delete `login.json` and `cookies.txt` afterwards. Both contain secrets.

### Change your own password

`PUT /auth/password` replaces the password of the logged-in employee, whatever their role. It needs a JSON body and `Content-Type: application/json`. `currentPassword` is the password that they have now. The rules for `newPassword` are the same as for a new employee.

All other sessions of the employee end at once. The current one stays valid. A wrong current password returns `400` with `INVALID_CURRENT_PASSWORD` and changes nothing. If the session ends before the new password is stored, the request returns `401` and changes nothing.

After 10 wrong current passwords in 15 minutes for one employee, the endpoint returns `429`, also from another session and with the correct password. Only `INVALID_CURRENT_PASSWORD` counts. Requests that are still being checked count until their result is known. The limit uses a fixed window and the memory of one process, like the login limits, but it is separate from them.

```sh
# own-password.json: {"currentPassword":"...","newPassword":"..."}
curl -i -b cookies.txt -X PUT -H "Content-Type: application/json" -d @own-password.json http://localhost:3000/auth/password
```

Delete `own-password.json` afterwards. It contains passwords.

### Employee in a response

An employee in a response looks like this:

```json
{
  "id": 1,
  "name": "Olena Koval",
  "email": "olena@shop.example",
  "role": "admin",
  "isActive": true,
  "createdAt": "2026-03-02T09:00:00.000Z"
}
```

### Manage employees

Only an admin can use the `/employees` endpoints. Staff always get `403`, also with an invalid `id` or body.

`POST /employees` needs a JSON body and `Content-Type: application/json`. The rules for the name, email and password are the same as in the command that creates the first admin. The `role` is `admin` or `staff`. The new employee is active and can log in at once. If the admin logs out, is deactivated or loses the role before the employee is stored, the request returns `401` or `403` and creates nothing.

`GET /employees` has no pagination and includes deactivated employees. An `id` in a path is a positive integer. Another format returns `400`, and an `id` that does not exist returns `404`.

`PATCH /employees/:id` needs a JSON body and `Content-Type: application/json`. It changes only the fields in the body. An empty body or an unknown field returns `400`. If a request fails, nothing is changed.

- `role`: the new role takes effect on the next request of the employee. A new role or email does not end sessions.
- `isActive`: `false` deactivates the employee and ends all their sessions at once. They cannot log in, but they stay in the list. `true` reactivates them. Their old sessions stay ended, so they must log in again.

Admins can change their own name and email, but not their own role or status: that returns `409`. So at least one active admin always remains. If the admin logs out, is deactivated or loses the role before the change is stored, the request returns `401` or `403` and changes nothing.

`PUT /employees/:id/password` sets a new password for another employee, for example if they forgot theirs. It needs a JSON body and `Content-Type: application/json`. The rules for the password are the same as for a new employee. All sessions of the employee end at once, and only the new password works. A deactivated employee gets the new password too, but stays deactivated.

Admins cannot reset their own password with this endpoint: that returns `409`. If the admin logs out, is deactivated or loses the role before the new password is stored, the request returns `401` or `403` and changes nothing.

```sh
# employee.json: {"name":"Taras Bondar","email":"taras@shop.example","role":"staff","password":"..."}
curl -i -b cookies.txt -H "Content-Type: application/json" -d @employee.json http://localhost:3000/employees
curl -i -b cookies.txt http://localhost:3000/employees
curl -i -b cookies.txt http://localhost:3000/employees/2
curl -i -b cookies.txt -X PATCH -H "Content-Type: application/json" -d '{"role":"admin"}' http://localhost:3000/employees/2
curl -i -b cookies.txt -X PATCH -H "Content-Type: application/json" -d '{"isActive":false}' http://localhost:3000/employees/2
# password.json: {"password":"..."}
curl -i -b cookies.txt -X PUT -H "Content-Type: application/json" -d @password.json http://localhost:3000/employees/2/password
```

Delete `employee.json` and `password.json` afterwards. Both contain passwords.

### Manage products

Only an admin can create or change a product. Every employee can view products.

`POST /products` needs a JSON body and `Content-Type: application/json`. An unknown field returns `400`. If the admin logs out, is deactivated or loses the role before the product is stored, the request returns `401` or `403` and creates nothing.

- `name`: 1 to 200 characters. Spaces around it are removed. Several products can have the same name.
- `sku`: 1 to 50 characters: Latin letters, digits, `-`, `_`, `.` and `/`. Spaces around it are removed, and it is stored in upper case. A SKU that another product has returns `409`, also in another letter case.
- `unit`: `pcs`, `kg`, `l` or `m`.

`GET /products` has no pagination. It is ordered by `id` and includes products with zero stock and deactivated products. An `id` in a path is a positive integer. Another format returns `400`, and an `id` that does not exist returns `404`.

`PATCH /products/:id` needs a JSON body and `Content-Type: application/json`. It changes only the fields in the body: any of `name`, `sku`, `unit` and `isActive`. The rules for the name, SKU and unit are the same as for a new product. An empty body or an unknown field, such as `stock`, returns `400`. If a request fails, nothing is changed. Staff always get `403`, also with an invalid `id` or body. If the admin logs out, is deactivated or loses the role before the change is stored, the request returns `401` or `403`.

The name and the SKU can be changed at any time. The unit can be changed only until the first movement of the product, so that the history keeps its meaning. After that, another unit returns `409` with `UNIT_LOCKED`, also when the stock is 0. Repeating the current unit is accepted.

`isActive` is `true` or `false`. Repeating the current value is accepted.

- `false` deactivates a product that the shop no longer uses. Its stock must be 0, so that no goods are hidden in the warehouse. Otherwise the request returns `409` with `PRODUCT_HAS_STOCK`. A deactivated product stays in the list, and its history can still be viewed. Its name and SKU can still be changed, and no other product can use its SKU. It gets no new movements.
- `true` reactivates the product with its old history. Then it can get movements again.

If a change breaks several of these rules, the first one in this order decides the error: `UNIT_LOCKED`, `PRODUCT_HAS_STOCK`, `SKU_TAKEN`.

```sh
# product.json: {"name":"Flour","sku":"FL-1","unit":"kg"}
curl -i -b cookies.txt -H "Content-Type: application/json" -d @product.json http://localhost:3000/products
curl -i -b cookies.txt http://localhost:3000/products
curl -i -b cookies.txt http://localhost:3000/products/1
curl -i -b cookies.txt -X PATCH -H "Content-Type: application/json" -d '{"name":"Wheat flour"}' http://localhost:3000/products/1
curl -i -b cookies.txt -X PATCH -H "Content-Type: application/json" -d '{"isActive":false}' http://localhost:3000/products/1
```

A product in a response looks like this:

```json
{
  "id": 1,
  "name": "Flour",
  "sku": "FL-1",
  "unit": "kg",
  "isActive": true,
  "stock": 0,
  "createdAt": "2026-03-02T09:00:00.000Z"
}
```

### Record receipts and write-offs

Every employee can record a receipt when a product enters the warehouse, and a write-off when it leaves for any reason, including a sale. The stock of a product is the sum of its receipts minus the sum of its write-offs. A movement cannot be changed or deleted.

`POST /products/:id/receipts` and `POST /products/:id/write-offs` have the same input. They need a JSON body and `Content-Type: application/json`. An unknown field returns `400`. The server sets the time and the employee. If the employee logs out or is deactivated before the movement is stored, the request returns `401` and records nothing.

- `quantity`: a number greater than 0 and at most 1,000,000, in the unit of the product. It has at most 3 decimal places for `kg`, `l` and `m`, and none for `pcs`. Another number returns `400` and is never rounded. The check applies to the number after JSON parsing, so digits beyond the precision of a JavaScript number are not detected.
- `note`: optional, at most 500 characters. Spaces around it are removed. A missing, `null` or empty note is `null` in the response.

A deactivated product gets no movements. A receipt or a write-off for it returns `409` with `PRODUCT_DEACTIVATED` and records nothing. This is checked before the stock and before the rule that a quantity in `pcs` is a whole number.

The stock is never negative. A write-off that is larger than the stock returns `409` with `INSUFFICIENT_STOCK` and records nothing. The message contains the current stock and the unit.

The stock of one product is at most 1,000,000,000,000 units. A receipt that would take it above this maximum returns `409` with `STOCK_LIMIT_EXCEEDED` and records nothing.

To correct a mistake, record an opposite movement with a note: a write-off for a wrong receipt, a receipt for a wrong write-off. Both stay in the history. A wrong receipt cannot be fully corrected if part of it has already been written off.

Repeating a request can record the same movement twice. If the response was lost, check the history of the product before you send the request again: the newest movements show whether yours is there, with its quantity, note, time and employee. Correct a duplicate like any other mistake.

```sh
# receipt.json: {"quantity":12.5,"note":"Initial stock"}
curl -i -b cookies.txt -H "Content-Type: application/json" -d @receipt.json http://localhost:3000/products/1/receipts
# write-off.json: {"quantity":0.5,"note":"Sale"}
curl -i -b cookies.txt -H "Content-Type: application/json" -d @write-off.json http://localhost:3000/products/1/write-offs
```

A movement in a response looks like this. The `type` is `receipt` or `write_off`, and the `quantity` is always positive:

```json
{
  "id": 1,
  "type": "receipt",
  "quantity": 12.5,
  "note": "Initial stock",
  "createdAt": "2026-03-02T09:00:00.000Z",
  "employee": { "id": 2, "name": "Taras Bondar" }
}
```

### View the movement history

Every employee can view the movements of a product with `GET /products/:id/movements`. They are ordered from the newest to the oldest. Each one has the form above. The name of the employee is the current one, also if they were renamed or deactivated.

The history comes in pages. Two optional query parameters choose the page. Another value returns `400`. Other parameters are ignored.

- `limit`: how many movements to return, 1 to 200. The default is 50.
- `before`: the `id` of a movement. Only movements with a smaller `id` are returned.

To read the next page, set `before` to the `id` of the last movement that you got. New movements do not shift the older pages. An empty array means that there are no more movements.

```sh
curl -i -b cookies.txt http://localhost:3000/products/1/movements
curl -i -b cookies.txt "http://localhost:3000/products/1/movements?limit=20&before=120"
```

### Errors

Errors have the format `{"error":{"code":"...","message":"..."}}`:

| Status | Code                       | When                                                                       |
| ------ | -------------------------- | -------------------------------------------------------------------------- |
| `400`  | `INVALID_JSON`             | The body is malformed JSON                                                 |
| `400`  | `VALIDATION_ERROR`         | The input is invalid. The message names the fields                         |
| `400`  | `INVALID_CURRENT_PASSWORD` | The current password is wrong in a change of the own password              |
| `401`  | `UNAUTHENTICATED`          | The session is missing, unknown, expired or ended                          |
| `401`  | `INVALID_CREDENTIALS`      | Login failed. The reason is not given                                      |
| `403`  | `ORIGIN_NOT_ALLOWED`       | The `Origin` header is not `ALLOWED_ORIGIN`                                |
| `403`  | `FORBIDDEN`                | The role of the employee does not allow the action                         |
| `404`  | `NOT_FOUND`                | The path, the employee or the product does not exist                       |
| `409`  | `EMAIL_TAKEN`              | Another employee already has the email                                     |
| `409`  | `SKU_TAKEN`                | Another product already has the SKU, active or not                         |
| `409`  | `UNIT_LOCKED`              | The unit of a product would change after its first movement                |
| `409`  | `PRODUCT_HAS_STOCK`        | A product with stock would be deactivated                                  |
| `409`  | `PRODUCT_DEACTIVATED`      | A receipt or a write-off is for a deactivated product                      |
| `409`  | `INSUFFICIENT_STOCK`       | A write-off is larger than the stock                                       |
| `409`  | `STOCK_LIMIT_EXCEEDED`     | A receipt would take the stock above the maximum                           |
| `409`  | `CANNOT_MODIFY_SELF`       | Admins cannot change their own role or status, or reset their own password |
| `413`  | `PAYLOAD_TOO_LARGE`        | The body is too large                                                      |
| `415`  | `UNSUPPORTED_MEDIA_TYPE`   | The body is not `application/json`                                         |
| `429`  | `TOO_MANY_REQUESTS`        | A limit for logins or password changes is exceeded                         |
| `500`  | `INTERNAL_SERVER_ERROR`    | An unexpected error. The details are only in the log                       |

## Run the tests

```sh
npm test           # run all tests once
npm run test:watch # run tests again when files change
```

Tests use in-memory databases and temporary files. They do not touch the working database.

## Run the other checks

```sh
npm run lint         # ESLint
npm run format:check # Prettier, check only
npm run format       # Prettier, fix the files
npm run typecheck    # TypeScript
```

GitHub Actions runs the tests and all these checks on every push.

## Change the database schema

1. Edit `src/db/schema.ts`.
2. Run `npm run db:generate` to create a migration in `drizzle/`.
3. Review the migration and commit it.
4. Run `npm run db:migrate` to apply it.

## Project structure

- `src/app.ts` creates the Express application. `src/server.ts` starts it.
- Code is grouped by feature, for example `src/health/`. Tests are next to the code they test.
- `docs/adr/` contains architecture decisions.
