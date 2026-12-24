# Kochi travel app

A phone guide in Malayalam and English for Galway → Dublin → Doha → Kochi and back.

- Steps, time plan, Doha gate finder, document checklist and help cards
- Links to live flight tracking, airport boards and Google Maps
- Installs on a phone and opens offline after the first visit
- The ticketed flights are built in; edits stay in the phone's browser

## Live details

`api/flight.js` looks up the four ticketed flights from 24 hours before departure. Set `AERODATABOX_KEY` (an API.market key) in Vercel for status, times and gates. Without it, the two IndiGo flights still show their live position from [adsb.lol](https://adsb.lol) (ODbL).

There is no build step. Run it locally with `python3 -m http.server`.
