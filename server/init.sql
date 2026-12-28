CREATE TABLE IF NOT EXISTS requests (
 id serial PRIMARY KEY, title varchar(100) NOT NULL, category varchar(40) NOT NULL,
 budget numeric(10,2) NOT NULL CHECK (budget > 0), city varchar(60) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS quotes (
 id serial PRIMARY KEY, request_id integer NOT NULL REFERENCES requests(id),
 amount numeric(10,2) NOT NULL CHECK (amount > 0)
);
CREATE INDEX IF NOT EXISTS quotes_request_idx ON quotes(request_id);
CREATE TABLE IF NOT EXISTS accounts (
 id serial PRIMARY KEY, email varchar(254) UNIQUE NOT NULL, password_hash text NOT NULL,
 role text NOT NULL CHECK (role IN ('customer','worker'))
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, account_id integer NOT NULL REFERENCES accounts(id),
 expires_at timestamptz NOT NULL
);
ALTER TABLE requests ADD COLUMN IF NOT EXISTS customer_id integer REFERENCES accounts(id);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS worker_id integer REFERENCES accounts(id);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS accepted boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS one_winner ON quotes(request_id) WHERE accepted;
