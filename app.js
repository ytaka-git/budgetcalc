// BudgetCalc PWA アプリ本体
// データは localStorage（端末のブラウザ内）に保存。履歴が正本で残額は都度計算。
(function () {
  "use strict";
  var Core = window.BudgetCore;
  var STORAGE_KEY = "budgetcalc-v1";

  var state = load(); // { budget: number|null, expenses: [{id,amount,date}], input: string, inputMonth: string }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.expenses)) {
          return {
            budget: Number.isFinite(s.budget) ? s.budget : null,
            expenses: s.expenses,
            input: typeof s.input === "string" ? s.input : "",
            inputMonth: typeof s.inputMonth === "string" ? s.inputMonth : "",
          };
        }
      }
    } catch (e) { /* 壊れていたら初期状態 */ }
    return { budget: null, expenses: [], input: "", inputMonth: "" };
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast("保存に失敗しました。ブラウザの空き容量を確認してください。");
    }
  }

  // 月次リセット: 月が変わっていたら入力途中の金額をクリア。
  // 支出合計は「当月分のみ集計」なので自然にリセットされ、履歴は残る（繰越なし）。
  function applyMonthlyReset() {
    var now = new Date();
    if (Core.needsMonthlyReset(state.inputMonth, now)) {
      state.input = "";
    }
    state.inputMonth = Core.yearMonthKey(now);
  }

  function $(id) { return document.getElementById(id); }

  var toastTimer = null;
  function showToast(msg) {
    var el = $("toast");
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.textContent = ""; }, 3000);
  }

  function formatDateTime(iso) {
    var d = new Date(iso);
    return d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate() +
      " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function render() {
    applyMonthlyReset();
    var now = new Date();

    if (state.budget === null) {
      $("setup-screen").classList.remove("hidden");
      $("main-screen").classList.add("hidden");
      return;
    }
    $("setup-screen").classList.add("hidden");
    $("main-screen").classList.remove("hidden");

    $("header-month").textContent = now.getFullYear() + "年" + (now.getMonth() + 1) + "月";

    var used = Core.currentMonthTotal(state.expenses, now);
    var rest = Core.remaining(state.budget, used);
    var balanceEl = $("balance");
    balanceEl.textContent = Core.formattedYen(rest);
    balanceEl.classList.toggle("negative", rest < 0);
    $("budget-view").textContent = Core.formattedYen(state.budget);
    $("used-view").textContent = Core.formattedYen(used);

    var pct = state.budget > 0 ? Math.min(100, (used / state.budget) * 100) : (used > 0 ? 100 : 0);
    var bar = $("progress-bar");
    bar.style.width = pct + "%";
    bar.classList.toggle("over", rest < 0);

    $("input-amount").textContent = Core.formattedYen(Core.amount(state.input));
    $("confirm-btn").disabled = !Core.canConfirm(state.input);

    renderHistory();
    renderReport();
    if (document.activeElement !== $("settings-budget")) {
      $("settings-budget").value = state.budget;
    }
  }

  function renderHistory() {
    var list = $("history-list");
    list.innerHTML = "";
    var sorted = state.expenses.slice().sort(function (a, b) {
      return new Date(b.date) - new Date(a.date);
    });
    $("history-empty").classList.toggle("hidden", sorted.length > 0);
    sorted.forEach(function (e) {
      var li = document.createElement("li");
      var date = document.createElement("span");
      date.className = "history-date";
      date.textContent = formatDateTime(e.date);
      var amt = document.createElement("span");
      amt.className = "history-amount";
      amt.textContent = Core.formattedYen(e.amount);
      var del = document.createElement("button");
      del.type = "button";
      del.className = "history-delete";
      del.textContent = "削除";
      del.addEventListener("click", function () {
        if (confirm(formatDateTime(e.date) + " の " + Core.formattedYen(e.amount) + " を削除しますか？")) {
          state.expenses = Core.removeExpense(state.expenses, e.id);
          save();
          render();
        }
      });
      li.appendChild(date);
      li.appendChild(amt);
      li.appendChild(del);
      list.appendChild(li);
    });
  }

  function renderReport() {
    var rows = Core.monthlyReport(state.expenses);
    $("report-empty").classList.toggle("hidden", rows.length > 0);
    $("report-table").classList.toggle("hidden", rows.length === 0);
    var body = $("report-body");
    body.innerHTML = "";
    rows.forEach(function (r) {
      var rest = Core.remaining(state.budget || 0, r.total);
      var tr = document.createElement("tr");
      [r.key.replace("-", "年") + "月",
       Core.formattedYen(r.total),
       Core.formattedYen(rest),
       r.count + "件"].forEach(function (text, i) {
        var td = document.createElement("td");
        td.textContent = text;
        if (i === 2 && rest < 0) td.className = "negative";
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  // --- 電卓キー ---
  document.querySelectorAll(".keypad button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyMonthlyReset();
      if (btn.dataset.digit !== undefined) {
        btn.dataset.digit.split("").forEach(function (ch) {
          state.input = Core.appendDigit(state.input, Number(ch));
        });
      } else if (btn.dataset.action === "clear") {
        state.input = Core.clearInput();
      } else if (btn.dataset.action === "backspace") {
        state.input = Core.backspace(state.input);
      } else if (btn.dataset.action === "confirm") {
        if (!Core.canConfirm(state.input)) return;
        var amt = Core.amount(state.input);
        state.expenses.push({
          id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
          amount: amt,
          date: new Date().toISOString(),
        });
        state.input = "";
        save();
        render();
        showToast(Core.formattedYen(amt) + " を記録しました");
        return;
      }
      save();
      render();
    });
  });

  // --- タブ切り替え ---
  document.querySelectorAll(".tab-bar button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".tab-bar button").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      ["home", "history", "report", "settings"].forEach(function (name) {
        $("tab-" + name).classList.toggle("hidden", name !== btn.dataset.tab);
      });
      render();
    });
  });

  // --- 初回予算設定 ---
  $("setup-save").addEventListener("click", function () {
    var v = parseInt($("setup-budget").value, 10);
    if (!Number.isFinite(v) || v < 0) {
      alert("予算を0以上の金額で入力してください。");
      return;
    }
    state.budget = v;
    save();
    render();
  });

  // --- 予算変更 ---
  $("settings-budget-save").addEventListener("click", function () {
    var v = parseInt($("settings-budget").value, 10);
    if (!Number.isFinite(v) || v < 0) {
      alert("予算を0以上の金額で入力してください。");
      return;
    }
    state.budget = v;
    save();
    render();
    showToast("予算を変更しました");
  });

  // --- エクスポート ---
  $("export-btn").addEventListener("click", function () {
    var data = Core.buildExport(state, new Date());
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "budgetcalc-" + Core.yearMonthKey(new Date()) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  // --- インポート ---
  $("import-file").addEventListener("change", function (ev) {
    var file = ev.target.files[0];
    ev.target.value = "";
    if (!file) return;
    file.text().then(function (text) {
      var parsed;
      try { parsed = Core.parseImport(JSON.parse(text)); } catch (e) { parsed = null; }
      if (!parsed) {
        $("import-note").textContent = "インポートできませんでした。BudgetCalcのエクスポートファイルか確認してください。";
        return;
      }
      if (!confirm("現在のデータを、インポートするデータ（予算 " + Core.formattedYen(parsed.budget) +
          "、履歴 " + parsed.expenses.length + "件）で置き換えますか？")) return;
      state.budget = parsed.budget;
      state.expenses = parsed.expenses;
      state.input = "";
      save();
      render();
      $("import-note").textContent = "インポートしました（履歴 " + parsed.expenses.length + "件）。";
    });
  });

  // --- 全データ削除 ---
  $("reset-btn").addEventListener("click", function () {
    if (!confirm("予算と支出履歴をすべて削除します。元に戻せません。よろしいですか？")) return;
    state = { budget: null, expenses: [], input: "", inputMonth: "" };
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
    render();
  });

  // 月替わり・再表示時に再描画
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) render();
  });

  // Service Worker（オフライン動作）。https または localhost でのみ有効。
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* file://等では無効でOK */ });
    });
  }

  render();
})();
