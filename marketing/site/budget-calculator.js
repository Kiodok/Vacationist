/**
 * Vacationist trip budget estimator (/budget-calculator/, /de/budget-calculator/).
 *
 * Standalone, client-side only — no network calls, nothing saved, nothing sent to a server
 * unless the user clicks "Create this trip in Vacationist" to carry the numbers into a new trip.
 * Per-page copy comes from window.BUDGET_CALC_I18N, set inline by the embedding markdown page.
 */
(function () {
  var T = window.BUDGET_CALC_I18N || {};
  var IMPORT_BASE_URL = 'https://web.vacationist.app/trip/create?import=';
  var CURRENCY_SYMBOLS = {
    EUR: '€',
    CHF: 'CHF ',
    USD: '$',
    GBP: '£',
    CAD: 'CA$',
    AUD: 'A$',
    JPY: '¥',
    SEK: 'kr ',
    NOK: 'kr ',
    DKK: 'kr ',
    PLN: 'zł ',
    CZK: 'Kč ',
  };

  var titleInput = document.getElementById('bc-trip-title');
  var currencyInput = document.getElementById('bc-currency');
  var travelersInput = document.getElementById('bc-travelers');
  var nightsInput = document.getElementById('bc-nights');
  var stayPerNightInput = document.getElementById('bc-stay-night');
  var transportInput = document.getElementById('bc-transport');
  var foodPerDayInput = document.getElementById('bc-food-day');
  var activitiesInput = document.getElementById('bc-activities');
  var bufferInput = document.getElementById('bc-buffer');

  var totalEl = document.getElementById('bc-total');
  var perPersonEl = document.getElementById('bc-per-person');
  var perDayEl = document.getElementById('bc-per-day');
  var breakdownEl = document.getElementById('bc-breakdown');
  var ctaEl = document.getElementById('bc-import-cta');

  if (!travelersInput || !nightsInput || !totalEl || !perPersonEl || !ctaEl) return;

  function num(el, fallback) {
    var v = parseFloat(el && el.value);
    return isNaN(v) || v < 0 ? fallback : v;
  }

  function intVal(el, min, max, fallback) {
    var v = Math.floor(num(el, fallback));
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function roundCurrency(n) { return Math.round(n * 100) / 100; }

  function formatMoney(currencyCode, amount) {
    var sym = CURRENCY_SYMBOLS[currencyCode] || (currencyCode + ' ');
    var fixed = currencyCode === 'JPY' ? Math.round(amount).toString() : amount.toFixed(2);
    return sym + fixed;
  }

  function encodePayload(obj) {
    var json = JSON.stringify(obj);
    var bytes;
    if (typeof TextEncoder !== 'undefined') {
      bytes = new TextEncoder().encode(json);
    } else {
      var str = unescape(encodeURIComponent(json));
      bytes = new Uint8Array(str.length);
      for (var i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i);
    }
    var binary = '';
    for (var j = 0; j < bytes.length; j++) binary += String.fromCharCode(bytes[j]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function recalculate() {
    var currencyCode = (currencyInput && currencyInput.value && /^[A-Z]{3}$/.test(currencyInput.value))
      ? currencyInput.value
      : 'EUR';
    var travelers = intVal(travelersInput, 1, 100, 4);
    var nights = intVal(nightsInput, 1, 365, 4);
    var days = nights + 1;

    var stayTotal = roundCurrency(num(stayPerNightInput, 0) * nights);
    var transportTotal = roundCurrency(num(transportInput, 0) * travelers);
    var foodTotal = roundCurrency(num(foodPerDayInput, 0) * travelers * days);
    var activitiesTotal = roundCurrency(num(activitiesInput, 0) * travelers);
    var bufferPct = Math.min(100, Math.max(0, num(bufferInput, 0)));

    var subtotal = stayTotal + transportTotal + foodTotal + activitiesTotal;
    var bufferAmount = roundCurrency(subtotal * (bufferPct / 100));
    var totalBudget = roundCurrency(subtotal + bufferAmount);
    var perPerson = totalBudget > 0 ? roundCurrency(totalBudget / travelers) : 0;
    var perDayPerPerson = perPerson > 0 ? roundCurrency(perPerson / days) : 0;

    totalEl.textContent = formatMoney(currencyCode, totalBudget);
    perPersonEl.textContent = formatMoney(currencyCode, perPerson);
    if (perDayEl) perDayEl.textContent = formatMoney(currencyCode, perDayPerPerson);

    var labels = T.categories || {};
    var categories = [
      { key: 'accommodation', label: labels.accommodation || 'Accommodation', amount: stayTotal },
      { key: 'transport', label: labels.transport || 'Transport & flights', amount: transportTotal },
      { key: 'food', label: labels.food || 'Food & drinks', amount: foodTotal },
      { key: 'activities', label: labels.activities || 'Activities & extras', amount: activitiesTotal },
    ];
    if (bufferAmount > 0) {
      categories.push({
        key: 'buffer',
        label: (labels.buffer || 'Buffer') + ' (' + bufferPct + '%)',
        amount: bufferAmount,
      });
    }

    if (breakdownEl) {
      breakdownEl.innerHTML = '';
      categories.forEach(function (cat) {
        if (cat.amount <= 0) return;
        var row = document.createElement('div');
        row.className = 'budget-calc-breakdown-row';
        var labelSpan = document.createElement('span');
        labelSpan.textContent = cat.label;
        var valStrong = document.createElement('strong');
        valStrong.textContent = formatMoney(currencyCode, cat.amount);
        row.appendChild(labelSpan);
        row.appendChild(valStrong);
        breakdownEl.appendChild(row);
      });
    }

    if (totalBudget > 0 && perPerson > 0) {
      var titleVal = titleInput && titleInput.value ? titleInput.value.trim().slice(0, 100) : '';
      var payload = {
        v: 1,
        source: 'budget',
        currency: currencyCode,
        travelers: travelers,
        nights: nights,
        budget_per_person: Math.min(1000000, perPerson),
        total_budget: Math.min(100000000, totalBudget),
        categories: categories.filter(function (c) { return c.amount > 0; }),
        buffer_percent: bufferPct,
      };
      if (titleVal) payload.title = titleVal;
      ctaEl.href = IMPORT_BASE_URL + encodePayload(payload);
      ctaEl.removeAttribute('aria-disabled');
      ctaEl.style.opacity = '';
      ctaEl.style.pointerEvents = '';
    } else {
      ctaEl.href = '#budget-calc';
      ctaEl.setAttribute('aria-disabled', 'true');
      ctaEl.style.opacity = '0.5';
      ctaEl.style.pointerEvents = 'none';
    }
  }

  [
    titleInput,
    currencyInput,
    travelersInput,
    nightsInput,
    stayPerNightInput,
    transportInput,
    foodPerDayInput,
    activitiesInput,
    bufferInput,
  ].forEach(function (el) {
    if (!el) return;
    el.addEventListener('input', recalculate);
    el.addEventListener('change', recalculate);
  });

  recalculate();
})();
