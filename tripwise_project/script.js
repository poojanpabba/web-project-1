/* TripWise — vanilla JavaScript single-page application */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORAGE_KEY = "tripwise_app_v1";
  const CURRENCIES = ["INR","USD","EUR","GBP","JPY","AUD","CAD","SGD","CHF","NZD","AED","THB","CNY","KRW","ZAR","BRL","MXN"];
  const CATEGORIES = ["Sightseeing","Food","Shopping","Adventure","Transport","Hotel","Other"];
  const state = {
    view:"dashboard", destination:null, weather:null, trips:[], activeTripId:null,
    budget:0, activities:[], favourites:[], theme:"light", searchAbort:null,
    searchTimer:null, compareAbort:null, editingTripId:null
  };

  const today = () => new Date().toISOString().slice(0,10);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = value => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(value)||0);
  const formatDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"}) : "No date";
  const timeLabel = value => value || "—";
  const weatherLabel = code => {
    if (code === 0) return "Clear sky";
    if ([1,2,3].includes(code)) return ["","Mainly clear","Partly cloudy","Overcast"][code];
    if ([45,48].includes(code)) return "Fog";
    if ([51,53,55,56,57].includes(code)) return "Drizzle";
    if ([61,63,65,66,67,80,81,82].includes(code)) return "Rain";
    if ([71,73,75,77,85,86].includes(code)) return "Snow";
    if ([95,96,99].includes(code)) return "Thunderstorm";
    return "Weather conditions";
  };
  const weatherIcon = code => {
    if (code === 0) return "☀️";
    if ([1,2].includes(code)) return "🌤️";
    if ([3,45,48].includes(code)) return "☁️";
    if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) return "🌧️";
    if ([71,73,75,77,85,86].includes(code)) return "❄️";
    if ([95,96,99].includes(code)) return "⛈️";
    return "🌡️";
  };
  const toast = (message, type="success") => {
    const el = document.createElement("div");
    el.className = `toast ${type}`; el.textContent = message;
    $("#toastRegion").append(el);
    setTimeout(() => el.remove(), 3600);
  };
  const setStatus = (selector, message) => { const el=$(selector); if(el) el.textContent=message; };
  const fetchJSON = async (url, options={}) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`Service returned ${response.status}. Please try again.`);
    return response.json();
  };

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") throw new Error("Invalid saved data");
      state.trips = Array.isArray(data.trips) ? data.trips : [];
      state.activeTripId = data.activeTripId || null;
      state.activities = Array.isArray(data.activities) ? data.activities : [];
      state.budget = Number(data.budget) || 0;
      state.favourites = Array.isArray(data.favourites) ? data.favourites : [];
      state.theme = data.theme === "dark" ? "dark" : "light";
      const active = state.trips.find(t=>t.id===state.activeTripId);
      if (active) {
        state.activities = Array.isArray(active.activities) ? active.activities : state.activities;
        state.budget = Number(active.budget)||state.budget;
        state.destination = active.destination || null;
      }
    } catch (error) {
      console.warn("TripWise storage could not be read:", error);
      localStorage.removeItem(STORAGE_KEY);
      toast("Saved browser data was invalid, so a fresh workspace was started.","error");
    }
  }
  function persist() {
    try {
      const active = state.trips.find(t=>t.id===state.activeTripId);
      if (active) { active.activities=state.activities; active.budget=state.budget; active.destination=state.destination; }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        trips:state.trips, activeTripId:state.activeTripId, activities:state.activities,
        budget:state.budget, favourites:state.favourites, theme:state.theme
      }));
    } catch (error) { console.error(error); toast("Could not save data in this browser. Check storage space or privacy settings.","error"); }
  }

  function switchView(view) {
    state.view=view;
    $$(".view").forEach(el=>el.classList.toggle("active",el.id===`${view}View`));
    $$(".nav-link").forEach(el=>el.classList.toggle("active",el.dataset.view===view));
    const titles={dashboard:"Travel dashboard",explore:"Explore destinations",itinerary:"My itinerary",budget:"Budget tracker",saved:"Saved trips",compare:"Compare places",settings:"Settings"};
    $("#pageTitle").textContent=titles[view]||"TripWise";
    $("#sidebar").classList.remove("open");
    if(view==="saved") renderSavedTrips();
    if(view==="itinerary") renderItinerary();
    if(view==="budget") renderBudget();
    window.scrollTo({top:0,behavior:"smooth"});
  }

  async function searchPlaces(query, resultsSelector, statusSelector, signal) {
    setStatus(statusSelector,"Searching destinations…");
    $(resultsSelector).innerHTML="";
    try {
      const data=await fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=8&language=en&format=json`,{signal});
      const results=data.results||[];
      if(!results.length){setStatus(statusSelector,"No destinations found. Try another city name.");return;}
      setStatus(statusSelector,`${results.length} matching locations found. Select one to continue.`);
      $(resultsSelector).innerHTML=results.map((p,i)=>`
        <article class="result-card"><div><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML([p.admin1,p.country].filter(Boolean).join(", ")||"Location")}</small></div>
        <button class="button primary" data-select-place="${i}" data-target="${resultsSelector.slice(1)}">Select</button></article>`).join("");
      $(resultsSelector)._places=results;
    } catch(error) {
      if(error.name==="AbortError") return;
      setStatus(statusSelector,`Search failed: ${error.message}`);
      toast("Could not search destinations. Check your connection and retry.","error");
    }
  }
  function scheduleSearch(input, results, status) {
    clearTimeout(state.searchTimer);
    const query=$(input).value.trim();
    if(query.length<2){$(results).innerHTML="";setStatus(status,"Enter at least two characters to search.");return;}
    state.searchTimer=setTimeout(()=>{
      if(state.searchAbort) state.searchAbort.abort();
      state.searchAbort=new AbortController();
      searchPlaces(query,results,status,state.searchAbort.signal);
    },450);
  }

  async function chooseDestination(place) {
    state.destination={
      name:place.name,country:place.country||"",region:place.admin1||"",
      latitude:place.latitude,longitude:place.longitude,timezone:place.timezone||"auto",
      population:place.population||null,countryCode:place.country_code||""
    };
    state.weather=null; persist(); renderDestination();
    $("#destinationPanel").classList.remove("hidden");
    $("#exploreDestination").classList.remove("hidden");
    $("#exploreDestination").innerHTML=`<p class="eyebrow">SELECTED DESTINATION</p><h2>${escapeHTML(place.name)}, ${escapeHTML(place.country||"")}</h2><p class="muted">Loading live weather and local time…</p>`;
    $("#headerDestination").textContent=`📍 ${place.name}`;
    $("#statDestination").textContent=place.name;
    await loadWeather();
    switchView("dashboard");
  }
  function renderDestination() {
    const p=state.destination;if(!p)return;
    $("#placeName").textContent=p.name;
    $("#placeSubtitle").textContent=[p.region,p.country].filter(Boolean).join(", ");
    const details=[["Country",p.country||"—"],["Region",p.region||"—"],["Coordinates",`${p.latitude.toFixed(3)}, ${p.longitude.toFixed(3)}`],["Population",p.population?Number(p.population).toLocaleString():"Not available"],["Timezone",p.timezone],["Local time",localTime(p.timezone)]];
    $("#placeDetails").innerHTML=details.map(([k,v])=>`<div class="detail-item"><small>${k}</small><strong>${escapeHTML(v)}</strong></div>`).join("");
    $("#mapLink").href=`https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=11/${p.latitude}/${p.longitude}`;
  }
  function localTime(zone) {
    try{return new Intl.DateTimeFormat(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:zone==="auto"?undefined:zone}).format(new Date());}
    catch{return "Unavailable";}
  }
  async function loadWeather() {
    if(!state.destination)return;
    const p=state.destination;
    $("#weatherCurrent").innerHTML='<p class="muted">Loading weather information…</p>';
    $("#forecastGrid").innerHTML="";
    $("#weatherError").textContent="";
    try {
      const url=`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=7`;
      const data=await fetchJSON(url);
      state.weather=data;renderWeather(data);renderDestination();persist();
    } catch(error) {
      $("#weatherCurrent").innerHTML='<p class="muted">Weather information is temporarily unavailable.</p>';
      $("#weatherError").textContent=`${error.message} Use Refresh to retry.`;
      toast("Weather request failed.","error");
    }
  }
  function renderWeather(data) {
    const c=data.current||{}, d=data.daily||{};
    $("#weatherCurrent").innerHTML=`<span class="weather-emoji">${weatherIcon(c.weather_code)}</span><div><div class="temperature">${Math.round(c.temperature_2m??0)}°C</div><strong>${weatherLabel(c.weather_code)}</strong><div class="weather-meta">Feels like ${Math.round(c.apparent_temperature??c.temperature_2m??0)}°C · Wind ${Math.round(c.wind_speed_10m??0)} km/h</div></div>`;
    const rain=c.precipitation??0, humidity=c.relative_humidity_2m??"—";
    $("#weatherCurrent").insertAdjacentHTML("beforeend",`<div class="weather-meta">💧 ${humidity}% humidity<br>🌧 ${rain} mm rain<br>🕒 ${escapeHTML(localTime(data.timezone||state.destination.timezone))}</div>`);
    $("#sunInfo").innerHTML=`<span>🌅 Sunrise: ${escapeHTML((d.sunrise?.[0]||"").slice(11,16)||"—")}</span><span>🌇 Sunset: ${escapeHTML((d.sunset?.[0]||"").slice(11,16)||"—")}</span>`;
    $("#forecastGrid").innerHTML=(d.time||[]).map((date,i)=>`<article class="forecast-card"><strong>${new Date(`${date}T00:00:00`).toLocaleDateString(undefined,{weekday:"short"})}</strong><span>${weatherIcon(d.weather_code[i])}</span><small>${weatherLabel(d.weather_code[i])}</small><strong>${Math.round(d.temperature_2m_max[i])}° / ${Math.round(d.temperature_2m_min[i])}°</strong><small>🌧 ${d.precipitation_probability_max?.[i]??0}%</small></article>`).join("");
    $("#exploreDestination").innerHTML=`<p class="eyebrow">SELECTED DESTINATION</p><h2>${escapeHTML(state.destination.name)}, ${escapeHTML(state.destination.country)}</h2><p>Current temperature: <strong>${Math.round(data.current.temperature_2m)}°C</strong> · ${weatherLabel(data.current.weather_code)} · Local time: ${escapeHTML(localTime(data.timezone))}</p><button class="button primary" id="exploreUseBtn">Use this destination</button>`;
  }

  async function convertCurrency() {
    const amount=Number($("#currencyAmount").value), from=$("#fromCurrency").value, to=$("#toCurrency").value, button=$("#convertBtn");
    if(!$("#currencyAmount").value.trim()||!Number.isFinite(amount)||amount<=0){$("#currencyResult").textContent="Enter an amount greater than zero.";return;}
    if(!from||!to){$("#currencyResult").textContent="Choose both currencies.";return;}
    if(from===to){$("#currencyResult").textContent="Choose two different currencies.";return;}
    button.disabled=true;button.textContent="Converting…";$("#currencyResult").textContent="Fetching the latest available reference rate…";
    try {
      const data=await fetchJSON(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`);
      const rate=data.rates?.[to];
      if(typeof rate!=="number")throw new Error("This currency pair is not available from the exchange-rate service.");
      const result=amount*rate;
      $("#currencyResult").innerHTML=`<span class="muted">${amount.toLocaleString()} ${from} equals</span><strong>${result.toLocaleString(undefined,{maximumFractionDigits:4})} ${to}</strong><span>1 ${from} = ${rate} ${to}</span>`;
      $("#currencyUpdated").textContent=`Rate date: ${data.date}. Rates are reference rates and may differ from provider or bank rates.`;
    } catch(error){$("#currencyResult").textContent=`Conversion failed: ${error.message}`;$("#currencyUpdated").textContent="Please check your connection and try again.";toast("Currency conversion failed.","error");}
    finally{button.disabled=false;button.textContent="Convert currency";}
  }

  function openActivity(activity=null) {
    $("#activityForm").reset();$("#activityError").textContent="";
    $("#activityId").value=activity?.id||"";
    $("#activityModalTitle").textContent=activity?"Edit activity":"Add activity";
    $("#activityTitle").value=activity?.title||"";
    $("#activityDate").value=activity?.date||today();
    $("#activityCategory").value=activity?.category||"Sightseeing";
    $("#activityStart").value=activity?.start||"09:00";
    $("#activityEnd").value=activity?.end||"10:00";
    $("#activityLocation").value=activity?.location||"";
    $("#activityCost").value=activity?.cost??0;
    $("#activityNotes").value=activity?.notes||"";
    $("#activityDialog").showModal();
  }
  function findConflict(candidate) {
    return state.activities.find(a=>a.id!==candidate.id&&a.date===candidate.date&&candidate.start<a.end&&candidate.end>a.start);
  }
  function saveActivity(event) {
    event.preventDefault();
    const activity={
      id:$("#activityId").value||uid(),title:$("#activityTitle").value.trim(),date:$("#activityDate").value,
      start:$("#activityStart").value,end:$("#activityEnd").value,location:$("#activityLocation").value.trim(),
      category:$("#activityCategory").value,cost:Number($("#activityCost").value),notes:$("#activityNotes").value.trim()
    };
    const error=$("#activityError");
    if(!activity.title||!activity.date||!activity.start||!activity.end||!activity.location){error.textContent="Please complete all required fields.";return;}
    if(activity.end<=activity.start){error.textContent="End time must be later than start time.";return;}
    if(!Number.isFinite(activity.cost)||activity.cost<0){error.textContent="Estimated cost cannot be negative.";return;}
    const conflict=findConflict(activity);
    if(conflict&&!confirm(`This overlaps with "${conflict.title}" (${conflict.start}–${conflict.end}). Save anyway?`))return;
    const index=state.activities.findIndex(a=>a.id===activity.id);
    if(index>=0)state.activities[index]=activity;else state.activities.push(activity);
    state.activities.sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
    $("#activityDialog").close();persist();renderAll();toast(index>=0?"Activity updated.":"Activity added.");
  }
  function renderItinerary() {
    const date=$("#dateFilter").value, category=$("#categoryFilter").value;
    const list=state.activities.filter(a=>(!date||a.date===date)&&(category==="all"||a.category===category)).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
    $("#activityCount").textContent=`${list.length} ${list.length===1?"activity":"activities"}`;
    if(!list.length){$("#itineraryList").innerHTML='<p class="empty-state">No activities match these filters. Add an activity or clear the filters.</p>';return;}
    const groups={};list.forEach(a=>(groups[a.date]??=[]).push(a));
    $("#itineraryList").innerHTML=Object.entries(groups).map(([date,items])=>`<section class="itinerary-day"><div class="day-heading"><h3>${escapeHTML(formatDate(date))}</h3><small>Daily total: ${money(items.reduce((s,a)=>s+a.cost,0))}</small></div>${items.map(a=>`<article class="activity-card"><div class="activity-time">${escapeHTML(a.start)}<br>↓<br>${escapeHTML(a.end)}</div><div><h3>${escapeHTML(a.title)}</h3><p>📍 ${escapeHTML(a.location)} · ${escapeHTML(a.category)} · ${money(a.cost)}</p>${a.notes?`<p>${escapeHTML(a.notes)}</p>`:""}</div><div class="activity-actions"><button class="mini-btn" data-edit-activity="${a.id}">Edit</button><button class="mini-btn" data-delete-activity="${a.id}">Delete</button></div></article>`).join("")}</section>`).join("");
  }

  function budgetStats() {
    const spent=state.activities.reduce((sum,a)=>sum+(Number(a.cost)||0),0);
    const remaining=state.budget-spent;
    const dates=[...new Set(state.activities.map(a=>a.date))];
    const average=dates.length?spent/dates.length:0;
    const pct=state.budget?Math.min(100,spent/state.budget*100):0;
    return {spent,remaining,average,pct,dates:dates.length};
  }
  function renderBudget() {
    $("#budgetAmount").value=state.budget||"";
    const s=budgetStats();
    $("#budgetSummary").innerHTML=`<div class="budget-summary"><div class="budget-tile"><small>Total budget</small><strong>${money(state.budget)}</strong></div><div class="budget-tile"><small>Estimated spent</small><strong>${money(s.spent)}</strong></div><div class="budget-tile"><small>Remaining</small><strong>${money(s.remaining)}</strong></div><div class="budget-tile"><small>Daily average</small><strong>${money(s.average)}</strong></div></div><div class="progress"><span style="width:${s.pct}%"></span></div><small class="muted">${s.pct.toFixed(1)}% of budget used${s.remaining<0?" · You are over budget":""}</small>`;
    const totals={};state.activities.forEach(a=>totals[a.category]=(totals[a.category]||0)+a.cost);
    const max=Math.max(1,...Object.values(totals));
    $("#budgetCategories").innerHTML=Object.entries(totals).length?Object.entries(totals).map(([name,value])=>`<div class="category-row"><span>${escapeHTML(name)}</span><div class="progress"><span style="width:${value/max*100}%"></span></div><strong>${money(value)}</strong></div>`).join(""):'<p class="empty-state">Category spending will appear after you add activities.</p>';
    $("#budgetActivityTable").innerHTML=state.activities.length?`<table class="data-table"><thead><tr><th>Activity</th><th>Date</th><th>Category</th><th>Cost</th></tr></thead><tbody>${state.activities.map(a=>`<tr><td>${escapeHTML(a.title)}</td><td>${escapeHTML(a.date)}</td><td>${escapeHTML(a.category)}</td><td>${money(a.cost)}</td></tr>`).join("")}</tbody></table>`:'<p class="empty-state">No activity costs to display.</p>';
  }

  function openTripDialog(trip=null) {
    state.editingTripId=trip?.id||null;
    $("#tripForm").reset();$("#tripError").textContent="";
    $("#tripModalTitle").textContent=trip?"Edit saved trip":"Save current trip";
    $("#tripName").value=trip?.name||(state.destination?`${state.destination.name} trip`:"My trip");
    $("#tripStart").value=trip?.startDate||today();
    $("#tripEnd").value=trip?.endDate||today();
    $("#tripNotes").value=trip?.notes||"";
    $("#tripDialog").showModal();
  }
  function saveTrip(event) {
    event.preventDefault();
    const name=$("#tripName").value.trim(),startDate=$("#tripStart").value,endDate=$("#tripEnd").value;
    if(!name||!startDate||!endDate){$("#tripError").textContent="Trip name and both dates are required.";return;}
    if(endDate<startDate){$("#tripError").textContent="End date cannot be before start date.";return;}
    const existing=state.trips.find(t=>t.id===state.editingTripId);
    if(existing){existing.name=name;existing.startDate=startDate;existing.endDate=endDate;existing.notes=$("#tripNotes").value.trim();}
    else {
      const trip={id:uid(),name,startDate,endDate,notes:$("#tripNotes").value.trim(),createdAt:new Date().toISOString(),destination:state.destination?{...state.destination}:null,activities:JSON.parse(JSON.stringify(state.activities)),budget:state.budget};
      state.trips.push(trip);state.activeTripId=trip.id;
    }
    $("#tripDialog").close();persist();renderAll();toast(existing?"Trip details updated.":"Trip saved.");
  }
  function openTrip(id) {
    const trip=state.trips.find(t=>t.id===id);if(!trip)return;
    state.activeTripId=trip.id;state.activities=Array.isArray(trip.activities)?trip.activities:[];state.budget=Number(trip.budget)||0;state.destination=trip.destination||null;
    if(state.destination){renderDestination();$("#destinationPanel").classList.remove("hidden");$("#headerDestination").textContent=`📍 ${state.destination.name}`;loadWeather();}
    else{$("#destinationPanel").classList.add("hidden");$("#headerDestination").textContent="No destination selected";}
    persist();renderAll();switchView("dashboard");toast(`Opened "${trip.name}".`);
  }
  function duplicateTrip(id) {
    const trip=state.trips.find(t=>t.id===id);if(!trip)return;
    const copy=JSON.parse(JSON.stringify(trip));copy.id=uid();copy.name=`${trip.name} (Copy)`;copy.createdAt=new Date().toISOString();copy.activities=copy.activities.map(a=>({...a,id:uid()}));
    state.trips.push(copy);persist();renderSavedTrips();renderStats();toast("Trip duplicated.");
  }
  function renderSavedTrips() {
    $("#savedTrips").innerHTML=state.trips.length?state.trips.map(t=>`<article class="saved-card"><p class="eyebrow">${t.id===state.activeTripId?"CURRENT TRIP":"SAVED TRIP"}</p><h3>${escapeHTML(t.name)}</h3><p>📍 ${escapeHTML(t.destination?.name||"No destination")} · ${escapeHTML(t.startDate)} to ${escapeHTML(t.endDate)}</p><p>${t.activities?.length||0} activities · Budget ${money(t.budget||0)}</p>${t.notes?`<p>${escapeHTML(t.notes)}</p>`:""}<div class="saved-actions"><button class="button primary" data-open-trip="${t.id}">Open</button><button class="mini-btn" data-rename-trip="${t.id}">Edit details</button><button class="mini-btn" data-duplicate-trip="${t.id}">Duplicate</button><button class="mini-btn" data-export-trip="${t.id}">Export JSON</button><button class="mini-btn" data-delete-trip="${t.id}">Delete</button></div></article>`).join(""):'<p class="empty-state">You have not saved any trips yet. Build a plan and save it here.</p>';
  }
  function deleteTrip(id) {
    const trip=state.trips.find(t=>t.id===id);if(!trip||!confirm(`Delete "${trip.name}"?`))return;
    state.trips=state.trips.filter(t=>t.id!==id);
    if(state.activeTripId===id){state.activeTripId=null;state.activities=[];state.budget=0;state.destination=null;$("#destinationPanel").classList.add("hidden");$("#headerDestination").textContent="No destination selected";}
    persist();renderAll();toast("Trip deleted.");
  }
  function exportTrip(trip) {
    const blob=new Blob([JSON.stringify(trip,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=`${trip.name.toLowerCase().replace(/[^a-z0-9]+/g,"-")||"trip"}.json`;a.click();URL.revokeObjectURL(url);
  }

  async function getPlaceByName(name, signal) {
    const data=await fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`,{signal});
    if(!data.results?.length)throw new Error(`No location found for "${name}".`);
    return data.results[0];
  }
  async function getCompareData(name, signal) {
    const p=await getPlaceByName(name,signal);
    const weather=await fetchJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`,{signal});
    return {place:p,weather};
  }
  async function comparePlaces(event) {
    event.preventDefault();
    const a=$("#compareA").value.trim(),b=$("#compareB").value.trim();
    if(a.length<2||b.length<2){setStatus("#compareStatus","Enter two destination names (at least two characters).");return;}
    if(a.toLowerCase()===b.toLowerCase()){setStatus("#compareStatus","Choose two different destinations.");return;}
    if(state.compareAbort)state.compareAbort.abort();state.compareAbort=new AbortController();
    const signal=state.compareAbort.signal;setStatus("#compareStatus","Loading both destinations…");$("#comparisonResult").innerHTML="";
    try {
      const [one,two]=await Promise.all([getCompareData(a,signal),getCompareData(b,signal)]);
      const card=(x)=>{const p=x.place,w=x.weather,c=w.current,d=w.daily;return `<article class="compare-card"><h3>${escapeHTML(p.name)}, ${escapeHTML(p.country||"")}</h3><p class="muted">${escapeHTML(p.timezone||"Timezone unavailable")}</p><div class="temperature">${Math.round(c.temperature_2m)}°C ${weatherIcon(c.weather_code)}</div><p>${weatherLabel(c.weather_code)} · Local time ${escapeHTML(localTime(w.timezone))}</p><div class="compare-line"><span>Coordinates</span><strong>${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}</strong></div><div class="compare-line"><span>Rain chance today</span><strong>${d.precipitation_probability_max?.[0]??"—"}%</strong></div><div class="compare-line"><span>7-day high average</span><strong>${(d.temperature_2m_max.reduce((s,n)=>s+n,0)/d.temperature_2m_max.length).toFixed(1)}°C</strong></div><div class="compare-line"><span>7-day low average</span><strong>${(d.temperature_2m_min.reduce((s,n)=>s+n,0)/d.temperature_2m_min.length).toFixed(1)}°C</strong></div></article>`;};
      $("#comparisonResult").innerHTML=`<div class="comparison-grid">${card(one)}${card(two)}</div>`;
      setStatus("#compareStatus","Comparison loaded. Search results use the first matching city for each entered name.");
    } catch(error){if(error.name!=="AbortError")setStatus("#compareStatus",`Comparison failed: ${error.message}`);}
  }

  function renderStats() {
    $("#statActivities").textContent=state.activities.length;
    $("#statSpent").textContent=money(budgetStats().spent);
    $("#statTrips").textContent=state.trips.length;
    $("#statDestination").textContent=state.destination?.name||"—";
    $("#headerDestination").textContent=state.destination?`📍 ${state.destination.name}`:"No destination selected";
  }
  function renderDashboardExtras() {
    const upcoming=[...state.activities].sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)).slice(0,5);
    $("#dashboardActivities").innerHTML=upcoming.length?upcoming.map(a=>`<div class="compact-item"><span><strong>${escapeHTML(a.title)}</strong><br><small>${escapeHTML(a.date)} · ${escapeHTML(a.start)}</small></span><strong>${money(a.cost)}</strong></div>`).join(""):'<p class="empty-state">No activities yet. Add your first plan.</p>';
    const s=budgetStats();
    $("#dashboardBudget").innerHTML=`<div class="budget-summary"><div class="budget-tile"><small>Budget</small><strong>${money(state.budget)}</strong></div><div class="budget-tile"><small>Spent</small><strong>${money(s.spent)}</strong></div></div><div class="progress"><span style="width:${s.pct}%"></span></div><small class="muted">${s.pct.toFixed(1)}% used · ${money(s.remaining)} remaining</small>`;
  }
  function renderAll() {
    renderStats();renderItinerary();renderBudget();renderSavedTrips();renderDashboardExtras();
  }
  function initCurrencyOptions() {
    const options=CURRENCIES.map(c=>`<option value="${c}">${c}</option>`).join("");
    $("#fromCurrency").innerHTML=options;$("#toCurrency").innerHTML=options;
    $("#fromCurrency").value="INR";$("#toCurrency").value="EUR";
  }

  // Event delegation: dynamic search results, activity cards and saved-trip actions.
  document.addEventListener("click",event=>{
    const usePlace=event.target.closest("#exploreUseBtn");if(usePlace){switchView("dashboard");return;}
    const nav=event.target.closest("[data-view]");if(nav){switchView(nav.dataset.view);return;}
    const jump=event.target.closest("[data-jump]");if(jump){switchView(jump.dataset.jump);return;}
    const close=event.target.closest("[data-close]");if(close){$("#"+close.dataset.close).close();return;}
    const select=event.target.closest("[data-select-place]");
    if(select){const results=$("#"+select.dataset.target),place=results._places?.[Number(select.dataset.selectPlace)];if(place)chooseDestination(place);return;}
    const edit=event.target.closest("[data-edit-activity]");if(edit){const item=state.activities.find(a=>a.id===edit.dataset.editActivity);if(item)openActivity(item);return;}
    const del=event.target.closest("[data-delete-activity]");if(del){const item=state.activities.find(a=>a.id===del.dataset.deleteActivity);if(item&&confirm(`Delete "${item.title}"?`)){state.activities=state.activities.filter(a=>a.id!==item.id);persist();renderAll();toast("Activity deleted.");}return;}
    const open=event.target.closest("[data-open-trip]");if(open){openTrip(open.dataset.openTrip);return;}
    const rename=event.target.closest("[data-rename-trip]");if(rename){openTripDialog(state.trips.find(t=>t.id===rename.dataset.renameTrip));return;}
    const duplicate=event.target.closest("[data-duplicate-trip]");if(duplicate){duplicateTrip(duplicate.dataset.duplicateTrip);return;}
    const deleteSaved=event.target.closest("[data-delete-trip]");if(deleteSaved){deleteTrip(deleteSaved.dataset.deleteTrip);return;}
    const exp=event.target.closest("[data-export-trip]");if(exp){const trip=state.trips.find(t=>t.id===exp.dataset.exportTrip);if(trip)exportTrip(trip);return;}
  });

  $("#searchForm").addEventListener("submit",e=>{e.preventDefault();const q=$("#searchInput").value.trim();if(q.length<2){setStatus("#searchStatus","Enter at least two characters.");return;}clearTimeout(state.searchTimer);if(state.searchAbort)state.searchAbort.abort();state.searchAbort=new AbortController();searchPlaces(q,"#searchResults","#searchStatus",state.searchAbort.signal);});
  $("#exploreSearchForm").addEventListener("submit",e=>{e.preventDefault();const q=$("#exploreSearchInput").value.trim();if(q.length<2){setStatus("#exploreSearchStatus","Enter at least two characters.");return;}if(state.searchAbort)state.searchAbort.abort();state.searchAbort=new AbortController();searchPlaces(q,"#exploreResults","#exploreSearchStatus",state.searchAbort.signal);});
  $("#searchInput").addEventListener("input",()=>scheduleSearch("#searchInput","#searchResults","#searchStatus"));
  $("#exploreSearchInput").addEventListener("input",()=>scheduleSearch("#exploreSearchInput","#exploreResults","#exploreSearchStatus"));
  $("#currencyForm").addEventListener("submit",e=>{e.preventDefault();convertCurrency();});
  $("#activityForm").addEventListener("submit",saveActivity);
  $("#tripForm").addEventListener("submit",saveTrip);
  $("#budgetForm").addEventListener("submit",e=>{e.preventDefault();const value=Number($("#budgetAmount").value);if(!Number.isFinite(value)||value<=0){toast("Enter a budget greater than zero.","error");return;}state.budget=value;persist();renderAll();toast("Budget saved.");});
  $("#compareForm").addEventListener("submit",comparePlaces);
  $("#addActivityBtn").addEventListener("click",()=>openActivity());
  $("#saveTripBtn").addEventListener("click",()=>openTripDialog());
  $("#dateFilter").addEventListener("change",renderItinerary);
  $("#categoryFilter").addEventListener("change",renderItinerary);
  $("#clearFiltersBtn").addEventListener("click",()=>{$("#dateFilter").value="";$("#categoryFilter").value="all";renderItinerary();});
  $("#themeBtn").addEventListener("click",toggleTheme);
  $("#settingsThemeBtn").addEventListener("click",toggleTheme);
  $("#refreshBtn").addEventListener("click",()=>{if(state.destination)loadWeather();else toast("Select a destination first.","error");});
  $("#refreshWeatherBtn").addEventListener("click",loadWeather);
  $("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
  $("#clearDataBtn").addEventListener("click",()=>{if(confirm("Delete all TripWise trips, activities, budget and preferences from this browser?")){localStorage.removeItem(STORAGE_KEY);state.trips=[];state.activities=[];state.budget=0;state.destination=null;state.activeTripId=null;state.favourites=[];state.theme="light";applyTheme();renderAll();$("#destinationPanel").classList.add("hidden");toast("Local TripWise data cleared.");}});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")$("#sidebar").classList.remove("open");});

  function applyTheme(){document.body.classList.toggle("dark",state.theme==="dark");$("#themeBtn").textContent=state.theme==="dark"?"☀":"☾";}
  function toggleTheme(){state.theme=state.theme==="dark"?"light":"dark";applyTheme();persist();}
  function startClock(){setInterval(()=>{if(state.destination){const p=state.destination;const item=$("#placeDetails .detail-item:last-child strong");if(item)item.textContent=localTime(p.timezone);}},1000);}

  function init() {
    loadStorage();applyTheme();initCurrencyOptions();
    if(state.destination){renderDestination();$("#destinationPanel").classList.remove("hidden");if(state.activeTripId)loadWeather();}
    renderAll();startClock();
    if("serviceWorker" in navigator && location.protocol==="https:"){ /* optional hosting capability; no worker required */ }
  }
  init();
})();
