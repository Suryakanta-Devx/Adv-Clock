// === CORE MODULE ===
const Core = (() => {
  const state = {
    activeTrade: false,
    startBalance: 1000,
    balance: 1000,
    wager: 100,
    duration: { hour: 0, minute: 0, second: 5 },
    trades: [],
    openTrades: [],
    currentPrice: 100000,
    candles: (() => {
      const candles = [];
      let price = 100000;
      let trend = 1;
      for (let i = 0; i < 100; i++) {
        const volatility = 3;
        const open = price;
        const bodySize = Math.random() * volatility;
        const direction = Math.random() > 0.3 ? trend : -trend;
        const close = open + bodySize * direction;
        const high = Math.max(open, close) + Math.random();
        const low = Math.min(open, close) - Math.random();
        price = close;
        trend = direction;
        candles.push({ open, close, high, low, timestamp: Date.now() - (1000 * (100 - i)) });
      }
      return candles;
    })(),
  };

  function clearStorage() {
    localStorage.removeItem('TheTradingGame');
    sessionStorage.removeItem('TheTradingGame');
    document.cookie.split(";").forEach(function(c) {
      if (c.trim().startsWith('TheTradingGame')) {
        document.cookie = c.trim().split("=")[0] + '=;expires=Thu, 01 Jan 1970 00:00:00 UTC;path=/';
      }
    });
    if ('caches' in window) {
      caches.keys().then(function(names) {
        names.forEach(function(name) {
          if (name === 'TheTradingGame-cache') {
            caches.delete(name);
          }
        });
      });
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(function(registrations) {
        registrations.forEach(function(registration) {
          if (registration.scope.includes('TheTradingGame')) {
            registration.unregister();
          }
        });
      });
    }
  }

  function simulateTick() {
    let changeFactor = 2;
    const change = (Math.random() * changeFactor - changeFactor / 2).toFixed(2);
    state.currentPrice = parseFloat((state.currentPrice + parseFloat(change)).toFixed(2));

    const last = state.candles[state.candles.length - 1];
    const now = Date.now();

    if (!last || now - last.timestamp > 1000) {
      state.candles.push({
        open: state.currentPrice,
        high: state.currentPrice,
        low: state.currentPrice,
        close: state.currentPrice,
        timestamp: now
      });
    } else {
      last.high = Math.max(last.high, state.currentPrice);
      last.low = Math.min(last.low, state.currentPrice);
      last.close = state.currentPrice;
    }

    if (state.candles.length > 200) state.candles.shift();

    Stats.update(state);
    Chart.draw(state);
  }

  setInterval(simulateTick, 100);

  return { state, clearStorage };
})();

// === CHART MODULE ===
const Chart = (() => {
  const canvas = document.getElementById("chart");
  const ctx = canvas.getContext("2d");
  let scaleX = 1, offsetX = 0, isDragging = false, lastX = 0, selectedLine = null, dragOffset = 0;

  // Zoom
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    scaleX *= delta;
    scaleX = Math.max(0.5, Math.min(scaleX, 10));
  });

  // Drag + Line Move
  function getXYFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    if (e.touches) return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function handleDown(e) {
    const { x, y } = getXYFromEvent(e);
    selectedLine = null;
    const state = Core.state;
    const height = canvas.height;
    const padding = 10;
    const viewCount = Math.floor(60 / scaleX);
    const start = Math.max(0, state.candles.length - viewCount - Math.floor(offsetX));
    const candles = state.candles.slice(start, start + viewCount);
    const max = Math.max(...candles.map(c => c.high));
    const min = Math.min(...candles.map(c => c.low));
    const scaleY = (height - 2 * padding) / (max - min);

    state.openTrades.forEach(trade => {
      const test = (price, key) => {
        const py = height - (price - min) * scaleY - padding;
        if (Math.abs(py - y) < 6) {
          selectedLine = { trade, key };
          dragOffset = py - y;
        }
      };
      test(trade.stop, 'stop');
      test(trade.target, 'target');
    });

    if (!selectedLine) {
      isDragging = true;
      lastX = e.touches ? e.touches[0].clientX : e.clientX;
    }
  }

  function handleUpLeave() {
    isDragging = false;
    selectedLine = null;
  }

  function handleMove(e) {
    if (!canvas) return;
    const state = Core.state;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const y = clientY - rect.top;

    const height = canvas.height;
    const padding = 10;
    const viewCount = Math.floor(60 / scaleX);
    const start = Math.max(0, state.candles.length - viewCount - Math.floor(offsetX));
    const candles = state.candles.slice(start, start + viewCount);
    const max = Math.max(...candles.map(c => c.high));
    const min = Math.min(...candles.map(c => c.low));
    const scaleY = (height - 2 * padding) / (max - min);

    if (selectedLine) {
      const newPrice = ((height - (y + dragOffset) - padding) / scaleY) + min;
      selectedLine.trade[selectedLine.key] = parseFloat(newPrice.toFixed(2));
    } else if (isDragging) {
      const dx = clientX - lastX;
      offsetX += dx / 5;
      offsetX = Math.max(0, Math.min(offsetX, 200));
      lastX = clientX;
    }
  }

  canvas.addEventListener("mousedown", handleDown);
  canvas.addEventListener("touchstart", handleDown);
  canvas.addEventListener("mousemove", handleMove);
  canvas.addEventListener("touchmove", handleMove, { passive: false });
  canvas.addEventListener("mouseup", handleUpLeave);
  canvas.addEventListener("touchend", handleUpLeave);
  canvas.addEventListener("mouseleave", handleUpLeave);

  function draw(state) {
    if (!canvas || !ctx) return;
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    const width = canvas.width, height = canvas.height, padding = 10, labelMargin = 60;
    ctx.clearRect(0, 0, width, height);

    const viewCount = Math.floor(60 / scaleX);
    const start = Math.max(0, state.candles.length - viewCount - Math.floor(offsetX));
    const candles = state.candles.slice(start, start + viewCount);
    if (candles.length < 2) return;

    const max = Math.max(...candles.map(c => c.high));
    const min = Math.min(...candles.map(c => c.low));
    const scaleY = (height - 2 * padding) / (max - min);
    const candleWidth = (width - labelMargin) / candles.length;

    // Grid + Labels
    ctx.strokeStyle = "#333";
    ctx.fillStyle = "#888";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 10; i++) {
      const y = padding + ((height - 2 * padding) * i / 10);
      const price = max - ((max - min) * i / 10);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.fillText(price.toFixed(2), width - 4, y);
    }

    // Candlesticks
    candles.forEach((c, i) => {
      const x = i * candleWidth;
      const openY = height - (c.open - min) * scaleY - padding;
      const closeY = height - (c.close - min) * scaleY - padding;
      const highY = height - (c.high - min) * scaleY - padding;
      const lowY = height - (c.low - min) * scaleY - padding;
      const isBullish = c.close >= c.open;
      ctx.strokeStyle = isBullish ? "#089a81" : "#f33645";
      ctx.fillStyle = isBullish ? "#089a81" : "#f33645";
      ctx.beginPath();
      ctx.moveTo(x + candleWidth / 2, highY);
      ctx.lineTo(x + candleWidth / 2, lowY);
      ctx.stroke();
      const bodyTop = isBullish ? closeY : openY;
      const bodyHeight = Math.max(1, Math.abs(openY - closeY));
      ctx.fillRect(x + 1, bodyTop, candleWidth - 2, bodyHeight);
    });

    // Trade Lines
    state.openTrades.forEach(trade => {
      const drawLine = (price, color, label, trade) => {
        const y = height - (price - min) * scaleY - padding;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = "11px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(`${label} ${price.toFixed(2)}`, 8, y - 4);
        const remaining = Math.max(0, (trade.entryTime + trade.duration - Date.now()) / 1000);
        ctx.fillStyle = "#fff";
        ctx.font = "10px sans-serif";
        ctx.fillText(`${Math.floor(remaining)}s`, 8, y + 12);
      };
      drawLine(trade.entry, trade.type === 'buy' ? '#0f0' : '#f00', 'Entry', trade);
    });

    // Live Price Box
    const liveY = height - (state.currentPrice - min) * scaleY - padding;
    ctx.fillStyle = "#111";
    ctx.strokeStyle = "#0ff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(width - labelMargin, liveY - 10, 55, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0ff";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.currentPrice.toFixed(2), width - labelMargin + 27.5, liveY);
  }

  return { draw };
})();

// === TRADES MODULE ===
const Trades = (() => {
  function place(type, state) {
    if (state.balance < state.wager) {
      showTradeMessage("❌ Insufficient balance to place trade.");
      return;
    }
    const entry = state.currentPrice;
    const durationMs = (state.duration.hour * 3600 + state.duration.minute * 60 + state.duration.second) * 1000;
    const trade = { type, entry, wager: state.wager, entryTime: Date.now(), duration: durationMs };
    state.balance -= state.wager;
    state.openTrades.push(trade);
    setTimeout(() => resolveTrade(trade, state), durationMs);
  }

  function resolveTrade(trade, state) {
    const exit = state.currentPrice;
    const isBuy = trade.type === "buy", isSell = trade.type === "sell";
    let exitResult = "Loss", pnl = 0;
    const payoutMultiplier = 1.8;
    if ((isBuy && exit > trade.entry) || (isSell && exit < trade.entry)) {
      exitResult = "Win";
      pnl = trade.wager * (payoutMultiplier - 1);
      state.balance += trade.wager + pnl;
    } else if (exit === trade.entry) {
      exitResult = "Break Even";
      pnl = 0;
      state.balance += trade.wager;
    }
    state.trades.push({ ...trade, exit, pnl: exitResult === "Loss" ? -trade.wager : pnl, exitResult, time: new Date().toLocaleTimeString() });
    state.openTrades = state.openTrades.filter(t => t !== trade);
    saveStateToLocalStorage();
    Stats.update(state);
    Chart.draw(state);
    showTradeMessage(exitResult === "Win" ? `✅ You won! Profit: +$${pnl.toFixed(2)}` : exitResult === "Break Even" ? `⚖️ Break even.` : `❌ Lost $${trade.wager.toFixed(2)}`);
  }

  return { place, resolveTrade };
})();

// === STATS + UI MODULE ===
const Stats = (() => {
  function update(state) {
    const profit = state.balance - state.startBalance;
    document.getElementById('balance').querySelector('span').textContent = state.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const wins = state.trades.filter(t => t.pnl > 0);
    const total = state.trades.length;
    const winRate = total ? ((wins.length / total) * 100).toFixed(1) + '%' : '0%';
    document.getElementById("totalTrades").textContent = total;
    document.getElementById("winlossratio").textContent = winRate;
    const historyEl = document.getElementById("history").querySelector("tbody");
    historyEl.innerHTML = state.trades.map(t => `
      <tr>
        <td>${t.time}</td>
        <td>${t.type}</td>
        <td>${t.entry.toFixed(2)}</td>
        <td>${t.exit.toFixed(2)}</td>
        <td style="color:${t.pnl >= 0 ? 'limegreen' : 'red'}">${t.pnl.toFixed(2)}</td>
        <td>${(t.duration / 1000).toFixed(1)}s</td>
        <td>${t.exitResult || 'Manual'}</td>
      </tr>
    `).reverse().join("");
  }
  return { update };
})();

// === MODAL + HELPERS ===
const Modal = (() => { /* ...same modal code from your snippet... */ return { render }; })();

function showTradeMessage(msg) {
  if (!("Notification" in window)) {
    const el = document.getElementById("tradeMessage");
    if (el) { el.textContent = msg; setTimeout(() => { el.textContent = ""; }, 3000); }
    return;
  }
  if (Notification.permission === "granted") new Notification("Trading Alert", { body: msg });
  else if (Notification.permission !== "denied") {
    Notification.requestPermission().then(p => { if (p === "granted") new Notification("Trading Alert", { body: msg }); });
  }
  const el = document.getElementById("tradeMessage");
  if (el) { el.textContent = msg; setTimeout(() => { el.textContent = ""; }, 3000); }
}

function saveStateToLocalStorage() {
  const stateCopy = { ...Core.state, openTrades: [] };
  try { localStorage.setItem("TheTradingGame", JSON.stringify(stateCopy)); } catch (err) { console.error(err); }
}
function loadStateFromLocalStorage() {
  const stored = localStorage.getItem("TheTradingGame");
  if (stored) { try { Object.assign(Core.state, JSON.parse(stored)); } catch (err) { console.error(err); } }
}

// === HOTKEYS & BUTTON HANDLERS ===
document.addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "b") Trades.place("buy", Core.state); if (e.key.toLowerCase() === "s") Trades.place("sell", Core.state); });
document.getElementById("buy").onclick = () => Trades.place("buy", Core.state);
document.getElementById("sell").onclick = () => Trades.place("sell", Core.state);
window.addEventListener('DOMContentLoaded', () => loadStateFromLocalStorage());
