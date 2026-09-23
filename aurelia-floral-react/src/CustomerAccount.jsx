import React, { useEffect, useState } from "react";

function CustomerAccount({ token, onLogout }) {
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAccount = async () => {
      try {
        const [customerResponse, ordersResponse] =
          await Promise.all([
            fetch(
              "/floral-haven/api/customers/me",
              {
                headers: {
                  Authorization: `Bearer ${token}`
                }
              }
            ),

            fetch(
              "/floral-haven/api/customers/me/orders",
              {
                headers: {
                  Authorization: `Bearer ${token}`
                }
              }
            )
          ]);

        if (
          customerResponse.status === 401 ||
          ordersResponse.status === 401 ||
          customerResponse.status === 403 || ordersResponse.status === 403
        ) {
          onLogout();
          return;
        }

        const customerData =
          await customerResponse.json();

        const ordersData =
          await ordersResponse.json();

        if (!customerResponse.ok || !ordersResponse.ok || !Array.isArray(ordersData)) {
          throw new Error("Unable to load account details. Please refresh and try again.");
        }
        setCustomer(customerData);
        setOrders(ordersData);
      } catch (error) {
        console.error(
          "Customer account error:",
          error
        );
      } finally {
        setLoading(false);
      }
    };

    loadAccount();
  }, [token, onLogout]);

  if (loading) {
    return (
      <div className="customer-account-page">
        Loading account...
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="customer-account-page">
        Account unavailable.
      </div>
    );
  }

  const nextReward = 500;
  const progress = Math.min(
    (customer.points / nextReward) * 100,
    100
  );

  return (
    <div className="customer-account-page">
      <div className="customer-account-header">
        <div>
          <p>FLORAL HAVEN</p>
          <h1>My Account</h1>
        </div>

        <div className="customer-account-actions">
          <button
            onClick={() => {
              window.location.hash = "";
            }}
          >
            Back to Store
          </button>

          <button onClick={onLogout}>
            Log Out
          </button>
        </div>
      </div>

      <div className="customer-account-grid">
        <div className="customer-profile-card">
          <h2>{customer.name}</h2>

          <p>{customer.email}</p>

          {customer.phone && (
            <p>{customer.phone}</p>
          )}
        </div>

        <div className="customer-rewards-card">
          <p>FLORAL HAVEN REWARDS</p>

          <h2>{customer.points} Points</h2>

          <div className="rewards-progress">
            <div
              className="rewards-progress-fill"
              style={{
                width: `${progress}%`
              }}
            />
          </div>

          <small>
            {customer.points >= nextReward
              ? "You have earned your next reward!"
              : `${
                  nextReward - customer.points
                } points until your next reward`}
          </small>
        </div>
      </div>

      <div className="customer-orders-section">
        <h2>My Orders</h2>

        {orders.length === 0 ? (
          <div className="customer-empty-orders">
            <p>No orders yet.</p>

            <button
              onClick={() => {
                window.location.hash = "";
              }}
            >
              Start Shopping
            </button>
          </div>
        ) : (
          <div className="customer-orders-grid">
            {orders.map((order) => (
              <div
                className="customer-order-card"
                key={order.id}
              >
                <div className="customer-order-header">
                  <strong>Order Details</strong>

                  <span>
                    ${Math.max(0, Number(order.subtotal) - Number(order.discount || 0)).toFixed(2)}
                  </span>
                </div>

                <p>
                  Status:{" "}
                  <strong>
                    {order.status || "New"}
                  </strong>
                </p>

                <p>
                  <strong>Ordered:</strong>{" "}
                  {order.created_at
                    ? new Date(
                        order.created_at.replace(" ", "T") + "Z"
                      ).toLocaleString()
                    : "N/A"}
                </p>

                <p>
                  <strong>Delivery:</strong>{" "}
                  {order.customer?.deliveryDate || "N/A"}
                </p>

                <div className="customer-order-items">
                  {order.items.map(
                    (item, index) => (
                      <div key={index}>
                        <div className="customer-order-item-details">
                          <span>
                            {item.name} × {item.quantity || 1}
                          </span>

                          {Array.isArray(item.addOns) && item.addOns.length > 0 && (
                            <ul className="customer-order-extras">
                              {item.addOns.map((extra) => (
                                <li key={extra.id}>
                                  {extra.name} — Qty: {item.quantity || 1}
                                  {" "}(${Number(extra.price).toFixed(2)} each)
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <span>
                          $
                          {(
                            Number(item.price) *
                            (item.quantity || 1)
                          ).toFixed(2)}
                        </span>
                      </div>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default CustomerAccount;