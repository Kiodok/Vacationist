/**
 * Vacationist trip cost split calculator (/split-calculator/, /de/split-calculator/).
 *
 * Standalone, client-side only — no network calls, nothing persisted, nothing sent to a
 * server unless the user clicks "Continue in Vacationist" to open their numbers in the web app.
 * Mirrors the two-step debt-simplification algorithm the app itself uses
 * (packages/utils/src/settlements.ts computeSettlements()): net balance per person, then
 * greedily match the largest creditor against the largest debtor until everyone is at zero.
 *
 * Per-page copy comes from window.SPLIT_CALC_I18N, set inline by the embedding markdown page.
 */
(function () {
  var T = window.SPLIT_CALC_I18N || {};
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

  var peopleList = document.getElementById('sc-people');
  var expensesList = document.getElementById('sc-expenses');
  var addPersonBtn = document.getElementById('sc-add-person');
  var addExpenseBtn = document.getElementById('sc-add-expense');
  var calcBtn = document.getElementById('sc-calculate');
  var resultsEl = document.getElementById('sc-results');
  var currencyInput = document.getElementById('sc-currency');
  var tripTitleInput = document.getElementById('sc-trip-title');
  if (!peopleList || !expensesList || !calcBtn || !resultsEl) return;

  var nextId = 1;
  var people = (T.defaultPeople || ['You', 'Friend']).map(function (name) {
    return { id: nextId++, name: name };
  });
  var expenses = [];

  function personName(id) {
    var p = people.filter(function (p) { return p.id === id; })[0];
    return p ? p.name : '';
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

  function formatMoney(currencyCode, amount) {
    var sym = CURRENCY_SYMBOLS[currencyCode] || (currencyCode + ' ');
    var fixed = currencyCode === 'JPY' ? Math.round(amount).toString() : amount.toFixed(2);
    return sym + fixed;
  }

  function renderPeople() {
    peopleList.innerHTML = '';
    people.forEach(function (person) {
      var row = document.createElement('div');
      row.className = 'split-calc-row';
      var input = document.createElement('input');
      input.type = 'text';
      input.value = person.name;
      input.placeholder = T.personPlaceholder || 'Name';
      input.addEventListener('input', function () {
        person.name = input.value;
        renderExpenses();
      });
      row.appendChild(input);
      if (people.length > 1) {
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'split-calc-remove';
        remove.setAttribute('aria-label', T.removePerson || 'Remove');
        remove.textContent = '×';
        remove.addEventListener('click', function () {
          people = people.filter(function (p) { return p.id !== person.id; });
          expenses.forEach(function (e) {
            if (e.paidBy === person.id) e.paidBy = people[0] ? people[0].id : null;
            e.splitAmong = e.splitAmong.filter(function (id) { return id !== person.id; });
          });
          renderPeople();
          renderExpenses();
        });
        row.appendChild(remove);
      }
      peopleList.appendChild(row);
    });
  }

  function renderExpenses() {
    expensesList.innerHTML = '';
    expenses.forEach(function (expense) {
      var row = document.createElement('div');
      row.className = 'split-calc-row';

      var desc = document.createElement('input');
      desc.type = 'text';
      desc.value = expense.description;
      desc.placeholder = T.expenseDesc || 'What was it for?';
      desc.addEventListener('input', function () { expense.description = desc.value; });
      row.appendChild(desc);

      var amount = document.createElement('input');
      amount.type = 'number';
      amount.min = '0';
      amount.step = '0.01';
      amount.value = expense.amount === null ? '' : expense.amount;
      amount.placeholder = '0.00';
      amount.addEventListener('input', function () {
        var v = parseFloat(amount.value);
        expense.amount = isNaN(v) ? null : v;
      });
      row.appendChild(amount);

      var paidBy = document.createElement('select');
      people.forEach(function (person) {
        var opt = document.createElement('option');
        opt.value = person.id;
        opt.textContent = person.name;
        if (person.id === expense.paidBy) opt.selected = true;
        paidBy.appendChild(opt);
      });
      paidBy.addEventListener('change', function () { expense.paidBy = Number(paidBy.value); });
      row.appendChild(paidBy);

      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'split-calc-remove';
      remove.setAttribute('aria-label', T.removeExpense || 'Remove');
      remove.textContent = '×';
      remove.addEventListener('click', function () {
        expenses = expenses.filter(function (e) { return e !== expense; });
        renderExpenses();
      });
      row.appendChild(remove);

      var among = document.createElement('div');
      among.className = 'split-among';
      people.forEach(function (person) {
        var label = document.createElement('label');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = expense.splitAmong.indexOf(person.id) !== -1;
        cb.addEventListener('change', function () {
          if (cb.checked) {
            if (expense.splitAmong.indexOf(person.id) === -1) expense.splitAmong.push(person.id);
          } else {
            expense.splitAmong = expense.splitAmong.filter(function (id) { return id !== person.id; });
          }
        });
        label.appendChild(cb);
        label.appendChild(document.createTextNode(person.name));
        among.appendChild(label);
      });
      row.appendChild(among);

      expensesList.appendChild(row);
    });
  }

  addPersonBtn && addPersonBtn.addEventListener('click', function () {
    var person = { id: nextId++, name: (T.personPlaceholder || 'Person') + ' ' + people.length };
    people.push(person);
    expenses.forEach(function (e) { e.splitAmong.push(person.id); });
    renderPeople();
    renderExpenses();
  });

  addExpenseBtn && addExpenseBtn.addEventListener('click', function () {
    expenses.push({
      description: '',
      amount: null,
      paidBy: people[0] ? people[0].id : null,
      splitAmong: people.map(function (p) { return p.id; }),
    });
    renderExpenses();
  });

  function roundCurrency(n) { return Math.round(n * 100) / 100; }
  var EPSILON = 0.01;

  /** Same two-step shape as packages/utils/src/settlements.ts computeSettlements(). */
  function computeSettlements(balances) {
    var creditors = [];
    var debtors = [];
    Object.keys(balances).forEach(function (id) {
      var amount = balances[id];
      if (Math.abs(amount) < EPSILON) return;
      if (amount > 0) creditors.push({ id: Number(id), amount: amount });
      else debtors.push({ id: Number(id), amount: -amount });
    });
    creditors.sort(function (a, b) { return b.amount - a.amount; });
    debtors.sort(function (a, b) { return b.amount - a.amount; });

    var settlements = [];
    var ci = 0, di = 0;
    while (ci < creditors.length && di < debtors.length) {
      var transfer = Math.min(creditors[ci].amount, debtors[di].amount);
      var rounded = roundCurrency(transfer);
      if (rounded > 0) settlements.push({ from: debtors[di].id, to: creditors[ci].id, amount: rounded });
      creditors[ci].amount -= transfer;
      debtors[di].amount -= transfer;
      if (Math.abs(creditors[ci].amount) < EPSILON) ci++;
      if (Math.abs(debtors[di].amount) < EPSILON) di++;
    }
    return settlements;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  calcBtn.addEventListener('click', function () {
    resultsEl.hidden = false;
    resultsEl.innerHTML = '';

    if (people.length < 2) {
      resultsEl.innerHTML = '<p class="split-calc-empty">' + escapeHtml(T.needTwo || 'Add at least 2 people.') + '</p>';
      return;
    }

    var balances = {};
    people.forEach(function (p) { balances[p.id] = 0; });
    var validExpenses = [];
    var total = 0;

    expenses.forEach(function (e, idx) {
      if (!e.amount || e.amount <= 0 || !e.splitAmong.length || e.paidBy === null) return;
      var share = e.amount / e.splitAmong.length;
      balances[e.paidBy] = (balances[e.paidBy] || 0) + e.amount;
      e.splitAmong.forEach(function (id) { balances[id] = (balances[id] || 0) - share; });
      total += e.amount;

      var paidByName = (personName(e.paidBy) || (T.personPlaceholder || 'Person')).trim().slice(0, 60);
      var splitNames = e.splitAmong
        .map(function (id) { return (personName(id) || '').trim().slice(0, 60); })
        .filter(Boolean);
      if (!splitNames.length) return;

      validExpenses.push({
        title: ((e.description || '').trim() || ((T.defaultExpensePrefix || 'Expense') + ' ' + (idx + 1))).slice(0, 120),
        amount: roundCurrency(e.amount),
        paidBy: paidByName,
        splitAmong: splitNames.slice(0, 30),
      });
    });

    var settlements = computeSettlements(balances);
    var currencyCode = (currencyInput && currencyInput.value && /^[A-Z]{3}$/.test(currencyInput.value))
      ? currencyInput.value
      : 'EUR';

    if (!settlements.length) {
      resultsEl.innerHTML = '<p class="split-calc-empty">' + escapeHtml(T.allSettled || 'Everyone is settled up.') + '</p>';
    } else {
      var wrap = document.createElement('div');
      wrap.className = 'split-calc-settlement';
      settlements.forEach(function (s) {
        var row = document.createElement('div');
        row.className = 'split-calc-settlement-row';
        var fromName = escapeHtml(personName(s.from));
        var toName = escapeHtml(personName(s.to));
        var amountText = escapeHtml(formatMoney(currencyCode, s.amount));
        row.innerHTML = (T.settleLine || '{from} owes {to}: {amount}')
          .replace('{from}', '<strong>' + fromName + '</strong>')
          .replace('{to}', '<strong>' + toName + '</strong>')
          .replace('{amount}', amountText);
        wrap.appendChild(row);
      });
      resultsEl.appendChild(wrap);
    }

    if (validExpenses.length > 0 && validExpenses.length <= 50) {
      var cleanPeople = people
        .map(function (p) { return (p.name || '').trim().slice(0, 60); })
        .filter(Boolean)
        .slice(0, 30);
      var titleVal = tripTitleInput && tripTitleInput.value ? tripTitleInput.value.trim().slice(0, 100) : '';
      var payload = {
        v: 1,
        source: 'split',
        currency: currencyCode,
        people: cleanPeople.length ? cleanPeople : ['You'],
        expenses: validExpenses,
        settlements: settlements.slice(0, 50).map(function (s) {
          return {
            from: (personName(s.from) || 'Member').trim().slice(0, 60),
            to: (personName(s.to) || 'Member').trim().slice(0, 60),
            amount: s.amount,
          };
        }),
        budget_per_person: roundCurrency(total / Math.max(1, cleanPeople.length || people.length)),
      };
      if (titleVal) payload.title = titleVal;

      var encoded = encodePayload(payload);
      if (encoded.length <= 16384) {
        var box = document.createElement('div');
        box.className = 'calc-import-box';
        var link = document.createElement('a');
        link.className = 'calc-import-cta';
        link.href = IMPORT_BASE_URL + encoded;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = T.importCta || 'Continue in Vacationist →';
        box.appendChild(link);
        var hint = document.createElement('p');
        hint.className = 'calc-import-hint';
        hint.textContent = T.importHint || 'Opens a new trip pre-filled with your currency, expenses, and settle-up breakdown.';
        box.appendChild(hint);
        resultsEl.appendChild(box);
      }
    }
  });

  // Seed one example expense so the "Calculate" button has something to show immediately.
  if (people.length >= 2) {
    expenses.push({
      description: T.exampleDesc || '',
      amount: null,
      paidBy: people[0] ? people[0].id : null,
      splitAmong: people.map(function (p) { return p.id; }),
    });
  }

  renderPeople();
  renderExpenses();
})();
