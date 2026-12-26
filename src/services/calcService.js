/**
 * Safe Mathematical Expression Evaluator & Smart Keypad Engine
 * Pure mathematical parser and tokenizer that safely computes standard expressions.
 * Absolutely NO eval() is used.
 */

/**
 * Check if the input contains mathematical operators
 */
export function hasMathOperators(str) {
  if (!str || typeof str !== "string") return false;
  return /[+\-*\/×÷%−]/.test(str);
}

/**
 * Smart Keypad input handler for modern circular calculator
 */
export function handleKeypadInput(currentExpr = "", key = "") {
  let str = String(currentExpr || "").trim();

  // Clear
  if (key === "C" || key === "clear") {
    return "";
  }

  // Backspace / Delete
  if (key === "backspace" || key === "⌫" || key === "DEL") {
    if (!str) return "";
    // If ends with a space-padded operator e.g. " + ", remove operator and spaces
    if (/\s[+\-×÷−/*%]\s$/.test(str)) {
      return str.slice(0, -3);
    }
    return str.slice(0, -1).trimEnd();
  }

  // Parentheses toggle
  if (key === "()" || key === "parens") {
    if (!str) return "(";
    const openCount = (str.match(/\(/g) || []).length;
    const closeCount = (str.match(/\)/g) || []).length;
    const lastChar = str.slice(-1);

    if (openCount > closeCount && (/[0-9.%]/.test(lastChar) || lastChar === ")")) {
      return str + ")";
    } else if (/[0-9.%]/.test(lastChar) || lastChar === ")") {
      return str + " × (";
    } else {
      return str + (lastChar === " " ? "(" : " (");
    }
  }

  // Percentage
  if (key === "%") {
    if (!str) return "";
    const lastChar = str.slice(-1);
    if (/[0-9)]/.test(lastChar)) {
      return str + "%";
    }
    return str;
  }

  // Operators: +, −, ×, ÷
  const isOperator = ["+", "-", "−", "*", "×", "/", "÷"].includes(key);
  if (isOperator) {
    const symbol = key === "*" ? "×" : key === "/" ? "÷" : key === "-" ? "−" : key;
    if (!str) {
      if (symbol === "−" || symbol === "-") return "-";
      return "";
    }

    const trimmed = str.trimEnd();
    // If ends with operator, replace it
    if (/[+\-×÷−/*]$/.test(trimmed)) {
      return trimmed.slice(0, -1) + symbol;
    }
    return trimmed + " " + symbol + " ";
  }

  // Decimal Point
  if (key === ".") {
    if (!str) return "0.";
    const parts = str.split(/[+\-×÷−/*\s()]+/);
    const currentSegment = parts[parts.length - 1] || "";
    if (currentSegment.includes(".")) {
      return str; // already has decimal in current number
    }
    const lastChar = str.slice(-1);
    if (/[+\-×÷−/*(]/.test(lastChar) || lastChar === " ") {
      return str + (lastChar === " " ? "0." : " 0.");
    }
    return str + ".";
  }

  // Digits (0 - 9)
  if (/^[0-9]$/.test(key)) {
    if (str === "0") return key;
    const lastChar = str.slice(-1);
    if (lastChar === ")") {
      return str + " × " + key;
    }
    return str + key;
  }

  return str + key;
}

/**
 * Validates and safely evaluates a numeric or mathematical expression string.
 * Supports: +, -, ×, *, ÷, /, %, decimals, parentheses, and standard operator precedence.
 */
export function parseAndEvaluateAmount(inputStr) {
  if (inputStr === undefined || inputStr === null) {
    return { valid: true, result: 0, isExpression: false, isIncomplete: false, error: null };
  }

  const str = String(inputStr).trim();
  if (str === "") {
    return { valid: true, result: 0, isExpression: false, isIncomplete: false, error: null };
  }

  // Check for disallowed characters
  const invalidChars = str.replace(/[0-9.,+\-*\/×÷%()−\s]/g, "");
  if (invalidChars.length > 0) {
    return {
      valid: false,
      result: null,
      isExpression: true,
      isIncomplete: false,
      error: "Invalid characters"
    };
  }

  const isExpr = hasMathOperators(str) || /[()]/.test(str);

  // If simple pure number
  if (!isExpr) {
    const cleanNumStr = str.replace(/,/g, "");
    const num = parseFloat(cleanNumStr);
    if (isNaN(num) || !isFinite(num)) {
      return { valid: false, result: null, isExpression: false, isIncomplete: false, error: "Invalid amount" };
    }
    return { valid: true, result: num, isExpression: false, isIncomplete: false, error: null };
  }

  // Check if expression is incomplete while typing
  const normalizedForCheck = str
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/,/g, "")
    .trim();
  const isIncomplete = /[+\-*\/−]$/.test(normalizedForCheck);

  try {
    const result = evaluateSafeExpression(str);
    if (result === null || isNaN(result) || !isFinite(result)) {
      return {
        valid: false,
        result: null,
        isExpression: true,
        isIncomplete,
        error: "Invalid calculation"
      };
    }

    return {
      valid: true,
      result: result,
      isExpression: true,
      isIncomplete,
      error: null
    };
  } catch (err) {
    return {
      valid: false,
      result: null,
      isExpression: true,
      isIncomplete,
      error: err.message || "Invalid calculation"
    };
  }
}

/**
 * Evaluates a string expression safely without eval()
 */
export function evaluateSafeExpression(expr) {
  if (!expr || typeof expr !== "string") return 0;

  // Normalize operator symbols
  let cleaned = expr
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/,/g, "")
    .trim();

  // Auto-close open parentheses for real-time live evaluation
  const openCount = (cleaned.match(/\(/g) || []).length;
  const closeCount = (cleaned.match(/\)/g) || []).length;
  if (openCount > closeCount) {
    cleaned += ")".repeat(openCount - closeCount);
  }

  // If ends with a binary operator, trim trailing operator for live evaluation (preserve postfix '%')
  cleaned = cleaned.replace(/[+\-*\/]+$/, "").trim();
  if (!cleaned) return 0;

  // Handle implicit multiplication: e.g. 5(3) -> 5*(3) or (2)(3) -> (2)*(3)
  cleaned = cleaned.replace(/(\d|\))\s*\(/g, "$1*(");
  cleaned = cleaned.replace(/\)\s*(\d)/g, ")*$1");

  // Handle Parentheses recursively
  while (cleaned.includes("(") && cleaned.includes(")")) {
    const match = cleaned.match(/\(([^()]+)\)/);
    if (!match) break;
    const innerVal = evaluateSafeExpression(match[1]);
    if (innerVal === null) return null;
    cleaned = cleaned.replace(match[0], String(innerVal));
  }

  const tokens = [];
  let currentNum = "";

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    if (/[0-9.]/.test(char)) {
      currentNum += char;
    } else if (/[+\-*\/%]/.test(char)) {
      if (currentNum) {
        tokens.push(parseFloat(currentNum));
        currentNum = "";
      } else if (char === "-" && (tokens.length === 0 || typeof tokens[tokens.length - 1] === "string")) {
        // Unary minus (e.g. -500 or 5 * -2)
        currentNum = "-";
        continue;
      }
      tokens.push(char);
    }
  }

  if (currentNum) {
    tokens.push(parseFloat(currentNum));
  }

  if (!tokens.length) return 0;

  // 1. Handle Percentages (e.g. 5000 * 10% -> 5000 * 0.1, or 500 + 10% -> 500 + 50)
  const afterPercent = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === "%") {
      const prev = afterPercent.pop();
      if (typeof prev === "number") {
        afterPercent.push(prev / 100);
      }
    } else {
      afterPercent.push(tokens[i]);
    }
  }

  // 2. Handle Multiplication and Division (Precedence 1)
  const afterMulDiv = [];
  for (let i = 0; i < afterPercent.length; i++) {
    const token = afterPercent[i];
    if (token === "*" || token === "/") {
      const prev = afterMulDiv.pop();
      const next = afterPercent[++i];
      if (typeof prev !== "number" || typeof next !== "number") return null;
      if (token === "/" && next === 0) {
        throw new Error("Division by zero");
      }
      afterMulDiv.push(token === "*" ? prev * next : prev / next);
    } else {
      afterMulDiv.push(token);
    }
  }

  // 3. Handle Addition and Subtraction (Precedence 2)
  let result = typeof afterMulDiv[0] === "number" ? afterMulDiv[0] : 0;
  for (let i = 1; i < afterMulDiv.length; i += 2) {
    const op = afterMulDiv[i];
    const next = afterMulDiv[i + 1];
    if (typeof next !== "number") continue;
    if (op === "+") result += next;
    if (op === "-") result -= next;
  }

  if (isNaN(result) || !isFinite(result)) return null;

  // Round to 4 decimal places maximum, standard 2 for financials
  return Math.round(result * 10000) / 10000;
}
