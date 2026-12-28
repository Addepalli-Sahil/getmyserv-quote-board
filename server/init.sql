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
