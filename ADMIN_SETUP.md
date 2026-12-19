# CDN admin panel setup

Use `/admin` to publish HQ Feed announcements and edit the wipe schedule.

## Configure the server

Set these server-only variables in Vercel for the target environment. For local development, use `.env.local`. Keep secrets out of source control and never use a `NEXT_PUBLIC_` prefix.

| Variable | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` | Strong, unique password for signing in at `/admin` |
| `CDN_SESSION_SECRET` | Independent random JWT signing secret of at least 32 characters |
| `KV_REST_API_URL` | REST endpoint of the project's Upstash Redis database |
| `KV_REST_API_TOKEN` | Read/write REST token for that database, with Lua support |

Generate a signing secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store it securely. Restart the development server or redeploy the target environment after changing configuration.

The admin routes use `@vercel/kv` to store announcements in `cdn:news-feed` and wipe dates in `cdn:wipe-dates`. With no REST credentials, local development uses `src/data/news-feed.json` and `src/data/wipe-dates.json`, and login limits apply only to the running process. Configure both REST variables in production for persistent storage and shared limits.

## Sign in and publish

1. Open `/admin` over HTTPS in production, or `http://localhost:3000/admin` locally. Enter the admin password.
2. Choose **Announcements** or **Wipe dates**. Keep the feed to 50 items, messages to 500 characters and wipe notes to 2,000 characters. The wipe window must end today or later in UTC.
3. Save the changes. The admin page always shows the saved values. Visitors see them within about two minutes.
4. Sign out when finished to remove the token from the tab's session storage.

## Authentication and troubleshooting

`POST /api/admin/auth` returns a signed HS256 JWT valid for one hour. The editor sends `Authorization: Bearer <token>` on PUT requests. Both routes verify the signature, expiration, issuer (`cdn-dayz`), audience and subject (`admin`). Rotating `CDN_SESSION_SECRET` invalidates existing tokens.

- **Admin not configured** means the password is missing or the signing secret is missing or too short.
- **401** at login means the password was incorrect. For a rejected save, sign in again to obtain a fresh token.
- **429** follows five failed logins from one IP within 15 minutes. Wait for the interval in the `Retry-After` header. Ensure the trusted proxy sets the first `X-Forwarded-For` address or `X-Real-IP`.
- **503 at login or failed saves** can indicate a Redis problem. Check the REST URL, write permissions, Lua support and deployment environment.
