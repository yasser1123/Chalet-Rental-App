// Moves the bookings of the old app to the new records. It only reports, unless --write is given.
//
//   npm run migrate -- --emulator
//   npm run migrate -- --project <name>            (needs GOOGLE_APPLICATION_CREDENTIALS)
//   npm run migrate -- --project <name> --write
import { parseArgs } from 'node:util';
import { getFirestore } from 'firebase-admin/firestore';
import { connect } from './lib/connect.js';
import { findProblems, migrate } from './lib/migrate.js';

const REASONS = {
  'no-valid-dates': 'its dates cannot be read',
  'end-before-start': 'it ends before it starts',
  'too-many-nights': 'it is longer than 60 nights',
};

const { values: options } = parseArgs({
  options: {
    emulator: { type: 'boolean' },
    project: { type: 'string' },
    write: { type: 'boolean', default: false },
    'time-zone': { type: 'string', default: 'Africa/Cairo' },
  },
});

const { app, where } = connect(options);
const db = getFirestore(app);
console.log(`Reading ${where}. ${options.write ? 'Changes WILL be written.' : 'Nothing is written, this is only a report.'}\n`);

const report = await migrate(db, { timeZone: options['time-zone'], write: options.write });
let moved = 0;
let aside = 0;
for (const { id, name, move, setAside, changes, problems, movesOwnerContact } of report) {
  const names = Object.fromEntries(move.map(({ index, reservation }) => [index, reservation.customerName || 'no name']));
  console.log(`${name ?? 'no name'} (${id})`);
  move.forEach(({ reservation, sameDay, freedDay }) => {
    const note = sameDay ? '  (start and end were the same day, kept as one night)' : freedDay ? `  (the night of ${freedDay} becomes free)` : '';
    console.log(`  move       ${reservation.checkIn} to ${reservation.checkOut}  ${reservation.customerName || 'no name'}${note}`);
  });
  setAside.forEach(({ old, checkIn, checkOut, reason, nights, with: others }) => {
    const why = reason === 'overlap'
      ? `overlaps ${others.map((other) => names[other] ?? `reservation ${other}`).join(', ')} on ${nights.join(', ')}`
      : REASONS[reason];
    console.log(`  SET ASIDE  ${checkIn ?? '?'} to ${checkOut ?? '?'}  ${old?.customerName || 'no name'}  ${why}`);
  });
  if (movesOwnerContact) console.log("  the owner's phone moves to the staff-only record");
  if (Object.keys(changes).length) console.log(`  the chalet record changes: ${JSON.stringify(changes)}`);
  problems.forEach((problem) => console.log(`  LOOK AT THIS: ${problem}`));
  if (!move.length && !setAside.length && !movesOwnerContact && !Object.keys(changes).length && !problems.length) console.log('  nothing to do');
  moved += move.length;
  aside += setAside.length;
}
console.log(`\n${report.length} chalets, ${moved} bookings ${options.write ? 'moved' : 'would move'}, ${aside} set aside for a person.`);
console.log('The old calendar coloured the end date of a booking as well. Now it is the day the guest leaves, and free for the next one.');
if (aside) console.log('Bookings that are set aside are kept in chalets/<id>/private/oldBookings, which only the Firebase console shows.');

if (options.write) {
  const wrong = await findProblems(db);
  wrong.forEach((problem) => console.error(`WRONG: ${problem}`));
  console.log(wrong.length ? `Check failed: ${wrong.length} problems.` : 'Checked: every booked night belongs to exactly one reservation.');
  if (wrong.length) process.exitCode = 1;
}
