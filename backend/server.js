require("dotenv").config({ path: require("path").join(__dirname, ".env"), quiet: true });

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const express = require("express");
const cors = require("cors");
const Database = require("better-sqlite3");
const path = require("path");
const multer = require("multer");
const fs = require("fs");
const crypto = require("crypto");
const { isAllowedOrigin, loadConfig, validateEnv, envWarnings } = require("./config");
const { createLimiter } = require("./rateLimit");
const { startBackups } = require("./backup");
const {
  LIMITS, cleanText, isEmail, isPhone, parseDate, isUpcomingDate,
  isPrice, isStock, toActiveFlag, isSafeImageKey
} = require("./validation");

const config = loadConfig();

// When started directly, refuse to start (before touching the database or uploads
// folder) if required settings are missing. Tests import the app and set their own env.
if (require.main === module) {
  const problems = validateEnv();

  if (problems.length > 0) {
    console.error("Floral Haven backend cannot start. Fix backend/.env or the host's variables (see .env.example):");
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
if (config.trustProxy) app.set("trust proxy", config.trustProxy);

app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer"
  });
  next();
});

app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin, config.corsOrigins))
}));
app.use(express.json({ limit: "100kb" }));

const tooMany = "Too many attempts. Please wait a few minutes and try again.";
const loginLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 10, message: tooMany });
const registerLimiter = createLimiter({ windowMs: 60 * 60 * 1000, max: 10, message: tooMany });
const setupRequestLimiter = createLimiter({ windowMs: 60 * 60 * 1000, max: 10, message: tooMany });
const orderLimiter = createLimiter({ windowMs: 10 * 60 * 1000, max: 30, message: tooMany });

// -----------------------
// PRODUCT IMAGE UPLOADS
// -----------------------

const uploadsDirectory = config.uploadsDirectory;

if (!fs.existsSync(uploadsDirectory)) {
  fs.mkdirSync(uploadsDirectory, { recursive: true });
}

app.use(
  "/uploads",
  express.static(uploadsDirectory, {
    setHeaders: (res) => {
      res.set("Content-Security-Policy", "default-src 'none'; sandbox");
      res.set("Cross-Origin-Resource-Policy", "cross-origin");
    }
  })
);

// Identify an image by its first bytes; the browser-supplied type and file
// name are not trusted.
function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),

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
        ),
        false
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

// Middleware that optionally authenticates a customer (does not require it).
// An expired or invalid sign-in is refused, so an order never silently becomes a guest order.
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
    return res.status(401).json({
      message: "Your sign-in has expired. Please sign in again."
    });
  }

  next();
}

// Optionally serve the built website too, so one host and one address run the
// whole shop. Page files change with each release; files in /assets never do.
if (config.siteDirectory) {
  app.use(express.static(config.siteDirectory, {
    setHeaders: (res, file) => {
      const permanent = path.relative(config.siteDirectory, file).startsWith(`assets${path.sep}`);
      res.set("Cache-Control", permanent ? "public, max-age=31536000, immutable" : "no-cache");
    }
  }));
}

app.get("/", (req, res) => {
  res.send("Floral Haven backend is running!");
});

// For the hosting platform: healthy only if the database answers.
app.get("/healthz", (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    db.prepare("SELECT COUNT(*) FROM orders").get();
    res.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(503).json({ status: "unavailable" });
  }
});

app.post("/api/setup-requests", setupRequestLimiter.middleware, (req, res) => {
  const body = req.body || {};
  const approvedSetup = Object.hasOwn(APPROVED_SETUP_REQUESTS, body.setupId)
    ? APPROVED_SETUP_REQUESTS[body.setupId]
    : null;
  const customerName = cleanText(body.customerName, LIMITS.name);
  const contact = cleanText(body.contact, LIMITS.contact);
  const location = cleanText(body.location, LIMITS.location);
  const eventDate = parseDate(body.eventDate);

  if (!approvedSetup || body.requestType !== approvedSetup.type || !customerName || !contact || !eventDate || !location) {
    return res.status(400).json({ message: "Request type, an approved setup, name, contact, a valid event date (YYYY-MM-DD), and location are required." });
  }
  if (!isUpcomingDate(eventDate)) {
    return res.status(400).json({ message: "Please choose an event date from today onward, within the next two years." });
  }

  const budget = cleanText(body.budget, LIMITS.budget, { required: false });
  const notes = cleanText(body.notes, LIMITS.notes, { required: false });
  if (budget === null || notes === null) {
    return res.status(400).json({ message: `Budget must be under ${LIMITS.budget} characters and notes under ${LIMITS.notes}.` });
  }

  // The image comes from the approved setup, never from the request.
  const result = db.prepare(`INSERT INTO setup_requests (request_type, setup_id, setup_title, setup_image, customer_name, contact, event_date, location, budget, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(approvedSetup.type, String(body.setupId), approvedSetup.title, approvedSetup.imageKey, customerName, contact, eventDate, location, budget, notes);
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
app.post("/api/orders", orderLimiter.middleware, optionalCustomer, (req, res) => {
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
app.post("/api/admin/login", loginLimiter.failuresOnly, async (req, res) => {
  const { username, password } = req.body || {};

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !password ||
    password.length > LIMITS.password
  ) {
    return res.status(401).json({
      message: "Incorrect username or password."
    });
  }

  // Always run bcrypt so a wrong username takes as long as a wrong password.
  const passwordMatches = await bcrypt.compare(
    password,
    process.env.ADMIN_PASSWORD_HASH
  );

  if (!passwordMatches || username !== process.env.ADMIN_USERNAME) {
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

// Validate admin product fields. Missing fields fall back to `current`
// (defaults for a new product, stored values for an edit). An image key that
// is unchanged is always accepted, so older stored URLs keep working.
function validateProductFields(body, current) {
  const pick = (key) => (body[key] === undefined ? current[key] : body[key]);

  const name = cleanText(pick("name"), LIMITS.productName);
  if (!name) return { error: `Product name is required (up to ${LIMITS.productName} characters).` };

  const price = pick("price");
  if (!isPrice(price)) return { error: "Price must be a number greater than 0 with at most two decimals." };

  const stock = pick("stock");
  if (!isStock(stock)) return { error: "Stock must be a whole number from 0 to 100000." };

  const active = toActiveFlag(pick("active"));
  if (active === null) return { error: "Active must be 1 (visible) or 0 (hidden)." };

  const tag = cleanText(pick("tag") ?? "", LIMITS.tag, { required: false });
  const category = cleanText(pick("category") ?? "", LIMITS.category, { required: false });
  const description = cleanText(pick("description") ?? "", LIMITS.description, { required: false });
  if (tag === null || category === null || description === null) {
    return { error: `Tag and category must be under ${LIMITS.tag} characters; description under ${LIMITS.description}.` };
  }

  const imageKey = pick("imageKey") ?? "";
  if (imageKey !== "" && imageKey !== current.imageKey && !isSafeImageKey(imageKey)) {
    return { error: "Image must be an uploaded image or a catalog image name." };
  }

  return {
    values: {
      name,
      price,
      imageKey,
      tag,
      category: category || "Flowers",
      description,
      stock,
      active
    }
  };
}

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
  const body = req.body || {};
  const product = validateProductFields(body, {
    name: undefined,
    price: undefined,
    imageKey: "",
    tag: "",
    category: "Flowers",
    description: "",
    stock: 0,
    active: 1
  });

  if (product.error) {
    return res.status(400).json({ message: product.error });
  }

  const { name, price, imageKey, tag, category, description, stock } = product.values;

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

  const product = validateProductFields(req.body || {}, {
    name: existingProduct.name,
    price: existingProduct.price,
    imageKey: existingProduct.image_key,
    tag: existingProduct.tag,
    category: existingProduct.category,
    description: existingProduct.description,
    stock: existingProduct.stock,
    active: existingProduct.active
  });

  if (product.error) {
    return res.status(400).json({ message: product.error });
  }

  const { name, price, imageKey, tag, category, description, stock, active } = product.values;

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

    const extension = detectImageType(req.file.buffer);
    if (!extension) {
      return res.status(400).json({
        message: "Only JPG, PNG, and WEBP images are allowed."
      });
    }

    const filename = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${extension}`;
    fs.writeFileSync(path.join(uploadsDirectory, filename), req.file.buffer, { flag: "wx" });

    // Stored relative to the backend so it works on any host; the frontend
    // resolves it against the API origin (see aurelia-floral-react/src/api.js).
    const imageUrl = `/uploads/${filename}`;

    res.status(201).json({
      message: "Image uploaded successfully.",
      imageUrl
    });
  }
);

// Customer registration
app.post("/api/customers/register", registerLimiter.middleware, async (req, res) => {
  const body = req.body || {};
  const name = cleanText(body.name, LIMITS.name);
  const { email, password } = body;

  if (!name || !email || !password) {
    return res.status(400).json({
      message: "Name, email, and password are required."
    });
  }

  if (!isEmail(email)) {
    return res.status(400).json({
      message: "Please enter a valid email address."
    });
  }

  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({
      message: "Password must be at least 8 characters."
    });
  }

  if (password.length > LIMITS.password) {
    return res.status(400).json({
      message: `Password must be ${LIMITS.password} characters or fewer.`
    });
  }

  const phone = body.phone === undefined || body.phone === "" ? "" : body.phone;
  if (phone && !isPhone(phone)) {
    return res.status(400).json({
      message: "Please enter a valid phone number."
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
      name,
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
      name,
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
// Compared against when the email is unknown, so response time does not
// reveal which emails have accounts.
const UNKNOWN_ACCOUNT_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 12);

app.post("/api/customers/login", loginLimiter.failuresOnly, async (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({
      message: "Email and password are required."
    });
  }

  if (typeof email !== "string" || typeof password !== "string" || password.length > LIMITS.password) {
    return res.status(401).json({
      message: "Incorrect email or password."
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

  const passwordMatches = await bcrypt.compare(
    password,
    customer ? customer.password_hash : UNKNOWN_ACCOUNT_HASH
  );

  if (!customer || !passwordMatches) {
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

// Errors from middleware (bad JSON, upload problems) and unexpected failures
// come back as JSON instead of Express's default HTML page.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Request body is not valid JSON." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request is too large." });
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE"
      ? "Images must be 5 MB or smaller."
      : "Upload a single image in the \"image\" field.";
    return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ message });
  }
  if (err.message === "Only JPG, PNG, and WEBP images are allowed.") {
    return res.status(400).json({ message: err.message });
  }

  console.error(err);
  res.status(500).json({ message: "Something went wrong. Please try again." });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const stopBackups = config.backupsDirectory ? startBackups(db, config.backupsDirectory) : () => {};

  // Hosting platforms send SIGTERM on every release or restart: finish the
  // orders in progress, then close the database cleanly.
  const shutDown = () => {
    stopBackups();
    server.close(() => {
      db.close();
      process.exit(0);
    });
    // Browsers hold spare connections open; do not let them delay a restart.
    setTimeout(() => server.closeAllConnections(), 3 * 1000).unref();
    setTimeout(() => process.exit(1), 20 * 1000).unref();
  };
  process.once("SIGTERM", shutDown);
  process.once("SIGINT", shutDown);
}

module.exports = { app, db };
