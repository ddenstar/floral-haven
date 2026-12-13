const { createHash } = require("node:crypto");
const { LIMITS, isEmail, isPhone, parseDate, isUpcomingDate, isSafeImageKey } = require("./validation");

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
    if (customer.name.trim().length > LIMITS.name) fail(400, `Name must be ${LIMITS.name} characters or fewer.`);
    if (!isEmail(customer.email)) fail(400, "Please enter a valid email address.");
    if (!isPhone(customer.phone)) fail(400, "Please enter a valid phone number.");
    if (customer.address.trim().length > LIMITS.address) fail(400, `Address must be ${LIMITS.address} characters or fewer.`);
    if (customer.message !== undefined && (typeof customer.message !== "string" || customer.message.trim().length > LIMITS.message)) {
      fail(400, `Card message must be ${LIMITS.message} characters or fewer.`);
    }
    const deliveryDate = parseDate(customer.deliveryDate);
    if (!deliveryDate) fail(400, "Please choose a valid delivery date.");
    if (!isUpcomingDate(deliveryDate, { maxDaysAhead: 365 })) fail(400, "Please choose a delivery date from today onward, within the next year.");
    if (!Number.isSafeInteger(rewardPoints) || (rewardPoints !== 0 && !REWARDS[rewardPoints])) {
      fail(400, "Invalid reward selected.");
    }

    // Track each product-and-extras combination separately.
    // Flower stock is shared across all combinations.
    const combinations = new Map();
    const productQuantities = new Map();

    for (const item of items) {
      if (
        !item ||
        !Number.isSafeInteger(item.id) ||
        item.id <= 0 ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        fail(400, "Products and quantities must be valid positive whole numbers.");
      }

      const addOnIds =
        item.addOnIds === undefined ? [] : item.addOnIds;

      if (
        !Array.isArray(addOnIds) ||
        addOnIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(addOnIds).size !== addOnIds.length
      ) {
        fail(400, "Invalid or repeated arrangement extras.");
      }

      const sortedIds = [...addOnIds].sort((a, b) => a - b);
      const key = JSON.stringify([item.id, sortedIds]);
      const existing = combinations.get(key);

      const quantity = (existing?.quantity || 0) + item.quantity;
      const productQuantity =
        (productQuantities.get(item.id) || 0) + item.quantity;

      if (
        !Number.isSafeInteger(quantity) ||
        !Number.isSafeInteger(productQuantity)
      ) {
        fail(400, "Invalid quantity.");
      }

      combinations.set(key, {
        id: item.id,
        quantity,
        addOnIds: sortedIds,
        imageKey: existing?.imageKey || item.imageKey || ""
      });

      productQuantities.set(item.id, productQuantity);
    }

    const sortedItems = [...combinations.values()]
      .sort((a, b) => {
        if (a.id !== b.id) return a.id - b.id;

        const left = JSON.stringify(a.addOnIds);
        const right = JSON.stringify(b.addOnIds);
        return left < right ? -1 : left > right ? 1 : 0;
      })
      .map(({ id, quantity, addOnIds, imageKey }) =>
        addOnIds.length
          ? [id, quantity, addOnIds, imageKey]
          : [id, quantity, imageKey]
      );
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

    const verifiedItems = sortedItems.map(
      ([id, quantity, addOnIdsOrImage = [], maybeImageKey = ""]) => {
        const hasAddOns = Array.isArray(addOnIdsOrImage);
        const addOnIds = hasAddOns ? addOnIdsOrImage : [];
        const selectedImageKey = hasAddOns ? maybeImageKey : addOnIdsOrImage;
        const product = db.prepare(`
          SELECT *
          FROM products
          WHERE id = ? AND active = 1
        `).get(id);

        if (!product) {
          fail(
            400,
            "One or more products are no longer available. Please update your cart."
          );
        }

        if (
          !Number.isSafeInteger(product.stock) ||
          product.stock < productQuantities.get(id)
        ) {
          fail(409, `Only ${product.stock} ${product.name} available.`);
        }

        if (!Number.isFinite(product.price) || product.price < 0) {
          fail(400, "A product has an invalid price.");
        }

        const verifiedAddOns = addOnIds.map((addOnId) => {
          const addOn = db.prepare(`
            SELECT id, name, price
            FROM add_ons
            WHERE id = ? AND active = 1
          `).get(addOnId);

          if (
            !addOn ||
            !Number.isFinite(addOn.price) ||
            addOn.price < 0
          ) {
            fail(
              400,
              "A selected extra is unavailable. Please update your cart."
            );
          }

          return {
            id: addOn.id,
            name: addOn.name,
            price: Math.round(addOn.price * 100) / 100
          };
        });

        const basePriceCents = Math.round(product.price * 100);

        const extrasCents = verifiedAddOns.reduce(
          (sum, addOn) => sum + Math.round(addOn.price * 100),
          0
        );

        const unitPriceCents = basePriceCents + extrasCents;

        if (
          !Number.isSafeInteger(unitPriceCents) ||
          unitPriceCents < 0
        ) {
          fail(400, "Invalid arrangement total.");
        }

        return {
          id,
          name: product.name,
          basePrice: basePriceCents / 100,
          price: unitPriceCents / 100,
          // A selected variant image is kept only if it is a catalog name or one
          // of our uploads; anything else (external URLs etc.) uses the product's.
          imageKey: typeof selectedImageKey === "string" && isSafeImageKey(selectedImageKey.trim())
            ? selectedImageKey.trim()
            : (product.image_key || ""),
          tag: product.tag,
          quantity,
          addOnIds,
          addOns: verifiedAddOns
        };
      }
    );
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
