require("dotenv").config({ path: require("path").join(__dirname, ".env"), quiet: true });

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const express = require("express");
const cors = require("cors");
const Database = require("better-sqlite3");
const path = require("path");
const multer = require("multer");
const fs = require("fs");
const { loadConfig, validateEnv, envWarnings } = require("./config");

const config = loadConfig();

// When started directly, refuse to start (before touching the database or uploads
// folder) if required settings are missing. Tests import the app and set their own env.
if (require.main === module) {
  const problems = validateEnv();

  if (problems.length > 0) {
    console.error("Floral Haven backend cannot start. Fix backend/.env (see .env.example):");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  for (const warning of envWarnings()) console.warn(`Warning: ${warning}`);
}

const APPROVED_SETUP_REQUESTS = {
  "garden-aisle": { type: "decor", title: "Garden Aisle", imageKey: "spring" },
  "rose-table": { type: "decor", title: "Rose Table", imageKey: "roseClose" },
  "colorful-celebration": { type: "event", title: "Colorful Celebration", imageKey: "colorful" },
  "pastel-reception": { type: "event", title: "Pastel Reception", imageKey: "coral" }
};

const app = express();
const PORT = config.port;

// Middleware
app.use(cors());
app.use(express.json());

// -----------------------
// PRODUCT IMAGE UPLOADS
// -----------------------

const uploadsDirectory = config.uploadsDirectory;

if (!fs.existsSync(uploadsDirectory)) {
  fs.mkdirSync(uploadsDirectory, { recursive: true });
}

app.use(
  "/uploads",
  express.static(uploadsDirectory)
);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDirectory);
  },

  filename: (req, file, cb) => {
    const uniqueName =
      Date.now() +
      "-" +
      Math.round(Math.random() * 1e9) +
      path.extname(file.originalname);

    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "Only JPG, PNG, and WEBP images are allowed."
        )
      );
    }
  }
});

// -----------------------
// DATABASE
// -----------------------

const db = new Database(config.databasePath);

db.prepare(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    items TEXT NOT NULL,
    subtotal REAL NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`).run();

const orderColumns = db
  .prepare("PRAGMA table_info(orders)")
  .all();

if (!orderColumns.some((column) => column.name === "customer_id")) {
  db.prepare(`
    ALTER TABLE orders
    ADD COLUMN customer_id INTEGER
  `).run();

  console.log("Added customer_id column to orders table.");
}

const columns = db.prepare("PRAGMA table_info(orders)").all();

if (!columns.some((column) => column.name === "customer")) {
  db.prepare("ALTER TABLE orders ADD COLUMN customer TEXT").run();
}

const updatedColumns = db.prepare("PRAGMA table_info(orders)").all();

if (!updatedColumns.some((column) => column.name === "status")) {
  db.prepare(
    "ALTER TABLE orders ADD COLUMN status TEXT DEFAULT 'New'"
  ).run();
}

// Add reward/discount/total columns to orders if missing
const currentOrderColumns = db
  .prepare("PRAGMA table_info(orders)")
  .all();

if (
  !currentOrderColumns.some((column) => column.name === "discount")
) {
  db.prepare(`
    ALTER TABLE orders
    ADD COLUMN discount REAL DEFAULT 0
  `).run();
}

if (
  !currentOrderColumns.some((column) => column.name === "points_redeemed")
) {
  db.prepare(`
    ALTER TABLE orders
    ADD COLUMN points_redeemed INTEGER DEFAULT 0
  `).run();
}

if (
  !currentOrderColumns.some((column) => column.name === "total")
) {
  db.prepare(`
    ALTER TABLE orders
    ADD COLUMN total REAL DEFAULT 0
  `).run();
}

// Create products table and seed starter products if missing
db.prepare(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    image_key TEXT,
    tag TEXT DEFAULT '',
    category TEXT DEFAULT 'Flowers',
    description TEXT DEFAULT '',
    stock INTEGER DEFAULT 10,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// Optional extras for flower arrangements
db.prepare(`
  CREATE TABLE IF NOT EXISTS add_ons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    price REAL CHECK (price IS NULL OR price >= 0),
    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
    CHECK (active = 0 OR price IS NOT NULL)
  )
`).run();

// Create the starter extras without overwriting existing settings.
const seedAddOns = db.transaction(() => {
  const insertAddOn = db.prepare(`
    INSERT INTO add_ons (name, price, active)
    VALUES (?, NULL, 0)
    ON CONFLICT(name) DO NOTHING
  `);

  for (const name of ["Teddy Bear", "Balloons", "Chocolates"]) {
    insertAddOn.run(name);
  }
});

seedAddOns();

const productCount = db
  .prepare("SELECT COUNT(*) AS count FROM products")
  .get();

if (productCount.count === 0) {
  const insertProduct = db.prepare(`
    INSERT INTO products
    (name, price, image_key, tag, category, description, stock)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const starterProducts = [
    [
      "Blushing Garden",
      78,
      "pinkVase",
      "Bestseller",
      "Flowers",
      "A romantic seasonal floral arrangement.",
      10
    ],
    [
      "Rosé Morning",
      92,
      "coral",
      "",
      "Flowers",
      "Soft blush flowers arranged in a romantic style.",
      10
    ],
    [
      "Velvet Romance",
      88,
      "roseClose",
      "New",
      "Flowers",
      "Rich roses designed for romantic occasions.",
      10
    ],
    [
      "Meadow Muse",
      74,
      "wild",
      "",
      "Flowers",
      "A colorful arrangement inspired by a wildflower meadow.",
      10
    ],
    [
      "Sunlit Bloom",
      84,
      "spring",
      "",
      "Flowers",
      "Bright seasonal flowers with a fresh spring feel.",
      10
    ],
    [
      "Signature Bouquet",
      96,
      "colorful",
      "",
      "Flowers",
      "Floral Haven's signature mixed bouquet.",
      10
    ]
  ];

  const insertMany = db.transaction((items) => {
    for (const item of items) {
      insertProduct.run(...item);
    }
  });

  insertMany(starterProducts);
}

// Create customers table for account-linked orders (if missing)
db.prepare(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    phone TEXT DEFAULT '',
    points INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// Products are stored in the database (see table creation and seeding above)

db.prepare(`
  CREATE TABLE IF NOT EXISTS setup_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_type TEXT NOT NULL,
    setup_id TEXT NOT NULL,
    setup_title TEXT NOT NULL,
    setup_image TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    contact TEXT NOT NULL,
    event_date TEXT NOT NULL,
    location TEXT NOT NULL,
    budget TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// -----------------------
// ROUTES
// -----------------------

function requireAdmin(req, res, next) {
  const authorization = req.headers.authorization || "";

  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Admin login required."
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (decoded.role !== "admin") {
      return res.status(403).json({
        message: "Administrator account required."
      });
    }

    req.admin = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired admin session."
    });
  }
}

// Middleware to require a signed-in customer
function requireCustomer(req, res, next) {
  const authorization = req.headers.authorization || "";

  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Please sign in."
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (decoded.role !== "customer") {
      return res.status(403).json({
        message: "Customer account required."
      });
    }

    req.customer = decoded;

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Your session has expired. Please sign in again."
    });
  }
}

// Middleware that optionally authenticates a customer (does not require it)
function optionalCustomer(req, res, next) {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    req.customer = null;
    return next();
  }

  const token = authorization.slice(7);

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (decoded.role === "customer") {
      req.customer = decoded;
    } else {
      req.customer = null;
    }
  } catch (error) {
    req.customer = null;
  }

  next();
}

app.get("/", (req, res) => {
  res.send("Floral Haven backend is running!");
});

app.post("/api/setup-requests", (req, res) => {
  const { requestType, setupId, customerName, contact, eventDate, location, budget = "", notes = "" } = req.body || {};
  const approvedSetup = APPROVED_SETUP_REQUESTS[setupId];
  const normalizedEventDate = typeof eventDate === "string" ? eventDate.trim() : "";
  const eventDatePattern = /^\d{4}-\d{2}-\d{2}$/;
  const parsedEventDate = normalizedEventDate ? new Date(`${normalizedEventDate}T00:00:00Z`) : null;
  const validEventDate = parsedEventDate && !Number.isNaN(parsedEventDate.getTime()) && parsedEventDate.toISOString().slice(0, 10) === normalizedEventDate;
  if (!approvedSetup || requestType !== approvedSetup.type || !customerName?.trim() || !contact?.trim() || !eventDatePattern.test(normalizedEventDate) || !validEventDate || !location?.trim()) {
    return res.status(400).json({ message: "Request type, an approved setup, name, contact, a valid event date (YYYY-MM-DD), and location are required." });
  }
  const setupImage = String(req.body.setupImage || "");
  if (!setupImage || !setupImage.includes(approvedSetup.imageKey)) {
    return res.status(400).json({ message: "The selected setup image is invalid." });
  }
  const result = db.prepare(`INSERT INTO setup_requests (request_type, setup_id, setup_title, setup_image, customer_name, contact, event_date, location, budget, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(approvedSetup.type, String(setupId), approvedSetup.title, setupImage, customerName.trim(), contact.trim(), normalizedEventDate, location.trim(), String(budget || "").trim(), String(notes || "").trim());
  const request = db.prepare("SELECT * FROM setup_requests WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json({ message: "Setup request saved.", request });
});

app.get("/api/admin/setup-requests", requireAdmin, (req, res) => {
  res.json(db.prepare("SELECT * FROM setup_requests ORDER BY id DESC").all());
});

app.get("/api/products", (req, res) => {
  const products = db
    .prepare(`
      SELECT *
      FROM products
      WHERE active = 1
      ORDER BY id ASC
    `)
    .all();

  const formattedProducts = products.map((product) => ({
    id: product.id,
    name: product.name,
    price: product.price,
    imageKey: product.image_key,
    tag: product.tag,
    category: product.category,
    description: product.description,
    stock: product.stock
  }));

  res.json(formattedProducts);
});

// Save stock, rewards, order and retry receipt atomically.
const checkout = require("./checkout")(db);
app.post("/api/orders", optionalCustomer, (req, res) => {
  try {
    const result = checkout(req.body, req.customer ? req.customer.id : null);
    res.status(result.replayed ? 200 : 201).json(result.data);
  } catch (error) {
    if (!error.status) console.error("Checkout failed:", error);
    res.status(error.status || 500).json({
      message: error.status ? error.message : "Unable to place your order. Please try again."
    });
  }
});

// View saved orders
app.get("/api/orders", requireAdmin, (req, res) => {
  const orders = db
    .prepare("SELECT * FROM orders ORDER BY id DESC")
    .all();

  const formattedOrders = orders.map((order) => ({
    ...order,
    items: JSON.parse(order.items),
    customer: order.customer ? JSON.parse(order.customer) : null
  }));

  res.json(formattedOrders);
});

// Update order status
app.patch("/api/orders/:id/status", requireAdmin, (req, res) => {
  const orderId = req.params.id;
  const { status } = req.body;

  const allowedStatuses = [
    "New",
    "Preparing",
    "Ready",
    "Out for Delivery",
    "Delivered"
  ];

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({
      message: "Invalid order status."
    });
  }

  const result = db
    .prepare(`
      UPDATE orders
      SET status = ?
      WHERE id = ?
    `)
    .run(status, orderId);

  if (result.changes === 0) {
    return res.status(404).json({
      message: "Order not found."
    });
  }

  res.json({
    message: "Order status updated successfully.",
    orderId,
    status
  });
});

// -----------------------
// START SERVER
// -----------------------

// ----------------------------------
// ADMIN PRODUCT MANAGEMENT
// ----------------------------------

// Admin login
app.post("/api/admin/login", async (req, res) => {
  const { username, password } = req.body;

  if (
    !username ||
    !password ||
    username !== process.env.ADMIN_USERNAME
  ) {
    return res.status(401).json({
      message: "Incorrect username or password."
    });
  }

  const passwordMatches = await bcrypt.compare(
    password,
    process.env.ADMIN_PASSWORD_HASH
  );

  if (!passwordMatches) {
    return res.status(401).json({
      message: "Incorrect username or password."
    });
  }

  const token = jwt.sign(
    {
      username,
      role: "admin"
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "8h"
    }
  );

  res.json({
    message: "Login successful.",
    token
  });
});

// View ALL products, including hidden/sold-out products
app.get("/api/admin/products", requireAdmin, (req, res) => {
  const products = db
    .prepare(`
      SELECT *
      FROM products
      ORDER BY id DESC
    `)
    .all();

  res.json(products);
});

// Add a new product
app.post("/api/admin/products", requireAdmin, (req, res) => {
  const {
    name,
    price,
    imageKey,
    tag = "",
    category = "Flowers",
    description = "",
    stock = 0
  } = req.body;

  if (!name || typeof price !== "number") {
    return res.status(400).json({
      message: "Product name and price are required."
    });
  }

  const result = db
    .prepare(`
      INSERT INTO products
      (
        name,
        price,
        image_key,
        tag,
        category,
        description,
        stock,
        active
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `)
    .run(
      name,
      price,
      imageKey || "",
      tag,
      category,
      description,
      stock
    );

  res.status(201).json({
    message: "Product created successfully.",
    productId: result.lastInsertRowid
  });
});

// Edit an existing product
app.patch("/api/admin/products/:id", requireAdmin, (req, res) => {
  const productId = req.params.id;

  const existingProduct = db
    .prepare("SELECT * FROM products WHERE id = ?")
    .get(productId);

  if (!existingProduct) {
    return res.status(404).json({
      message: "Product not found."
    });
  }

  const {
    name = existingProduct.name,
    price = existingProduct.price,
    imageKey = existingProduct.image_key,
    tag = existingProduct.tag,
    category = existingProduct.category,
    description = existingProduct.description,
    stock = existingProduct.stock,
    active = existingProduct.active
  } = req.body;

  db.prepare(`
    UPDATE products
    SET
      name = ?,
      price = ?,
      image_key = ?,
      tag = ?,
      category = ?,
      description = ?,
      stock = ?,
      active = ?
    WHERE id = ?
  `).run(
    name,
    price,
    imageKey,
    tag,
    category,
    description,
    stock,
    active,
    productId
  );

  res.json({
    message: "Product updated successfully."
  });
});

// Hide a product instead of permanently deleting it
app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
  const productId = req.params.id;

  const result = db
    .prepare(`
      UPDATE products
      SET active = 0
      WHERE id = ?
    `)
    .run(productId);

  if (result.changes === 0) {
    return res.status(404).json({
      message: "Product not found."
    });
  }

  res.json({
    message: "Product removed from storefront."
  });
});

// Permanently delete a product
app.delete("/api/admin/products/:id/permanent", requireAdmin, (req, res) => {
  const productId = req.params.id;

  const result = db
    .prepare("DELETE FROM products WHERE id = ?")
    .run(productId);

  if (result.changes === 0) {
    return res.status(404).json({
      message: "Product not found."
    });
  }

  res.json({
    message: "Product permanently deleted."
  });
});

// Upload product image
app.post(
  "/api/admin/upload",
  requireAdmin,
  upload.single("image"),
  (req, res) => {

    if (!req.file) {
      return res.status(400).json({
        message: "No image was uploaded."
      });
    }

    // Stored relative to the backend so it works on any host; the frontend
    // resolves it against the API origin (see aurelia-floral-react/src/api.js).
    const imageUrl = `/uploads/${req.file.filename}`;

    res.status(201).json({
      message: "Image uploaded successfully.",
      imageUrl
    });
  }
);

// Customer registration
app.post("/api/customers/register", async (req, res) => {
  const {
    name,
    email,
    password,
    phone = ""
  } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({
      message: "Name, email, and password are required."
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      message: "Password must be at least 8 characters."
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  const existingCustomer = db
    .prepare(`
      SELECT id
      FROM customers
      WHERE email = ?
    `)
    .get(normalizedEmail);

  if (existingCustomer) {
    return res.status(409).json({
      message: "An account with this email already exists."
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const result = db
    .prepare(`
      INSERT INTO customers
      (name, email, password_hash, phone)
      VALUES (?, ?, ?, ?)
    `)
    .run(
      name.trim(),
      normalizedEmail,
      passwordHash,
      phone.trim()
    );

  const token = jwt.sign(
    {
      id: Number(result.lastInsertRowid),
      email: normalizedEmail,
      role: "customer"
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d"
    }
  );

  res.status(201).json({
    message: "Account created successfully.",
    token,
    customer: {
      id: Number(result.lastInsertRowid),
      name: name.trim(),
      email: normalizedEmail,
      points: 0
    }
  });
});

// Get current customer info (requires auth)
app.get(
  "/api/customers/me",
  requireCustomer,
  (req, res) => {
    const customer = db
      .prepare(`
        SELECT
          id,
          name,
          email,
          phone,
          points,
          created_at
        FROM customers
        WHERE id = ?
      `)
      .get(req.customer.id);

    if (!customer) {
      return res.status(404).json({
        message: "Customer not found."
      });
    }

    res.json(customer);
  }
);

// Get orders for current customer (requires auth)
app.get(
  "/api/customers/me/orders",
  requireCustomer,
  (req, res) => {
    const orders = db
      .prepare(`
        SELECT *
        FROM orders
        WHERE customer_id = ?
        ORDER BY id DESC
      `)
      .all(req.customer.id);

    const formattedOrders = orders.map((order) => ({
      ...order,
      items: JSON.parse(order.items),
      customer: order.customer ? JSON.parse(order.customer) : null
    }));

    res.json(formattedOrders);
  }
);

// Customer login
app.post("/api/customers/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      message: "Email and password are required."
    });
  }

  const normalizedEmail = email
    .trim()
    .toLowerCase();

  const customer = db
    .prepare(`
      SELECT *
      FROM customers
      WHERE email = ?
    `)
    .get(normalizedEmail);

  if (!customer) {
    return res.status(401).json({
      message: "Incorrect email or password."
    });
  }

  const passwordMatches = await bcrypt.compare(
    password,
    customer.password_hash
  );

  if (!passwordMatches) {
    return res.status(401).json({
      message: "Incorrect email or password."
    });
  }

  const token = jwt.sign(
    {
      id: customer.id,
      email: customer.email,
      role: "customer"
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d"
    }
  );

  res.json({
    message: "Login successful.",
    token,
    customer: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      points: customer.points
    }
  });
});

// Storefront: show only enabled extras with prices.
app.get("/api/add-ons", (req, res) => {
  const addOns = db.prepare(`
    SELECT id, name, price
    FROM add_ons
    WHERE active = 1 AND price IS NOT NULL
    ORDER BY id
  `).all();

  res.json(addOns);
});

// Admin: show all extras, including disabled ones.
app.get("/api/admin/add-ons", requireAdmin, (req, res) => {
  const addOns = db.prepare(`
    SELECT id, name, price, active
    FROM add_ons
    ORDER BY id
  `).all();

  res.json(addOns);
});

// Admin: update an extra's price and availability.
app.patch("/api/admin/add-ons/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({
      message: "Invalid add-on ID."
    });
  }

  const existing = db.prepare(`
    SELECT * FROM add_ons WHERE id = ?
  `).get(id);

  if (!existing) {
    return res.status(404).json({
      message: "Add-on not found."
    });
  }

  const {
    price = existing.price,
    active = existing.active
  } = req.body || {};

  if (
    price !== null &&
    (
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price < 0 ||
      price > 10000 ||
      Math.abs(price * 100 - Math.round(price * 100)) > 0.000001
    )
  ) {
    return res.status(400).json({
      message: "Enter a price from $0 to $10,000 with up to two decimal places."
    });
  }

  if (active !== 0 && active !== 1) {
    return res.status(400).json({
      message: "Availability must be 0 or 1."
    });
  }

  if (active === 1 && price === null) {
    return res.status(400).json({
      message: "Set a price before enabling this add-on."
    });
  }

  const savedPrice =
    price === null ? null : Math.round(price * 100) / 100;

  db.prepare(`
    UPDATE add_ons
    SET price = ?, active = ?
    WHERE id = ?
  `).run(savedPrice, active, id);

  res.json({
    message: "Add-on updated successfully.",
    addOn: {
      id,
      name: existing.name,
      price: savedPrice,
      active
    }
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = { app, db };
