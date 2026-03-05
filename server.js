// server.js
// RESTful API: Playing Card Collections (Express.js) - Array-based storage (no DB)

const express = require("express");
const app = express();

app.use(express.json());

// -----------------------------
// In-memory (array) storage
// -----------------------------
let nextCollectionId = 1;
let nextCardId = 1;

const collections = []; // { id, name, description, createdAt }
const cards = [];       // { id, collectionId, name, suit, rank, condition, isFoil, acquiredAt, notes }

// Allowed values
const SUITS = ["spades", "hearts", "diamonds", "clubs", "joker"];
const CONDITIONS = ["mint", "near_mint", "good", "played", "damaged"];

// Utility
function nowISO() {
  return new Date().toISOString();
}

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function findCollection(id) {
  return collections.find((c) => c.id === id);
}

function findCard(id) {
  return cards.find((c) => c.id === id);
}

function validateCollectionPayload(body, { partial = false } = {}) {
  const errors = [];

  if (!partial || body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2) {
      errors.push("name must be a string with at least 2 characters");
    }
  }

  if (body.description !== undefined && typeof body.description !== "string") {
    errors.push("description must be a string");
  }

  return errors;
}

function validateCardPayload(body, { partial = false } = {}) {
  const errors = [];

  if (!partial || body.collectionId !== undefined) {
    const cid = parseId(body.collectionId);
    if (!cid) errors.push("collectionId must be a positive integer");
    else if (!findCollection(cid)) errors.push("collectionId does not exist");
  }

  if (!partial || body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2) {
      errors.push("name must be a string with at least 2 characters");
    }
  }

  if (!partial || body.suit !== undefined) {
    if (typeof body.suit !== "string" || !SUITS.includes(body.suit.toLowerCase())) {
      errors.push(`suit must be one of: ${SUITS.join(", ")}`);
    }
  }

  if (!partial || body.rank !== undefined) {
    // rank can be string: "A", "2"... "10", "J", "Q", "K", "JOKER"
    if (typeof body.rank !== "string" || body.rank.trim().length === 0) {
      errors.push("rank must be a non-empty string");
    }
  }

  if (body.condition !== undefined) {
    if (typeof body.condition !== "string" || !CONDITIONS.includes(body.condition.toLowerCase())) {
      errors.push(`condition must be one of: ${CONDITIONS.join(", ")}`);
    }
  }

  if (body.isFoil !== undefined && typeof body.isFoil !== "boolean") {
    errors.push("isFoil must be boolean");
  }

  if (body.notes !== undefined && typeof body.notes !== "string") {
    errors.push("notes must be a string");
  }

  return errors;
}

// -----------------------------
// Health
// -----------------------------
app.get("/", (req, res) => {
  res.json({
    message: "Playing Card Collections API is running",
    endpoints: ["/collections", "/cards"],
  });
});

// -----------------------------
// Collections CRUD
// -----------------------------

// Create a collection
app.post("/collections", (req, res) => {
  const errors = validateCollectionPayload(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const collection = {
    id: nextCollectionId++,
    name: req.body.name.trim(),
    description: (req.body.description ?? "").trim(),
    createdAt: nowISO(),
  };

  collections.push(collection);
  res.status(201).json(collection);
});

// List collections (optional search)
app.get("/collections", (req, res) => {
  const { q } = req.query;
  let result = [...collections];

  if (q) {
    const needle = String(q).toLowerCase();
    result = result.filter(
      (c) =>
        c.name.toLowerCase().includes(needle) ||
        (c.description || "").toLowerCase().includes(needle)
    );
  }

  res.json({ count: result.length, data: result });
});

// Get one collection (with its cards)
app.get("/collections/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid collection id" });

  const collection = findCollection(id);
  if (!collection) return res.status(404).json({ error: "Collection not found" });

  const collectionCards = cards.filter((card) => card.collectionId === id);
  res.json({ ...collection, cards: collectionCards });
});

// Update collection (PATCH)
app.patch("/collections/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid collection id" });

  const collection = findCollection(id);
  if (!collection) return res.status(404).json({ error: "Collection not found" });

  const errors = validateCollectionPayload(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ errors });

  if (req.body.name !== undefined) collection.name = req.body.name.trim();
  if (req.body.description !== undefined) collection.description = String(req.body.description).trim();

  res.json(collection);
});

// Delete collection (optionally delete its cards)
app.delete("/collections/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid collection id" });

  const idx = collections.findIndex((c) => c.id === id);
  if (idx === -1) return res.status(404).json({ error: "Collection not found" });

  const cascade = String(req.query.cascade ?? "false").toLowerCase() === "true";

  if (!cascade) {
    const hasCards = cards.some((card) => card.collectionId === id);
    if (hasCards) {
      return res.status(409).json({
        error: "Collection has cards. Use ?cascade=true to delete them as well.",
      });
    }
  } else {
    // remove cards in that collection
    for (let i = cards.length - 1; i >= 0; i--) {
      if (cards[i].collectionId === id) cards.splice(i, 1);
    }
  }

  const deleted = collections.splice(idx, 1)[0];
  res.json({ deleted });
});

// -----------------------------
// Cards CRUD + Filters
// -----------------------------

// Create a card
app.post("/cards", (req, res) => {
  const errors = validateCardPayload(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const card = {
    id: nextCardId++,
    collectionId: Number(req.body.collectionId),
    name: req.body.name.trim(),
    suit: req.body.suit.toLowerCase(),
    rank: req.body.rank.trim(),
    condition: (req.body.condition ?? "good").toLowerCase(),
    isFoil: req.body.isFoil ?? false,
    acquiredAt: nowISO(),
    notes: (req.body.notes ?? "").trim(),
  };

  cards.push(card);
  res.status(201).json(card);
});

// List cards with filters: collectionId, suit, rank, q
app.get("/cards", (req, res) => {
  const { collectionId, suit, rank, q } = req.query;
  let result = [...cards];

  if (collectionId !== undefined) {
    const cid = parseId(collectionId);
    if (!cid) return res.status(400).json({ error: "collectionId must be a positive integer" });
    result = result.filter((c) => c.collectionId === cid);
  }

  if (suit) {
    const s = String(suit).toLowerCase();
    result = result.filter((c) => c.suit === s);
  }

  if (rank) {
    const r = String(rank);
    result = result.filter((c) => c.rank === r);
  }

  if (q) {
    const needle = String(q).toLowerCase();
    result = result.filter(
      (c) =>
        c.name.toLowerCase().includes(needle) ||
        c.notes.toLowerCase().includes(needle)
    );
  }

  res.json({ count: result.length, data: result });
});

// Get one card
app.get("/cards/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid card id" });

  const card = findCard(id);
  if (!card) return res.status(404).json({ error: "Card not found" });

  res.json(card);
});

// Update card (PATCH)
app.patch("/cards/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid card id" });

  const card = findCard(id);
  if (!card) return res.status(404).json({ error: "Card not found" });

  const errors = validateCardPayload(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ errors });

  if (req.body.collectionId !== undefined) card.collectionId = Number(req.body.collectionId);
  if (req.body.name !== undefined) card.name = req.body.name.trim();
  if (req.body.suit !== undefined) card.suit = req.body.suit.toLowerCase();
  if (req.body.rank !== undefined) card.rank = req.body.rank.trim();
  if (req.body.condition !== undefined) card.condition = req.body.condition.toLowerCase();
  if (req.body.isFoil !== undefined) card.isFoil = req.body.isFoil;
  if (req.body.notes !== undefined) card.notes = String(req.body.notes).trim();

  res.json(card);
});

// Delete card
app.delete("/cards/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid card id" });

  const idx = cards.findIndex((c) => c.id === id);
  if (idx === -1) return res.status(404).json({ error: "Card not found" });

  const deleted = cards.splice(idx, 1)[0];
  res.json({ deleted });
});

// Move a card to another collection
app.post("/cards/:id/move", (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid card id" });

  const card = findCard(id);
  if (!card) return res.status(404).json({ error: "Card not found" });

  const toCollectionId = parseId(req.body.toCollectionId);
  if (!toCollectionId) return res.status(400).json({ error: "toCollectionId must be a positive integer" });

  const target = findCollection(toCollectionId);
  if (!target) return res.status(404).json({ error: "Target collection not found" });

  card.collectionId = toCollectionId;
  res.json({ message: "Card moved", card });
});

// -----------------------------
// Seed (optional demo data)
// -----------------------------
app.post("/seed", (req, res) => {
  collections.length = 0;
  cards.length = 0;
  nextCollectionId = 1;
  nextCardId = 1;

  const c1 = { id: nextCollectionId++, name: "Bicycle Deck", description: "Standard bicycle set", createdAt: nowISO() };
  const c2 = { id: nextCollectionId++, name: "Rare Finds", description: "Limited edition cards", createdAt: nowISO() };
  collections.push(c1, c2);

  cards.push(
    { id: nextCardId++, collectionId: c1.id, name: "Ace of Spades", suit: "spades", rank: "A", condition: "near_mint", isFoil: false, acquiredAt: nowISO(), notes: "" },
    { id: nextCardId++, collectionId: c1.id, name: "King of Hearts", suit: "hearts", rank: "K", condition: "good", isFoil: false, acquiredAt: nowISO(), notes: "Slight edge wear" },
    { id: nextCardId++, collectionId: c2.id, name: "Joker (Gold Foil)", suit: "joker", rank: "JOKER", condition: "mint", isFoil: true, acquiredAt: nowISO(), notes: "Promo card" }
  );

  res.json({ message: "Seeded", collections, cards });
});

// -----------------------------
// 404 handler
// -----------------------------
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Start
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));