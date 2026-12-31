# TripWise — Smart Travel Planner

A responsive single-page travel planner built with HTML, CSS and vanilla JavaScript.

## Run locally
1. Keep `index.html`, `style.css`, and `script.js` in the same folder.
2. Open the folder in VS Code.
3. Install the **Live Server** extension if it is not already installed.
4. Right-click `index.html` and choose **Open with Live Server**.
5. Internet access is required for destination search, weather and exchange-rate requests.

You can also open `index.html` directly in a modern browser, but Live Server is recommended.

## Features
- Destination search through Open-Meteo Geocoding, with multiple results.
- Debounced input search and cancellation of older search requests.
- Destination selection, coordinates, timezone, population and local time.
- Current weather, humidity, wind, rain, sunrise, sunset and seven-day forecast.
- Currency conversion through Frankfurter.
- Itinerary create, edit, delete, date/category filters and time sorting.
- Overlap detection with a confirmation warning.
- Daily and category-based cost calculations, budget progress and remaining balance.
- Side-by-side destination comparison.
- Save, open, edit, rename, duplicate, delete and export trips.
- LocalStorage persistence and graceful recovery from invalid stored data.
- Light/dark theme, responsive layout and map link.
- Loading, error and empty states with retry actions where appropriate.

## APIs
- Open-Meteo Geocoding: https://open-meteo.com/en/docs/geocoding-api
- Open-Meteo Weather: https://open-meteo.com/en/docs
- Frankfurter: https://www.frankfurter.dev/

No API key is required for the basic API requests used here. Follow each provider's current terms and usage guidance.

## Data storage
TripWise stores user-created trip details, itinerary activities, budgets and theme preference in the browser's LocalStorage. Weather and exchange rates are fetched from their respective services and are not permanently stored as authoritative records.

## Notes / limitations
- Exchange rates are reference rates and may differ from bank/card provider rates.
- Destination comparison uses the first geocoding match for each entered city name.
- Budget and activity costs are recorded in INR.
- The map action opens OpenStreetMap in a new tab; this project does not embed a routing or map SDK.
- LocalStorage is specific to the current browser and device. Clearing browser data removes locally saved trips.
- The app is a front-end project and does not provide authentication, cloud sync, booking or payment services.

## Suggested test checklist
- Search a common city and select the correct country result.
- Search an unknown city and check the empty state.
- Disconnect the internet and test search/weather/currency error states.
- Convert INR to EUR and try empty, zero, negative and same-currency inputs.
- Add, edit and delete itinerary activities.
- Try an activity whose time overlaps another activity on the same date.
- Filter activities by date and category.
- Set a budget and verify spending totals update after activity changes.
- Save a trip, refresh the browser, open it, rename it, duplicate it and delete it.
- Compare two destinations.
- Switch themes and refresh to confirm the theme is retained.
- Test the layout at mobile width and inspect the browser console.
