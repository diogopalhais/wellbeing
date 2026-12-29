CREATE TABLE days (
  -- The local date of the person, YYYY-MM-DD.
  date TEXT PRIMARY KEY,
  mood INTEGER CHECK (mood BETWEEN 1 AND 5),
  energy INTEGER CHECK (energy BETWEEN 1 AND 5),
  stress INTEGER CHECK (stress BETWEEN 1 AND 5),
  sleep_quality INTEGER CHECK (sleep_quality BETWEEN 1 AND 5),
  note TEXT NOT NULL DEFAULT '',
  -- From Apple Health only.
  sleep_minutes INTEGER,
  exercise_minutes INTEGER,
  steps INTEGER,
  active_calories INTEGER,
  resting_heart_rate INTEGER,
  heart_rate_variability INTEGER
);

CREATE TABLE habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE habit_marks (
  habit_id TEXT NOT NULL REFERENCES habits (id),
  date TEXT NOT NULL,
  PRIMARY KEY (habit_id, date)
);

CREATE TABLE workouts (
  -- The start in UTC, such as 20260302T080000Z.
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  route JSONB
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
