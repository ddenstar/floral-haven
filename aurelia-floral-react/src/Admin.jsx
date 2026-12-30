import React, { useEffect, useRef, useState } from "react";
import { IMAGES } from "./imageCatalog";
import { apiUrl, resolveProductImage } from "./api";
import { formatMoney, orderTotals } from "./orderTotals";


const ORDER_IMAGE_PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Crect width='96' height='96' fill='%23eee9e4'/%3E%3Cpath d='M24 68l16-18 10 10 8-9 14 17H24z' fill='%23c9beb6'/%3E%3Ccircle cx='61' cy='34' r='7' fill='%23c9beb6'/%3E%3C/svg%3E";

// Number("") is 0, so an empty stock box has to be caught before it is converted.
const STOCK_REQUIRED = "Please enter how many are in stock. Enter 0 if it is sold out.";
const isBlank = (value) => String(value ?? "").trim() === "";

function Admin({ token, onLogout }) {
  const [activeTab, setActiveTab] = useState("orders");

  const [orders, setOrders] = useState([]);
  const [setupRequests, setSetupRequests] = useState([]);
  const [products, setProducts] = useState([]);
  const [addOns, setAddOns] = useState([]);
  const [addOnsError, setAddOnsError] = useState("");
  const [savingAddOnId, setSavingAddOnId] = useState(null);
  const [addOnsMessage, setAddOnsMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState(null);
  const [editProduct, setEditProduct] = useState({});

  const [newProduct, setNewProduct] = useState({
    name: "",
    price: "",
    imageKey: "",
    tag: "",
    category: "",
    description: "",
    stock: 10
  });

  const imageInputRef = useRef(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);

  // -------------------------
  // LOAD ORDERS
  // -------------------------

  const loadOrders = async () => {
    try {
      const response = await fetch(apiUrl("/api/orders"), {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (response.status === 401 || response.status === 403) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load orders.");
      }

      if (!Array.isArray(data)) {
        throw new Error("The server returned an invalid order list.");
      }

      setOrders(data);
    } catch (error) {
      console.error("Error loading orders:", error);
      setOrders([]);
    }
  };

  // -------------------------
  // LOAD PRODUCTS
  // -------------------------

  const loadSetupRequests = async () => {
    try {
      const response = await fetch(apiUrl(`/api/admin/setup-requests`), { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401 || response.status === 403) return onLogout();
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load requests.");
      setSetupRequests(Array.isArray(data) ? data : []);
    } catch (error) { console.error("Error loading setup requests:", error); setSetupRequests([]); }
  };

  const loadProducts = async () => {
    try {
      const response = await fetch(
        apiUrl("/api/admin/products"),
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (response.status === 401 || response.status === 403) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load products.");
      }

      if (!Array.isArray(data)) {
        throw new Error("The server returned an invalid product list.");
      }

      setProducts(data);
    } catch (error) {
      console.error("Error loading products:", error);
      setProducts([]);
    }
  };

  const saveAddOn = async (addOn) => {
    const price =
      addOn.price === "" || addOn.price === null
        ? null
        : Number(addOn.price);

    if (price === null || !Number.isFinite(price) || price < 0) {
      setAddOnsError("Please enter a valid price before saving.");
      setAddOnsMessage("");
      return;
    }

    setSavingAddOnId(addOn.id);
    setAddOnsError("");
    setAddOnsMessage("");

    try {
      const response = await fetch(
        apiUrl(`/api/admin/add-ons/${addOn.id}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            price,
            active: addOn.active
          })
        }
      );

      if (response.status === 401 || response.status === 403) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to save the price.");
      }

      setAddOns((current) =>
        current.map((item) =>
          item.id === addOn.id ? data.addOn : item
        )
      );

      setAddOnsMessage(`${addOn.name} price saved.`);
    } catch (error) {
      setAddOnsError(error.message);
    } finally {
      setSavingAddOnId(null);
    }
  };

  const loadAddOns = async () => {
    try {
      setAddOnsError("");

      const response = await fetch(
        apiUrl("/api/admin/add-ons"),
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (response.status === 401 || response.status === 403) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load extras.");
      }

      if (!Array.isArray(data)) {
        throw new Error("The server returned an invalid extras list.");
      }

      setAddOns(data);
    } catch (error) {
      console.error("Error loading extras:", error);
      setAddOnsError(error.message);
    }
  };

  useEffect(() => {
    Promise.all([
      loadOrders(),
      loadSetupRequests(),
      loadProducts(),
      loadAddOns()
    ]).finally(() => {
      setLoading(false);
    });
  }, []);

  // -------------------------
  // ORDER STATUS
  // -------------------------

  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      const response = await fetch(
        apiUrl(`/api/orders/${orderId}/status`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            status: newStatus
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        alert(data.message);
        return;
      }

      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order.id === orderId
            ? { ...order, status: newStatus }
            : order
        )
      );
    } catch (error) {
      console.error("Status update error:", error);
    }
  };

  // -------------------------
  // ADD PRODUCT
  // -------------------------

  const handleImageSelect = (event) => {
    const file = event.target.files[0];

    if (!file) return;

    setSelectedImage(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleAddProduct = async (event) => {
    event.preventDefault();

    if (!newProduct.name || !newProduct.price) {
      alert("Please enter a product name and price.");
      return;
    }

    if (isBlank(newProduct.stock)) {
      alert(STOCK_REQUIRED);
      return;
    }

    if (!selectedImage) {
      alert("Please choose a product image.");
      return;
    }

    try {
      setUploadingImage(true);

      // Upload image first
      const formData = new FormData();
      formData.append("image", selectedImage);

      const uploadResponse = await fetch(
        apiUrl("/api/admin/upload"),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData
        }
      );

      const uploadData = await uploadResponse.json();

      if (!uploadResponse.ok) {
        alert(uploadData.message || "Image upload failed.");
        return;
      }

      // Create product using uploaded image URL
      const productResponse = await fetch(
        apiUrl("/api/admin/products"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            ...newProduct,
            price: Number(newProduct.price),
            stock: Number(newProduct.stock),
            imageKey: uploadData.imageUrl
          })
        }
      );

      const productData = await productResponse.json();

      if (!productResponse.ok) {
        alert(productData.message);
        return;
      }

      setNewProduct({
        name: "",
        price: "",
        imageKey: "",
        tag: "",
        category: "",
        description: "",
        stock: 10
      });

      setSelectedImage(null);
      setImagePreview("");
      // Also clear the file box, so it does not keep showing the last image's name.
      if (imageInputRef.current) imageInputRef.current.value = "";

      await loadProducts();

      alert("Product added successfully!");
    } catch (error) {
      console.error("Add product error:", error);
      alert("Something went wrong.");
    } finally {
      setUploadingImage(false);
    }
  };

  // -------------------------
  // START EDITING PRODUCT
  // -------------------------

  const startEditing = (product) => {
    setEditingId(product.id);

    setEditProduct({
      name: product.name,
      price: product.price,
      imageKey: product.image_key,
      tag: product.tag || "",
      category: product.category || "Flowers",
      description: product.description || "",
      stock: product.stock,
      active: product.active
    });
  };

  // -------------------------
  // SAVE PRODUCT
  // -------------------------

  const saveProduct = async (productId) => {
    if (isBlank(editProduct.stock)) {
      alert(STOCK_REQUIRED);
      return;
    }

    try {
      const response = await fetch(
        apiUrl(`/api/admin/products/${productId}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            ...editProduct,
            price: Number(editProduct.price),
            stock: Number(editProduct.stock)
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        alert(data.message);
        return;
      }

      setEditingId(null);
      await loadProducts();
    } catch (error) {
      console.error("Edit product error:", error);
    }
  };

  // -------------------------
  // HIDE PRODUCT
  // -------------------------

  const hideProduct = async (productId) => {
    const confirmed = window.confirm(
      "Remove this product from the storefront?"
    );

    if (!confirmed) return;

    try {
      await fetch(
        apiUrl(`/api/admin/products/${productId}`),
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      await loadProducts();
    } catch (error) {
      console.error("Hide product error:", error);
    }
  };

  // -------------------------
  // DELETE PRODUCT (permanent)
  // -------------------------

  const deleteProduct = async (productId) => {
    const confirmed = window.confirm(
      "Permanently delete this product? This cannot be undone."
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        apiUrl(`/api/admin/products/${productId}/permanent`),
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (!response.ok) {
        alert(data.message);
        return;
      }

      await loadProducts();

      alert("Product deleted.");
    } catch (error) {
      console.error("Delete product error:", error);
      alert("Could not delete product.");
    }
  };

  // -------------------------
  // RESTORE PRODUCT
  // -------------------------

  const restoreProduct = async (product) => {
    try {
      await fetch(
        apiUrl(`/api/admin/products/${product.id}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            active: 1
          })
        }
      );

      await loadProducts();
    } catch (error) {
      console.error("Restore product error:", error);
    }
  };

  // -------------------------
  // SOLD OUT
  // -------------------------

  const markSoldOut = async (product) => {
    try {
      await fetch(
        apiUrl(`/api/admin/products/${product.id}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            stock: 0
          })
        }
      );

      await loadProducts();
    } catch (error) {
      console.error("Sold out error:", error);
    }
  };

  if (loading) {
    return <div className="admin-page">Loading...</div>;
  }

  return (
    <div className="admin-page">

      <div className="admin-header">
        <div>
          <p>FLORAL HAVEN</p>
          <h1>Admin Dashboard</h1>
        </div>

        <button
          className="admin-logout-button"
          onClick={onLogout}
        >
          Log Out
        </button>
      </div>

      {/* TABS */}

      <div className="admin-tabs">
        <button
          className={activeTab === "orders" ? "active" : ""}
          onClick={() => setActiveTab("orders")}
        >
          Orders ({orders.length})
        </button>

        <button
          className={activeTab === "products" ? "active" : ""}
          onClick={() => setActiveTab("products")}
        >
          Products ({products.length})
        </button>
        <button className={activeTab === "requests" ? "active" : ""} onClick={() => setActiveTab("requests")}>Requests ({setupRequests.length})</button>
      </div>

      {/* =========================
          ORDERS
      ========================== */}

      {activeTab === "orders" && (
        <div className="orders-grid">

          {orders.map((order) => {
            const totals = orderTotals(order);
            return (
            <div className="order-card" key={order.id}>

              <div className="order-card-header">
                <h2>Order #{order.id}</h2>

                <strong aria-label={`Order total ${formatMoney(totals.total)}`}>
                  {formatMoney(totals.total)}
                </strong>
              </div>

              {totals.discount > 0 && (
                <p className="order-reward-summary">
                  Subtotal {formatMoney(totals.subtotal)} · Rewards −{formatMoney(totals.discount)}
                  {totals.pointsRedeemed > 0 && ` (${totals.pointsRedeemed} pts)`}
                </p>
              )}

              <div className="order-status-section">
                <label>Status</label>

                <select
                  value={order.status || "New"}
                  onChange={(event) =>
                    updateOrderStatus(
                      order.id,
                      event.target.value
                    )
                  }
                >
                  <option value="New">New</option>
                  <option value="Preparing">Preparing</option>
                  <option value="Ready">Ready</option>
                  <option value="Out for Delivery">
                    Out for Delivery
                  </option>
                  <option value="Delivered">
                    Delivered
                  </option>
                </select>
              </div>

              <p>
                <strong>Customer:</strong>{" "}
                {order.customer?.name || "Older test order"}
              </p>

              <p>
                <strong>Email:</strong>{" "}
                {order.customer?.email || "N/A"}
              </p>

              <p>
                <strong>Phone:</strong>{" "}
                {order.customer?.phone || "N/A"}
              </p>

              <p>
                <strong>Address:</strong>{" "}
                {order.customer?.address || "N/A"}
              </p>

              <p>
                <strong>Delivery:</strong>{" "}
                {order.customer?.deliveryDate || "N/A"}
              </p>

              <p>
                <strong>Message:</strong>{" "}
                {order.customer?.message || "No message"}
              </p>

              <div className="order-products">
                <strong>Items</strong>

                {order.items.map((item, index) => (
                  <div
                    className="admin-order-item"
                    key={index}
                  >
                    <img
                      className="admin-order-item-image"
                      src={
                        resolveProductImage(item.imageKey, IMAGES) ||
                        ORDER_IMAGE_PLACEHOLDER
                      }
                      alt={`${item.name?.trim() || "Unnamed product"} product image`}
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src = ORDER_IMAGE_PLACEHOLDER;
                      }}
                    />

                    <div className="admin-order-item-details">
                      <span>{item.name}</span>

                      <small className="admin-item-quantity">
                        Qty: {item.quantity || 1}
                      </small>

                      {Array.isArray(item.addOns) && item.addOns.length > 0 && (
                        <ul className="admin-order-extras">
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
                      ${(
                        Number(item.price) *
                        (item.quantity || 1)
                      ).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

            </div>
            );
          })}

        </div>
      )}

      {activeTab === "requests" && <div className="orders-grid">{setupRequests.map((request) => <article className="order-card" key={request.id}><img className="admin-request-image" src={resolveProductImage(request.setup_image, IMAGES)} alt={request.setup_title} /><h2>{request.setup_title}</h2><p><strong>Type:</strong> {request.request_type}</p><p><strong>Customer:</strong> {request.customer_name}</p><p><strong>Contact:</strong> {request.contact}</p><p><strong>Event:</strong> {request.event_date} · {request.location}</p>{request.budget && <p><strong>Budget:</strong> {request.budget}</p>}{request.notes && <p><strong>Notes:</strong> {request.notes}</p>}</article>)}</div>}

      {/* =========================
          PRODUCTS
      ========================== */}

      {activeTab === "products" && (
        <div className="product-admin-section">

          <h2>Add Product</h2>

          <form
            className="admin-product-form"
            onSubmit={handleAddProduct}
          >

            <input
              placeholder="Product name"
              value={newProduct.name}
              onChange={(e) =>
                setNewProduct({
                  ...newProduct,
                  name: e.target.value
                })
              }
            />

            <input
              type="number"
              step="0.01"
              placeholder="Price"
              value={newProduct.price}
              onChange={(e) =>
                setNewProduct({
                  ...newProduct,
                  price: e.target.value
                })
              }
            />

            <div className="admin-image-upload">
              <label>Product Image</label>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageSelect}
              />

              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Product preview"
                  className="admin-image-preview"
                />
              )}
            </div>

            <input
              placeholder="Tag (New, Bestseller...)"
              value={newProduct.tag}
              onChange={(e) =>
                setNewProduct({
                  ...newProduct,
                  tag: e.target.value
                })
              }
            />

            <label className="admin-category-field">
              Category
              <select
                value={newProduct.category || ""}
                onChange={(e) =>
                  setNewProduct({
                    ...newProduct,
                    category: e.target.value
                  })
                }
                required
              >
                <option value="" disabled>Select a category</option>
                <option value="Everyday Bouquets">Everyday Bouquets</option>
                <option value="Romantic Arrangements">Romantic Arrangements</option>
                <option value="Birthdays">Birthdays</option>
                <option value="Congratulations">Congratulations</option>
                <option value="Sympathy & Funeral Flowers">
                  Sympathy &amp; Funeral Flowers
                </option>
                <option value="Roses">Roses</option>
                <option value="Chocolate Strawberry Arrangements">
                  Chocolate Strawberry Arrangements
                </option>
              </select>
            </label>

            <input
              type="number"
              placeholder="Stock"
              value={newProduct.stock}
              onChange={(e) =>
                setNewProduct({
                  ...newProduct,
                  stock: e.target.value
                })
              }
            />

            <textarea
              placeholder="Product description"
              value={newProduct.description}
              onChange={(e) =>
                setNewProduct({
                  ...newProduct,
                  description: e.target.value
                })
              }
            />

            <button type="submit" disabled={uploadingImage}>
              {uploadingImage ? "Uploading..." : "Add Product"}
            </button>

          </form>

          <section className="admin-addons">
            <h2>Arrangement Extras</h2>
            <p>
              Set prices and availability for each extra, then click Save Extra.
            </p>

            {addOnsError && <p role="alert">{addOnsError}</p>}
            {addOnsMessage && <p role="status">{addOnsMessage}</p>}

            <div className="admin-addons-grid">
              {addOns.map((addOn) => (
                <div className="admin-addon-card" key={addOn.id}>
                  <h3>{addOn.name}</h3>

                  <label htmlFor={`addon-price-${addOn.id}`}>
                    Price per arrangement ($)
                  </label>

                  <input
                    id={`addon-price-${addOn.id}`}
                    type="number"
                    min="0"
                    max="10000"
                    step="0.01"
                    placeholder="Enter price"
                    value={addOn.price ?? ""}
                    disabled={savingAddOnId !== null}
                    onChange={(e) => {
                      const value = e.target.value;

                      setAddOns((current) =>
                        current.map((item) =>
                          item.id === addOn.id
                            ? { ...item, price: value }
                            : item
                        )
                      );

                      setAddOnsMessage("");
                    }}
                  />

                  <label className="admin-addon-toggle">
                    <input
                      type="checkbox"
                      checked={addOn.active === 1}
                      disabled={savingAddOnId !== null}
                      onChange={(e) => {
                        const active = e.target.checked ? 1 : 0;

                        setAddOns((current) =>
                          current.map((item) =>
                            item.id === addOn.id
                              ? { ...item, active }
                              : item
                          )
                        );

                        setAddOnsMessage("");
                      }}
                    />

                    <span>Available to customers</span>
                  </label>

                  <button
                    type="button"
                    disabled={savingAddOnId !== null}
                    onClick={() => saveAddOn(addOn)}
                  >
                    {savingAddOnId === addOn.id ? "Saving…" : "Save Extra"}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <h2>Your Products</h2>

          <div className="admin-products-grid">

            {products.map((product) => (
              <div
                className="admin-product-card"
                key={product.id}
              >

                {editingId === product.id ? (
                  <>
                    <input
                      value={editProduct.name}
                      onChange={(e) =>
                        setEditProduct({
                          ...editProduct,
                          name: e.target.value
                        })
                      }
                    />

                    <label className="admin-category-field">
                      Category
                      <select
                        value={editProduct.category || ""}
                        onChange={(e) =>
                          setEditProduct({
                            ...editProduct,
                            category: e.target.value
                          })
                        }
                      >
                        <option value="">Select a category</option>
                        <option value="Flowers">Flowers (uncategorized)</option>
                        <option value="Everyday Bouquets">Everyday Bouquets</option>
                        <option value="Romantic Arrangements">Romantic Arrangements</option>
                        <option value="Birthdays">Birthdays</option>
                        <option value="Congratulations">Congratulations</option>
                        <option value="Sympathy & Funeral Flowers">
                          Sympathy &amp; Funeral Flowers
                        </option>
                        <option value="Roses">Roses</option>
                        <option value="Chocolate Strawberry Arrangements">
                          Chocolate Strawberry Arrangements
                        </option>
                      </select>
                    </label>

                    <input
                      type="number"
                      value={editProduct.price}
                      onChange={(e) =>
                        setEditProduct({
                          ...editProduct,
                          price: e.target.value
                        })
                      }
                    />

                    <input
                      type="number"
                      value={editProduct.stock}
                      onChange={(e) =>
                        setEditProduct({
                          ...editProduct,
                          stock: e.target.value
                        })
                      }
                    />

                    <textarea
                      value={editProduct.description}
                      onChange={(e) =>
                        setEditProduct({
                          ...editProduct,
                          description: e.target.value
                        })
                      }
                    />

                    <button
                      onClick={() =>
                        saveProduct(product.id)
                      }
                    >
                      Save
                    </button>

                    <button
                      onClick={() =>
                        setEditingId(null)
                      }
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <h3>{product.name}</h3>

                    <p>
                      ${Number(product.price).toFixed(2)}
                    </p>

                    <p>
                      Stock: {product.stock}
                    </p>

                    <p>
                      {product.active
                        ? "Visible on store"
                        : "Hidden"}
                    </p>

                    <div className="product-admin-buttons">

                      <button
                        onClick={() =>
                          startEditing(product)
                        }
                      >
                        Edit
                      </button>

                      <button
                        onClick={() =>
                          markSoldOut(product)
                        }
                      >
                        Sold Out
                      </button>

                      <button
                        className="delete-product-button"
                        onClick={() => deleteProduct(product.id)}
                      >
                        Delete
                      </button>

                      {product.active ? (
                        <button
                          onClick={() =>
                            hideProduct(product.id)
                          }
                        >
                          Hide
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            restoreProduct(product)
                          }
                        >
                          Restore
                        </button>
                      )}

                    </div>
                  </>
                )}

              </div>
            ))}

          </div>
        </div>
      )}

    </div>
  );
}

export default Admin;
