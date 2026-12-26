-- Compose runs this once, before the API publishes its first snapshot.
\copy holidays(holiday_date, name) FROM '/calendar/holidays.csv' WITH (FORMAT csv, HEADER true)
