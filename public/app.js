const { useState, useEffect } = React;

const today = () => new Date().toISOString().split('T')[0];

function Badge({ status }) {
  const cls = status === 'Picked Up'
    ? 'badge-claimed'
    : status === 'Wasted' || status === 'Rejected' || status === 'Cancelled'
      ? 'badge-finished'
      : 'badge-available';
  return <span className={`badge ${cls}`}>{status}</span>;
}

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'student' });
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error || 'Authentication failed');
    localStorage.setItem('sfwm_session', JSON.stringify({ user: data.user, token: data.token }));
    onAuth({ user: data.user, token: data.token });
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Smart Food Waste</h1>
        <p className="auth-sub">Sign in as Student, Canteen Manager, or NGO</p>
        <div className="auth-tabs">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Login</button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>Sign Up</button>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && <div className="auth-error">{error}</div>}
          {mode === 'signup' && (
            <>
              <input type="text" placeholder="Full Name / NGO Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="student">Student (Party Pre-Orders)</option>
                <option value="canteen">Canteen Manager (Food Log & Reports)</option>
                <option value="ngo">NGO Partner (Claim Leftovers)</option>
              </select>
            </>
          )}
          <input type="email" placeholder="Email address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input type="password" placeholder="Password" minLength="4" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button type="submit" className="btn">{mode === 'login' ? 'Login' : 'Create Account'}</button>
        </form>
      </div>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    const saved = localStorage.getItem('sfwm_session');
    return saved ? JSON.parse(saved) : null;
  });
  const user = session?.user;
  const isManager = user?.role === 'canteen' || user?.role === 'admin';
  const allowedTabs = isManager ? ['canteen', 'student', 'ngo', 'report'] : user?.role === 'ngo' ? ['ngo', 'report'] : ['student', 'report'];

  const [tab, setTab] = useState(allowedTabs[0]);
  const [foods, setFoods] = useState([]);
  const [orders, setOrders] = useState([]);
  const [range, setRange] = useState({ from: '', to: '' });
  const [editingFood, setEditingFood] = useState(null);
  const [report, setReport] = useState({
    summary: { totalPrepared: 0, totalConsumed: 0, totalRemaining: 0, totalSavedByNGO: 0, totalWasted: 0, wastePercent: '0.0' },
    daily: []
  });
  const [ngoName, setNgoName] = useState(user?.name || '');
  const [toast, setToast] = useState('');
  const [foodForm, setFoodForm] = useState({ date: today(), mealType: 'Lunch', itemName: '', preparedQty: '' });
  const [orderForm, setOrderForm] = useState({ studentName: user?.name || '', eventName: '', eventDate: today(), itemName: '', qty: '' });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const apiFetch = (url, options = {}) =>
    fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.token || ''}`,
        ...(options.headers || {})
      }
    });

  const loadAll = async (customRange = range) => {
    const qs = new URLSearchParams();
    if (customRange.from) qs.set('from', customRange.from);
    if (customRange.to) qs.set('to', customRange.to);

    const [fRes, oRes, rRes] = await Promise.all([
      apiFetch('/api/food'),
      apiFetch('/api/preorders'),
      apiFetch(`/api/report?${qs.toString()}`)
    ]);
    if (fRes.status === 401) {
      localStorage.removeItem('sfwm_session');
      setSession(null);
      return;
    }
    const [fData, oData, rData] = await Promise.all([fRes.json(), oRes.json(), rRes.json()]);
    setFoods(Array.isArray(fData) ? fData : []);
    setOrders(Array.isArray(oData) ? oData : []);
    if (rData?.summary) setReport(rData);
  };

  useEffect(() => {
    if (session?.token) {
      const manager = session.user.role === 'canteen' || session.user.role === 'admin';
      setTab(manager ? 'canteen' : session.user.role === 'ngo' ? 'ngo' : 'student');
      setNgoName(session.user.name);
      setOrderForm((prev) => ({ ...prev, studentName: session.user.name }));
      loadAll();
    }
  }, [session?.token]);

  const logout = () => {
    localStorage.removeItem('sfwm_session');
    setSession(null);
  };

  if (!session?.token || !user) return <AuthScreen onAuth={setSession} />;

  const handleAddFood = async (e) => {
    e.preventDefault();
    const res = await apiFetch('/api/food', {
      method: 'POST',
      body: JSON.stringify({ ...foodForm, preparedQty: Number(foodForm.preparedQty) })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Could not add food');
    setFoodForm({ date: today(), mealType: 'Lunch', itemName: '', preparedQty: '' });
    showToast('Food entry added');
    loadAll();
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const res = await apiFetch(`/api/food/${editingFood._id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        itemName: editingFood.itemName,
        mealType: editingFood.mealType,
        remainingQty: Number(editingFood.remainingQty),
        wastedQty: Number(editingFood.wastedQty)
      })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Update failed');
    setEditingFood(null);
    showToast('Food entry updated');
    loadAll();
  };

  const handleMarkWasted = async (id) => {
    const res = await apiFetch(`/api/food/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'Wasted' }) });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Failed');
    showToast('Marked as wasted');
    loadAll();
  };

  const handleDeleteFood = async (id) => {
    const res = await apiFetch(`/api/food/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Delete failed');
    showToast('Food entry deleted');
    loadAll();
  };

  const handleAddOrder = async (e) => {
    e.preventDefault();
    const res = await apiFetch('/api/preorders', {
      method: 'POST',
      body: JSON.stringify({ ...orderForm, qty: Number(orderForm.qty) })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Pre-order failed');
    setOrderForm({ studentName: user.name, eventName: '', eventDate: today(), itemName: '', qty: '' });
    showToast('Pre-order submitted');
    loadAll();
  };

  const handleOrderStatus = async (id, status) => {
    const res = await apiFetch(`/api/preorders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Status update failed');
    showToast(`Order ${status.toLowerCase()}`);
    loadAll();
  };

  const handleFoodAction = async (id, action) => {
    const res = await apiFetch(`/api/food/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ ngoName: ngoName.trim() || user.name })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'Action failed');
    showToast(`Updated (${action})`);
    loadAll();
  };

  const csvCell = (val) => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const exportCSV = () => {
    const rows = [
      ['Date', 'Prepared', 'Consumed', 'Saved by NGO', 'Wasted'],
      ...report.daily.map((d) => [d.date, d.prepared, d.consumed, d.saved, d.wasted])
    ];
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'food-waste-report.csv';
    a.click();
  };

  return (
    <>
      <header>
        <h1>Smart Food Waste</h1>
        <nav>
          {allowedTabs.map((t) => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); loadAll(); }}>
              {t === 'ngo' ? 'NGO' : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
        <div className="user-bar">
          <span><strong>{user.name}</strong> ({user.role})</span>
          <button className="btn btn-sm btn-outline" onClick={logout}>Logout</button>
        </div>
      </header>

      <main>
        {tab === 'canteen' && (
          <>
            <div className="card">
              <h2>Add Daily Food Prepared</h2>
              <form onSubmit={handleAddFood}>
                <input type="date" value={foodForm.date} onChange={(e) => setFoodForm({ ...foodForm, date: e.target.value })} required />
                <select value={foodForm.mealType} onChange={(e) => setFoodForm({ ...foodForm, mealType: e.target.value })}>
                  <option value="Breakfast">Breakfast</option>
                  <option value="Lunch">Lunch</option>
                  <option value="Snacks">Snacks</option>
                  <option value="Dinner">Dinner</option>
                </select>
                <input type="text" placeholder="Food Item (e.g. Veg Pulao)" value={foodForm.itemName} onChange={(e) => setFoodForm({ ...foodForm, itemName: e.target.value })} required />
                <input type="number" placeholder="Prepared Qty (plates)" min="1" value={foodForm.preparedQty} onChange={(e) => setFoodForm({ ...foodForm, preparedQty: e.target.value })} required />
                <button type="submit" className="btn">Add Food</button>
              </form>
            </div>

            {editingFood && (
              <div className="card">
                <h2>Edit Food Entry</h2>
                <form onSubmit={handleSaveEdit}>
                  <input type="text" value={editingFood.itemName} onChange={(e) => setEditingFood({ ...editingFood, itemName: e.target.value })} required />
                  <select value={editingFood.mealType} onChange={(e) => setEditingFood({ ...editingFood, mealType: e.target.value })}>
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Snacks">Snacks</option>
                    <option value="Dinner">Dinner</option>
                  </select>
                  <input type="number" min="0" placeholder="Remaining" value={editingFood.remainingQty} onChange={(e) => setEditingFood({ ...editingFood, remainingQty: e.target.value })} required />
                  <input type="number" min="0" placeholder="Wasted" value={editingFood.wastedQty || 0} onChange={(e) => setEditingFood({ ...editingFood, wastedQty: e.target.value })} required />
                  <button type="submit" className="btn">Save</button>
                  <button type="button" className="btn btn-outline" onClick={() => setEditingFood(null)}>Cancel</button>
                </form>
              </div>
            )}

            <div className="card">
              <h2>Daily Food Log</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Date</th><th>Meal</th><th>Item</th><th>Prepared</th><th>Remaining</th><th>Wasted</th><th>Status</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {foods.length === 0 ? <tr><td colSpan="8">No food entries yet.</td></tr> : foods.map((f) => (
                      <tr key={f._id}>
                        <td>{f.date}</td><td>{f.mealType}</td><td>{f.itemName}</td>
                        <td>{f.preparedQty}</td><td>{f.remainingQty}</td><td>{f.wastedQty || 0}</td>
                        <td><Badge status={f.status} /></td>
                        <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button className="btn btn-sm btn-outline" onClick={() => setEditingFood({ ...f })}>Edit</button>
                          {f.status !== 'Wasted' && <button className="btn btn-sm btn-outline" onClick={() => handleMarkWasted(f._id)}>Waste</button>}
                          <button className="btn btn-sm btn-outline" onClick={() => handleDeleteFood(f._id)}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h2>Student Party Pre-Orders</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Student</th><th>Event</th><th>Item</th><th>Qty</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {orders.length === 0 ? <tr><td colSpan="7">No pre-orders yet.</td></tr> : orders.map((o) => (
                      <tr key={o._id}>
                        <td>{o.eventDate}</td><td>{o.studentName}</td><td>{o.eventName}</td><td>{o.itemName}</td><td>{o.qty}</td>
                        <td><Badge status={o.status} /></td>
                        <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {o.status === 'Pending' && (
                            <>
                              <button className="btn btn-sm" onClick={() => handleOrderStatus(o._id, 'Approved')}>Approve</button>
                              <button className="btn btn-sm btn-outline" onClick={() => handleOrderStatus(o._id, 'Rejected')}>Reject</button>
                            </>
                          )}
                          {o.status === 'Approved' && (
                            <button className="btn btn-sm" onClick={() => handleOrderStatus(o._id, 'Fulfilled')}>Fulfill</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'student' && (
          <>
            <div className="card">
              <h2>Pre-Order Food for a Party / Event</h2>
              <form onSubmit={handleAddOrder}>
                <input type="text" placeholder="Your Name" value={orderForm.studentName} onChange={(e) => setOrderForm({ ...orderForm, studentName: e.target.value })} required />
                <input type="text" placeholder="Event / Party Name" value={orderForm.eventName} onChange={(e) => setOrderForm({ ...orderForm, eventName: e.target.value })} required />
                <input type="date" value={orderForm.eventDate} onChange={(e) => setOrderForm({ ...orderForm, eventDate: e.target.value })} required />
                <input type="text" placeholder="Food Item Needed" value={orderForm.itemName} onChange={(e) => setOrderForm({ ...orderForm, itemName: e.target.value })} required />
                <input type="number" placeholder="Quantity (plates)" min="5" value={orderForm.qty} onChange={(e) => setOrderForm({ ...orderForm, qty: e.target.value })} required />
                <button type="submit" className="btn">Submit Pre-Order</button>
              </form>
            </div>
            <div className="card">
              <h2>Pre-Orders</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Event</th><th>Student</th><th>Item</th><th>Qty</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {orders.length === 0 ? <tr><td colSpan="7">No pre-orders yet.</td></tr> : orders.map((o) => (
                      <tr key={o._id}>
                        <td>{o.eventDate}</td><td>{o.eventName}</td><td>{o.studentName}</td><td>{o.itemName}</td><td>{o.qty}</td>
                        <td><Badge status={o.status} /></td>
                        <td>
                          {o.status === 'Pending' && (user.role === 'admin' || o.userId === user.id) && (
                            <button className="btn btn-sm btn-outline" onClick={() => handleOrderStatus(o._id, 'Cancelled')}>Cancel</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'ngo' && (
          <>
            <div className="card">
              <h2>NGO Identity</h2>
              <input type="text" value={ngoName} readOnly={user.role === 'ngo'} onChange={(e) => setNgoName(e.target.value)} style={{ maxWidth: '340px' }} />
            </div>
            <div className="card">
              <h2>Available Remaining Food</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Meal</th><th>Item</th><th>Remaining</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {foods.filter((f) => f.remainingQty > 0 && f.status !== 'Wasted').length === 0
                      ? <tr><td colSpan="6">No leftover food available right now.</td></tr>
                      : foods.filter((f) => f.remainingQty > 0 && f.status !== 'Wasted').map((f) => (
                        <tr key={f._id}>
                          <td>{f.date}</td><td>{f.mealType}</td><td>{f.itemName}</td><td>{f.remainingQty}</td>
                          <td><Badge status={f.status} /></td>
                          <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {f.status === 'Available' && <button className="btn btn-sm" onClick={() => handleFoodAction(f._id, 'claim')}>Claim</button>}
                            {f.status === 'Claimed' && (
                              <>
                                <button className="btn btn-sm" onClick={() => handleFoodAction(f._id, 'pickup')}>Picked Up</button>
                                <button className="btn btn-sm btn-outline" onClick={() => handleFoodAction(f._id, 'release')}>Release</button>
                              </>
                            )}
                            {f.status === 'Picked Up' && <span>Collected by {f.claimedByNGO}</span>}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'report' && (
          <>
            <div className="grid">
              <div className="card"><div className="stat-label">Prepared</div><div className="stat-val">{report.summary.totalPrepared}</div></div>
              <div className="card"><div className="stat-label">Consumed</div><div className="stat-val">{report.summary.totalConsumed}</div></div>
              <div className="card"><div className="stat-label">Saved by NGO</div><div className="stat-val">{report.summary.totalSavedByNGO}</div></div>
              <div className="card"><div className="stat-label">Wasted ({report.summary.wastePercent}%)</div><div className="stat-val">{report.summary.totalWasted}</div></div>
            </div>
            <div className="card">
              <div className="card-header">
                <h2>Daily Report Breakdown</h2>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} style={{ width: 'auto' }} />
                  <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} style={{ width: 'auto' }} />
                  <button className="btn btn-sm btn-outline" onClick={() => loadAll(range)}>Filter</button>
                  <button className="btn btn-sm btn-outline" onClick={exportCSV}>CSV</button>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Date</th><th>Prepared</th><th>Consumed</th><th>Saved by NGO</th><th>Wasted</th></tr></thead>
                  <tbody>
                    {report.daily.length === 0 ? <tr><td colSpan="5">No report data yet.</td></tr> : report.daily.map((d) => (
                      <tr key={d.date}><td>{d.date}</td><td>{d.prepared}</td><td>{d.consumed}</td><td>{d.saved}</td><td>{d.wasted}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);