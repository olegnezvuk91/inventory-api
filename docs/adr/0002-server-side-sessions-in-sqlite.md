# Server-side sessions in SQLite with a cookie

Employees authenticate with a server-side session. The browser holds a random token of at least 32 bytes in a cookie, and SQLite holds only the SHA-256 hash of that token, so a leaked database does not give usable sessions. A session ends 7 days after login, without renewal and without a refresh token.

We chose this over JWT because logout, deactivation and a password change must revoke access at once. A JWT stays valid until it expires unless the server keeps a list of revoked tokens, and that list is the same lookup that a session needs. SQLite runs in the same process, so reading the session and the current employee on each request is cheap.

We chose a cookie over an `Authorization: Bearer` header because a future browser client can then keep the token out of reach of JavaScript.

## Consequences

- The role and status of an employee come from the database on each request, never from the session. A role change takes effect on the next request and does not end sessions.
- Deactivation and a password change delete the affected sessions in the same transaction. Reactivation does not restore them.
- A cookie is sent automatically, so the API needs CSRF protection. The cookie is `SameSite=Strict`, and every request that changes state must have an allowed `Origin` if it has one at all. `SameSite` alone does not stop other subdomains of the same site.
- Requests without an `Origin` header are accepted, because clients such as curl do not send it and are not exposed to CSRF.
- `GET` requests must not change business data, because they skip the `Origin` check.
- Endpoints with a JSON body require `Content-Type: application/json`, which an HTML form cannot send.
- An employee who is active every day must still log in again every 7 days. In return, a stolen session cannot live forever.
