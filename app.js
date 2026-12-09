import { MAX_RATE, MAX_TERM, MAX_PRINCIPAL, scenarios, floatingRate, simulate } from './mortgage.js';
import { mountPaymentChart } from './chart.js';

const palette = ['#704fe7', '#138876', '#b96922', '#2874c6', '#b44583', '#54671e'];
const storageKey = 'mortgage-lab:v1';
const defaults = {
  principal: '1.500.000.000',
  term: '20',
  floating: '11',
  variance: '2',
  incomeShare: '',
  offers: [
    { id: '1', name: '1-year fixed', phases: [{ years: '1', rate: '3' }] },
    { id: '2', name: '3-year fixed', phases: [{ years: '3', rate: '4' }] },
    { id: '3', name: 'Fixed Berjenjang', phases: [{ years: '2', rate: '3.75' }, { years: '2', rate: '6.25' }, { years: '3', rate: '8.75' }] },
  ],
};

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.offers) && saved.offers.length) return { ...defaults, ...saved };
  } catch {
    // The simulator also works with browser storage disabled.
  }
  return structuredClone(defaults);
}

const state = readState();
const selection = { scenario: 'base', tab: 'overview', offer: null, year: 1 };
let nextId = Math.max(...state.offers.map(offer => Number(offer.id))) + 1;
const panel = document.querySelector('#result-panel');
const offerList = document.querySelector('#offer-list');
const scenarioButtons = document.querySelector('#scenario-buttons');
const validation = document.querySelector('#validation');
const exportButton = document.querySelector('#export');
const tabs = [...document.querySelectorAll('[data-tab]')];
let chartCleanup;
let result;

const rupiah = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const incomeTarget = value => Math.ceil(Number(value.toFixed(2)));
const fullMoney = value => 'Rp ' + rupiah.format(value);
const percentage = value => number.format(value) + '%';

function compactMoney(value) {
  if (value >= 1e12) return 'Rp ' + number.format(value / 1e12) + ' T';
  if (value >= 1e9) return 'Rp ' + number.format(value / 1e9) + ' B';
  if (value >= 1e6) return 'Rp ' + number.format(value / 1e6) + ' M';
  return fullMoney(value);
}

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, character => entities[character]);
}

function dot(color) {
  return `<span class="dot" style="--offer-color:${color}" aria-hidden="true"></span>`;
}

function renderOffers() {
  offerList.innerHTML = state.offers.map((offer, index) => `
    <div class="offer-card" data-offer="${offer.id}">
      <div class="offer-head">
        ${dot(palette[index % palette.length])}
        <input class="offer-name" data-offer-name maxlength="60" value="${escapeHtml(offer.name)}" aria-label="Name of offer ${index + 1}">
        ${state.offers.length > 1 ? '<button class="icon-button" type="button" data-action="remove-offer" aria-label="Remove offer" title="Remove offer">×</button>' : ''}
      </div>
      <div class="phase-labels" aria-hidden="true"><span>Fixed period</span><span>Annual rate</span></div>
      ${offer.phases.map((phase, phaseIndex) => `
        <div class="phase" data-phase="${phaseIndex}">
          <div class="input-wrap"><input type="number" min="1" max="${MAX_TERM}" step="1" value="${escapeHtml(phase.years)}" data-phase-key="years" aria-label="Offer ${index + 1}, period ${phaseIndex + 1} duration"><span class="suffix">yr</span></div>
          <div class="input-wrap"><input type="number" min="0" max="${MAX_RATE}" step="any" value="${escapeHtml(phase.rate)}" data-phase-key="rate" aria-label="Offer ${index + 1}, period ${phaseIndex + 1} annual rate"><span class="suffix">%</span></div>
          <button class="icon-button phase-remove" type="button" data-action="remove-phase" aria-label="Remove fixed period ${phaseIndex + 1}" title="Remove fixed period">×</button>
        </div>
      `).join('')}
      ${offer.phases.length === 0 ? '<p class="floating-only">Floating from the first month.</p>' : ''}
      <button class="button add-phase" type="button" data-action="add-phase"><span aria-hidden="true">+</span> Add fixed period</button>
    </div>
  `).join('');
}

function parseNumber(raw, minimum, maximum, whole = false) {
  if (String(raw).trim() === '') return null;
  const value = Number(raw);
  return value >= minimum && value <= maximum && (!whole || Number.isInteger(value)) ? value : null;
}

function parsePrincipal(raw) {
  if (!/^\s*[0-9]+(?:[.,\s][0-9]{3})*\s*$/.test(raw)) return null;
  return parseNumber(raw.replace(/[.,\s]/g, ''), 1, MAX_PRINCIPAL, true);
}

function runSimulation() {
  const principal = parsePrincipal(state.principal);
  const term = parseNumber(state.term, 1, MAX_TERM, true);
  const floating = parseNumber(state.floating, 0, MAX_RATE);
  const variance = parseNumber(state.variance, 0, MAX_RATE);
  const incomeShare = state.incomeShare === '' ? 1 / 3 : Number(state.incomeShare) / 100;

  if (principal === null) return { error: `Enter a loan amount from Rp 1 to ${fullMoney(MAX_PRINCIPAL)} in whole rupiah.` };
  if (term === null) return { error: `Enter a loan term between 1 and ${MAX_TERM} whole years.` };
  if (floating === null || variance === null) return { error: `Enter a base floating rate and variance between 0 and ${MAX_RATE}.` };

  const offers = [];
  for (const [index, offer] of state.offers.entries()) {
    const name = offer.name.trim() || `Offer ${index + 1}`;
    const phases = offer.phases.map(phase => ({
      years: parseNumber(phase.years, 1, MAX_TERM, true),
      rate: parseNumber(phase.rate, 0, MAX_RATE),
    }));
    if (phases.some(phase => phase.years === null || phase.rate === null)) {
      return { error: `${name}: enter a whole number of years and an annual rate from 0% to ${MAX_RATE}% for every fixed period.` };
    }
    const fixedYears = phases.reduce((total, phase) => total + phase.years, 0);
    const analyses = Object.fromEntries(scenarios.map(scenario => {
      const rate = floatingRate(floating, variance, scenario);
      return [scenario.id, simulate({ principal, term, floating: rate, phases, incomeShare })];
    }));
    offers.push({ id: offer.id, name, color: palette[index % palette.length], fixedYears, analyses, active: analyses[selection.scenario] });
  }

  return { term, offers, floating, variance };
}

function renderScenarios() {
  const base = parseNumber(state.floating, 0, MAX_RATE);
  const variance = parseNumber(state.variance, 0, MAX_RATE);
  for (const scenario of scenarios) {
    const button = scenarioButtons.querySelector(`[data-scenario="${scenario.id}"]`);
    button.setAttribute('aria-pressed', String(selection.scenario === scenario.id));
    const rate = base === null || variance === null ? '–' : percentage(floatingRate(base, variance, scenario));
    button.innerHTML = `<span>${scenario.label}</span><strong>${rate}</strong>`;
  }
}

function sectionTitle(title, description) {
  return `<div class="result-title"><h2>${title}</h2><p>${description}</p></div>`;
}

function metric(label, value, description, icon) {
  return `<article class="panel metric">
    <div class="metric-heading"><span class="metric-icon"><i class="icon ${icon}" aria-hidden="true"></i></span>${label}</div>
    <strong title="${fullMoney(value)}">${compactMoney(value)}</strong><p>${description}</p>
  </article>`;
}

function renderOverview() {
  const ranked = [...result.offers].sort((a, b) => a.active.interest - b.active.interest);
  const best = ranked[0];
  const runnerUp = ranked[1];
  const difference = runnerUp?.active.interest - best.active.interest;
  const tie = runnerUp && Math.round(runnerUp.active.interest) === Math.round(best.active.interest);
  const headline = tie ? 'Lowest-cost offers tie' : escapeHtml(best.name);
  const explanation = tie ? 'Two or more offers have the same total interest in this scenario.'
    : runnerUp ? `Save <strong title="${fullMoney(difference)}">${compactMoney(difference)}</strong> in interest vs. ${escapeHtml(runnerUp.name)}, the next lowest-cost offer.`
      : 'Add another offer to compare total interest.';
  const metricDescription = tie ? 'One of the lowest-cost offers' : 'For the lowest-cost offer';

  panel.innerHTML = `
    <section class="recommendation">
      <div class="recommend-copy"><div class="recommend-label"><i class="icon sparkle" aria-hidden="true">✦</i> Lowest total cost</div><h2>${headline}</h2><p>${explanation}</p></div>
      <div class="hero-art" aria-hidden="true"><div class="art-ring"></div><div class="art-bars"><span></span><span></span><span></span><span></span></div><span class="art-star">✦</span></div>
    </section>
    <div class="metric-grid">
      ${metric('Total interest', best.active.interest, metricDescription, 'percent')}
      ${metric('Total repayment', best.active.total, 'Principal and interest', 'wallet')}
      ${metric('Peak monthly payment', best.active.peakPayment, 'Highest installment over the term', 'trend')}
    </div>
    <section class="panel chart-card">
      ${sectionTitle('Monthly payment over time', 'See how installments change when fixed periods end.')}
      <div class="chart-wrap">
        <canvas tabindex="0" aria-label="Monthly payments for each offer. Use the left and right arrow keys to read payments by month. The monthly schedule tab has the full data."></canvas>
        <div class="chart-tooltip" hidden></div>
        <div class="sr-only" aria-live="polite" id="chart-reading"></div>
      </div>
      <div class="chart-legend" aria-label="Chart legend">
        ${result.offers.map(offer => `<span>${dot(offer.color)}${escapeHtml(offer.name)}</span>`).join('')}
      </div>
    </section>
    <section class="panel comparison">
      ${sectionTitle('Compare offers', 'Total interest and principal paid over the full loan term.')}
      <div class="table-scroll" role="region" aria-label="Offer comparison" tabindex="0">
        <table>
          <thead><tr><th scope="col">Offer</th><th scope="col">First payment</th>${scenarios.map(scenario => `<th scope="col" class="${selection.scenario === scenario.id ? 'current-scenario' : ''}">${scenario.label} · ${percentage(floatingRate(result.floating, result.variance, scenario))}</th>`).join('')}</tr></thead>
          <tbody>${ranked.map(offer => `<tr>
            <th scope="row"><span class="table-offer">${dot(offer.color)}${escapeHtml(offer.name)}</span>${offer.fixedYears > result.term ? '<small>Fixed periods extend past payoff</small>' : ''}</th>
            <td>${fullMoney(offer.active.months[0].payment)}</td>
            ${scenarios.map(scenario => {
              const totals = offer.analyses[scenario.id];
              return `<td class="${selection.scenario === scenario.id ? 'current-scenario' : ''}">
                <dl class="scenario-totals">
                  <div><dt>Interest</dt><dd>${fullMoney(totals.interest)}</dd></div>
                  <div><dt>Principal</dt><dd>${fullMoney(totals.principal)}</dd></div>
                </dl>
              </td>`;
            }).join('')}
          </tr>`).join('')}</tbody>
        </table>
      </div>
    </section>`;

  const scenario = scenarios.find(item => item.id === selection.scenario);
  chartCleanup = mountPaymentChart(panel.querySelector('.chart-wrap'), result.offers, result.term, compactMoney, fullMoney, scenario.label);
}

function offerPicker(offer) {
  return `<div class="picker"><label for="result-offer">Rate offer</label><select id="result-offer">${result.offers.map(item => `<option value="${item.id}" ${item.id === offer.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></div>`;
}

function selectedOffer() {
  const lowest = result.offers.reduce((best, offer) => offer.active.interest < best.active.interest ? offer : best);
  return result.offers.find(offer => offer.id === selection.offer) || lowest;
}

function paymentRange(min, max) {
  return Math.round(min) === Math.round(max) ? fullMoney(max) : `${fullMoney(min)} – ${fullMoney(max)}`;
}

function renderIncome() {
  const offer = selectedOffer();
  panel.innerHTML = `<section class="panel detail-card">
    ${sectionTitle('Recommended monthly income', 'Use each year’s highest installment to budget for the most expensive month.')}
    <div class="detail-controls">
      ${offerPicker(offer)}
      <div class="picker"><label for="income-share">Income spent on mortgage</label><div class="input-wrap"><input id="income-share" type="number" step="any" min="1" max="100" placeholder="33⅓" value="${escapeHtml(state.incomeShare)}" aria-describedby="income-formula"><span class="suffix">%</span></div></div>
    </div>
    <p class="inline-note" id="income-formula">Income target = peak monthly payment ÷ mortgage share. Leave the share blank to use exactly one-third.</p>
    <div class="table-scroll" role="region" aria-label="Yearly income targets" tabindex="0">
      <table><thead><tr><th scope="col">Loan year</th><th scope="col">Monthly payment</th><th scope="col">Target monthly income</th></tr></thead>
      <tbody>${offer.active.years.map(year => `<tr><th scope="row">Year ${year.year}</th><td>${paymentRange(year.minPayment, year.peakPayment)}</td><td class="accent-cell">${fullMoney(incomeTarget(year.income))}</td></tr>`).join('')}</tbody></table>
    </div>
  </section>`;
}

function renderMonthly() {
  const offer = selectedOffer();
  const year = Math.min(selection.year, result.term);
  const summary = offer.active.years[year - 1];
  const start = (year - 1) * 12;
  const months = offer.active.months.slice(start, start + 12);
  panel.innerHTML = `<section class="panel detail-card">
    ${sectionTitle('Monthly amortization', 'See exactly how each installment is split between interest and principal.')}
    <div class="detail-controls">
      ${offerPicker(offer)}
      <div class="picker"><label for="result-year">Loan year</label><select id="result-year">${offer.active.years.map(item => `<option value="${item.year}" ${item.year === year ? 'selected' : ''}>Year ${item.year}</option>`).join('')}</select></div>
    </div>
    <div class="year-summary">
      <div><span>Interest this year</span><strong>${fullMoney(summary.interest)}</strong></div>
      <div><span>Principal this year</span><strong>${fullMoney(summary.principal)}</strong></div>
      <div><span>Year-end balance</span><strong>${fullMoney(months.at(-1).balance)}</strong></div>
    </div>
    <div class="table-scroll" role="region" aria-label="Monthly amortization schedule" tabindex="0">
      <table><thead><tr><th scope="col">Month</th><th scope="col">Rate</th><th scope="col">Payment</th><th scope="col">Interest</th><th scope="col">Principal</th><th scope="col">Balance</th></tr></thead>
      <tbody>${months.map(row => `<tr><th scope="row">${row.month}</th><td>${percentage(row.rate)}</td><td class="accent-cell">${fullMoney(row.payment)}</td><td>${fullMoney(row.interest)}</td><td>${fullMoney(row.principal)}</td><td>${fullMoney(row.balance)}</td></tr>`).join('')}</tbody></table>
    </div>
  </section>`;
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Storage is optional.
  }
}

function renderResults() {
  chartCleanup?.();
  chartCleanup = undefined;
  result = runSimulation();
  exportButton.disabled = Boolean(result.error);
  validation.hidden = !result.error;
  validation.textContent = result.error ?? '';
  if (result.error) {
    panel.innerHTML = '';
    return;
  }
  persist();
  const focusedId = panel.contains(document.activeElement) ? document.activeElement.id : '';
  if (selection.tab === 'overview') renderOverview();
  if (selection.tab === 'income') renderIncome();
  if (selection.tab === 'monthly') renderMonthly();
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

function csvText(text) {
  const safe = /^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function exportCsv() {
  if (!result.offers) return;
  const scenario = scenarios.find(item => item.id === selection.scenario);
  const rows = ['Offer,Scenario,Month,Loan year,Annual rate (%),Payment (IDR),Interest (IDR),Principal (IDR),Remaining balance (IDR),Target monthly income (IDR)'];
  for (const offer of result.offers) {
    for (const row of offer.active.months) {
      const amounts = [row.payment, row.interest, row.principal, row.balance].map(value => value.toFixed(2));
      const income = incomeTarget(offer.active.years[row.year - 1].income);
      rows.push([csvText(offer.name), scenario.label, row.month, row.year, row.rate, ...amounts, income].join(','));
    }
  }
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `mortgage-lab-${scenario.id}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const input of document.querySelectorAll('[data-setting]')) {
  input.value = state[input.dataset.setting];
  input.addEventListener('input', () => {
    state[input.dataset.setting] = input.value;
    renderScenarios();
    renderResults();
  });
}

document.querySelector('#principal').addEventListener('blur', event => {
  const principal = parsePrincipal(event.target.value);
  if (principal === null) return;
  event.target.value = rupiah.format(principal);
  state.principal = event.target.value;
  if (!result.error) renderResults();
});

offerList.addEventListener('input', event => {
  const input = event.target;
  const offer = state.offers.find(item => item.id === input.closest('[data-offer]').dataset.offer);
  if (input.hasAttribute('data-offer-name')) offer.name = input.value;
  if (input.dataset.phaseKey) offer.phases[Number(input.closest('[data-phase]').dataset.phase)][input.dataset.phaseKey] = input.value;
  renderResults();
});

offerList.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = button.closest('[data-offer]').dataset.offer;
  const index = state.offers.findIndex(offer => offer.id === id);
  const offer = state.offers[index];
  const action = button.dataset.action;
  if (action === 'remove-offer') state.offers.splice(index, 1);
  if (action === 'add-phase') offer.phases.push({ years: '1', rate: '5' });
  if (action === 'remove-phase') offer.phases.splice(Number(button.closest('[data-phase]').dataset.phase), 1);
  renderOffers();
  renderResults();
  if (action === 'remove-offer') document.querySelector('#add-offer').focus();
  if (action === 'add-phase') offerList.querySelector(`[data-offer="${id}"] [data-phase="${offer.phases.length - 1}"] input`).focus();
  if (action === 'remove-phase') offerList.querySelector(`[data-offer="${id}"] [data-action="add-phase"]`).focus();
});

document.querySelector('#add-offer').addEventListener('click', () => {
  const id = String(nextId++);
  state.offers.push({ id, name: 'Offer ' + id, phases: [{ years: '1', rate: '5' }] });
  renderOffers();
  renderResults();
  const input = offerList.querySelector(`[data-offer="${id}"] [data-offer-name]`);
  input.focus();
  input.select();
});

scenarioButtons.innerHTML = scenarios.map(scenario => `<button type="button" data-scenario="${scenario.id}" aria-pressed="false"></button>`).join('');
scenarioButtons.addEventListener('click', event => {
  const button = event.target.closest('[data-scenario]');
  if (!button) return;
  selection.scenario = button.dataset.scenario;
  renderScenarios();
  renderResults();
});

function selectTab(active) {
  selection.tab = active.dataset.tab;
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', String(tab === active));
    tab.tabIndex = tab === active ? 0 : -1;
  }
  panel.setAttribute('aria-labelledby', active.id);
  renderResults();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const targets = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const next = tabs[targets[event.key]];
    next.focus();
    selectTab(next);
  });
}

panel.addEventListener('change', event => {
  if (event.target.id === 'result-offer') selection.offer = event.target.value;
  else if (event.target.id === 'result-year') selection.year = Number(event.target.value);
  else return;
  renderResults();
});

panel.addEventListener('input', event => {
  const input = event.target;
  if (input.id !== 'income-share') return;
  const valid = !input.validity.badInput && (input.value === '' || parseNumber(input.value, 1, 100) !== null);
  input.setAttribute('aria-invalid', String(!valid));
  const note = panel.querySelector('#income-formula');
  const formula = 'Income target = peak monthly payment ÷ mortgage share. Leave the share blank to use exactly one-third.';
  note.textContent = valid ? formula : 'Enter a share between 1% and 100%. The table uses the last valid share.';
  if (!valid) return;
  state.incomeShare = input.value;
  result = runSimulation();
  persist();
  const offer = selectedOffer();
  panel.querySelectorAll('tbody .accent-cell').forEach((cell, index) => {
    cell.textContent = fullMoney(incomeTarget(offer.active.years[index].income));
  });
});

exportButton.addEventListener('click', exportCsv);
renderOffers();
renderScenarios();
renderResults();
