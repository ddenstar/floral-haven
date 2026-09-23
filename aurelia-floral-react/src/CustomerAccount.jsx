import React, { useCallback, useEffect, useRef, useState } from "react";

const ACCOUNT_URL = "/floral-haven/api/customers/me";
const ORDERS_URL = "/floral-haven/api/customers/me/orders";

class UnauthorizedError extends Error {}

async function readJson(response, label) {
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`${label} returned an invalid response.`);
    }
  }

  if (response.status === 401 || response.status === 403) {
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    throw new Error(data?.message || `Unable to load ${label.toLowerCase()}.`);
  }

  return data;
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function formatDate(value) {
  if (!value) return "N/A";
  const date = new Date(String(value).replace(" ", "T") + "Z");
  return Number.isNaN(date.getTime()) ? "N/A" : date.toLocaleString();
}

function CustomerAccount({ token, onLogout }) {
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const loadAccount = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");

    try {
      const [customerResponse, ordersResponse] = await Promise.all([
        fetch(ACCOUNT_URL, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(ORDERS_URL, { headers: { Authorization: `Bearer ${token}` } })
      ]);

      const customerData = await readJson(customerResponse, "account details");
      const ordersData = await readJson(ordersResponse, "orders");

      if (!customerData || typeof customerData !== "object" || Array.isArray(customerData)) {
        throw new Error("Invalid account details.");
      }
      if (!Array.isArray(ordersData)) {
        throw new Error("Invalid orders list.");
      }

      if (currentRequest !== requestId.current) return;
      setCustomer(customerData);
      setOrders(ordersData.filter((order) => order && typeof order === "object" && !Array.isArray(order)));
    } catch (requestError) {
      if (requestError instanceof UnauthorizedError) {
        onLogout();
        return;
      }

      console.error("Customer account error:", requestError);
      if (currentRequest === requestId.current) {
        setCustomer(null);
        setOrders([]);
        setError("We couldn't load your account right now. Please try again.");
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadAccount();
    return () => { requestId.current += 1; };
  }, [loadAccount]);

  if (loading) {
    return <div className="customer-account-page">Loading account...</div>;
  }

  if (error || !customer) {
    return (
      <div className="customer-account-page">
        <div className="customer-login-error" role="alert">
          {error || "Account unavailable."}
        </div>
        <button onClick={loadAccount} disabled={loading}>Try Again</button>
      </div>
    );
  }

  const nextReward = 500;
  const points = Math.max(0, finiteNumber(customer.points));
  const progress = Math.min((points / nextReward) * 100, 100);

  return (
    <div className="customer-account-page">
      <div className="customer-account-header">
        <div><p>FLORAL HAVEN</p><h1>My Account</h1></div>
        <div className="customer-account-actions">
          <button onClick={() => { window.location.hash = ""; }}>Back to Store</button>
          <button onClick={onLogout}>Log Out</button>
        </div>
      </div>

      <div className="customer-account-grid">
        <div className="customer-profile-card">
          <h2>{typeof customer.name === "string" && customer.name.trim() ? customer.name : "Customer"}</h2>
          <p>{typeof customer.email === "string" && customer.email.trim() ? customer.email : "No email available"}</p>
          {customer.phone && <p>{String(customer.phone)}</p>}
        </div>
        <div className="customer-rewards-card">
          <p>FLORAL HAVEN REWARDS</p>
          <h2>{points} Points</h2>
          <div className="rewards-progress"><div className="rewards-progress-fill" style={{ width: `${progress}%` }} /></div>
          <small>{points >= nextReward ? "You have earned your next reward!" : `${nextReward - points} points until your next reward`}</small>
        </div>
      </div>

      <div className="customer-orders-section">
        <h2>My Orders</h2>
        {orders.length === 0 ? (
          <div className="customer-empty-orders"><p>No orders yet.</p><button onClick={() => { window.location.hash = ""; }}>Start Shopping</button></div>
        ) : (
          <div className="customer-orders-grid">
            {orders.map((order, orderIndex) => {
              const items = Array.isArray(order.items) ? order.items.filter((item) => item && typeof item === "object" && !Array.isArray(item)) : [];
              const subtotal = finiteNumber(order.subtotal);
              const discount = Math.max(0, finiteNumber(order.discount));
              const total = Math.max(0, subtotal - discount);
              return (
                <div className="customer-order-card" key={order.id ?? orderIndex}>
                  <div className="customer-order-header"><strong>Order Details</strong><span>${total.toFixed(2)}</span></div>
                  <p>Status: <strong>{order.status ? String(order.status) : "New"}</strong></p>
                  <p><strong>Ordered:</strong> {formatDate(order.created_at)}</p>
                  <p><strong>Delivery:</strong> {order.customer && typeof order.customer === "object" ? (order.customer.deliveryDate || "N/A") : "N/A"}</p>
                  <div className="customer-order-items">
                    {items.map((item, index) => {
                      const quantity = Math.max(1, finiteNumber(item.quantity, 1));
                      const price = Math.max(0, finiteNumber(item.price));
                      const addOns = Array.isArray(item.addOns) ? item.addOns.filter((extra) => extra && typeof extra === "object" && !Array.isArray(extra)) : [];
                      return (
                        <div key={item.id ?? index}>
                          <div className="customer-order-item-details">
                            <span>{item.name ? String(item.name) : "Arrangement"} × {quantity}</span>
                            {addOns.length > 0 && (
                              <ul className="customer-order-extras">
                                {addOns.map((extra, extraIndex) => {
                                  const extraName = typeof extra.name === "string" && extra.name.trim() ? extra.name : "Extra";
                                  const extraPrice = Math.max(0, finiteNumber(extra.price));
                                  return <li key={extra.id ?? extraIndex}>{extraName} — Qty: {quantity} (${extraPrice.toFixed(2)} each)</li>;
                                })}
                              </ul>
                            )}
                          </div>
                          <span>${(price * quantity).toFixed(2)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default CustomerAccount;
