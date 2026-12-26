import { DatabaseSync } from 'node:sqlite';

// One workshop, one remaining seat, no cancellation in this increment.
export function openWorkshop(filename = ':memory:') {
  const db = new DatabaseSync(filename, { timeout: 3000 });
  db.exec(`CREATE TABLE IF NOT EXISTS bookings (
    seat INTEGER PRIMARY KEY CHECK (seat = 1),
    member TEXT NOT NULL CHECK (length(trim(member)) > 0)
  ) STRICT`);

  const lookup = db.prepare('SELECT member = ? AS mine FROM bookings WHERE seat = 1');
  const claim = db.prepare(`INSERT INTO bookings (seat, member) VALUES (1, ?)
    ON CONFLICT (seat) DO NOTHING`);

  function status(member) {
    const seat = lookup.get(member);
    return { registered: Boolean(seat?.mine), remaining: seat ? 0 : 1 };
  }

  function register(member) {
    // Claim first. An earlier availability check could already be stale.
    const created = claim.run(member).changes === 1;
    const state = status(member);
    if (created) return { outcome: 'created', state };
    return { outcome: state.registered ? 'existing' : 'full', state };
  }

  return { status, register, close: () => db.close() };
}
