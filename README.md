# Quote Desk

A mobile-friendly board for requesting local services in the UAE. Browse requests, filter by service category, and post a title, budget in AED, category, and city. Five fictional requests show how the board handles zero, one, or several quotes.

## Try both account types

Use **Create account** with a fictional email and a password of 8–128 characters. Choose Customer to post a job. In a private browser window, register a Worker with a different sample email. Quote the new job, then refresh the customer window and expand the quotes. Choose **Accept quote** to award the job. Refresh **My quotes** in the worker window to see the result. Awarding a job closes it to further bids and edits.

Sign in to browse the board. Only the posting customer can review all bids. Workers can review their own submissions in My quotes. Workers can also quote pre-existing open jobs. Only jobs with a posting customer can be awarded. Use sample data only. Sessions use an HTTP-only cookie for seven days. Set SECURE_COOKIES=true behind an HTTPS reverse proxy.

## Run locally

Install Node.js 24, then run these commands from the project directory.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The default setup creates an embedded PostgreSQL database using PGlite and saves it in `.data/`. The first startup creates the tables and inserts sample data. The app keeps new requests between restarts.

## Use a PostgreSQL server

Create an empty PostgreSQL database and copy `.env.example` to `.env`. Set `DATABASE_URL` to the connection string for a user with permission to create tables in that database. Restart the app. The same Drizzle queries and schema work with either database driver.

For deployment, use a Node.js host with a persistent PostgreSQL service. Set `DATABASE_URL` and use the following commands. The server listens on the host's `PORT` environment variable or 3000 by default.

```sh
npm ci
npm run build
npm start
```

## API

| Method | Route                             | Result                                                  |
| ------ | --------------------------------- | ------------------------------------------------------- |
| GET    | `/api/requests`                   | All requests, newest first, with a numeric `quoteCount` |
| GET    | `/api/requests?category=Cleaning` | Requests in the specified category                      |
| POST   | `/api/requests`                   | Created request with HTTP 201                           |

Send creation requests as `application/json`.

```json
{
  "title": "Design a two-sided takeaway menu for a café",
  "category": "Design",
  "budget": "600.00",
  "city": "Dubai"
}
```

The API trims titles and cities, validates the category against the shared list, and accepts AED 0.01 through 99,999,999.99 with up to two decimal places. Invalid fields return HTTP 422 with messages keyed by field. An unknown filter or malformed JSON returns HTTP 400. Budgets are decimal strings in responses.

## Implementation

- The Next.js App Router page in `app/` fetches the Express API on the same origin. Field-level messages, labels, and keyboard focus support the mobile and desktop layouts.
- `server/api.mjs` handles creation and filtering. A left join and a count of quote IDs include requests with no quotes.
- `server/schema.mjs` defines the Drizzle models. `server/init.sql` creates the two tables, a foreign key, decimal budget constraints, and an index on the quote foreign key.
- `server/db.mjs` initializes the database and seeds fictional records in a transaction.

## Verify

```sh
npm test
npm run build
npm run typecheck
```

Integration tests start Express on a temporary port and exercise an isolated in-memory PostgreSQL database. They check successful creation and listing, field validation without a database write, and category filtering with the correct quote count.

## AI disclosure

OpenAI Codex assisted with the interface, API, database setup, sample data, automated tests, documentation, and browser verification.

## Correct or remove a request

Choose **Edit budget** on a card to correct its AED amount. Existing offers stay attached. Choose **Delete** and confirm to permanently remove the request and its quotes. Only the customer who posted an open job can edit or remove it.

- PATCH `/api/requests/:id` accepts a JSON object with a budget field.
- DELETE `/api/requests/:id` removes the request and linked quotes together and returns HTTP 204.


## Worker quotes

Choose **Quote this job** to submit a price. The form starts at the customer's current offer. Workers can enter a lower or higher price, or match the offer. Submit the amount to POST `/api/requests/:id/quotes` in the JSON amount field. Editing a budget preserves previously submitted quotes.

Expand a request and select **Delete quote** beside an individual offer. Confirming calls DELETE `/api/quotes/:id` and updates the quote count.

