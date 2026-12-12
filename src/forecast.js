// Pronóstico de demanda con suavizado exponencial doble (Holt, tendencia aditiva)
// e intervalos de predicción analíticos. Es el mismo principio que usan ETS / statsmodels:
//   nivel     l_t = α·y_t + (1−α)(l_{t−1} + b_{t−1})
//   tendencia b_t = β(l_t − l_{t−1}) + (1−β)·b_{t−1}
//   pronóstico ŷ_{t+h} = l_t + h·b_t
//   varianza  σ²_h = σ²·[1 + Σ_{j=1}^{h−1} (α(1 + jβ))²]
// σ sale de los errores a un paso dentro de la muestra. Intervalos: ±0,674σ_h (50 %) y ±1,645σ_h (90 %).

function run(y, alpha, beta) {
  let l = y[0];
  let b = y.length > 1 ? y[1] - y[0] : 0;
  const errs = [];
  for (let t = 1; t < y.length; t++) {
    const f = l + b;
    errs.push(y[t] - f);
    const prev = l;
    l = alpha * y[t] + (1 - alpha) * (l + b);
    b = beta * (l - prev) + (1 - beta) * b;
  }
  return { l, b, errs };
}

export function fitHolt(y) {
  let best = { alpha: 0.3, beta: 0.1, sse: Infinity };
  for (let a = 0.05; a <= 0.651; a += 0.05) {
    for (let bt = 0.01; bt <= 0.31; bt += 0.03) {
      const { errs } = run(y, a, bt);
      const sse = errs.slice(2).reduce((s, e) => s + e * e, 0);
      if (sse < best.sse) best = { alpha: a, beta: bt, sse };
    }
  }
  return best;
}

export function forecast(y, h) {
  const { alpha, beta } = fitHolt(y);
  const { l, b, errs } = run(y, alpha, beta);
  const e = errs.slice(2);
  const sigma = Math.sqrt(e.reduce((s, x) => s + x * x, 0) / Math.max(1, e.length));
  const out = [];
  for (let k = 1; k <= h; k++) {
    const mean = l + k * b;
    let acc = 1;
    for (let j = 1; j < k; j++) acc += (alpha * (1 + j * beta)) ** 2;
    const sd = sigma * Math.sqrt(acc);
    out.push({
      mean: Math.max(0, mean),
      lo50: Math.max(0, mean - 0.674 * sd),
      hi50: Math.max(0, mean + 0.674 * sd),
      lo90: Math.max(0, mean - 1.645 * sd),
      hi90: Math.max(0, mean + 1.645 * sd),
    });
  }
  return { points: out, alpha, beta, sigma };
}

export function smape(actual, pred) {
  let s = 0;
  let n = 0;
  actual.forEach((a, i) => {
    const d = Math.abs(a) + Math.abs(pred[i]);
    if (d > 0) { s += (2 * Math.abs(a - pred[i])) / d; n++; }
  });
  return n ? s / n : 0;
}

// Validación fuera de muestra: se entrena sin los últimos h meses y se compara
// contra ellos. El método de referencia es lo que hace hoy una planilla de
// reposición: proyectar la media de los últimos 3 meses.
export function backtest(y, h = 6) {
  const train = y.slice(0, -h);
  const test = y.slice(-h);
  const model = forecast(train, h).points.map((p) => p.mean);
  const ma3 = train.slice(-3).reduce((s, x) => s + x, 0) / 3;
  const naive = Array(h).fill(ma3);
  return { model: smape(test, model), naive: smape(test, naive) };
}
