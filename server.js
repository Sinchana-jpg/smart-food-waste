const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/smart_food_waste';
const AUTH_SECRET = process.env.AUTH_SECRET || 'dev-secret-change-in-prod';

mongoose.connect(MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database not connected yet' });
  }
  next();
});

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = (stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function verifyLegacySha256(password, stored) {
  if (!stored || stored.includes(':')) return false;
  const legacy = crypto.createHash('sha256').update(password).digest('hex');
  const a = Buffer.from(legacy, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  if (!parsed.exp || parsed.exp < Date.now()) return null;
  return parsed;
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = verifyToken(token);
  if (!session) return res.status(401).json({ error: 'Unauthorized' });
  req.user = session;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    const role = (req.user?.role || '').toLowerCase();
    if (!roles.includes(role)) {
      return res.status(403).json({ error: `Requires role: ${roles.join(' or ')}` });
    }
    next();
  };
}

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['student', 'ngo', 'canteen', 'admin'], default: 'student' }
}, { timestamps: true });

const foodSchema = new mongoose.Schema({
  date: { type: String, required: true },
  mealType: { type: String, enum: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'], required: true },
  itemName: { type: String, required: true, trim: true },
  preparedQty: { type: Number, required: true, min: 0 },
  remainingQty: { type: Number, required: true, min: 0 },
  wastedQty: { type: Number, default: 0, min: 0 },
  claimedByNGO: { type: String, default: null },
  claimedByUserId: { type: String, default: null },
  status: {
    type: String,
    enum: ['Available', 'Claimed', 'Picked Up', 'Finished', 'Wasted'],
    default: 'Available'
  }
}, { timestamps: true });

const preOrderSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  studentName: { type: String, required: true, trim: true },
  eventName: { type: String, required: true, trim: true },
  eventDate: { type: String, required: true },
  itemName: { type: String, required: true, trim: true },
  qty: { type: Number, required: true, min: 1 },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Fulfilled', 'Rejected', 'Cancelled'],
    default: 'Pending'
  }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Food = mongoose.model('Food', foodSchema);
const PreOrder = mongoose.model('PreOrder', preOrderSchema);

app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password || String(password).length < 4) {
      return res.status(400).json({ error: 'Name, email, and password (4+ chars) are required' });
    }
    const normalizedEmail = String(email).toLowerCase().trim();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) return res.status(400).json({ error: 'Email already registered' });

    const normalizedRole = ['student', 'ngo', 'canteen'].includes(role) ? role : 'student';
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashPassword(String(password)),
      role: normalizedRole
    });
    const safeUser = { id: String(user._id), name: user.name, email: user.email, role: user.role };
    res.status(201).json({ user: safeUser, token: signToken(safeUser) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').toLowerCase().trim();
    const rawPassword = String(password || '');
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    let valid = verifyPassword(rawPassword, user.password);
    if (!valid && verifyLegacySha256(rawPassword, user.password)) {
      valid = true;
      user.password = hashPassword(rawPassword);
      await user.save();
    }

    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const safeUser = { id: String(user._id), name: user.name, email: user.email, role: user.role };
    res.json({ user: safeUser, token: signToken(safeUser) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/food', requireAuth, requireRole('canteen', 'admin'), async (req, res) => {
  try {
    const preparedQty = Number(req.body.preparedQty);
    if (!Number.isFinite(preparedQty) || preparedQty <= 0) {
      return res.status(400).json({ error: 'preparedQty must be greater than 0' });
    }
    const remainingQty = req.body.remainingQty !== undefined
      ? Math.max(0, Number(req.body.remainingQty))
      : preparedQty;

    const food = await Food.create({
      date: req.body.date,
      mealType: req.body.mealType,
      itemName: String(req.body.itemName || '').trim(),
      preparedQty,
      remainingQty,
      wastedQty: 0,
      status: remainingQty === 0 ? 'Finished' : 'Available'
    });
    res.status(201).json(food);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/food', requireAuth, async (req, res) => {
  try {
    const filter = req.query.date ? { date: req.query.date } : {};
    const foods = await Food.find(filter).sort({ date: -1, createdAt: -1 });
    res.json(foods);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/food/:id', requireAuth, requireRole('canteen', 'admin'), async (req, res) => {
  try {
    const food = await Food.findById(req.params.id);
    if (!food) return res.status(404).json({ error: 'Food entry not found' });

    if (req.body.itemName !== undefined) food.itemName = String(req.body.itemName).trim();
    if (req.body.mealType !== undefined) food.mealType = req.body.mealType;
    if (req.body.preparedQty !== undefined) food.preparedQty = Math.max(0, Number(req.body.preparedQty));
    if (req.body.remainingQty !== undefined) food.remainingQty = Math.max(0, Number(req.body.remainingQty));
    if (req.body.wastedQty !== undefined) food.wastedQty = Math.max(0, Number(req.body.wastedQty));

    if (req.body.status === 'Wasted') {
      food.wastedQty = Math.max(food.wastedQty, food.remainingQty);
      food.remainingQty = 0;
      food.status = 'Wasted';
    } else if (food.remainingQty === 0 && food.status === 'Available') {
      food.status = 'Finished';
    } else if (food.remainingQty > 0 && food.status === 'Finished') {
      food.status = 'Available';
    }

    await food.save();
    res.json(food);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/food/:id', requireAuth, requireRole('canteen', 'admin'), async (req, res) => {
  try {
    const deleted = await Food.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Food entry not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/food/:id/claim', requireAuth, requireRole('ngo', 'admin'), async (req, res) => {
  try {
    const ngoName = String(req.body.ngoName || req.user.name || 'NGO Partner').trim();
    const updated = await Food.findOneAndUpdate(
      { _id: req.params.id, status: 'Available', remainingQty: { $gt: 0 } },
      { $set: { status: 'Claimed', claimedByNGO: ngoName, claimedByUserId: req.user.id } },
      { new: true }
    );
    if (!updated) return res.status(400).json({ error: 'Food is no longer available' });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/food/:id/pickup', requireAuth, requireRole('ngo', 'admin'), async (req, res) => {
  try {
    const food = await Food.findById(req.params.id);
    if (!food || food.status !== 'Claimed') {
      return res.status(400).json({ error: 'Only claimed food can be marked picked up' });
    }
    if (req.user.role !== 'admin' && food.claimedByUserId && food.claimedByUserId !== req.user.id) {
      return res.status(403).json({ error: 'Claimed by another NGO' });
    }
    food.status = 'Picked Up';
    await food.save();
    res.json(food);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/food/:id/release', requireAuth, requireRole('ngo', 'admin'), async (req, res) => {
  try {
    const food = await Food.findById(req.params.id);
    if (!food || food.status !== 'Claimed') {
      return res.status(400).json({ error: 'Only claimed food can be released' });
    }
    if (req.user.role !== 'admin' && food.claimedByUserId && food.claimedByUserId !== req.user.id) {
      return res.status(403).json({ error: 'Claimed by another NGO' });
    }
    food.status = 'Available';
    food.claimedByNGO = null;
    food.claimedByUserId = null;
    await food.save();
    res.json(food);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/preorders', requireAuth, requireRole('student', 'admin'), async (req, res) => {
  try {
    const order = await PreOrder.create({
      userId: req.user.id,
      studentName: String(req.body.studentName || req.user.name).trim(),
      eventName: String(req.body.eventName || '').trim(),
      eventDate: req.body.eventDate,
      itemName: String(req.body.itemName || '').trim(),
      qty: Math.max(1, Number(req.body.qty)),
      status: 'Pending'
    });
    res.status(201).json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/preorders', requireAuth, async (req, res) => {
  try {
    const orders = await PreOrder.find().sort({ eventDate: 1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/preorders/:id', requireAuth, async (req, res) => {
  try {
    const order = await PreOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Pre-order not found' });

    const nextStatus = req.body.status;
    const isManager = req.user.role === 'canteen' || req.user.role === 'admin';

    if (nextStatus === 'Cancelled') {
      if (!isManager && order.userId !== req.user.id) {
        return res.status(403).json({ error: 'Cannot cancel another student pre-order' });
      }
      if (order.status !== 'Pending') {
        return res.status(400).json({ error: 'Only pending orders can be cancelled' });
      }
      order.status = 'Cancelled';
    } else if (['Approved', 'Fulfilled', 'Rejected'].includes(nextStatus)) {
      if (!isManager) return res.status(403).json({ error: 'Canteen manager role required' });
      order.status = nextStatus;
    } else {
      return res.status(400).json({ error: 'Invalid status transition' });
    }

    await order.save();
    res.json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/report', requireAuth, async (req, res) => {
  try {
    const query = {};
    if (req.query.from || req.query.to) {
      query.date = {};
      if (req.query.from) query.date.$gte = req.query.from;
      if (req.query.to) query.date.$lte = req.query.to;
    }

    const foods = await Food.find(query);
    let totalPrepared = 0;
    let totalRemaining = 0;
    let totalSavedByNGO = 0;
    let totalWasted = 0;
    let totalConsumed = 0;

    const byDate = {};

    for (const f of foods) {
      const saved = (f.status === 'Claimed' || f.status === 'Picked Up') ? f.remainingQty : 0;
      const wasted = f.status === 'Wasted'
        ? Math.max(f.wastedQty || 0, f.remainingQty)
        : (f.wastedQty || 0);
      const consumed = Math.max(0, f.preparedQty - f.remainingQty - wasted);

      totalPrepared += f.preparedQty;
      totalRemaining += f.remainingQty;
      totalSavedByNGO += saved;
      totalWasted += wasted;
      totalConsumed += consumed;

      if (!byDate[f.date]) {
        byDate[f.date] = { date: f.date, prepared: 0, consumed: 0, saved: 0, wasted: 0 };
      }
      byDate[f.date].prepared += f.preparedQty;
      byDate[f.date].consumed += consumed;
      byDate[f.date].saved += saved;
      byDate[f.date].wasted += wasted;
    }

    res.json({
      summary: {
        totalPrepared,
        totalConsumed,
        totalRemaining,
        totalSavedByNGO,
        totalWasted,
        wastePercent: totalPrepared ? ((totalWasted / totalPrepared) * 100).toFixed(1) : '0.0'
      },
      daily: Object.values(byDate).sort((a, b) => b.date.localeCompare(a.date))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));