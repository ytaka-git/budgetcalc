// BudgetCalc PWA コアロジック
// ブラウザ（window.BudgetCore）と Node（module.exports）の両方で使える。
// Swift版 Shared/BudgetCore.swift / logic-test/budget-core.js と挙動を一致させている。
(function (global) {
  "use strict";

  var MAX_INPUT_DIGITS = 10;

  // --- 電卓入力 ---
  function appendDigit(input, digit) {
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) return input;
    if (input === "" || input === "0") return String(digit);
    if (input.length >= MAX_INPUT_DIGITS) return input;
    return input + String(digit);
  }

  function backspace(input) {
    if (input === "") return input;
    return input.slice(0, -1);
  }

  function clearInput() {
    return "";
  }

  function amount(input) {
    var n = parseInt(input, 10);
    return Number.isNaN(n) ? 0 : n;
  }

  function canConfirm(input) {
    return amount(input) > 0;
  }

  // --- 月判定（ローカルタイム） ---
  function yearMonthKey(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    return String(y).padStart(4, "0") + "-" + m;
  }

  function isSameMonth(a, b) {
    return yearMonthKey(a) === yearMonthKey(b);
  }

  // expenses: [{ id, amount, date }]（date は Date または ISO文字列）
  function toDate(d) {
    return d instanceof Date ? d : new Date(d);
  }

  function currentMonthTotal(expenses, now) {
    return expenses
      .filter(function (e) { return isSameMonth(toDate(e.date), now); })
      .reduce(function (sum, e) { return sum + e.amount; }, 0);
  }

  function remaining(budget, used) {
    return budget - used;
  }

  // 月が変わっていたら入力途中の金額をクリアする判定
  function needsMonthlyReset(storedKey, now) {
    if (!storedKey) return false;
    return storedKey !== yearMonthKey(now);
  }

  // 月別レポート: [{ key:"2026-12", total, count }] 新しい月順
  function monthlyReport(expenses) {
    var map = {};
    expenses.forEach(function (e) {
      var key = yearMonthKey(toDate(e.date));
      if (!map[key]) map[key] = { key: key, total: 0, count: 0 };
      map[key].total += e.amount;
      map[key].count += 1;
    });
    return Object.keys(map)
      .sort()
      .reverse()
      .map(function (k) { return map[k]; });
  }

  // 履歴削除（新しい配列を返す。残額は履歴から再計算される）
  function removeExpense(expenses, id) {
    return expenses.filter(function (e) { return e.id !== id; });
  }

  function formattedYen(value) {
    return value.toLocaleString("ja-JP") + "円";
  }

  // --- エクスポート/インポート検証 ---
  // 形式: { app:"BudgetCalc", version:1, budget:number, expenses:[{id,amount,date}] }
  function buildExport(state, now) {
    return {
      app: "BudgetCalc",
      version: 1,
      exportedAt: (now || new Date()).toISOString(),
      budget: state.budget,
      expenses: state.expenses.map(function (e) {
        return { id: e.id, amount: e.amount, date: toDate(e.date).toISOString() };
      }),
    };
  }

  // 不正なら null、正しければ { budget, expenses } を返す
  function parseImport(data) {
    if (!data || typeof data !== "object") return null;
    if (data.app !== "BudgetCalc") return null;
    if (!Number.isFinite(data.budget) || data.budget < 0) return null;
    if (!Array.isArray(data.expenses)) return null;
    var expenses = [];
    for (var i = 0; i < data.expenses.length; i++) {
      var e = data.expenses[i];
      if (!e || typeof e !== "object") return null;
      if (!Number.isFinite(e.amount) || e.amount <= 0) return null;
      var d = new Date(e.date);
      if (Number.isNaN(d.getTime())) return null;
      expenses.push({
        id: typeof e.id === "string" && e.id ? e.id : "imported-" + i + "-" + d.getTime(),
        amount: Math.round(e.amount),
        date: d.toISOString(),
      });
    }
    return { budget: Math.round(data.budget), expenses: expenses };
  }

  var api = {
    MAX_INPUT_DIGITS: MAX_INPUT_DIGITS,
    appendDigit: appendDigit,
    backspace: backspace,
    clearInput: clearInput,
    amount: amount,
    canConfirm: canConfirm,
    yearMonthKey: yearMonthKey,
    isSameMonth: isSameMonth,
    currentMonthTotal: currentMonthTotal,
    remaining: remaining,
    needsMonthlyReset: needsMonthlyReset,
    monthlyReport: monthlyReport,
    removeExpense: removeExpense,
    formattedYen: formattedYen,
    buildExport: buildExport,
    parseImport: parseImport,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.BudgetCore = api;
})(typeof window !== "undefined" ? window : globalThis);
