const { db } = require('../db');

function newId() {
  return 'b_' + Math.random().toString(36).slice(2, 10);
}

function rowToBooking(r) {
  return {
    id: r.id,
    title: r.title,
    bookedBy: r.booked_by,
    start: r.start_at,
    end: r.end_at,
    notes: r.notes,
  };
}

function validate(body) {
  if (!body || typeof body !== 'object') {
    return { errors: [{ field: 'body', message: 'Body must be a JSON object.' }] };
  }
  const errors = [];
  const title = (body.title ?? '').toString().trim();
  const bookedBy = (body.bookedBy ?? '').toString().trim();
  const startStr = (body.start ?? '').toString();
  const endStr = (body.end ?? '').toString();
  const notes = (body.notes ?? '').toString();

  if (!title) errors.push({ field: 'title', message: 'Title is required.' });
  if (!bookedBy) errors.push({ field: 'bookedBy', message: 'bookedBy is required.' });

  const startDate = new Date(startStr);
  const endDate = new Date(endStr);
  if (isNaN(startDate.getTime())) errors.push({ field: 'start', message: 'start must be a valid ISO date.' });
  if (isNaN(endDate.getTime())) errors.push({ field: 'end', message: 'end must be a valid ISO date.' });
  if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime()) && endDate <= startDate) {
    errors.push({ field: 'end', message: 'end must be after start.' });
  }

  if (errors.length) return { errors };
  return {
    value: {
      title,
      bookedBy,
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      notes,
    },
  };
}

const conflictStmt = db.prepare(`
  SELECT id, title, booked_by, start_at, end_at, notes
    FROM bookings
   WHERE id != ? AND start_at < ? AND end_at > ?
   LIMIT 1
`);

const insertStmt = db.prepare(`
  INSERT INTO bookings (id, title, booked_by, start_at, end_at, notes)
  VALUES (@id, @title, @booked_by, @start_at, @end_at, @notes)
`);

const updateStmt = db.prepare(`
  UPDATE bookings
     SET title = @title, booked_by = @booked_by, start_at = @start_at, end_at = @end_at, notes = @notes
   WHERE id = @id
`);

const selectByIdStmt = db.prepare('SELECT * FROM bookings WHERE id = ?');
const selectInRangeStmt = db.prepare(`
  SELECT * FROM bookings
   WHERE start_at < ? AND end_at > ?
   ORDER BY start_at
`);
const selectAllStmt = db.prepare('SELECT * FROM bookings ORDER BY start_at');
const deleteStmt = db.prepare('DELETE FROM bookings WHERE id = ?');

function writeWithConflictCheck({ id, title, bookedBy, start, end, notes }, isUpdate) {
  const row = {
    id,
    title,
    booked_by: bookedBy,
    start_at: start,
    end_at: end,
    notes,
  };
  const tx = db.transaction(() => {
    const conflict = conflictStmt.get(id, row.end_at, row.start_at);
    if (conflict) {
      const e = new Error('conflict');
      e.conflict = conflict;
      throw e;
    }
    if (isUpdate) updateStmt.run(row);
    else insertStmt.run(row);
  });
  tx();
}

function validationError(reply, errors) {
  return reply.code(400).send({
    error: { code: 'validation', message: 'Invalid input', details: errors },
  });
}

function conflictError(reply, conflict) {
  return reply.code(409).send({
    error: {
      code: 'conflict',
      message: 'Booking conflicts with an existing booking.',
      conflictWith: rowToBooking(conflict),
    },
  });
}

module.exports = async function bookingRoutes(fastify) {
  fastify.get('/api/bookings', async (req, reply) => {
    const { from, to } = req.query;
    let rows;
    if (from || to) {
      const fromDate = from ? new Date(from) : null;
      const toDate = to ? new Date(to) : null;
      if ((from && isNaN(fromDate.getTime())) || (to && isNaN(toDate.getTime()))) {
        return reply.code(400).send({
          error: { code: 'invalid_query', message: 'from and to must be ISO dates.' },
        });
      }
      const fromIso = fromDate ? fromDate.toISOString() : '0000-01-01T00:00:00.000Z';
      const toIso = toDate ? toDate.toISOString() : '9999-12-31T23:59:59.999Z';
      rows = selectInRangeStmt.all(toIso, fromIso);
    } else {
      rows = selectAllStmt.all();
    }
    return rows.map(rowToBooking);
  });

  fastify.post('/api/bookings', async (req, reply) => {
    const result = validate(req.body);
    if (result.errors) return validationError(reply, result.errors);

    const id = newId();
    try {
      writeWithConflictCheck({ id, ...result.value }, false);
    } catch (err) {
      if (err.conflict) return conflictError(reply, err.conflict);
      throw err;
    }
    return reply.code(201).send(rowToBooking(selectByIdStmt.get(id)));
  });

  fastify.patch('/api/bookings/:id', async (req, reply) => {
    const { id } = req.params;
    const existing = selectByIdStmt.get(id);
    if (!existing) {
      return reply.code(404).send({
        error: { code: 'not_found', message: 'Booking not found.' },
      });
    }
    const result = validate(req.body);
    if (result.errors) return validationError(reply, result.errors);

    try {
      writeWithConflictCheck({ id, ...result.value }, true);
    } catch (err) {
      if (err.conflict) return conflictError(reply, err.conflict);
      throw err;
    }
    return rowToBooking(selectByIdStmt.get(id));
  });

  fastify.delete('/api/bookings/:id', async (req, reply) => {
    const result = deleteStmt.run(req.params.id);
    if (result.changes === 0) {
      return reply.code(404).send({
        error: { code: 'not_found', message: 'Booking not found.' },
      });
    }
    return reply.code(204).send();
  });
};
