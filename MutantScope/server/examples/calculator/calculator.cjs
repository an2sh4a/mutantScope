function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function calculateTotal(price, quantity, discount) {
  const subtotal = price * quantity;
  return subtotal - discount;
}

function isAllowed(role) {
  return role === 'admin' || role === 'reviewer';
}

module.exports = { clamp, calculateTotal, isAllowed };
