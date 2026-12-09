function axisStep(range) {
  const interval = range / 4;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const factor = [1, 2, 2.5, 5, 10].find(value => value * magnitude >= interval);
  return factor * magnitude;
}

export function mountPaymentChart(wrapper, offers, term, compactMoney, fullMoney, scenario) {
  const canvas = wrapper.querySelector('canvas');
  const tooltip = wrapper.querySelector('.chart-tooltip');
  const reading = wrapper.querySelector('#chart-reading');
  const context = canvas.getContext('2d');
  if (!context) return () => {};

  const payments = offers.flatMap(offer => offer.active.months.map(row => row.payment));
  const min = payments.reduce((lowest, payment) => Math.min(lowest, payment), Infinity);
  const max = offers.reduce((highest, offer) => Math.max(highest, offer.active.peakPayment), 0);
  const spread = Math.max(max - min, max * 0.35);
  const interval = axisStep(spread);
  const low = Math.max(0, Math.floor((min - spread * 0.12) / interval) * interval);
  const high = Math.ceil((max + spread * 0.12) / interval) * interval;
  const months = term * 12;
  let width;
  let height;
  let left;
  let right;
  let bottom;
  let active = null;
  const top = 12;

  const monthX = index => left + index * (right - left) / months;
  const amountY = amount => bottom - (bottom - top) * (amount - low) / (high - low);

  function draw() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = '600 11px Manrope, system-ui, sans-serif';
    left = Math.max(54, Math.ceil(context.measureText(compactMoney(high)).width) + 13);
    right = width - 12;
    bottom = height - 30;

    for (let tick = low; tick <= high + interval / 1000; tick += interval) {
      const y = amountY(tick);
      context.strokeStyle = '#e8e8f1';
      context.lineWidth = 1;
      context.setLineDash(tick === low ? [] : [4, 4]);
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.textAlign = 'right';
      context.textBaseline = 'middle';
      context.fillStyle = '#64647a';
      context.fillText(compactMoney(tick), left - 10, y);
    }

    const maxLabels = width < 380 ? 3 : width < 550 ? 5 : 6;
    const yearStep = Math.max(1, Math.ceil(term / maxLabels));
    const years = [1];
    for (let year = yearStep; year < term; year += yearStep) {
      if (year > 1 && term - year >= yearStep / 2) years.push(year);
    }
    if (term > 1) years.push(term);
    for (const year of years) {
      const position = year === 1 ? 0 : year === term ? months : (year - 1) * 12;
      context.textAlign = year === 1 ? 'left' : year === term ? 'right' : 'center';
      context.textBaseline = 'top';
      context.fillText('Year ' + year, monthX(position), bottom + 11);
    }

    context.setLineDash([]);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    offers.forEach(offer => {
      context.strokeStyle = offer.color;
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(left, amountY(offer.active.months[0].payment));
      for (const [index, row] of offer.active.months.entries()) {
        const x = monthX(index);
        if (index) context.lineTo(x, amountY(offer.active.months[index - 1].payment));
        context.lineTo(x, amountY(row.payment));
      }
      context.lineTo(right, amountY(offer.active.months.at(-1).payment));
      context.stroke();
    });

    if (active === null) return;
    const x = monthX(active + 0.5);
    context.strokeStyle = '#b6afcf';
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x, bottom);
    context.stroke();
    context.setLineDash([]);

    for (const offer of offers) {
      context.beginPath();
      context.arc(x, amountY(offer.active.months[active].payment), 4, 0, 2 * Math.PI);
      context.fillStyle = offer.color;
      context.fill();
      context.strokeStyle = '#fff';
      context.lineWidth = 1.5;
      context.stroke();
    }
  }

  function show(index, announce = false) {
    active = Math.max(0, Math.min(months - 1, index));
    draw();
    const heading = `Month ${active + 1} · Year ${Math.floor(active / 12) + 1}`;
    const title = document.createElement('strong');
    title.textContent = heading;
    tooltip.replaceChildren(title);
    const labels = [];
    for (const offer of offers) {
      const row = document.createElement('div');
      const name = document.createElement('span');
      const amount = document.createElement('b');
      name.textContent = offer.name;
      amount.textContent = fullMoney(offer.active.months[active].payment);
      row.append(name, amount);
      tooltip.append(row);
      labels.push(name.textContent + ' ' + amount.textContent);
    }
    tooltip.hidden = false;
    const x = monthX(active + 0.5);
    const tooltipWidth = tooltip.offsetWidth;
    tooltip.style.left = Math.max(0, x + tooltipWidth + 12 > width ? x - tooltipWidth - 12 : x + 12) + 'px';
    if (announce) reading.textContent = `${scenario} scenario. ${heading}. ${labels.join('. ')}.`;
  }

  function clear() {
    active = null;
    tooltip.hidden = true;
    draw();
  }

  canvas.addEventListener('pointermove', event => {
    const x = event.clientX - canvas.getBoundingClientRect().left;
    const index = Math.floor((x - left) * months / (right - left));
    if (index !== active) show(index);
  });
  canvas.addEventListener('pointerleave', clear);
  canvas.addEventListener('blur', clear);
  canvas.addEventListener('keydown', event => {
    const previous = active ?? -1;
    const neighbors = { ArrowLeft: previous - 1, ArrowRight: previous + 1, Home: 0, End: months - 1 };
    if (!Object.hasOwn(neighbors, event.key)) return;
    event.preventDefault();
    show(neighbors[event.key], true);
  });

  const resize = new ResizeObserver(() => active === null ? draw() : show(active));
  resize.observe(canvas);
  document.fonts.ready.then(() => {
    if (canvas.isConnected) draw();
  });
  draw();
  return () => resize.disconnect();
}
