const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const { startTestServer, ADMIN_USERNAME, ADMIN_PASSWORD } = require("./test-helpers");

let ctx;
before(async () => { ctx = await startTestServer(); });
after(async () => { await ctx.close(); });

const validSetupRequest = () => ({
  requestType: "event",
  setupId: "pastel-reception",
  setupImage: "/floral-haven/assets/coral-abc123.jpg",
  customerName: "Jordan Lee",
  contact: "jordan@example.com",
  eventDate: "2027-05-14",
  location: "Grand Hall",
  budget: "5000",
  notes: "Pastel palette"
});

const checkoutBody = (overrides = {}) => ({
  requestId: `test-${Math.random().toString(36).slice(2)}-${Date.now()}`,
  items: [{ id: 1, quantity: 1 }],
  customer: {
    name: "Sam Rivera",
    email: "sam@example.com",
    phone: "555-0100",
    address: "1 Garden Way",
    deliveryDate: "2027-02-14",
    message: ""
  },
  ...overrides
});

describe("public catalog", () => {
  test("health route responds", async () => {
    const res = await ctx.request("GET", "/");
    assert.equal(res.status, 200);
  });

  test("seeds six active starter products with stock", async () => {
    const res = await ctx.request("GET", "/api/products");
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 6);
    for (const product of res.body) {
      assert.equal(typeof product.price, "number");
      assert.equal(typeof product.stock, "number");
      assert.ok(product.imageKey);
    }
  });

  test("seeded add-ons are hidden from the storefront until priced and enabled", async () => {
    const res = await ctx.request("GET", "/api/add-ons");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });
});

describe("setup requests (real endpoint)", () => {
  test("saves a valid request with server-side title and type", async () => {
    const res = await ctx.request("POST", "/api/setup-requests", { body: validSetupRequest() });
    assert.equal(res.status, 201);
    assert.equal(res.body.request.setup_title, "Pastel Reception");
    assert.equal(res.body.request.request_type, "event");
    assert.equal(res.body.request.customer_name, "Jordan Lee");
    const row = ctx.db.prepare("SELECT * FROM setup_requests WHERE id = ?").get(res.body.request.id);
    assert.equal(row.event_date, "2027-05-14");
  });

  test("rejects an empty or whitespace-only customer name", async () => {
    for (const customerName of ["", "   "]) {
      const res = await ctx.request("POST", "/api/setup-requests", { body: { ...validSetupRequest(), customerName } });
      assert.equal(res.status, 400, `name ${JSON.stringify(customerName)} should be rejected`);
    }
  });

  test("rejects malformed and impossible dates", async () => {
    for (const eventDate of ["2027-13-01", "2027-02-30", "14/05/2027", "2027-5-14", "", "tomorrow"]) {
      const res = await ctx.request("POST", "/api/setup-requests", { body: { ...validSetupRequest(), eventDate } });
      assert.equal(res.status, 400, `date ${JSON.stringify(eventDate)} should be rejected`);
    }
  });

  test("rejects unknown setups and mismatched request types", async () => {
    let res = await ctx.request("POST", "/api/setup-requests", { body: { ...validSetupRequest(), setupId: "unknown" } });
    assert.equal(res.status, 400);
    res = await ctx.request("POST", "/api/setup-requests", { body: { ...validSetupRequest(), requestType: "decor" } });
    assert.equal(res.status, 400);
  });

  test("requires missing contact and location", async () => {
    for (const field of ["contact", "location"]) {
      const res = await ctx.request("POST", "/api/setup-requests", { body: { ...validSetupRequest(), [field]: "" } });
      assert.equal(res.status, 400, `${field} should be required`);
    }
  });

  test("only admins can list setup requests", async () => {
    assert.equal((await ctx.request("GET", "/api/admin/setup-requests")).status, 401);
    const res = await ctx.request("GET", "/api/admin/setup-requests", { token: await ctx.adminToken() });
    assert.equal(res.status, 200);
    assert.ok(res.body.length >= 1);
  });
});

describe("admin authentication", () => {
  test("rejects wrong username or password with the same message", async () => {
    const wrongUser = await ctx.request("POST", "/api/admin/login", { body: { username: "nobody", password: ADMIN_PASSWORD } });
    const wrongPass = await ctx.request("POST", "/api/admin/login", { body: { username: ADMIN_USERNAME, password: "wrong" } });
    assert.equal(wrongUser.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongUser.body.message, wrongPass.body.message);
  });

  test("protects every admin route", async () => {
    const routes = [
      ["GET", "/api/orders"],
      ["PATCH", "/api/orders/1/status"],
      ["GET", "/api/admin/products"],
      ["POST", "/api/admin/products"],
      ["PATCH", "/api/admin/products/1"],
      ["DELETE", "/api/admin/products/1"],
      ["DELETE", "/api/admin/products/1/permanent"],
      ["POST", "/api/admin/upload"],
      ["GET", "/api/admin/add-ons"],
      ["PATCH", "/api/admin/add-ons/1"],
      ["GET", "/api/admin/setup-requests"]
    ];
    for (const [method, url] of routes) {
      assert.equal((await ctx.request(method, url)).status, 401, `${method} ${url} without token`);
      assert.equal((await ctx.request(method, url, { token: "not-a-jwt" })).status, 401, `${method} ${url} with bad token`);
    }
  });

  test("customer tokens cannot reach admin routes", async () => {
    const reg = await ctx.request("POST", "/api/customers/register", {
      body: { name: "Not Admin", email: "notadmin@example.com", password: "password123" }
    });
    const res = await ctx.request("GET", "/api/orders", { token: reg.body.token });
    assert.ok([401, 403].includes(res.status));
  });
});

describe("admin products and add-ons", () => {
  test("create, edit, hide and restore a product without losing it", async () => {
    const token = await ctx.adminToken();
    const created = await ctx.request("POST", "/api/admin/products", {
      token,
      body: { name: "Test Peonies", price: 64, imageKey: "spring", category: "Bouquets", description: "Soft pink", stock: 3 }
    });
    assert.equal(created.status, 201);
    const id = Number(created.body.productId);

    const edited = await ctx.request("PATCH", `/api/admin/products/${id}`, { token, body: { price: 70, stock: 5 } });
    assert.equal(edited.status, 200);
    let row = ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(id);
    assert.equal(row.price, 70);
    assert.equal(row.stock, 5);
    assert.equal(row.name, "Test Peonies");

    const hidden = await ctx.request("DELETE", `/api/admin/products/${id}`, { token });
    assert.equal(hidden.status, 200);
    const publicList = (await ctx.request("GET", "/api/products")).body;
    assert.ok(!publicList.some((product) => product.id === id), "hidden product must not be public");
    row = ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(id);
    assert.ok(row, "hiding must keep the product row");

    const restored = await ctx.request("PATCH", `/api/admin/products/${id}`, { token, body: { active: 1 } });
    assert.equal(restored.status, 200);
    assert.ok((await ctx.request("GET", "/api/products")).body.some((product) => product.id === id));
  });

  test("uploads return a host-independent /uploads path that is then served", async () => {
    const token = await ctx.adminToken();
    // Smallest valid PNG (1x1 transparent pixel).
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64"
    );
    const form = new FormData();
    form.append("image", new Blob([png], { type: "image/png" }), "pixel.png");
    const res = await ctx.request("POST", "/api/admin/upload", { token, body: form });
    assert.equal(res.status, 201);
    assert.match(res.body.imageUrl, /^\/uploads\/[^/]+\.png$/);
    assert.ok(!res.body.imageUrl.includes("localhost"));

    const served = await fetch(ctx.baseUrl + res.body.imageUrl);
    assert.equal(served.status, 200);
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);
  });

  test("rejects products without a name or numeric price", async () => {
    const token = await ctx.adminToken();
    for (const body of [{ price: 10 }, { name: "No price" }, { name: "String price", price: "10" }]) {
      assert.equal((await ctx.request("POST", "/api/admin/products", { token, body })).status, 400);
    }
  });

  test("enabling a priced add-on exposes it to the storefront", async () => {
    const token = await ctx.adminToken();
    const addOns = (await ctx.request("GET", "/api/admin/add-ons", { token })).body;
    assert.equal(addOns.length, 3);
    const bear = addOns.find((addOn) => addOn.name === "Teddy Bear");
    const res = await ctx.request("PATCH", `/api/admin/add-ons/${bear.id}`, { token, body: { price: 12.5, active: 1 } });
    assert.equal(res.status, 200);
    const publicAddOns = (await ctx.request("GET", "/api/add-ons")).body;
    assert.deepEqual(publicAddOns.map((addOn) => addOn.name), ["Teddy Bear"]);
    assert.equal(publicAddOns[0].price, 12.5);
  });
});

describe("customers, checkout and rewards", () => {
  test("register, log in, and read profile", async () => {
    const reg = await ctx.request("POST", "/api/customers/register", {
      body: { name: " Alex Kim ", email: " Alex@Example.com ", password: "password123", phone: "555-0101" }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.customer.email, "alex@example.com");
    assert.equal(reg.body.customer.name, "Alex Kim");

    const dup = await ctx.request("POST", "/api/customers/register", {
      body: { name: "Alex", email: "alex@example.com", password: "password123" }
    });
    assert.equal(dup.status, 409);

    const short = await ctx.request("POST", "/api/customers/register", {
      body: { name: "Shorty", email: "short@example.com", password: "short" }
    });
    assert.equal(short.status, 400);

    const badLogin = await ctx.request("POST", "/api/customers/login", { body: { email: "alex@example.com", password: "wrong-password" } });
    assert.equal(badLogin.status, 401);

    const login = await ctx.request("POST", "/api/customers/login", { body: { email: "ALEX@example.com", password: "password123" } });
    assert.equal(login.status, 200);
    const me = await ctx.request("GET", "/api/customers/me", { token: login.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.email ?? me.body.customer?.email, "alex@example.com");
    assert.equal((await ctx.request("GET", "/api/customers/me")).status, 401);
  });

  test("guest checkout saves the order, decrements stock and is idempotent", async () => {
    const before = ctx.db.prepare("SELECT stock, price FROM products WHERE id = 1").get();
    const body = checkoutBody({ items: [{ id: 1, quantity: 2 }] });

    const first = await ctx.request("POST", "/api/orders", { body });
    assert.equal(first.status, 201);
    assert.equal(first.body.subtotal, before.price * 2);
    assert.equal(first.body.pointsEarned, 0);

    const retry = await ctx.request("POST", "/api/orders", { body });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.orderId, first.body.orderId);

    const after = ctx.db.prepare("SELECT stock FROM products WHERE id = 1").get();
    assert.equal(after.stock, before.stock - 2, "retry must not decrement stock twice");

    const orders = await ctx.request("GET", "/api/orders", { token: await ctx.adminToken() });
    assert.ok(orders.body.some((order) => order.id === first.body.orderId));
  });

  test("rejects incomplete checkout and overselling", async () => {
    let res = await ctx.request("POST", "/api/orders", { body: checkoutBody({ customer: { name: "Only name" } }) });
    assert.equal(res.status, 400);
    const { stock } = ctx.db.prepare("SELECT stock FROM products WHERE id = 2").get();
    res = await ctx.request("POST", "/api/orders", { body: checkoutBody({ items: [{ id: 2, quantity: stock + 1 }] }) });
    assert.ok([400, 409].includes(res.status));
    assert.equal(ctx.db.prepare("SELECT stock FROM products WHERE id = 2").get().stock, stock);
  });

  test("signed-in customers earn points and can redeem them", async () => {
    const reg = await ctx.request("POST", "/api/customers/register", {
      body: { name: "Points Fan", email: "points@example.com", password: "password123" }
    });
    const token = reg.body.token;

    const noPoints = await ctx.request("POST", "/api/orders", { token, body: checkoutBody({ rewardPoints: 500 }) });
    assert.equal(noPoints.status, 400);

    ctx.db.prepare("UPDATE customers SET points = 600 WHERE email = ?").run("points@example.com");
    const price = ctx.db.prepare("SELECT price FROM products WHERE id = 3").get().price;
    const res = await ctx.request("POST", "/api/orders", {
      token,
      body: checkoutBody({ items: [{ id: 3, quantity: 1 }], rewardPoints: 500 })
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.discount, 5);
    assert.equal(res.body.total, price - 5);
    assert.equal(res.body.pointsEarned, Math.floor(price - 5));
    assert.equal(res.body.totalPoints, 600 - 500 + Math.floor(price - 5));

    const history = await ctx.request("GET", "/api/customers/me/orders", { token });
    assert.equal(history.status, 200);
    const list = Array.isArray(history.body) ? history.body : history.body.orders;
    assert.equal(list.length, 1);
  });

  test("admin can move an order through the status workflow", async () => {
    const token = await ctx.adminToken();
    const order = await ctx.request("POST", "/api/orders", { body: checkoutBody({ items: [{ id: 4, quantity: 1 }] }) });
    const ok = await ctx.request("PATCH", `/api/orders/${order.body.orderId}/status`, { token, body: { status: "Preparing" } });
    assert.equal(ok.status, 200);
    assert.equal(ctx.db.prepare("SELECT status FROM orders WHERE id = ?").get(order.body.orderId).status, "Preparing");
    const bad = await ctx.request("PATCH", `/api/orders/${order.body.orderId}/status`, { token, body: { status: "Lost" } });
    assert.equal(bad.status, 400);
  });
});
