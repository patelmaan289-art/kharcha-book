/**
 * Safe Mathematical Expression Evaluator Service
 * Pure mathematical parser and tokenizer that safely computes standard expressions.
 * Absolutely NO eval() is used.
 */

/**
 * Check if the input contains mathematical operators
 */
export function hasMathOperators(str) {
  if (!str || typeof str !== "string") return false;
  return /[+\-*\/×÷%]/.test(str);
}

/**
 * Validates and safely evaluates a numeric or mathematical expression string.
 * Supports: +, -, ×, *, ÷, /, %, decimals, parentheses, and standard operator precedence.
 * 
 * Returns: {
 *   valid: boolean,
 *   result: number | null,
 *   isExpression: boolean,
 *   isIncomplete: boolean,
 *   error: string | null
 * }
 */
export function parseAndEvaluateAmount(inputStr) {
  if (inputStr === undefined || inputStr === null) {
    return { valid: true, result: 0, isExpression: false, isIncomplete: false, error: null };
  }

  const str = String(inputStr).trim();
  if (str === "") {
    return { valid: true, result: 0, isExpression: false, isIncomplete: false, error: null };
  }

  // Check for disallowed characters (letters, dangerous symbols, code injection)
  // Allowed: digits, '.', ',', '+', '-', '*', '×', '/', '÷', '%', '(', ')', spaces
  const invalidChars = str.replace(/[0-9.,+\-*\/×÷%()\s]/g, "");
  if (invalidChars.length > 0) {
    return {
      valid: false,
      result: null,
      isExpression: true,
      isIncomplete: false,
      error: "Invalid amount (contains invalid characters)"
    };
  }

  const isExpr = hasMathOperators(str) || /[()]/.test(str);

  // If it's a simple pure number
  if (!isExpr) {
    const cleanNumStr = str.replace(/,/g, "");
    const num = parseFloat(cleanNumStr);
    if (isNaN(num) || !isFinite(num)) {
      return { valid: false, result: null, isExpression: false, isIncomplete: false, error: "Invalid amount" };
    }
    return { valid: true, result: num, isExpression: false, isIncomplete: false, error: null };
  }

  // Check if expression is incomplete while typing (ends with an operator like "500 +")
  const normalizedForCheck = str.replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "").trim();
  const isIncomplete = /[+\-*\/%]$/.test(normalizedForCheck);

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

  // If ends with an operator (e.g. "1250 +"), trim trailing operator for live evaluation
  cleaned = cleaned.replace(/[+\-*\/%]+$/, "").trim();
  if (!cleaned) return 0;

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

  // Round to 2 decimal places for financial calculations
  return Math.round(result * 100) / 100;
}
