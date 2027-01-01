# 05: Limit login attempts

Status: ready-for-agent

Blocked by: 04

Parent: [Employee authentication](../spec.md)

User stories: 12, 13, 14, 50 (`TRUST_PROXY_HOPS`), 51

## What to build

An attacker cannot guess passwords without limit or overload the server through login. Colleagues who share an IP address are not blocked by the failed logins of one employee. The client address cannot be faked with a header unless the operator has configured a proxy.

Both login rate limits use fixed 15-minute windows starting with the first counted request for the corresponding key. A reserved attempt is a counted request, also if it is released later. Fixed windows may allow bursts across adjacent window boundaries. The IP key is the IP address of the client, and all addresses of one IPv6 `/56` network have the same key.

## Acceptance criteria

- [ ] After 10 `INVALID_CREDENTIALS` results within a fixed window for one pair of normalized email and IP key, the next attempt in that window returns `429 TOO_MANY_REQUESTS`, also with the correct password. The letter case of the email does not give new attempts.
- [ ] Another email from the same IP address is not affected by this limit.
- [ ] Successful logins and validation errors do not count as failed attempts.
- [ ] After 100 login requests within a fixed window for one IP key, the next one in that window returns `429`. Successful logins, malformed JSON, a wrong content type and invalid input all count.
- [ ] The limit for the IP address applies before the body is parsed or validated.
- [ ] Requests rejected by the `Origin` check do not count towards any limit.
- [ ] Both limits allow requests again when their fixed window ends, 15 minutes after its first counted request.
- [ ] Parallel requests cannot bypass the limits. A failed attempt is reserved before password verification and released if the result is not a failure. At most 10 verifications run at once for one pair, and further requests get `429` without running Argon2id. This maximum also holds across a window boundary.
- [ ] Unknown and known emails are limited in the same way.
- [ ] With `TRUST_PROXY_HOPS` at `0`, a changed `X-Forwarded-For` does not give new attempts. With `1`, the address added by the proxy is used, and values that the client puts before it have no effect.
- [ ] An invalid `TRUST_PROXY_HOPS`, such as a negative number, a fraction or text, stops the start with a clear error.
- [ ] Counters are stored in memory, are local to each application instance, and reset on process restart.
- [ ] `express-rate-limit` is added as a direct dependency.
- [ ] The README and `.env.example` describe `TRUST_PROXY_HOPS`. The README describes the limits.
- [ ] Tests, lint, typecheck and the format check pass, and the code review is done.

## Testing

- HTTP through the application factory. Each test gets a new application and so new counters.
- Parallel tests use the wrapper around the real hasher to pause hashing and count its calls.
- Tests for the end of the 15 minutes replace only the date, and restore the real time also when they fail. Check that the installed limiter follows the date and not a timer.
- A window starts with the first counted request, not with the last one.
- At most 10 verifications run at once for one pair across a window boundary.
- A reserved attempt is released after a success, an unexpected error and a client disconnect during a correct login. It is kept after a failed login, also if the client disconnects.
- Addresses of one IPv6 `/56` network share both limits, and another network has its own.
- Configuration loading: default, valid and invalid values of `TRUST_PROXY_HOPS`.

## Manual verification

1. Send 10 logins with a wrong password for one email. Expect `401` each time.
2. Send the correct password for this email. Expect `429`.
3. Repeat with a different `X-Forwarded-For`. Expect `429`.
4. Log in with another email. Expect a result other than `429`.
5. Restart the server and log in with the correct password. Expect `200`.
