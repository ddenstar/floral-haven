const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const Database = require("better-sqlite3");
const createCheckout = require("./checkout");

function fixture(t) {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price REAL, image_key TEXT, tag TEXT, stock INTEGER, active INTEGER);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, points INTEGER);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, items TEXT, subtotal REAL, customer TEXT, customer_id INTEGER, discount REAL, points_redeemed INTEGER, total REAL);
    INSERT INTO products VALUES (1, 'Roses', 20, 'original-roses.jpg', '', 3, 1), (2, 'Tulips', 10, 'original-tulips.jpg', '', 5, 1), (3, 'Hidden', 10, '', '', 5, 0);
    INSERT INTO customers VALUES (1, 500);
  `);
  const body = () => ({
    requestId: randomUUID(), items: [{ id: 1, quantity: 1 }], rewardPoints: 0,
    customer: { name: 'Test', email: 'test@example.com', phone: '555-0100', address: 'Test address', deliveryDate: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }
  });
  const stock = () => db.prepare('SELECT stock FROM products WHERE id = 1').get().stock;
  const count = () => db.prepare('SELECT count(*) AS n FROM orders').get().n;
  return { db, body, stock, count, checkout: createCheckout(db) };
}

test('invalid, hidden, malformed and fractional items leave stock and orders unchanged', (t) => {
  const f = fixture(t);
  for (const item of [null, { id: 999, quantity: 1 }, { id: 3, quantity: 1 },
    ...[0, -1, 1.5, '2', null].map(quantity => ({ id: 1, quantity }))]) {
    assert.throws(() => f.checkout({ ...f.body(), items: [item] }), { status: 400 });
  }
  assert.equal(f.stock(), 3);
  assert.equal(f.count(), 0);
});

test('repeated product lines cannot bypass stock limits', (t) => {
  const f = fixture(t);
  assert.throws(() => f.checkout({ ...f.body(), items: [{ id: 1, quantity: 2 }, { id: 1, quantity: 2 }] }), { status: 409 });
  assert.equal(f.stock(), 3);
  assert.equal(f.count(), 0);
});

test('successful checkout uses database prices and retry does not consume stock or rewards twice', (t) => {
  const f = fixture(t);
  const body = { ...f.body(), items: [{ id: 1, quantity: 2, price: 0 }], rewardPoints: 500 };
  const first = f.checkout(body, 1);
  assert.equal(first.data.total, 35);
  assert.equal(f.stock(), 1);
  assert.equal(f.db.prepare('SELECT points FROM customers').get().points, 35);
  const retry = createCheckout(f.db)(body, 1);
  assert.equal(retry.replayed, true);
  assert.deepEqual(retry.data, first.data);
  assert.equal(f.count(), 1);
  assert.equal(f.stock(), 1);
  assert.equal(f.db.prepare('SELECT points FROM customers').get().points, 35);
  assert.throws(() => f.checkout({ ...body, rewardPoints: 0 }, 1), { status: 409 });
  assert.throws(() => f.checkout(body), { status: 409 });
});

test('a second buyer cannot buy stock already consumed', (t) => {
  const f = fixture(t);
  f.checkout({ ...f.body(), items: [{ id: 1, quantity: 3 }] });
  assert.throws(() => f.checkout(f.body()), { status: 409 });
  assert.equal(f.stock(), 0);
  assert.equal(f.count(), 1);
});

test('database failure rolls back order, stock and reward changes', (t) => {
  const f = fixture(t);
  f.db.exec(`CREATE TRIGGER fail_receipt BEFORE INSERT ON checkout_requests BEGIN SELECT RAISE(ABORT, 'test failure'); END;`);
  assert.throws(() => f.checkout({ ...f.body(), rewardPoints: 500 }, 1), /test failure/);
  assert.equal(f.stock(), 3);
  assert.equal(f.count(), 0);
  assert.equal(f.db.prepare('SELECT points FROM customers').get().points, 500);
});

test('missing checkout key and invalid rewards cannot create orders', (t) => {
  const f = fixture(t);
  for (const change of [{ requestId: undefined }, { rewardPoints: -1 }, { rewardPoints: 100 }]) {
    assert.throws(() => f.checkout({ ...f.body(), ...change }), { status: 400 });
  }
  assert.throws(() => f.checkout({ ...f.body(), rewardPoints: 500 }), { status: 401 });
  assert.equal(f.count(), 0);
});

test('multiple ordered items persist their selected image references independently', (t) => {
  const f = fixture(t);
  const result = f.checkout({
    ...f.body(),
    items: [
      { id: 1, quantity: 2, imageKey: 'selected-roses-variant.jpg' },
      { id: 2, quantity: 1, imageKey: 'selected-tulips-variant.jpg' }
    ]
  });
  const savedItems = JSON.parse(f.db.prepare('SELECT items FROM orders').get().items);
  assert.deepEqual(savedItems.map((item) => ({ id: item.id, quantity: item.quantity, imageKey: item.imageKey })), [
    { id: 1, quantity: 2, imageKey: 'selected-roses-variant.jpg' },
    { id: 2, quantity: 1, imageKey: 'selected-tulips-variant.jpg' }
  ]);
  assert.equal(result.data.orderId, 1);
});

test('missing image data falls back to the verified product image and remains a snapshot after edits', (t) => {
  const f = fixture(t);
  f.checkout({ ...f.body(), items: [{ id: 1, quantity: 1 }] });
  f.db.prepare('UPDATE products SET image_key = ? WHERE id = 1').run('edited-later.jpg');
  const savedItem = JSON.parse(f.db.prepare('SELECT items FROM orders').get().items)[0];
  assert.equal(savedItem.imageKey, 'original-roses.jpg');
});
