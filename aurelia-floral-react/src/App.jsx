import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Search, ShoppingBag, User, Menu, X, ArrowRight,
  Flower2, Gift, Leaf, Instagram, Facebook
} from 'lucide-react'
import floralHavenLogo from './assets/logo-image-for-website.webp'
import Admin from "./Admin";
import AdminLogin from "./AdminLogin";
import ProductDetails from "./ProductDetails";
import CustomerLogin from "./CustomerLogin";
import CustomerAccount from "./CustomerAccount";
import { IMAGES } from "./imageCatalog";
import { apiUrl, createCheckoutId, resolveProductImage } from "./api";
import { todayLocal } from "./dates";
import { formatMoney } from "./orderTotals";
import {
  AboutSection,
  ContactSection,
  CustomOrderSection,
  FaqSection,
  GallerySection,
  Placeholder
} from "./PlaceholderSections";
import { decorSetups, eventSetups } from "./setupCatalog";
import SetupRequestForm from "./SetupRequestForm";



const initialProducts = [
  { id: 1, name: 'Blushing Garden', price: 78, image: IMAGES.pinkVase, tag: 'Bestseller' },
  { id: 2, name: 'Rosé Morning', price: 92, image: IMAGES.coral },
  { id: 3, name: 'Velvet Romance', price: 88, image: IMAGES.roseClose, tag: 'New' },
  { id: 4, name: 'Meadow Muse', price: 74, image: IMAGES.wild },
  { id: 5, name: 'Sunlit Bloom', price: 84, image: IMAGES.spring },
  { id: 6, name: 'Signature Bouquet', price: 96, image: IMAGES.colorful },
]

function App() {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef(null);

  const shopCategories = [
    "All",
    "Everyday Bouquets",
    "Romantic Arrangements",
    "Birthdays",
    "Congratulations",
    "Sympathy & Funeral Flowers",
    "Roses",
    "Chocolate Strawberry Arrangements"
  ];

  const [currentHash, setCurrentHash] = useState(
    window.location.hash
  );
  const [products, setProducts] = useState(initialProducts);
  // "loading" until /api/products answers; product pages wait for it instead of rendering blank.
  const [productsStatus, setProductsStatus] = useState("loading");

  // Ignore accents, capitalization, and extra spaces when matching flower names.
  const normalizeSearch = (value) => String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const searchTerms = normalizeSearch(searchQuery).split(/\s+/).filter(Boolean);
  const visibleProducts = products.filter((product) => {
    const matchesCategory = selectedCategory === "All" ||
      product.category === selectedCategory;
    const searchableText = normalizeSearch(`${product.name || ""} ${product.category || ""}`);
    return matchesCategory && searchTerms.every((term) => searchableText.includes(term));
  });

  const clearSearch = () => {
    setSearchQuery("");
    setSelectedCategory("All");
    searchInputRef.current?.focus({ preventScroll: true });
  };

  const [customerToken, setCustomerToken] = useState(
    localStorage.getItem("floralCustomerToken") || ""
  );

  // The saved token stays in localStorage until the customer signs in again or
  // chooses to continue as a guest, so the warning also survives a reload.
  const [signInExpired, setSignInExpired] = useState(false);
  const expireSignIn = () => {
    setCustomerToken("");
    setSignInExpired(true);
  };

  const [customerPoints, setCustomerPoints] = useState(0);
  const [rewardPoints, setRewardPoints] = useState(0);
  const [addOns, setAddOns] = useState([]);

  useEffect(() => {
    const controller = new AbortController();

    const loadAddOns = async () => {
      try {
        const response = await fetch(
          apiUrl("/api/add-ons"),
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error("Unable to load arrangement extras.");
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("Invalid arrangement extras list.");
        }

        setAddOns(data);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Extras loading error:", error);
        }
      }
    };

    loadAddOns();

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetch(apiUrl("/api/products"), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Products request failed (${response.status}).`);
        return response.json();
      })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("Invalid products list.");

        const productsWithImages = data.map((product) => ({
          ...product,
          image: resolveProductImage(product.imageKey, IMAGES)
        }));

        setProducts(productsWithImages);
        setProductsStatus("loaded");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error("Backend connection error:", error);
        setProductsStatus("error");
      });

    return () => controller.abort();
  }, []);

  // Where the visitor was on each history entry, so Back and Forward can return there.
  const historyEntry = useRef(null);
  const scrollPositions = useRef(new Map());

  useEffect(() => {
    const handleHashChange = () => {
      scrollPositions.current.set(historyEntry.current, window.scrollY);
      setCurrentHash(window.location.hash);
    };

    window.addEventListener("hashchange", handleHashChange);

    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, []);

  useEffect(() => {
    if (!customerToken) {
      setCustomerPoints(0);
      setRewardPoints(0);
      return;
    }

    let ignore = false;

    const loadCustomerRewards = async () => {
      try {
        const response = await fetch(
          apiUrl("/api/customers/me"),
          {
            headers: {
              Authorization: `Bearer ${customerToken}`
            }
          }
        );

        if (ignore) return;

        if (response.status === 401 || response.status === 403) {
          expireSignIn();
          return;
        }

        if (!response.ok) return;

        const data = await response.json();

        if (!ignore) setCustomerPoints(data.points || 0);
      } catch (error) {
        console.error("Rewards error:", error);
      }
    };

    loadCustomerRewards();

    return () => { ignore = true; };
  }, [customerToken]);

  const isAdminPage = currentHash === "#admin";
  const setupPageMatch = currentHash.match(/^#(decor|events-rentals)(?:\/request\/([^/]+))?$/);
  const requestSetupId = setupPageMatch?.[2] || "";
  const requestSetup = requestSetupId
    ? [...decorSetups, ...eventSetups].find((setup) => setup.id === requestSetupId) || null
    : null;

  const productMatch = currentHash.match(/^#product\/(\d+)$/);

  const isCustomerLoginPage =
    currentHash === "#login";

  const isCustomerAccountPage =
    currentHash === "#account";

  const selectedProductId = productMatch
    ? Number(productMatch[1])
    : null;

  const selectedProduct = products.find(
    (product) => product.id === selectedProductId
  );

  const [checkoutOpen, setCheckoutOpen] = useState(false)

  // Signed-in customers on #login go to their account, or back to an open checkout; signed-out customers on #account go to login.
  const loginRedirect =
    isCustomerLoginPage && customerToken ? (checkoutOpen ? "top" : "account")
      : isCustomerAccountPage && !customerToken ? "login"
        : "";

  useEffect(() => {
    if (loginRedirect) window.location.hash = loginRedirect;
  }, [loginRedirect]);

  // Which screen is showing. Links between sections of the home page keep the same key.
  const pageKey = isAdminPage ? "admin"
    : setupPageMatch ? `${setupPageMatch[1]}/${requestSetup?.id || ""}`
      : selectedProductId ? `product/${selectedProductId}`
        : isCustomerLoginPage || isCustomerAccountPage ? currentHash
          : "home";
  const keepAligned = useRef(false);

  // Show a newly opened page from its top, or from the section or form its link names.
  const scrollToTarget = () => {
    const target = requestSetup ? document.querySelector(".setup-request-form")
      : pageKey === "home" && currentHash !== "#top" ? document.getElementById(currentHash.slice(1))
        : null;

    if (target) target.scrollIntoView({ behavior: "instant", block: "start" });
    else window.scrollTo({ top: 0, behavior: "instant" });
    keepAligned.current = Boolean(target);
  };

  useLayoutEffect(() => {
    const visitedEntry = window.history.state?.entry;

    if (!visitedEntry) {
      scrollToTarget();
    } else if (scrollPositions.current.has(visitedEntry)) {
      keepAligned.current = false;
      window.scrollTo({ top: scrollPositions.current.get(visitedEntry), behavior: "instant" });
    }
    // Otherwise this is a reload, and the browser restores the position itself.
  }, [pageKey]);

  useEffect(() => {
    if (!window.history.state?.entry) {
      window.history.replaceState({ entry: `${Date.now()}-${Math.random()}` }, "");
    }
    historyEntry.current = window.history.state.entry;
  }, [currentHash]);

  // Late products and images can move the section. Line it up again until the visitor does something.
  useEffect(() => {
    const realign = () => {
      if (keepAligned.current) scrollToTarget();
    };
    const stop = () => {
      keepAligned.current = false;
    };
    const visitorActions = ["wheel", "touchstart", "pointerdown", "keydown"];

    realign();
    // Image load events reach the document in the capture phase only.
    document.addEventListener("load", realign, true);
    visitorActions.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    return () => {
      document.removeEventListener("load", realign, true);
      visitorActions.forEach((name) => window.removeEventListener(name, stop));
    };
  }, [productsStatus, pageKey, currentHash]);

  const [menuOpen, setMenuOpen] = useState(false)
  const [cartItems, setCartItems] = useState([])
  const [cartOpen, setCartOpen] = useState(false)
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const checkoutBusy = useRef(false);
  const checkoutAttempt = useRef(null);

  // Escape closes the menu or bag and returns focus to the button that opened it.
  useEffect(() => {
    if (!menuOpen && !cartOpen) return;
    const opener = document.activeElement;

    const handleEscape = (event) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      setCartOpen(false);
      opener?.focus?.({ preventScroll: true });
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [menuOpen, cartOpen]);

  const [adminToken, setAdminToken] = useState(
    localStorage.getItem("floralAdminToken") || ""
  );

  const [customer, setCustomer] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    deliveryDate: "",
    message: ""
  })

  const cartCount = cartItems.reduce(
    (total, item) => total + (item.quantity || 1),
    0
  );

  const getCartItemUnitPrice = (item) => {
    const extrasCents = (item.addOnIds || []).reduce(
      (total, id) => {
        const addOn = addOns.find((extra) => extra.id === id);

        return total + (
          addOn ? Math.round(Number(addOn.price) * 100) : 0
        );
      },
      0
    );

    return (
      Math.round(Number(item.price) * 100) + extrasCents
    ) / 100;
  };

  const subtotal =
    cartItems.reduce(
      (total, item) =>
        total +
        Math.round(getCartItemUnitPrice(item) * 100) *
          (item.quantity || 1),
      0
    ) / 100;

  const rewardDiscount =
    rewardPoints === 500
      ? 5
      : rewardPoints === 1000
      ? 15
      : 0;

  const checkoutTotal = Math.max(0, subtotal - rewardDiscount);

  const addToCart = (product, quantity = 1, addOnIds = []) => {
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      !Number.isSafeInteger(product.stock) ||
      product.stock < 1
    ) {
      alert("This product is currently unavailable.");
      return;
    }

    // Keep the same extras in a consistent order.
    const selectedIds = [...new Set(addOnIds)].sort();

    // Each product-and-extras combination gets its own cart row.
    const cartKey = JSON.stringify([product.id, selectedIds]);

    setCartItems((items) => {
      // Stock is shared across every variation of this product.
      const quantityInCart = items
        .filter((item) => item.id === product.id)
        .reduce((total, item) => total + item.quantity, 0);

      const availableQuantity = Math.max(
        0,
        product.stock - quantityInCart
      );

      const quantityToAdd = Math.min(quantity, availableQuantity);

      if (quantityToAdd === 0) {
        return items;
      }

      const existingIndex = items.findIndex((item) => {
        const itemKey =
          item.cartKey ||
          JSON.stringify([
            item.id,
            [...new Set(item.addOnIds || [])].sort()
          ]);

        return itemKey === cartKey;
      });

      if (existingIndex !== -1) {
        return items.map((item, index) =>
          index === existingIndex
            ? {
                ...item,
                cartKey,
                addOnIds: selectedIds,
                quantity: item.quantity + quantityToAdd
              }
            : item
        );
      }

      return [
        ...items,
        {
          ...product,
          cartKey,
          addOnIds: selectedIds,
          quantity: quantityToAdd
        }
      ];
    });
  };


  const updateCartQuantity = (cartKey, change) => {
    setCartItems((items) => {
      const target = items.find((item) => item.cartKey === cartKey);

      if (!target) return items;

      // Other cart rows may contain the same bouquet with different extras.
      const quantityInOtherRows = items
        .filter(
          (item) =>
            item.id === target.id &&
            item.cartKey !== cartKey
        )
        .reduce((total, item) => total + item.quantity, 0);

      const maxQuantity = Math.max(
        0,
        (target.stock ?? 0) - quantityInOtherRows
      );

      if (maxQuantity < 1) return items;

      const newQuantity = Math.max(
        1,
        Math.min(target.quantity + change, maxQuantity)
      );

      return items.map((item) =>
        item.cartKey === cartKey
          ? { ...item, quantity: newQuantity }
          : item
      );
    });
  };

  if (isAdminPage && !adminToken) {
    return (
      <AdminLogin
        onLogin={(token) => {
          setAdminToken(token);
        }}
      />
    );
  }

  if (isAdminPage) {
    return (
      <Admin
        token={adminToken}
        onLogout={() => {
          localStorage.removeItem("floralAdminToken");
          setAdminToken("");
        }}
      />
    );
  }

  if (selectedProductId && !selectedProduct && productsStatus === "loading") {
    return (
      <div className="product-details-page">
        <div className="product-not-found" role="status" aria-live="polite">
          <h2>Loading arrangement…</h2>
        </div>
      </div>
    );
  }

  if (setupPageMatch) {
    const setups = setupPageMatch[1] === "decor" ? decorSetups : eventSetups;
    return (
      <SetupGallery
        title={setupPageMatch[1] === "decor" ? "Decor / Environments" : "Events & Rentals"}
        setups={setups}
        selectedSetup={requestSetup}
      />
    );
  }

  if (selectedProductId) {
    return (
      <ProductDetails
        key={selectedProductId}
        product={selectedProduct}
        addOns={addOns}
        onBack={() => {
          window.location.hash = "shop";
        }}
        onAddToCart={(product, quantity, addOnIds) => {
          addToCart(product, quantity, addOnIds);
          window.location.hash = "shop";
          setCartOpen(true);
        }}
      />
    );
  }

    if (isCustomerLoginPage && !customerToken) {
      return (
        <CustomerLogin
          notice={signInExpired ? "Your sign-in has expired. Please sign in again." : ""}
          onLogin={(token) => {
            setCustomerToken(token);
            setSignInExpired(false);
            window.location.hash = checkoutOpen ? "top" : "account";
          }}
        />
      );
    }

    if (loginRedirect) {
      return null;
    }

    if (isCustomerAccountPage && customerToken) {
      return (
        <CustomerAccount
          token={customerToken}
          onExpired={expireSignIn}
          onLogout={() => {
            localStorage.removeItem(
              "floralCustomerToken"
            );

            setCustomerToken("");
            window.location.hash = "";
          }}
        />
      );
    }

  const removeFromCart = (cartKey) => {
    setCartItems((items) =>
      items.filter((item) => item.cartKey !== cartKey)
    );
  }

  const handleCustomerChange = (event) => {
    const { name, value } = event.target;

    setCustomer((currentCustomer) => ({
      ...currentCustomer,
      [name]: value
    }));
  };
  const handleCheckout = async () => {
    if (checkoutBusy.current) return;
    if (cartItems.length === 0) {
      alert("Your cart is empty.");
      return;
    }

    if (signInExpired) {
      alert("Your sign-in has expired. Sign in again, or choose Continue as guest, then place your order.");
      return;
    }

    if (
      !customer.name ||
      !customer.email ||
      !customer.phone ||
      !customer.address ||
      !customer.deliveryDate
    ) {
      alert("Please complete all checkout information.");
      return;
    }

    const order = {
      items: cartItems.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        addOnIds: item.addOnIds || [],
        imageKey: item.imageKey || item.image || ""
      })),
      customer: customer,
      rewardPoints
    };

    checkoutBusy.current = true;
    setIsPlacingOrder(true);
    try {
      // Reuse the same key after a lost response; the server returns the saved order.
      const fingerprint = JSON.stringify({ order, customerToken });
      if (!checkoutAttempt.current || checkoutAttempt.current.fingerprint !== fingerprint) {
        checkoutAttempt.current = { fingerprint, requestId: createCheckoutId() };
      }
      const response = await fetch(apiUrl("/api/orders"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(customerToken && {
            Authorization: `Bearer ${customerToken}`
          })
        },
        body: JSON.stringify({ ...order, requestId: checkoutAttempt.current.requestId })
      });

      const data = await response.json();

      if (response.status === 401 && customerToken) {
        expireSignIn();
        alert("Your sign-in has expired, so your order was not placed. Sign in again, or choose Continue as guest.");
        return;
      }

      if (!response.ok) {
        alert(data.message);
        return;
      }

      if (data.pointsEarned > 0) {
        alert(
          `Order #${data.orderId} placed successfully!\n\n` +
            `You earned ${data.pointsEarned} Floral Haven points.\n` +
            `Total rewards balance: ${data.totalPoints} points.`
        );
      } else {
        alert(`Order #${data.orderId} placed successfully!`);
      }

      if (typeof data.totalPoints === "number") {
        setCustomerPoints(data.totalPoints);
      }

      checkoutAttempt.current = null;
      // A product can appear in several cart rows (different extras); they share one stock count.
      const orderedQuantities = new Map();
      for (const item of order.items) {
        orderedQuantities.set(item.id, (orderedQuantities.get(item.id) || 0) + item.quantity);
      }
      setProducts((current) => current.map((product) => ({
        ...product,
        stock: Math.max(0, (product.stock ?? 0) - (orderedQuantities.get(product.id) || 0))
      })));
      setRewardPoints(0);

      setCartItems([]);
      setCartOpen(false);
      setCheckoutOpen(false);

      setCustomer({
        name: "",
        email: "",
        phone: "",
        address: "",
        deliveryDate: "",
        message: ""
      });

    } catch (error) {
      console.error("Checkout error:", error);
      alert("We couldn't confirm your order. Please retry without changing your cart to check the same order safely.");
    } finally {
      checkoutBusy.current = false;
      setIsPlacingOrder(false);
    }
  };

  

  return (
    <div className="site-shell">
      <div className="announcement">
        Choose your delivery date at checkout
      </div>

      <header className="header">
        <button
          className="icon-button mobile-only"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>

        <a href="#top" className="brand-logo-link" aria-label="Floral Haven home">
          <img
            src={floralHavenLogo}
            alt="Floral Haven"
            className="brand-logo-image"
          />
        </a>

        <nav className="desktop-nav" aria-label="Main navigation">
          <a href="#shop">Shop Flowers</a>
          <a href="#custom-order">Order Custom Arrangement</a>
          <a href="#events-rentals">Events &amp; Rentals</a>
          <a href="#contact">Contact Us</a>
          <a href="#faq">FAQ</a>
          <a href="#gallery">Gallery</a>
          <a href="#about">Our Story</a>
        </nav>

        <div className="header-actions">
          <button
            className="icon-button"
            aria-label="Search"
            aria-controls="flower-search"
            onClick={() => {
              window.location.hash = "shop";
              searchInputRef.current?.focus({ preventScroll: true });
              document.getElementById("shop")?.scrollIntoView({ block: "start" });
            }}
          >
            <Search size={18} />
          </button>

          <button
            className="account-icon-button"
            onClick={() => {
              window.location.hash = customerToken
                ? "account"
                : "login";
            }}
            aria-label="Account"
          >
            <User size={18} />
          </button>

          <button
            className="icon-button cart-button"
            onClick={() => setCartOpen(true)}
            aria-label={`Cart with ${cartCount} items`}
          >
            <ShoppingBag size={18} />
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </button>
        </div>
      </header>

      {cartOpen && (
        <>
          <div
            className="cart-backdrop"
            onClick={() => setCartOpen(false)}
            aria-hidden="true"
          />

          <aside className="cart-drawer" aria-label="Shopping cart">
            <div className="cart-header">
              <div>
                <p className="eyebrow">Shopping bag</p>
                <h2>Your Bag</h2>
              </div>

              <button
                className="icon-button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
              >
                <X size={22} />
              </button>
            </div>

            {cartItems.length === 0 ? (
              <div className="empty-cart">
                <ShoppingBag size={36} strokeWidth={1.4} />
                <h3>Your bag is empty</h3>
                <p>Add a bouquet you love and it will appear here.</p>

                <button
                  className="button button-dark"
                  onClick={() => setCartOpen(false)}
                >
                  Continue shopping
                </button>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cartItems.map((item) => (
                    <div className="cart-item" key={item.cartKey}>
                      <img src={item.image} alt={item.name} />

                      <div className="cart-item-info">
                        <h3>{item.name}</h3>
                        <p>Seasonal florist arrangement</p>

                        {(item.addOnIds || []).length > 0 && (
                          <ul className="cart-item-extras">
                            {item.addOnIds.map((id) => {
                              const extra = addOns.find((addOn) => addOn.id === id);

                              return (
                                <li key={id}>
                                  {extra
                                    ? `${extra.name} (+$${Number(extra.price).toFixed(2)} each)`
                                    : "Selected extra unavailable — remove and re-add this arrangement"}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        <p>
                          ${getCartItemUnitPrice(item).toFixed(2)} per arrangement
                        </p>

                        <strong>
                          Line total: $
                          {(
                            getCartItemUnitPrice(item) * (item.quantity || 1)
                          ).toFixed(2)}
                        </strong>

                        <div className="cart-quantity-controls">
                          <button aria-label="Decrease quantity" onClick={() => updateCartQuantity(item.cartKey, -1)}>−</button>
                          <span>{item.quantity || 1}</span>
                          <button aria-label="Increase quantity" onClick={() => updateCartQuantity(item.cartKey, 1)}>+</button>
                        </div>

                      </div>

                      <button
                        className="remove-item"
                        onClick={() => removeFromCart(item.cartKey)}
                        aria-label={`Remove ${item.name} from cart`}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="cart-footer">
                  <div className="cart-total">
                    <span>Subtotal</span>
                    <strong>${subtotal.toFixed(2)}</strong>
                  </div>

                  <button
                    className="checkout-button"
                    onClick={() => {
                      setCartOpen(false);
                      setCheckoutOpen(true);
                    }}
                  >
                    Checkout
                  </button>

                  <button
                    className="continue-button"
                    onClick={() => setCartOpen(false)}
                  >
                    Continue Shopping
                  </button>
                </div>
              </>
            )}
          </aside>
        </>
      )}

      {checkoutOpen && (
        <div className="checkout-overlay">
          <div className="checkout-modal">

            <button
              className="checkout-close"
              onClick={() => setCheckoutOpen(false)}
              aria-label="Close checkout"
            >
              <X size={22} />
            </button>

            <h2>Checkout</h2>
            <p>Delivery Information</p>

            <input
              type="text"
              name="name"
              placeholder="Full Name"
              value={customer.name}
              onChange={handleCustomerChange}
            />

            <input
              type="email"
              name="email"
              placeholder="Email Address"
              value={customer.email}
              onChange={handleCustomerChange}
            />

            <input
              type="tel"
              name="phone"
              placeholder="Phone Number"
              value={customer.phone}
              onChange={handleCustomerChange}
            />

            <input
              type="text"
              name="address"
              placeholder="Delivery Address"
              value={customer.address}
              onChange={handleCustomerChange}
            />

            <label htmlFor="checkout-delivery-date">Delivery Date</label>

            <input
              id="checkout-delivery-date"
              type="date"
              name="deliveryDate"
              min={todayLocal()}
              value={customer.deliveryDate}
              onChange={handleCustomerChange}
            />

            <label htmlFor="checkout-message">Message for the recipient</label>

            <textarea
              id="checkout-message"
              name="message"
              placeholder="Write a card message or special instructions..."
              value={customer.message}
              onChange={handleCustomerChange}
              maxLength={300}
            />

            {signInExpired && (
              <div className="checkout-expired" role="alert">
                <p>
                  Your sign-in has expired. Sign in again to use your points and
                  earn points on this order.
                </p>

                <div className="button-row">
                  <button
                    type="button"
                    className="button button-dark"
                    onClick={() => {
                      window.location.hash = "login";
                    }}
                  >
                    Sign in again
                  </button>

                  <button
                    type="button"
                    className="button checkout-guest-button"
                    onClick={() => {
                      localStorage.removeItem("floralCustomerToken");
                      setSignInExpired(false);
                    }}
                  >
                    Continue as guest
                  </button>
                </div>
              </div>
            )}

            {customerToken && (
              <div className="checkout-rewards">
                <div className="checkout-rewards-heading">
                  <div>
                    <h3>Rewards</h3>
                    <p>
                      You have {customerPoints} points
                    </p>
                  </div>
                </div>

                <label className="reward-option">
                  <input
                    type="radio"
                    name="reward"
                    value="0"
                    checked={rewardPoints === 0}
                    onChange={() => setRewardPoints(0)}
                  />

                  <div>
                    <strong>No reward</strong>
                    <span>Save your points for later</span>
                  </div>
                </label>

                <label
                  className={`reward-option ${
                    customerPoints < 500 ? "disabled" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="reward"
                    value="500"
                    disabled={customerPoints < 500}
                    checked={rewardPoints === 500}
                    onChange={() => setRewardPoints(500)}
                  />

                  <div>
                    <strong>$5 Off</strong>
                    <span>500 points</span>
                  </div>
                </label>

                <label
                  className={`reward-option ${
                    customerPoints < 1000 ? "disabled" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="reward"
                    value="1000"
                    disabled={customerPoints < 1000}
                    checked={rewardPoints === 1000}
                    onChange={() => setRewardPoints(1000)}
                  />

                  <div>
                    <strong>$15 Off</strong>
                    <span>1,000 points</span>
                  </div>
                </label>
              </div>
            )}

            <div className="checkout-pricing">
              <div>
                <span>Subtotal</span>
                <span>${subtotal.toFixed(2)}</span>
              </div>

              {rewardDiscount > 0 && (
                <div className="checkout-discount">
                  <span>Rewards Discount</span>
                  <span>-${rewardDiscount.toFixed(2)}</span>
                </div>
              )}

              <div className="checkout-final-total">
                <strong>Total</strong>
                <strong>${checkoutTotal.toFixed(2)}</strong>
              </div>
            </div>

            <button className="place-order-button" onClick={handleCheckout} disabled={isPlacingOrder} aria-busy={isPlacingOrder}>
              {isPlacingOrder ? "Placing Order…" : "Place Order"}
            </button>

          </div>
        </div>
      )}

      {menuOpen && (
        <div className="mobile-menu">
          <div className="mobile-menu-top">
            <img
              src={floralHavenLogo}
              alt="Floral Haven"
              className="mobile-logo-image"
            />
            <button
              className="icon-button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              <X size={22} />
            </button>
          </div>

          {[
            { label: "Shop Flowers", href: "#shop" },
            { label: "Order Custom Arrangement", href: "#custom-order" },
            { label: "Events & Rentals", href: "#events-rentals" },
            { label: "Contact Us", href: "#contact" },
            { label: "FAQ", href: "#faq" },
            { label: "Gallery", href: "#gallery" },
            { label: "Our Story", href: "#about" }
          ].map(({ label, href }) => (
            <a
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
            >
              {label}
              <ArrowRight size={16} />
            </a>
          ))}
        </div>
      )}

      <main id="top">
        <section className="hero">
          <img src={IMAGES.hero} alt="Large romantic bouquet of flowers" />
          <div className="hero-overlay"></div>

          <div className="hero-content">
            <p className="eyebrow light">
              Freshly arranged, thoughtfully delivered
            </p>

            <h1>
              Flowers that make
              <br />
              a moment bloom.
            </h1>

            <p className="hero-copy">
              Modern, artful bouquets for birthdays, celebrations, love notes and just because.
            </p>

            <div className="button-row">
              <a href="#shop" className="button button-light">
                Shop flowers
              </a>

              <a href="#designers" className="button button-outline-light">
                Designer&apos;s choice
              </a>
            </div>
          </div>
        </section>

        <section className="category-strip" id="occasions">
          <Category
            icon={<Flower2 size={31} strokeWidth={1.35} />}
            title="Flowers"
            copy="Fresh seasonal stems"
          />

          <Category
            icon={<Gift size={31} strokeWidth={1.35} />}
            title="Birthday"
            copy="Made for celebrating"
          />

          <Category
            icon={<Leaf size={31} strokeWidth={1.35} />}
            title="Plants"
            copy="Green gifts that last"
          />
        </section>

        <section className="section products-section" id="shop">
          <SectionHeading
            kicker="Shop our favorites"
            title="Best Sellers"
            copy="A collection of customer-loved arrangements, designed in our signature romantic style."
          />

          <form className="shop-search" role="search" onSubmit={(event) => event.preventDefault()}>
            <label htmlFor="flower-search">Find your flowers</label>
            <div className="shop-search-field">
              <Search size={19} aria-hidden="true" />
              <input
                ref={searchInputRef}
                id="flower-search"
                type="search"
                placeholder="Search by flower name or category"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") clearSearch();
                }}
                aria-controls="flower-results"
              />
              {(searchQuery || selectedCategory !== "All") && (
                <button type="button" onClick={clearSearch} aria-label="Clear search and filters">
                  <X size={18} aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>
          </form>

          <div
            className="shop-category-filters"
            role="group"
            aria-label="Filter flowers by category"
          >
            {shopCategories.map((category) => (
              <button
                key={category}
                type="button"
                className={
                  selectedCategory === category
                    ? "category-button active"
                    : "category-button"
                }
                aria-pressed={selectedCategory === category}
                onClick={() => setSelectedCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>

          <p className="shop-search-summary" role="status" aria-live="polite" aria-atomic="true">
            {visibleProducts.length} {visibleProducts.length === 1 ? "arrangement" : "arrangements"}
            {searchTerms.length > 0 && <> matching “{searchQuery.trim()}”</>}
            {selectedCategory !== "All" && <> in {selectedCategory}</>}
          </p>

          {visibleProducts.length === 0 && (
            <div className="shop-search-empty">
              <Flower2 size={30} aria-hidden="true" />
              <h3>No flowers found</h3>
              <p>Try another flower name or browse all our arrangements.</p>
              <button type="button" className="button button-dark" onClick={clearSearch}>
                Clear search and filters
              </button>
            </div>
          )}

          <div className="product-grid" id="flower-results">
            {visibleProducts.map((product) => (
              <article
                className="product-card"
                key={product.id}
                onClick={() => {
                  window.location.hash = `product/${product.id}`;
                }}
              >
                <div className="product-image-wrap">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="product-image"
                  />

                  {product.tag && (
                    <span className="product-tag">{product.tag}</span>
                  )}

                  <button
                    className="quick-add"
                    onClick={(event) => {
                      event.stopPropagation();
                      addToCart(product);
                    }}
                  >
                    Add to bag
                  </button>
                </div>

                <div className="product-info">
                  <div>
                    <h3><a href={`#product/${product.id}`}>{product.name}</a></h3>
                    <p>Seasonal florist arrangement</p>
                  </div>

                  <span>{formatMoney(product.price)}</span>
                </div>
              </article>
            ))}
          </div>

          <a className="button button-dark center-button" href="#shop" onClick={clearSearch}>
            Shop all flowers
          </a>
        </section>

        <section className="section soft-section" id="designers">
          <SectionHeading
            kicker="One of a kind"
            title="Designer’s Choice"
            copy="Tell us the feeling. Our floral designers will select the most beautiful seasonal stems available that day."
          />

          <div className="feature-grid">
            <FeatureCard
              image={IMAGES.coral}
              eyebrow="Spaces with feeling"
              title="Decor / Environments"
              copy="Browse floral environments for weddings, celebrations and gatherings."
              href="#decor"
            />

            <FeatureCard
              image={IMAGES.spring}
              eyebrow="Bright & expressive"
              title="Events & Rentals"
              copy="Browse floral setups for celebrations, receptions and gatherings."
              href="#events-rentals"
            />
          </div>
        </section>

        <CustomOrderSection />

        <section className="occasion-links">
          {[
            ['Wrapped Bouquets', 'Fresh, easy, effortless'],
            ['Seasonal Flowers', 'The best of right now'],
            ['Subscriptions', 'A little joy, on repeat'],
            ['Love & Romance', 'Say it with flowers'],
          ].map(([title, copy]) => (
            <a href="#shop" key={title} className="occasion-link">
              <span>{title}</span>
              <small>{copy}</small>
              <ArrowRight size={18} />
            </a>
          ))}
        </section>

        <section className="wedding-banner" id="weddings">
          <img src={IMAGES.colorful} alt="Colorful wedding bouquet" />

          <div className="wedding-copy">
            <p className="eyebrow">Weddings & Events</p>

            <h2>
              Florals for your
              <br />
              most unforgettable day.
            </h2>

            <p>
              From bridal bouquets to full-room floral installations, we create designs that feel entirely yours.
            </p>

            <a href="#contact" className="text-link">
              Plan your flowers <ArrowRight size={17} />
            </a>
          </div>
        </section>

        <GallerySection />

        <section className="testimonials-section section" id="testimonials">
          <SectionHeading kicker="Testimonials" title="Testimonials" />
          {/* PLACEHOLDER: verified customer reviews only */}
          <Placeholder className="placeholder-wide">
            <p>Verified customer reviews will appear here. No reviews have been added yet.</p>
          </Placeholder>
        </section>

        <FaqSection />

        <AboutSection />

        <section className="newsletter" id="newsletter">
          <div>
            <p className="eyebrow">Stay in bloom</p>
            <h2>Seasonal flowers, studio notes & first looks.</h2>
          </div>

          <div className="newsletter-signup">
            {/* PLACEHOLDER: sign-up is disabled until a mailing service is chosen */}
            <form
              className="newsletter-form"
              onSubmit={(e) => e.preventDefault()}
              aria-describedby="newsletter-status"
            >
              <input
                type="email"
                placeholder="Email address"
                aria-label="Email address"
                disabled
              />

              <button type="submit" aria-label="Subscribe" disabled>
                <ArrowRight size={20} />
              </button>
            </form>
            <Placeholder as="p" className="placeholder-inline">
              <span id="newsletter-status">Newsletter sign-up isn't connected yet.</span>
            </Placeholder>
          </div>
        </section>

        <ContactSection />
      </main>

      <footer className="footer">
        <div className="footer-brand">
          <img
            src={floralHavenLogo}
            alt="Floral Haven"
            className="footer-logo-image"
          />
          <p>Modern florals, arranged with feeling.</p>
        </div>

        <div className="footer-links">
          <a href="#shop">Shop</a>
          <a href="#weddings">Weddings</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
        </div>

        {/* PLACEHOLDER: social links from the owner; icons are not links until then */}
        <div className="socials" data-placeholder="true">
          <span className="social-placeholder" role="img" aria-label="Instagram (link not provided yet)" title="Instagram link not provided yet">
            <Instagram size={18} />
          </span>

          <span className="social-placeholder" role="img" aria-label="Facebook (link not provided yet)" title="Facebook link not provided yet">
            <Facebook size={18} />
          </span>
        </div>

        <p className="copyright">
          © 2026 Floral Haven. All rights reserved.
        </p>
      </footer>
    </div>
  )
}

function Category({ icon, title, copy }) {
  return (
    <a href="#shop" className="category">
      <span className="category-icon">{icon}</span>
      <strong>{title}</strong>
      <small>{copy}</small>
    </a>
  )
}

function SectionHeading({ kicker, title, copy }) {
  return (
    <div className="section-heading">
      <p className="eyebrow">{kicker}</p>
      <h2>{title}</h2>
      {copy && <p className="section-copy">{copy}</p>}
    </div>
  )
}

function SetupGallery({ title, setups, selectedSetup }) {
  const selected = selectedSetup || null;
  const requestSaved = useRef(false);
  const [formKey, setFormKey] = useState(0);
  const [requestClicks, setRequestClicks] = useState(0);

  // Once a request is saved, choosing a setup starts a new, empty form.
  // An unsent form keeps what the visitor typed.
  const startNewRequest = () => {
    if (!requestSaved.current) return;
    requestSaved.current = false;
    setFormKey((key) => key + 1);
  };

  useLayoutEffect(startNewRequest, [selected?.id]);

  // Choosing the setup that is already open does not change the address, so show its form here.
  useLayoutEffect(() => {
    if (requestClicks) {
      document.querySelector(".setup-request-form")?.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }, [requestClicks]);

  return (
    <div className="site-shell">
      <div className="announcement">Choose your delivery date at checkout</div>
      <header className="header">
        <a href="#top" className="brand-logo-link" aria-label="Floral Haven home"><img src={floralHavenLogo} alt="Floral Haven" className="brand-logo-image" /></a>
        <nav className="desktop-nav" aria-label="Main navigation"><a href="#shop">Shop Flowers</a><a href="#events-rentals">Events &amp; Rentals</a><a href="#contact">Contact Us</a></nav>
      </header>
      <main id="top" className="setup-page">
        <a className="text-link" href="#top">← Back to Floral Haven</a>
        <SectionHeading kicker="Floral Haven" title={title} copy="Placeholder examples are shown until real setup photos are supplied." />
        <div className="setup-grid">{setups.map((setup) => <article className="setup-card" key={setup.id}><img src={setup.image} alt={setup.title} /><div><h3>{setup.title}</h3><p>{setup.details}</p><a className="button button-dark" href={`#${setup.type === "decor" ? "decor" : "events-rentals"}/request/${setup.id}`} onClick={() => { startNewRequest(); setRequestClicks((clicks) => clicks + 1); }}>Request this setup</a></div></article>)}</div>
        {selected && <SetupRequestForm key={formKey} setup={selected} onComplete={() => { requestSaved.current = true; }} />}
      </main>
      <footer className="footer" id="contact"><div className="footer-brand"><img src={floralHavenLogo} alt="Floral Haven" className="footer-logo-image" /><p>Modern florals, arranged with feeling.</p></div><p className="copyright">© 2026 Floral Haven. All rights reserved.</p></footer>
    </div>
  );
}

function FeatureCard({ image, eyebrow, title, copy, href = "#shop" }) {
  return (
    <article className="feature-card">
      <img src={image} alt={title} />
      <div className="feature-overlay"></div>

      <div className="feature-content">
        <p className="eyebrow light">{eyebrow}</p>
        <h3>{title}</h3>
        <p>{copy}</p>

        <a href={href}>
          Explore arrangement <ArrowRight size={16} />
        </a>
      </div>
    </article>
  )
}

export default App
