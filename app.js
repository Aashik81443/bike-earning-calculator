(function () {
  "use strict";

  const STORAGE_KEY = "rideledger-simple-v1";
  // Maintenance covers servicing, oil, tyres and parts (Rs. per km).
  const DEFAULTS = { mileage: 47, petrolPrice: 200, commission: 10, maintenance: 1.75 };
  const SETTING_IDS = Object.keys(DEFAULTS);

  const $ = (id) => document.getElementById(id);
  const num = (value) => {
    const n = parseFloat(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const rs = (value, decimals = 0) => `Rs. ${value.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  const blankRide = () => ({ km: "", fare: "", extra: "" });
  const blankTotal = () => ({ fare: "", extra: "", rides: "" });
  const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

  let firstVisit = false;
  let data = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      firstVisit = !raw;
      const saved = JSON.parse(raw) || {};
      const rides = Array.isArray(saved.rides) && saved.rides.length
        ? saved.rides.map((r) => ({ km: String(r.km ?? ""), fare: String(r.fare ?? ""), extra: String(r.extra ?? "") }))
        : [blankRide()];
      // Per-ride km is off by default, but stays on for anyone who already entered ride km.
      const perRideKm = typeof saved.perRideKm === "boolean" ? saved.perRideKm : rides.some((r) => num(r.km) > 0);
      // Older versions had a separate "bike wear" rate: fold it into maintenance once.
      const settings = { ...DEFAULTS, ...(saved.settings || {}) };
      if ("bikeWear" in settings) {
        const oldMaintenance = saved.settings.maintenance ?? 1;
        settings.maintenance = String(Math.round((num(oldMaintenance) + num(settings.bikeWear)) * 100) / 100);
        delete settings.bikeWear;
      }
      // "rides" = ride by ride, "total" = only today's totals. Each mode keeps its own numbers.
      // Today's total is the default. Keep ride by ride only if it was chosen, or rides were already entered.
      const hasRideData = rides.some((r) => num(r.fare) || num(r.extra) || num(r.km));
      const mode = saved.mode === "rides" || saved.mode === "total" ? saved.mode : hasRideData ? "rides" : "total";
      const t = saved.dayTotal || {};
      const dayTotal = { fare: String(t.fare ?? ""), extra: String(t.extra ?? ""), rides: String(t.rides ?? "") };
      return { settings, meterKm: String(saved.meterKm ?? ""), perRideKm, mode, dayTotal, rides };
    } catch (error) {
      firstVisit = true;
      return { settings: { ...DEFAULTS }, meterKm: "", perRideKm: false, mode: "total", dayTotal: blankTotal(), rides: [blankRide()] };
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.error("Could not save.", error);
    }
  }

  // ---------- Calculations ----------

  function rates() {
    const s = data.settings;
    const mileage = num(s.mileage);
    const petrolPerKm = mileage ? num(s.petrolPrice) / mileage : 0;
    return {
      petrolPerKm,
      maintenance: num(s.maintenance),
      costPerKm: petrolPerKm + num(s.maintenance),
      commissionRate: Math.min(num(s.commission), 100) / 100
    };
  }

  // Commission is only on the inDrive fare, never on the extra.
  function rideProfit(ride, r) {
    return num(ride.fare) * (1 - r.commissionRate) + num(ride.extra) - num(ride.km) * r.costPerKm;
  }

  // What the rider keeps from one ride before petrol and bike costs.
  function rideEarned(ride, r) {
    return num(ride.fare) * (1 - r.commissionRate) + num(ride.extra);
  }

  function calculate() {
    const r = rates();
    let rideKm = 0, fare = 0, extra = 0, filled = 0;
    if (data.mode === "total") {
      fare = num(data.dayTotal.fare);
      extra = num(data.dayTotal.extra);
      filled = Math.round(num(data.dayTotal.rides));
    } else {
      data.rides.forEach((ride) => {
        if (data.perRideKm) rideKm += num(ride.km); // hidden km never counts
        fare += num(ride.fare);
        extra += num(ride.extra);
        if ((data.perRideKm && num(ride.km)) || num(ride.fare) || num(ride.extra)) filled += 1;
      });
    }
    // The bike meter total wins over the per-ride km when it's filled.
    const meterKm = num(data.meterKm);
    const usingMeter = meterKm > 0;
    const km = usingMeter ? meterKm : rideKm;
    const petrol = km * r.petrolPerKm;
    const commission = fare * r.commissionRate;
    const maintenance = km * r.maintenance;
    const total = fare + extra;
    // Round each piece first so "from rides + extra = profit" always adds up on screen.
    const fromRides = Math.round(total - petrol - commission - maintenance - extra);
    const extraRounded = Math.round(extra);
    return { r, km, rideKm, usingMeter, fare, extra, total, filled, petrol, commission, maintenance, fromRides, extraRounded, profit: fromRides + extraRounded };
  }

  // ---------- Rendering ----------

  function renderRides() {
    const list = $("rides");
    list.replaceChildren();
    // Newest ride on top, numbered in the order they were added.
    for (let i = data.rides.length - 1; i >= 0; i--) {
      const ride = data.rides[i];
      const card = document.createElement("div");
      card.className = "ride";
      card.innerHTML = `
        <div class="ride-top">
          <span class="ride-no">Ride ${i + 1}</span>
          <span class="ride-profit" data-profit="${i}"></span>
          <button class="remove" type="button" data-remove="${i}" aria-label="Remove ride ${i + 1}">×</button>
        </div>
        <div class="ride-fields">
          <label class="km-field">Km<input type="text" inputmode="decimal" autocomplete="off" placeholder="optional" data-i="${i}" data-field="km"></label>
          <label>inDrive fare<input type="text" inputmode="decimal" autocomplete="off" placeholder="Rs." data-i="${i}" data-field="fare"></label>
          <label>Extra<input type="text" inputmode="decimal" autocomplete="off" placeholder="Rs." data-i="${i}" data-field="extra"></label>
        </div>`;
      card.querySelectorAll("input").forEach((input) => { input.value = ride[input.dataset.field]; });
      list.appendChild(card);
    }
    $("rideCount").textContent = plural(data.rides.length, "ride");
  }

  function renderResults() {
    const c = calculate();
    const r = c.r;
    const s = data.settings;
    const losing = c.profit < 0;

    // Bike settings
    $("petrolPerKm").textContent = rs(r.petrolPerKm, 2);
    $("costPerKm").textContent = rs(r.costPerKm, 2);
    $("costChip").textContent = `${rs(r.costPerKm, 2)}/km`;
    $("bikeSummary").textContent = `${num(s.mileage)} km/L · Rs. ${num(s.petrolPrice)}/L`;

    // Header and bottom bar
    $("heroProfit").textContent = rs(c.profit);
    $("heroProfit").classList.toggle("loss", losing);
    $("heroMoney").textContent = rs(c.total);
    $("heroKm").textContent = `${Math.round(c.km * 10) / 10} km`;
    const totalMode = data.mode === "total";
    const ridesUnknown = totalMode && !c.filled;
    $("heroRides").textContent = ridesUnknown ? "–" : String(c.filled);
    $("barProfit").textContent = rs(c.profit);
    $("barProfit").classList.toggle("loss", losing);
    $("barRides").textContent = ridesUnknown ? "today's total" : plural(c.filled, "ride");
    $("rideCount").textContent = totalMode ? (ridesUnknown ? "Total only" : plural(c.filled, "ride")) : plural(data.rides.length, "ride");

    // Which km the costs use
    $("kmSource").textContent = c.usingMeter
      ? `Using bike meter: ${Math.round(c.km * 10) / 10} km for petrol and costs.`
      : c.rideKm > 0
        ? `Using km from rides: ${Math.round(c.rideKm * 10) / 10} km for petrol and costs.`
        : !totalMode && data.perRideKm
          ? "Add Total km today, or km on each ride, to count petrol and costs."
          : "Add Total km today to count petrol and costs.";
    $("kmSource").classList.toggle("warn", c.km === 0 && c.total > 0);

    // On each ride card: profit when that ride has its own km (and the meter isn't used),
    // otherwise what you keep after inDrive's fee.
    document.querySelectorAll("[data-profit]").forEach((el) => {
      const ride = data.rides[Number(el.dataset.profit)];
      const rideKm = data.perRideKm ? num(ride.km) : 0;
      const has = ride && (rideKm || num(ride.fare) || num(ride.extra));
      const showProfit = has && !c.usingMeter && rideKm > 0;
      const value = !has ? 0 : Math.round(showProfit ? rideProfit(ride, r) : rideEarned(ride, r));
      el.textContent = !has ? "" : showProfit ? `${value < 0 ? "Loss" : "Profit"} ${rs(Math.abs(value))}` : `After fee ${rs(value)}`;
      el.classList.toggle("loss", value < 0);
      el.classList.toggle("earned", has && !showProfit);
    });

    // Split
    $("moneyLine").innerHTML = `${rs(c.fare)} <span>inDrive fare</span> + ${rs(c.extra)} <span>extra</span> = <strong>${rs(c.total)}</strong>`;

    const parts = [
      { cls: "petrol", label: "Petrol", note: "Keep to fill petrol", amount: c.petrol },
      { cls: "commission", label: "inDrive commission", note: `Pay to inDrive (${num(s.commission)}% of inDrive fare only)`, amount: c.commission },
      { cls: "maintenance", label: "Maintenance", note: "Save for servicing, oil, tyres and parts", amount: c.maintenance }
    ];
    const base = Math.max(c.total, c.petrol + c.commission + c.maintenance);
    const pct = (amount) => base > 0 ? Math.max(0, (amount / base) * 100) : 0;

    $("stack").innerHTML = [...parts, { cls: "profit", amount: Math.max(0, c.profit) }]
      .map((p) => `<span class="${p.cls}" style="width:${pct(p.amount).toFixed(2)}%"></span>`).join("");

    $("split").innerHTML = parts.map((p) => `
      <div class="part ${p.cls}">
        <i></i>
        <div class="part-text"><span>${p.label}</span><small>${p.note}</small></div>
        <div class="part-amount"><strong>${rs(p.amount)}</strong><small>${c.total > 0 ? Math.round(pct(p.amount)) + "%" : ""}</small></div>
      </div>`).join("") + `
      <div class="profit-box${losing ? " loss" : ""}">
        <div class="profit-top">
          <span>${losing ? "Loss" : "Your profit"}<small>${losing ? "Your costs are more than you earned" : "This is yours to take home"}</small></span>
          <strong>${rs(c.profit)}</strong>
        </div>
        <div class="equation">
          <div><strong>${rs(c.fromRides)}</strong><span>From rides</span></div>
          <b>+</b>
          <div><strong>${rs(c.extraRounded)}</strong><span>Extra</span></div>
          <b>=</b>
          <div class="eq-total"><strong>${rs(c.profit)}</strong><span>Total profit</span></div>
        </div>
      </div>`;
  }

  // ---------- Events ----------

  // Text boxes (not number boxes) so values never change by scrolling or arrow keys.
  // Keep only digits and one decimal point; a comma counts as a decimal point.
  function cleanNumber(input) {
    const raw = input.value;
    let clean = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "");
    const dot = clean.indexOf(".");
    if (dot !== -1) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, "");
    if (clean !== raw) {
      const pos = Math.max(0, (input.selectionStart || 0) - (raw.length - clean.length));
      input.value = clean;
      input.setSelectionRange(pos, pos);
    }
  }

  function bind() {
    if (firstVisit) $("bike").open = true;

    // Runs before the other input handlers, so they always see a clean value.
    document.addEventListener("input", (event) => {
      if (event.target.matches('input[inputmode="decimal"], input[inputmode="numeric"]')) cleanNumber(event.target);
    }, true);

    // Ride by ride  /  Today's total
    const applyMode = () => {
      document.body.classList.toggle("total-mode", data.mode === "total");
      document.querySelectorAll("[data-mode]").forEach((button) => {
        button.setAttribute("aria-checked", String(button.dataset.mode === data.mode));
      });
    };
    applyMode();
    document.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        data.mode = button.dataset.mode;
        applyMode();
        save();
        renderResults();
      });
    });

    document.querySelectorAll("[data-total]").forEach((input) => {
      input.value = data.dayTotal[input.dataset.total];
      input.addEventListener("input", () => {
        data.dayTotal[input.dataset.total] = input.value;
        save();
        renderResults();
      });
    });

    const applyKmToggle = () => {
      $("perRideKm").checked = data.perRideKm;
      $("rides").classList.toggle("no-km", !data.perRideKm);
    };
    applyKmToggle();
    $("perRideKm").addEventListener("change", () => {
      data.perRideKm = $("perRideKm").checked;
      applyKmToggle();
      save();
      renderResults();
    });

    $("meterKm").value = data.meterKm;
    $("meterKm").addEventListener("input", () => {
      data.meterKm = $("meterKm").value;
      save();
      renderResults();
    });

    SETTING_IDS.forEach((id) => {
      $(id).value = data.settings[id];
      $(id).addEventListener("input", () => {
        data.settings[id] = $(id).value;
        save();
        renderResults();
      });
    });

    $("rides").addEventListener("input", (event) => {
      const input = event.target;
      if (!input.dataset.field) return;
      data.rides[Number(input.dataset.i)][input.dataset.field] = input.value;
      save();
      renderResults();
    });

    $("rides").addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove]");
      if (!button) return;
      const i = Number(button.dataset.remove);
      const ride = data.rides[i];
      const hasData = ride.km || ride.fare || ride.extra;
      if (hasData && !window.confirm(`Remove ride ${i + 1}?`)) return;
      data.rides.splice(i, 1);
      if (!data.rides.length) data.rides.push(blankRide());
      save();
      renderRides();
      renderResults();
    });

    $("addRide").addEventListener("click", () => {
      data.rides.push(blankRide());
      save();
      renderRides();
      renderResults();
      const first = $("rides").querySelector("input");
      first.closest(".ride").classList.add("new");
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      first.focus({ preventScroll: true });
    });

    $("profitJump").addEventListener("click", () => {
      $("splitCard").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    $("newDay").addEventListener("click", () => {
      if (!window.confirm("Clear today's rides, totals and km, and start a new day? Your bike settings will stay.")) return;
      data.rides = [blankRide()];
      data.meterKm = "";
      $("meterKm").value = "";
      data.dayTotal = blankTotal();
      document.querySelectorAll("[data-total]").forEach((input) => { input.value = ""; });
      save();
      renderRides();
      renderResults();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  bind();
  renderRides();
  renderResults();

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
