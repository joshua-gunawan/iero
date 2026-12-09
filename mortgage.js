export const MAX_RATE = 100;
export const MAX_TERM = 50;
export const MAX_PRINCIPAL = 1e15;

export const scenarios = [
  { id: 'low', label: 'Lower', delta: -1 },
  { id: 'base', label: 'Base', delta: 0 },
  { id: 'high', label: 'Higher', delta: 1 },
];

export function floatingRate(base, variance, scenario) {
  return Math.max(0, base + variance * scenario.delta);
}

export function simulate({ principal, term, floating, phases, incomeShare = 1 / 3 }) {
  const termMonths = term * 12;
  const segments = [...phases, { years: term, rate: floating }];
  const months = [];
  const years = [];
  let balance = principal;

  for (const segment of segments) {
    const remaining = termMonths - months.length;
    if (!remaining) break;

    const rate = segment.rate / 1200;
    const count = Math.min(remaining, segment.years * 12);
    const logRate = Math.log1p(rate);
    const installment = rate === 0
      ? balance / remaining
      : balance * rate / -Math.expm1(-remaining * logRate);

    for (let i = 0; i < count; i++) {
      const month = months.length + 1;
      const year = Math.ceil(month / 12);
      const interest = balance * rate;
      // Calculate principal directly so it remains accurate when interest
      // makes up almost the entire installment.
      const scheduledPrincipal = installment * Math.exp(-(remaining - i) * logRate);
      const principalPaid = month === termMonths ? balance : Math.min(balance, scheduledPrincipal);
      balance -= principalPaid;
      const payment = interest + principalPaid;
      const row = { month, year, rate: segment.rate, payment, interest, principal: principalPaid, balance };
      months.push(row);

      if ((month - 1) % 12 === 0) years.push({ year, minPayment: payment, peakPayment: payment, interest: 0, principal: 0 });
      const summary = years[year - 1];
      summary.minPayment = Math.min(summary.minPayment, payment);
      summary.peakPayment = Math.max(summary.peakPayment, payment);
      summary.interest += interest;
      summary.principal += principalPaid;
      summary.income = summary.peakPayment / incomeShare;
    }
  }

  const interest = months.reduce((total, month) => total + month.interest, 0);
  return {
    months,
    years,
    interest,
    principal,
    total: principal + interest,
    peakPayment: Math.max(...years.map(year => year.peakPayment)),
  };
}
