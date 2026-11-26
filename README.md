# RideLedger

A simple daily earnings calculator for inDrive bike riders. Plain HTML, CSS and JavaScript with no build step. Everything is saved in the browser.

## How to use

1. **Your bike:** enter mileage (km/L), petrol price, inDrive commission %, and how much to save per km for maintenance (servicing, oil, tyres, parts). The petrol cost and total cost for 1 km are calculated for you.
2. **Today's rides:** enter **Total km today** from your bike meter. Then for each ride, enter the inDrive fare and any extra the customer paid. Tap **+ Add ride** for the next one. To enter km per ride instead, turn on **Add km on each ride**. If both are filled, the bike meter km is used.
3. **How to split your money:** shows how much of today's money goes to petrol, inDrive commission and maintenance, and how much is profit.

Tap **Start new day** to clear the rides. Your bike settings are kept.

## Formulas

| Item | Formula |
| --- | --- |
| Petrol cost for 1 km | petrol price ÷ mileage |
| Petrol | total km × petrol cost for 1 km |
| inDrive commission | total inDrive fare × commission % (**extra is not included**) |
| Maintenance | total km × maintenance Rs./km |
| **Profit** | (inDrive fare + extra) − petrol − commission − maintenance |

## Running it

Open `index.html` in a browser. When it's hosted over HTTPS, `sw.js` makes it work offline and it can be installed on a phone. After changing any file, bump `CACHE` in `sw.js` so phones get the new version.
