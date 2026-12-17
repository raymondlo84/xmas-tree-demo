# NVIDIA Holiday Express — versioned demo

One folder per day: `day1`, `day2`, … — older ones are never deleted.

- `day<N>/` — full snapshot (`index.html`, `src/`, `assets/`, `VERSION` with the
  UTC timestamp, and a `node_modules` symlink to the repo's shared modules),
  so any day runs standalone: `cd day1 && python3 -m http.server 8080`
- `latest` — symlink to the newest day.
- Root `index.html`, `src`, `assets` — symlinks through `latest`, so the dev
  server (repo root) always serves the newest day. Refreshing an open tab at
  the server URL picks up the new day.
- `new-version.sh` — copies current `latest` into the next `day<N>`, stamps
  `VERSION`, repoints `latest`. Run by the daily automation at 9:00 AM PT.