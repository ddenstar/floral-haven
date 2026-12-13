import { test } from "node:test";
import assert from "node:assert/strict";
import { apiUrl, createCheckoutId, getBackendBase, resolveProductImage } from "./api.js";
import { orderTotals, formatMoney } from "./orderTotals.js";
import { todayLocal } from "./dates.js";

const IMAGES = { pinkVase: "https://images.example/pink.jpg" };
const DEV = "/floral-haven";
const PROD = "https://api.floralhaven.example";

test("backend base: dev proxy path by default, configured origin in production", () => {
  assert.equal(getBackendBase({ BASE_URL: "/floral-haven/" }), DEV);
  assert.equal(getBackendBase({ BASE_URL: "/floral-haven/", VITE_API_URL: "https://api.floralhaven.example/" }), PROD);
  assert.equal(getBackendBase({ BASE_URL: "/" }), "");
  assert.equal(getBackendBase(undefined), "");
});

test("apiUrl joins base and path once", () => {
  assert.equal(apiUrl("/api/products", DEV), "/floral-haven/api/products");
  assert.equal(apiUrl("api/products", DEV), "/floral-haven/api/products");
  assert.equal(apiUrl("/api/orders/5/status", PROD), "https://api.floralhaven.example/api/orders/5/status");
});

test("catalog keys resolve to catalog images", () => {
  assert.equal(resolveProductImage("pinkVase", IMAGES, DEV), IMAGES.pinkVase);
});

test("new relative uploads resolve against the backend in dev and production", () => {
  assert.equal(resolveProductImage("/uploads/a.png", IMAGES, DEV), "/floral-haven/uploads/a.png");
  assert.equal(resolveProductImage("/uploads/a.png", IMAGES, PROD), `${PROD}/uploads/a.png`);
  assert.equal(resolveProductImage("uploads/a.png", IMAGES, PROD), `${PROD}/uploads/a.png`);
});

test("legacy localhost upload URLs already in the database keep working", () => {
  for (const legacy of ["http://localhost:5000/uploads/a.png", "http://127.0.0.1:5000/uploads/a.png"]) {
    assert.equal(resolveProductImage(legacy, IMAGES, DEV), "/floral-haven/uploads/a.png");
    assert.equal(resolveProductImage(legacy, IMAGES, PROD), `${PROD}/uploads/a.png`);
  }
  assert.equal(resolveProductImage("/floral-haven/uploads/a.png", IMAGES, PROD), `${PROD}/uploads/a.png`);
});

test("external image URLs pass through; unknown values do not", () => {
  assert.equal(resolveProductImage("https://cdn.example/x.jpg", IMAGES, DEV), "https://cdn.example/x.jpg");
  for (const bad of [undefined, null, 42, "", "   ", "notAKey", "javascript:alert(1)"]) {
    assert.equal(resolveProductImage(bad, IMAGES, DEV), undefined, String(bad));
  }
});

test("checkout ids work without randomUUID (plain HTTP on an iPad)", () => {
  const fakeCrypto = { getRandomValues: (bytes) => bytes.fill(171) };
  const id = createCheckoutId(fakeCrypto);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // The server accepts 16-100 letters, digits and dashes.
  assert.match(id, /^[a-zA-Z0-9-]{16,100}$/);
  assert.equal(createCheckoutId({ randomUUID: () => "uuid-from-browser-1234" }), "uuid-from-browser-1234");
  assert.throws(() => createCheckoutId({}));
});

test("order totals subtract rewards and handle orders saved before the total column", () => {
  assert.deepEqual(orderTotals({ subtotal: 92, discount: 5, points_redeemed: 500, total: 87 }),
    { subtotal: 92, discount: 5, pointsRedeemed: 500, total: 87 });
  // Legacy row: migration defaulted total to 0.
  assert.equal(orderTotals({ subtotal: 78, discount: 0, total: 0 }).total, 78);
  assert.equal(orderTotals({ subtotal: 78 }).total, 78);
  assert.equal(orderTotals({ subtotal: 4, discount: 5 }).total, 0);
  assert.equal(orderTotals({ subtotal: 10.1, discount: 5 }).total, 5.1);
  assert.equal(orderTotals(null).total, 0);
  assert.equal(formatMoney(87), "$87.00");
});

test("todayLocal uses the visitor's calendar day", () => {
  // 03:00 UTC on Dec 12 is still Dec 11 in Toronto (UTC-5): offset +300 minutes.
  const torontoEvening = { getTime: () => Date.parse("2026-12-12T03:00:00Z"), getTimezoneOffset: () => 300 };
  assert.equal(todayLocal(torontoEvening), "2026-12-11");
  const tokyoMorning = { getTime: () => Date.parse("2026-12-11T20:00:00Z"), getTimezoneOffset: () => -540 };
  assert.equal(todayLocal(tokyoMorning), "2026-12-12");
});
