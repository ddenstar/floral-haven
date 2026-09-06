import React, { useState } from "react";
import { ArrowLeft, ShoppingBag } from "lucide-react";

function ProductDetails({ product, onBack, onAddToCart }) {
  const [quantity, setQuantity] = useState(1);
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

          <div className="product-quantity">
            <span>Quantity</span>

            <div className="quantity-controls">
              <button
                onClick={() =>
                  setQuantity((current) => Math.max(1, current - 1))
                }
              >
                −
              </button>

              <span>{quantity}</span>

              <button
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
            disabled={product.stock <= 0}
            onClick={() => {
              onAddToCart(product, quantity);
            }}
          >
            <ShoppingBag size={19} />

            {product.stock > 0
              ? `Add ${quantity} to Cart`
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