import React, { useState } from "react";
import { ArrowLeft, ShoppingBag } from "lucide-react";

function ProductDetails({
  product,
  onBack,
  onAddToCart,
  addOns = []
}) {
  const [quantity, setQuantity] = useState(1);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState([]);

  const selectedAddOns = addOns.filter((addOn) =>
    selectedAddOnIds.includes(addOn.id)
  );

  const extrasTotal = selectedAddOns.reduce(
    (total, addOn) => total + Number(addOn.price),
    0
  );

  const arrangementTotal =
    (Number(product?.price || 0) + extrasTotal) * quantity;

  const toggleAddOn = (id) => {
    setSelectedAddOnIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id]
    );
  };
  if (!product) {
    return (
      <div className="product-details-page">
        <div className="product-not-found">
          <h2>Product not found</h2>

          <button onClick={onBack}>
            Back to Shop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="product-details-page">

      <div className="product-details-top">
        <button
          className="back-to-shop"
          onClick={onBack}
        >
          <ArrowLeft size={18} />
          Back to Shop
        </button>
      </div>

      <div className="product-details-container">

        <div className="product-details-image">
          <img
            src={product.image}
            alt={product.name}
          />

          {product.tag && (
            <span className="product-details-tag">
              {product.tag}
            </span>
          )}
        </div>

        <div className="product-details-info">

          <p className="product-details-category">
            {product.category || "Flowers"}
          </p>

          <h1>{product.name}</h1>

          <p className="product-details-price">
            ${Number(product.price).toFixed(2)}
          </p>

          <div className="product-details-divider"></div>

          <h3>About this arrangement</h3>

          <p className="product-details-description">
            {product.description ||
              "A beautiful handcrafted floral arrangement designed with fresh seasonal flowers."}
          </p>

          <div className="product-details-stock">
            {product.stock > 0 ? (
              <span>✓ In Stock — {product.stock} available</span>
            ) : (
              <span>Currently Sold Out</span>
            )}
          </div>

          {addOns.length > 0 && (
            <fieldset className="product-addons">
              <legend>Add something extra</legend>
              <p>Optional extras, priced per arrangement.</p>

              {addOns.map((addOn) => (
                <label className="product-addon-option" key={addOn.id}>
                  <input
                    type="checkbox"
                    checked={selectedAddOnIds.includes(addOn.id)}
                    onChange={() => toggleAddOn(addOn.id)}
                  />

                  <span>{addOn.name}</span>

                  <strong>
                    +${Number(addOn.price).toFixed(2)}
                  </strong>
                </label>
              ))}
            </fieldset>
          )}

          {/* Dashboard workflow verified */}
          <div className="product-quantity">
            <span>Quantity</span>

            <div className="quantity-controls">
              <button
                aria-label="Decrease product quantity"
                disabled={quantity <= 1}
                onClick={() =>
                  setQuantity((current) => Math.max(1, current - 1))
                }
              >
                −
              </button>

              <span>{quantity}</span>

              <button
                aria-label="Increase product quantity"
                disabled={!product.stock || quantity >= product.stock}
                onClick={() =>
                  setQuantity((current) =>
                    Math.min(product.stock, current + 1)
                  )
                }
              >
                +
              </button>
            </div>
          </div>

          <button
            className="product-details-cart-button"
            disabled={!Number.isSafeInteger(product.stock) || quantity < 1 || quantity > product.stock}
            onClick={() => {
              onAddToCart(
              product,
              quantity,
              selectedAddOns.map((addOn) => addOn.id)
            );
            }}
          >
            <ShoppingBag size={19} />

            {product.stock > 0
              ? `Add ${quantity} to Cart — $${arrangementTotal.toFixed(2)}`
              : "Sold Out"}
          </button>

          <div className="product-details-extra">
            <p>
              <strong>Hand-arranged</strong><br />
              Each bouquet is prepared with care.
            </p>

            <p>
              <strong>Fresh flowers</strong><br />
              Seasonal flowers may vary slightly.
            </p>

            <p>
              <strong>Delivery</strong><br />
              Choose your delivery date during checkout.
            </p>
          </div>

        </div>

      </div>

    </div>
  );
}

export default ProductDetails;
