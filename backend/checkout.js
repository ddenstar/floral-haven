const { createHash } = require("node:crypto");

const REWARDS = { 500: 5, 1000: 15 };
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

module.exports = function createCheckout(db) {
  // Saved in the same transaction as the order, so retries survive restarts.
  db.exec(`CREATE TABLE IF NOT EXISTS checkout_requests (
    request_id TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    response TEXT NOT NULL
  )`);

  const placeOrder = db.transaction((body, customerId) => {
    const { items, customer, rewardPoints = 0, requestId } = body || {};
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9-]{16,100}$/.test(requestId)) {
      fail(400, "Please refresh the store and try checkout again.");
    }
    if (!Array.isArray(items) || !items.length) fail(400, "Order must contain at least one item.");
    if (!customer || ["name", "email", "phone", "address", "deliveryDate"].some(
      (key) => typeof customer[key] !== "string" || !customer[key].trim()
    )) fail(400, "Please complete all customer information.");
    if (!Number.isSafeInteger(rewardPoints) || (rewardPoints !== 0 && !REWARDS[rewardPoints])) {
      fail(400, "Invalid reward selected.");
    }

    // Combine repeated product IDs before comparing quantities with stock.
    const quantities = new Map();
    for (const item of items) {
      if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 ||
          !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
        fail(400, "Products and quantities must be valid positive whole numbers.");
      }
      const quantity = (quantities.get(item.id) || 0) + item.quantity;
      if (!Number.isSafeInteger(quantity)) fail(400, "Invalid quantity.");
      quantities.set(item.id, quantity);
    }
    const sortedItems = [...quantities].sort((a, b) => a[0] - b[0]);
    const normalizedCustomer = Object.fromEntries(
      ["name", "email", "phone", "address", "deliveryDate", "message"].map(
        (key) => [key, typeof customer[key] === "string" ? customer[key].trim() : ""]
      )
    );
    const fingerprint = createHash("sha256").update(JSON.stringify({
      items: sortedItems, customer: normalizedCustomer, customerId, rewardPoints
    })).digest("hex");
    const previous = db.prepare("SELECT * FROM checkout_requests WHERE request_id = ?").get(requestId);
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail(409, "This checkout was already used for a different order.");
      return { replayed: true, data: JSON.parse(previous.response) };
    }

    const verifiedItems = sortedItems.map(([id, quantity]) => {
      const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(id);
      if (!product) fail(400, "One or more products are no longer available. Please update your cart.");
      if (!Number.isSafeInteger(product.stock) || product.stock < quantity) {
        fail(409, `Only ${product.stock} ${product.name} available.`);
      }
      if (!Number.isFinite(product.price) || product.price < 0) fail(400, "A product has an invalid price.");
      return { id, name: product.name, price: product.price, imageKey: product.image_key, tag: product.tag, quantity };
    });
    const subtotalCents = verifiedItems.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0);
    if (!Number.isSafeInteger(subtotalCents)) fail(400, "Order total is too large.");
    const subtotal = subtotalCents / 100;
    const account = customerId ? db.prepare("SELECT points FROM customers WHERE id = ?").get(customerId) : null;
    if (customerId && !account) fail(401, "Please sign in again.");
    if (rewardPoints && !account) fail(401, "Please sign in to use rewards.");
    if (rewardPoints && account.points < rewardPoints) fail(400, "You do not have enough reward points.");
    const discount = Math.min(subtotal, REWARDS[rewardPoints] || 0);
    const total = Math.max(0, subtotalCents - Math.round(discount * 100)) / 100;
    const pointsEarned = customerId ? Math.floor(total) : 0;

    for (const item of verifiedItems) {
      const update = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND active = 1 AND stock >= ?")
        .run(item.quantity, item.id, item.quantity);
      if (update.changes !== 1) fail(409, "Stock changed. Please update your cart.");
    }
    const result = db.prepare(`INSERT INTO orders
      (items, subtotal, customer, customer_id, discount, points_redeemed, total)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      JSON.stringify(verifiedItems), subtotal, JSON.stringify(normalizedCustomer), customerId, discount, rewardPoints, total
    );
    if (customerId) db.prepare("UPDATE customers SET points = points - ? + ? WHERE id = ?")
      .run(rewardPoints, pointsEarned, customerId);
    const data = {
      message: "Order saved successfully!", orderId: Number(result.lastInsertRowid), subtotal,
      discount, total, pointsRedeemed: rewardPoints, pointsEarned,
      totalPoints: account ? account.points - rewardPoints + pointsEarned : 0
    };
    db.prepare("INSERT INTO checkout_requests (request_id, fingerprint, response) VALUES (?, ?, ?)")
      .run(requestId, fingerprint, JSON.stringify(data));
    return { replayed: false, data };
  });

  // Acquire the write lock before reading stock or rewards.
  return (body, customerId = null) => placeOrder.immediate(body, customerId);
};
