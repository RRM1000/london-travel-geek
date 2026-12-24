// Where each theatre and stadium is, for journey times on /my-trip/ (src/pages/trip-places.json.ts).
// Postcodes in, positions out, from the free postcodes.io service: node scripts/planner/build-venue-points.mjs
import fs from "node:fs";
const POSTCODES = {
  "@sohoplace": "W1D 3BG", Adelphi: "WC2R 0NS", Aldwych: "WC2B 4DF", Ambassadors: "WC2H 9ND", Apollo: "W1D 7EZ", "Apollo Victoria": "SW1V 1LG",
  Arcola: "E8 3DL", Barbican: "EC2Y 8DS", Bridge: "SE1 2SG", Cambridge: "WC2H 9HU", "Charing Cross": "WC2N 6NL", Criterion: "W1J 9HP",
  Dominion: "W1T 7AQ", "Donmar Warehouse": "WC2H 9LX", Duchess: "WC2B 5LA", Fortune: "WC2B 5HH", Garrick: "WC2H 0HH", Gielgud: "W1D 6AR",
  "Gillian Lynne": "WC2B 5PW", "Hackney Empire": "E8 1EJ", Hampstead: "NW3 3EU", "Harold Pinter": "SW1Y 4DN", "His Majesty's": "SW1Y 4QL",
  "Jermyn Street": "SW1Y 6ST", Kiln: "NW6 7JR", "London Coliseum": "WC2N 4ES", "London Palladium": "W1F 7TF", Lyceum: "WC2E 7DN", Lyric: "W1D 7ES",
  Marylebone: "NW1 6XT", National: "SE1 9PX", "Noel Coward": "WC2N 4AU", Novello: "WC2B 4LD", "Old Vic": "SE1 8NB", "Other Palace": "SW1E 5JA",
  Palace: "W1D 5AY", Park: "N4 3JP", Peacock: "WC2A 2HT", Phoenix: "WC2H 0JP", Piccadilly: "W1D 7DY", Playhouse: "WC2N 5DE",
  "Prince Edward": "W1D 4HS", "Prince of Wales": "W1D 6AS", "Queen Elizabeth Hall": "SE1 8XX", "Royal Albert Hall": "SW7 2AP", "Royal Court": "SW1W 8AS",
  "Royal Festival Hall": "SE1 8XX", "Sadler's Wells": "EC1R 4TN", "Sadler's Wells East": "E20 2AR", "Sam Wanamaker Playhouse": "SE1 9DT", Savoy: "WC2R 0ET",
  Shaftesbury: "WC2H 8DP", "Shakespeare's Globe": "SE1 9DT", Soho: "W1D 3NE", Sondheim: "W1D 6BA", "Southwark Playhouse Borough": "SE1 6BD",
  "Southwark Playhouse Elephant": "SE11 4RX", "St Martin's": "WC2H 9NZ", "Theatre Royal Drury Lane": "WC2B 5JF", "Theatre Royal Haymarket": "SW1Y 4HT",
  "Theatre Royal Stratford East": "E15 1BN", "Tom Stoppard": "WC2N 4BG", Trafalgar: "SW1A 2DY", Vaudeville: "WC2R 0NH", "Victoria Palace": "SW1E 5EA",
  "Wilton's Music Hall": "E1 8JB", "Wyndham's": "WC2H 0DA", "Young Vic": "SE1 8LZ",
  "Institute of Contemporary Arts": "SW1Y 5AH", "Wembley Stadium": "HA9 0WS", "Twickenham Stadium": "TW2 7BA", "Lord's": "NW8 8QN", "Kia Oval": "SE11 5SS",
  "Tottenham Hotspur Stadium": "N17 0BX", "Emirates Stadium": "N5 1BU", "Stamford Bridge": "SW6 1HS", "Craven Cottage": "SW6 6HH", "London Stadium": "E20 2ST",
  "Selhurst Park": "SE25 6PU", "The O2": "SE10 0DX", "Wigmore Hall": "W1U 2BP",
};
const codes = [...new Set(Object.values(POSTCODES))];
const res = await fetch("https://api.postcodes.io/postcodes", {
  method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)" }, body: JSON.stringify({ postcodes: codes }),
});
if (!res.ok) throw new Error(String(res.status));
const at = new Map((await res.json()).result.map((r) => [r.query, r.result]));
const out = {};
for (const [name, code] of Object.entries(POSTCODES)) {
  const p = at.get(code);
  if (!p) { console.log("no position:", name, code); continue; }
  out[name] = [+p.latitude.toFixed(5), +p.longitude.toFixed(5)];
  if (process.argv.includes("--list")) console.log(name, code, p.admin_ward, "|", p.admin_district);
}
fs.writeFileSync("data/trip-venues.json", JSON.stringify(out, null, 1) + "\n");
console.log(Object.keys(out).length, "venues");
