# Team

Express API on PostgreSQL, a web page, and an optional email catcher (Mailpit) for invitation emails.

| Part | Where | Port |
| --- | --- | --- |
| API | `src/` (needs the database) | 3000 |
| Web | `web/` | 8080 |
| Database | PostgreSQL 16 | 5432 |
| Email catcher (optional) | Mailpit | SMTP 1025, UI 8025 |

Without the email catcher the API still runs; invitations are saved but no email is sent.

- `POST /api/invitations` `{"email": "a@b.test", "invitedBy": "Sam"}` → 201, sends the invitation email
- Read caught emails at http://localhost:8025 (API: `GET /api/v1/messages`)

```sh
docker compose up --build
```
