CREATE TABLE days (
  date TEXT PRIMARY KEY,
  mood INTEGER CHECK (mood BETWEEN 1 AND 5),
  energy INTEGER CHECK (energy BETWEEN 1 AND 5),
  stress INTEGER CHECK (stress BETWEEN 1 AND 5),
  sleep_quality INTEGER CHECK (sleep_quality BETWEEN 1 AND 5),
  health_sleep_minutes INTEGER,
  health_exercise_minutes INTEGER,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE habit_marks (
  habit_id TEXT NOT NULL REFERENCES habits (id),
  date TEXT NOT NULL,
  PRIMARY KEY (habit_id, date)
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
