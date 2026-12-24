# Chalet Rental

A booking app for a small chalet brokerage, in Arabic. The team takes the bookings on a phone. A customer can look at the chalets and see which nights are free.

Its main promise: **two people can never book the same night, even if they tap at the same second.** The database refuses the second booking, so the promise does not depend on the app behaving well.

## What it does

| | Any signed-in account | Assistant | Admin |
|---|:---:|:---:|:---:|
| See the public chalets and which nights are taken | yes | yes | yes |
| See the guests' names and phones, and the owner's phone | | yes | yes |
| Take and cancel bookings | | yes | yes |
| See hidden chalets | | | yes |
| Add, edit, hide and delete chalets | | | yes |

- The table above is enforced by the database rules in [`firestore.rules`](firestore.rules). The screens only hide what would be refused anyway.
- A new account has no role. Nobody can give themselves one, and no screen can: see [Roles](#roles).
- A stay from the 5th to the 8th uses the nights 5, 6 and 7. The 8th stays free for the next guest.
- Every open screen follows the database. When one assistant takes a booking, the other sees the nights turn purple without a refresh.
- Messages are in Arabic and name the problem: which dates are taken, which field is missing, why the sign-in failed. Numbers typed on an Arabic keyboard work.

## Why a night cannot be booked twice

```
chalets/{chalet}                    name, description, price, resort, isPublic
chalets/{chalet}/private/owner      the owner's phone, staff only
chalets/{chalet}/months/2027-07     { nights: { "05": "reservation A", "06": "reservation A" } }
chalets/{chalet}/reservations/{id}  dates, guest, phone, staff only
users/{uid}                         name, email, role
```

Each night of a chalet is one slot in the record of its month, and a slot holds one reservation. A booking writes the reservation and its nights in one step. The rules accept that step only when

1. every slot it fills was empty,
2. it fills exactly the nights of the stay, not one more or less,
3. the reservation and its nights appear together, and on cancelling disappear together.

The month records hold no personal data, so everyone who is signed in may read them for the calendar.

The first idea was one record per night. That is simpler, but a reservation could then be saved without its nights, because the rules may look at only a few other records per write, too few to check 30 nights. With one record per month a stay of up to 60 nights touches three records at most, and the rules check all of it.

## Try it on your computer

No Firebase account is needed. Everything runs in the Firebase emulator, with invented data. You need Node.js 20 and Java 17 or newer.

```sh
npm ci
npm run emulators       # keep it running
npm run seed            # in a second terminal: accounts and chalets
npm run web:emulator    # the app in a browser, connected to the emulator
```

`npm run seed` prints the accounts and their password. They exist only inside the emulator.

`npm start` without the emulator setting connects to the live project in [`src/firebase.js`](src/firebase.js).

On a phone, SDK 51 needs a development build (`npx expo run:android`), because the Expo Go app in the stores only opens newer SDKs.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Dates, forms, messages, the migration plan, and what each role sees on the screens |
| `npm run test:emulator` | The real rules file on the Firestore emulator (needs Java) |
| `npm run build:web:emulator`, then `npm run test:browser` | The booking flow in Chrome: two assistants, a customer and the admin |

All of them run on GitHub for every pull request.

The tests on the emulator include:

- **The race.** 20 clients book the same week at the same moment, ten times over. Exactly one wins each time. It runs once through the app and once with clients that skip the app's own check, so that only the database can say no. The same race against the old way of saving lets all 20 in, which shows that the test can fail.
- **Every role on every collection**, including people who are not signed in.
- **A hostile client** that sends hundreds of almost correct bookings and cancellations. After each accepted one, the calendar and the reservations are compared.

## Roles

A role is a field in `users/{uid}`: `admin` or `assistant`. It is set in the Firebase console, or with

```sh
npm run set-role -- --project <your project> --email someone@example.com --role assistant
```

## Use it with your own Firebase project

1. Put your project's values in `src/firebase.js` and turn on email and password sign-in.
2. Publish the rules: `npx firebase deploy --only firestore:rules --project <your project>`.
3. Sign up in the app, then make that account the admin with `set-role`.

**Coming from the old version?** It kept bookings inside the public chalet record. Publish the new rules first, so that the old app cannot add any more of them, then move the data:

```sh
npm run migrate -- --project <your project>            # only reports
npm run migrate -- --project <your project> --write    # writes, then checks the result
```

The old calendar also coloured the end date of a booking. The new one treats it as the day the guest leaves, so that night becomes free. The report names each such night: if your end dates meant the last night, correct those bookings before you write.

When two old bookings overlap, the first keeps its nights and the other is set aside for a person to decide. Nothing is thrown away. The scripts need [credentials for your project](https://firebase.google.com/docs/admin/setup) and never pick a project by themselves.

## Good to know

- One booking is 60 nights at most.
- A booking cannot be edited. Cancel it and book again, so that its nights are checked again.
- Booking needs a connection. Offline, the app says so after a few seconds and saves nothing.
- The web version is there to try and test the app. The app was made for phones. Since this rewrite the phone version has been built and its screens tested, but not yet tried on a real phone.

## Built with

Expo SDK 51, React Native 0.74, Expo Router, React Native Paper, React Native Calendars, Firebase Authentication and Cloud Firestore. Tests: Jest, the Firebase emulator, Playwright.
