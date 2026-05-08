const { db, migrate } = require('./db');

migrate();

function dayOffset(days, hours, minutes = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

function id() {
  return 'b_' + Math.random().toString(36).slice(2, 10);
}

const seed = [
  { id: id(), title: 'Standup',         booked_by: 'Linh', start_at: dayOffset(0,  9, 0),  end_at: dayOffset(0,  9, 30), notes: '' },
  { id: id(), title: 'Design review',   booked_by: 'Anh',  start_at: dayOffset(0, 14, 0),  end_at: dayOffset(0, 15, 30), notes: 'Bring v2 mockups' },
  { id: id(), title: 'Customer call',   booked_by: 'Hieu', start_at: dayOffset(1, 10, 0),  end_at: dayOffset(1, 11, 0),  notes: '' },
  { id: id(), title: 'Sprint planning', booked_by: 'Linh', start_at: dayOffset(2, 13, 30), end_at: dayOffset(2, 15, 30), notes: '' },
  { id: id(), title: '1:1 with Mai',    booked_by: 'Anh',  start_at: dayOffset(3, 16, 0),  end_at: dayOffset(3, 16, 30), notes: '' },
];

const insert = db.prepare(`
  INSERT INTO bookings (id, title, booked_by, start_at, end_at, notes)
  VALUES (@id, @title, @booked_by, @start_at, @end_at, @notes)
`);

const tx = db.transaction(rows => {
  db.prepare('DELETE FROM bookings').run();
  for (const row of rows) insert.run(row);
});

tx(seed);
console.log(`[seed] inserted ${seed.length} demo bookings (existing rows cleared)`);
process.exit(0);
