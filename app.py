import pkgutil
import importlib.util
import sys

# Compatibility shim: Python 3.14 removed pkgutil.get_loader used by older
# libraries (Flask expects it). If it's missing, provide a fallback that
# returns a loader-like object. Handle '__main__' specially because
# importlib.util.find_spec('__main__') raises when running a script.
if not hasattr(pkgutil, 'get_loader'):
    def _get_loader(name):
        if name == '__main__':
            mod = sys.modules.get('__main__')
            class _MainLoader:
                def get_filename(self, fullname):
                    return getattr(mod, '__file__', None)
            return _MainLoader()
        spec = importlib.util.find_spec(name)
        return spec.loader if spec is not None else None

    pkgutil.get_loader = _get_loader

from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify, Response
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import text
from werkzeug.security import generate_password_hash, check_password_hash
from functools import wraps
from datetime import datetime
import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))

app = Flask(__name__, template_folder='templates', static_folder='static')
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-secret-key-alts')
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///' + os.path.join(BASE_DIR, 'database.db')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)


class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # 'admin', 'driver', 'passenger'
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    approved = db.Column(db.Boolean, default=True)  # drivers require approval

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class Booking(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    passenger_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    driver_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=True)
    pickup = db.Column(db.String(200))
    destination = db.Column(db.String(200))
    pickup_lat = db.Column(db.Float, nullable=True)
    pickup_lng = db.Column(db.Float, nullable=True)
    dest_lat = db.Column(db.Float, nullable=True)
    dest_lng = db.Column(db.Float, nullable=True)
    service = db.Column(db.String(50))
    car_type = db.Column(db.String(50))
    scheduled_at = db.Column(db.DateTime, nullable=True)
    fare = db.Column(db.Float, default=0.0)
    status = db.Column(db.String(30), default='pending')
    rating = db.Column(db.Integer, nullable=True)
    review = db.Column(db.Text, nullable=True)
    passenger_name = db.Column(db.String(120), nullable=True)
    passenger_phone = db.Column(db.String(40), nullable=True)
    payment_method = db.Column(db.String(50), nullable=True)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)


class DriverLocation(db.Model):
    driver_id = db.Column(db.Integer, db.ForeignKey('user.id'), primary_key=True)
    lat = db.Column(db.Float, nullable=True)
    lng = db.Column(db.Float, nullable=True)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)


def init_db():
    with app.app_context():
        db.create_all()
        # create an admin if none exists
        if not User.query.filter_by(role='admin').first():
            admin = User(
                username='admin',
                email='admin@alts.local',
                password_hash=generate_password_hash('adminpass'),
                role='admin',
                approved=True,
            )
            db.session.add(admin)
            db.session.commit()

        # seed a few demo drivers so the admin /drivers page isn't empty
        if not User.query.filter_by(role='driver').first():
            demo_drivers = [
                {'username':'driver_john','email':'john.driver@alts.local'},
                {'username':'driver_mary','email':'mary.driver@alts.local'},
                {'username':'driver_lee','email':'lee.driver@alts.local'},
            ]
            for d in demo_drivers:
                drv = User(
                    username=d['username'],
                    email=d['email'],
                    password_hash=generate_password_hash('driverpass'),
                    role='driver',
                    approved=True,
                )
                db.session.add(drv)
            db.session.commit()

        # Ensure booking table has the expected columns (useful when schema changed).
        # SQLite supports ALTER TABLE ADD COLUMN; we'll add missing columns at startup.
        try:
            conn = db.engine.connect()
            res = conn.execute(text("PRAGMA table_info('booking')"))
            existing = [r[1] for r in res.fetchall()]
            # columns we expect
            expected = {
                'pickup_lat': 'REAL',
                'pickup_lng': 'REAL',
                'dest_lat': 'REAL',
                'dest_lng': 'REAL',
                'scheduled_at': 'TEXT',
                'rating': 'INTEGER',
                'review': 'TEXT',
                'passenger_name': 'TEXT',
                'passenger_phone': 'TEXT',
                'payment_method': 'TEXT'
            }
            for col, ctype in expected.items():
                if col not in existing:
                    conn.execute(text(f"ALTER TABLE booking ADD COLUMN {col} {ctype}"))
            conn.close()
        except Exception:
            # if anything goes wrong here, don't crash the app; log to console
            import traceback; traceback.print_exc()


def login_required(role=None):
    def decorator(f):
        @wraps(f)
        def wrapped(*args, **kwargs):
            if 'user_id' not in session:
                return redirect(url_for('login'))
            if role and session.get('role') != role:
                flash('Unauthorized access', 'danger')
                return redirect(url_for('login'))
            return f(*args, **kwargs)

        return wrapped

    return decorator


@app.route('/')
def index():
    return redirect(url_for('login'))


@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')
        user = User.query.filter((User.username == username) | (User.email == username)).first()
        if user and user.check_password(password):
            if user.role == 'driver' and not user.approved:
                flash('Driver account pending approval by admin.', 'warning')
                return redirect(url_for('login'))
            session['user_id'] = user.id
            session['username'] = user.username
            session['role'] = user.role
            flash('Signed in successfully', 'success')
            # Redirect based on role
            if user.role == 'admin':
                return redirect(url_for('admin_dashboard'))
            if user.role == 'driver':
                return redirect(url_for('driver_dashboard'))
            # send passengers directly to the booking/main screen
            return redirect(url_for('passenger_booking'))
        flash('Invalid credentials', 'danger')
    return render_template('login.html')


@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == 'POST':
        username = request.form.get('username')
        email = request.form.get('email')
        password = request.form.get('password')
        role = request.form.get('role') or 'passenger'
        if User.query.filter((User.username == username) | (User.email == email)).first():
            flash('User with that username or email already exists', 'danger')
            return redirect(url_for('register'))
        approved = True if role != 'driver' else False
        user = User(
            username=username,
            email=email,
            password_hash=generate_password_hash(password),
            role=role,
            approved=approved,
        )
        db.session.add(user)
        db.session.commit()
        flash('Registration successful. Please login.', 'success')
        return redirect(url_for('login'))
    return render_template('register.html')


@app.route('/logout')
def logout():
    session.clear()
    flash('Logged out', 'info')
    return redirect(url_for('login'))


@app.route('/about')
def about():
    return render_template('about.html')


@app.route('/services')
def services():
    return render_template('services.html')


@app.route('/reviews')
def reviews():
    # In a real app this would query recent reviews; here we render a static sample page
    sample_reviews = [
        {'name': 'Asha P.', 'rating': 5, 'text': 'Fast and friendly drivers. Highly recommended!'},
        {'name': 'Daniel R.', 'rating': 4, 'text': 'Good service, cars were clean and punctual.'},
        {'name': 'Maya K.', 'rating': 5, 'text': 'Excellent app — booking was instant and affordable.'}
    ]
    return render_template('reviews.html', reviews=sample_reviews)


@app.route('/contact', methods=['GET', 'POST'])
def contact():
    if request.method == 'POST':
        # for demo just flash and redirect to avoid building a mailer
        name = request.form.get('name')
        email = request.form.get('email')
        message = request.form.get('message')
        flash('Thanks, we received your message.', 'success')
        return redirect(url_for('contact'))
    return render_template('contact.html')


@app.route('/passenger/dashboard')
@login_required(role='passenger')
def passenger_dashboard():
    user = User.query.get(session['user_id'])
    bookings = Booking.query.filter_by(passenger_id=user.id).order_by(Booking.timestamp.desc()).all()
    return render_template('passenger/dashboard.html', user=user, bookings=bookings)


@app.route('/passenger/booking', methods=['GET', 'POST'])
@login_required(role='passenger')
def passenger_booking():
    if request.method == 'POST':
        pickup = request.form.get('pickup')
        destination = request.form.get('destination')
        passenger_name = request.form.get('passenger_name')
        passenger_phone = request.form.get('passenger_phone')
        service = request.form.get('service')
        car_type = request.form.get('car_type')
        ride_dt = request.form.get('ride_datetime')
        payment_method = request.form.get('payment_method')
        # For demo: accept a numeric distance or default to 5km
        try:
            distance = float(request.form.get('distance') or 5)
        except ValueError:
            distance = 5.0
        # simple fare calc: base + per_km rate depending on service
        rates = {'Eco': 1.0, 'Standard': 1.5, 'Premium': 2.5}
        base = 2.0
        rate = rates.get(service, 1.5)
        fare = base + rate * distance
        booking = Booking(
            passenger_id=session['user_id'],
            pickup=pickup,
            destination=destination,
            passenger_name=passenger_name,
            passenger_phone=passenger_phone,
            service=service,
            car_type=car_type,
            payment_method=payment_method,
            fare=round(fare, 2),
            status='confirmed'
        )
        # optional lat/lng from map
        try:
            booking.pickup_lat = float(request.form.get('pickup_lat') or 0) or None
        except Exception:
            booking.pickup_lat = None
        try:
            booking.pickup_lng = float(request.form.get('pickup_lng') or 0) or None
        except Exception:
            booking.pickup_lng = None
        try:
            booking.dest_lat = float(request.form.get('dest_lat') or 0) or None
        except Exception:
            booking.dest_lat = None
        try:
            booking.dest_lng = float(request.form.get('dest_lng') or 0) or None
        except Exception:
            booking.dest_lng = None
        # parse optional scheduled datetime (HTML datetime-local -> ISO-like)
        if ride_dt:
            try:
                # browser supplies local datetime like '2025-12-19T18:30'
                booking.scheduled_at = datetime.fromisoformat(ride_dt)
            except Exception:
                booking.scheduled_at = None
        db.session.add(booking)
        db.session.commit()
        flash('Booking confirmed', 'success')
        return redirect(url_for('passenger_receipt', booking_id=booking.id))
    return render_template('passenger/booking.html')


@app.route('/passenger/receipt/<int:booking_id>')
@login_required(role='passenger')
def passenger_receipt(booking_id):
    booking = Booking.query.get_or_404(booking_id)
    return render_template('passenger/receipt.html', booking=booking)


@app.route('/passenger/cancel/<int:booking_id>', methods=['POST'])
@login_required(role='passenger')
def passenger_cancel(booking_id):
    booking = Booking.query.get_or_404(booking_id)
    if booking.passenger_id != session.get('user_id'):
        flash('Unauthorized', 'danger')
        return redirect(url_for('passenger_dashboard'))
    # allow cancellation if not already completed or cancelled
    if booking.status in ('completed','cancelled'):
        flash('Cannot cancel this booking', 'warning')
        return redirect(url_for('passenger_dashboard'))
    booking.status = 'cancelled'
    db.session.commit()
    flash('Booking cancelled', 'info')
    return redirect(url_for('passenger_dashboard'))


@app.route('/passenger/rate/<int:booking_id>', methods=['POST'])
@login_required(role='passenger')
def passenger_rate(booking_id):
    booking = Booking.query.get_or_404(booking_id)
    # ensure passenger owns the booking
    if booking.passenger_id != session.get('user_id'):
        flash('Unauthorized', 'danger')
        return redirect(url_for('passenger_dashboard'))
    try:
        rating = int(request.form.get('rating') or 0)
    except Exception:
        rating = 0
    review = (request.form.get('review') or '').strip() or None
    if rating < 1 or rating > 5:
        flash('Please select a valid rating', 'warning')
        return redirect(url_for('passenger_receipt', booking_id=booking.id))
    booking.rating = rating
    booking.review = review
    db.session.commit()
    flash('Thanks for rating your trip!', 'success')
    return redirect(url_for('passenger_dashboard'))


@app.route('/driver/dashboard')
@login_required(role='driver')
def driver_dashboard():
    user = User.query.get(session['user_id'])
    # simple stats
    today = datetime.utcnow().date()
    todays_trips = Booking.query.filter(Booking.driver_id==user.id, db.func.date(Booking.timestamp)==today, Booking.status=='completed').count()
    todays_earnings = db.session.query(db.func.sum(Booking.fare)).filter(Booking.driver_id==user.id, db.func.date(Booking.timestamp)==today, Booking.status=='completed').scalar() or 0.0
    # pending nearby requests: confirmed bookings without driver
    nearby_requests = Booking.query.filter_by(status='confirmed', driver_id=None).order_by(Booking.timestamp.desc()).limit(10).all()
    # bookings assigned to this driver (accepted / on_trip / arrived)
    assigned_rides = Booking.query.filter(Booking.driver_id==user.id, Booking.status.in_(['accepted','on_trip','arrived'])).order_by(Booking.timestamp.desc()).all()
    # build a lightweight list of assigned rides with passenger rating metadata for template/JS
    assigned_rides_data = []
    pending_earnings = 0.0
    for a in assigned_rides:
        # compute passenger average rating if available
        passenger_avg = db.session.query(db.func.avg(Booking.rating)).filter(Booking.passenger_id==a.passenger_id, Booking.rating!=None).scalar() or None
        if a.fare:
            pending_earnings += float(a.fare)
        assigned_rides_data.append({
            'id': a.id,
            'pickup': a.pickup,
            'pickup_lat': a.pickup_lat,
            'pickup_lng': a.pickup_lng,
            'destination': a.destination,
            'dest_lat': a.dest_lat,
            'dest_lng': a.dest_lng,
            'fare': float(a.fare or 0.0),
            'status': a.status,
            'passenger_avg_rating': round(passenger_avg,2) if passenger_avg is not None else None,
            'passenger_name': a.passenger_name
        })
    # demo stats
    avg_rating = 4.9
    online_time_hours = 6.5
    acceptance = 94
    # current trip (most recent assigned)
    current_trip = assigned_rides_data[0] if assigned_rides_data else None
    return render_template('driver/dashboard.html', user=user, todays_trips=todays_trips, todays_earnings=round(todays_earnings,2), avg_rating=avg_rating, online_time_hours=online_time_hours, acceptance=acceptance, nearby_requests=nearby_requests, assigned_rides=assigned_rides, assigned_rides_data=assigned_rides_data, pending_earnings=round(pending_earnings,2), current_trip=current_trip)


@app.route('/driver/toggle_online', methods=['POST'])
@login_required(role='driver')
def driver_toggle_online():
    # placeholder endpoint; in a real app you'd persist online state
    state = request.json.get('online', False)
    return jsonify({'ok': True, 'online': state})


@app.route('/driver/location', methods=['POST'])
@login_required(role='driver')
def driver_location_update():
    user = User.query.get(session['user_id'])
    data = request.get_json() or {}
    try:
        lat = float(data.get('lat'))
        lng = float(data.get('lng'))
    except Exception:
        return jsonify({'ok': False, 'error': 'invalid coordinates'}), 400
    # upsert location
    loc = DriverLocation.query.get(user.id)
    if not loc:
        loc = DriverLocation(driver_id=user.id, lat=lat, lng=lng)
        db.session.add(loc)
    else:
        loc.lat = lat
        loc.lng = lng
        loc.timestamp = datetime.utcnow()
    db.session.commit()
    return jsonify({'ok': True, 'driver_id': user.id, 'lat': lat, 'lng': lng})


@app.route('/driver/location/<int:driver_id>')
def driver_location_get(driver_id):
    loc = DriverLocation.query.get(driver_id)
    if not loc:
        return jsonify({'ok': False, 'error': 'no location'}), 404
    return jsonify({'ok': True, 'driver_id': driver_id, 'lat': loc.lat, 'lng': loc.lng, 'timestamp': loc.timestamp.isoformat()})


@app.route('/passenger/active_driver_location')
@login_required(role='passenger')
def passenger_active_driver_location():
    user = User.query.get(session['user_id'])
    # find most recent booking with assigned driver and active status
    b = Booking.query.filter(Booking.passenger_id==user.id, Booking.driver_id!=None, Booking.status.in_(['accepted','on_trip','arrived'])).order_by(Booking.timestamp.desc()).first()
    if not b or not b.driver_id:
        return jsonify({'ok': False, 'error': 'no active driver'}), 404
    loc = DriverLocation.query.get(b.driver_id)
    if not loc:
        return jsonify({'ok': False, 'error': 'no location for driver'}), 404
    return jsonify({'ok': True, 'booking_id': b.id, 'driver_id': b.driver_id, 'lat': loc.lat, 'lng': loc.lng, 'status': b.status, 'timestamp': loc.timestamp.isoformat()})


@app.route('/admin/dashboard')
@login_required(role='admin')
def admin_dashboard():
    total_users = User.query.count()
    total_drivers = User.query.filter_by(role='driver', approved=True).count()
    total_bookings = Booking.query.count()
    revenue = db.session.query(db.func.sum(Booking.fare)).scalar() or 0.0
    pending_drivers = User.query.filter_by(role='driver', approved=False).all()
    # Demo analytics values
    todays_trips = Booking.query.filter(db.func.date(Booking.timestamp) == datetime.utcnow().date()).count()
    active_drivers = total_drivers  # for demo
    revenue_today = db.session.query(db.func.sum(Booking.fare)).filter(db.func.date(Booking.timestamp) == datetime.utcnow().date()).scalar() or 0.0
    growth = "+15%"
    weekly_revenue = [1200, 1500, 1800, 2400, 1700, 1600, 1750]
    recent_activity = [
        {'msg':'New booking created', 'time':'2 min ago'},
        {'msg':'Trip completed - 22.50 MUR', 'time':'5 min ago'},
        {'msg':'Driver verified - ID #1289', 'time':'12 min ago'},
        {'msg':'Payment received - 156.00 MUR', 'time':'18 min ago'},
        {'msg':'New user registered', 'time':'25 min ago'},
    ]
    return render_template('admin/dashboard.html', total_users=total_users, total_drivers=total_drivers, total_bookings=total_bookings, revenue=round(revenue,2), pending_drivers=pending_drivers, todays_trips=todays_trips, active_drivers=active_drivers, revenue_today=round(revenue_today,2), growth=growth, weekly_revenue=weekly_revenue, recent_activity=recent_activity)


@app.route('/admin/approve_driver/<int:user_id>', methods=['POST'])
@login_required(role='admin')
def approve_driver(user_id):
    user = User.query.get_or_404(user_id)
    if user.role != 'driver':
        flash('User is not a driver', 'danger')
        return redirect(url_for('admin_dashboard'))
    user.approved = True
    db.session.commit()
    flash(f'Driver {user.username} approved', 'success')
    return redirect(url_for('admin_dashboard'))


@app.route('/admin/payments')
@login_required(role='admin')
def admin_payments():
    # For demo purposes, synthesize a few payment records from bookings
    payments = []
    bookings = Booking.query.order_by(Booking.timestamp.desc()).limit(12).all()
    pid = 1
    for b in bookings:
        payments.append({'id': pid, 'booking_id': b.id, 'amount': b.fare or 0.0, 'status': 'paid' if b.status in ('completed','confirmed') else 'pending', 'time': b.timestamp.strftime('%Y-%m-%d %H:%M')})
        pid += 1
    return render_template('admin/payments.html', payments=payments)


@app.route('/admin/analytics')
@login_required(role='admin')
def admin_analytics():
    # Demo analytics: monthly revenue (last 6 months) and simple service counts
    monthly_revenue = [round(v,2) for v in [1200, 1450, 1800, 2100, 1950, 2200]]
    service_counts = {'Eco': 120, 'Standard': 210, 'Premium': 45}
    return render_template('admin/analytics.html', monthly_revenue=monthly_revenue, service_counts=service_counts)


@app.route('/admin/settings', methods=['GET','POST'])
@login_required(role='admin')
def admin_settings():
    # In this demo we don't persist settings; present simple defaults and accept POST
    defaults = {'site_name':'ALTS Taxi', 'currency':'MUR', 'per_km': '1.5'}
    if request.method == 'POST':
        # pretend to save
        flash('Settings saved (demo)', 'success')
        return redirect(url_for('admin_settings'))
    return render_template('admin/settings.html', site_name=defaults['site_name'], currency=defaults['currency'], per_km=defaults['per_km'])


# --- Admin CRUD pages: Users, Drivers, Bookings ---
@app.route('/admin/users')
@login_required(role='admin')
def admin_users():
    users = User.query.order_by(User.id.desc()).all()
    return render_template('admin/users.html', users=users)


@app.route('/admin/users/new', methods=['GET','POST'])
@login_required(role='admin')
def admin_user_new():
    if request.method == 'POST':
        username = request.form.get('username')
        email = request.form.get('email')
        password = request.form.get('password')
        role = request.form.get('role') or 'passenger'
        user = User(username=username, email=email, password_hash=generate_password_hash(password), role=role, approved=(role!='driver'))
        db.session.add(user)
        db.session.commit()
        flash('User created', 'success')
        return redirect(url_for('admin_users'))
    # simple form if GET
    return '''<form method="post">Username: <input name="username"><br>Email: <input name="email"><br>Password: <input name="password"><br>Role: <select name="role"><option value="passenger">Passenger</option><option value="driver">Driver</option><option value="admin">Admin</option></select><br><button type="submit">Create</button></form>'''


@app.route('/admin/users/<int:user_id>/edit', methods=['GET','POST'])
@login_required(role='admin')
def admin_user_edit(user_id):
    user = User.query.get_or_404(user_id)
    if request.method == 'POST':
        user.username = request.form.get('username') or user.username
        user.email = request.form.get('email') or user.email
        role = request.form.get('role')
        if role: user.role = role
        db.session.commit()
        flash('User updated', 'success')
        return redirect(url_for('admin_users'))
    return f"""<form method='post'>Username: <input name='username' value='{user.username}'><br>Email: <input name='email' value='{user.email}'><br>Role: <select name='role'><option {'selected' if user.role=='passenger' else ''} value='passenger'>Passenger</option><option {'selected' if user.role=='driver' else ''} value='driver'>Driver</option><option {'selected' if user.role=='admin' else ''} value='admin'>Admin</option></select><br><button type='submit'>Save</button></form>"""


@app.route('/admin/users/<int:user_id>/delete', methods=['POST'])
@login_required(role='admin')
def admin_user_delete(user_id):
    user = User.query.get_or_404(user_id)
    db.session.delete(user)
    db.session.commit()
    flash('User deleted', 'info')
    return redirect(url_for('admin_users'))


@app.route('/admin/drivers')
@login_required(role='admin')
def admin_drivers():
    drivers = User.query.filter_by(role='driver').order_by(User.id.desc()).all()
    return render_template('admin/drivers.html', drivers=drivers)


@app.route('/admin/drivers/new', methods=['GET','POST'])
@login_required(role='admin')
def admin_driver_new():
    if request.method == 'POST':
        username = request.form.get('username')
        email = request.form.get('email')
        password = request.form.get('password') or 'driverpass'
        # create driver and mark approved by admin
        user = User(username=username, email=email, password_hash=generate_password_hash(password), role='driver', approved=True)
        db.session.add(user)
        db.session.commit()
        flash('Driver created', 'success')
        return redirect(url_for('admin_drivers'))
    # GET: show a simple form
    return '''<form method="post">Username: <input name="username"><br>Email: <input name="email"><br>Password: <input name="password" placeholder="optional"><br><button type="submit">Create Driver</button></form>'''


@app.route('/admin/bookings')
@login_required(role='admin')
def admin_bookings():
    bookings = Booking.query.order_by(Booking.timestamp.desc()).all()
    return render_template('admin/bookings.html', bookings=bookings)


@app.route('/admin/bookings/<int:booking_id>/delete', methods=['POST'])
@login_required(role='admin')
def admin_booking_delete(booking_id):
    b = Booking.query.get_or_404(booking_id)
    db.session.delete(b)
    db.session.commit()
    flash('Booking deleted', 'info')
    return redirect(url_for('admin_bookings'))


@app.route('/admin/export')
@login_required(role='admin')
def admin_export():
    import io, csv
    si = io.StringIO()
    writer = csv.writer(si)
    writer.writerow(['user_id','username','email','role','approved','created_at'])
    for u in User.query.order_by(User.id).all():
        writer.writerow([u.id, u.username, u.email, u.role, 'yes' if u.approved else 'no', u.created_at.isoformat() if u.created_at else ''])
    writer.writerow([])
    writer.writerow(['booking_id','passenger_id','driver_id','pickup','destination','fare','status','timestamp'])
    for b in Booking.query.order_by(Booking.id).all():
        writer.writerow([b.id, b.passenger_id, b.driver_id, b.pickup or '', b.destination or '', b.fare or 0.0, b.status or '', b.timestamp.isoformat() if b.timestamp else ''])
    output = si.getvalue()
    return Response(output, mimetype='text/csv', headers={"Content-Disposition":"attachment; filename=alts_export.csv"})


@app.route('/driver/accept_booking/<int:booking_id>', methods=['POST'])
@login_required(role='driver')
def driver_accept_booking(booking_id):
    user = User.query.get(session['user_id'])
    booking = Booking.query.get_or_404(booking_id)
    if booking.driver_id is None:
        booking.driver_id = user.id
        booking.status = 'accepted'
        db.session.commit()
        flash('Booking accepted', 'success')
    else:
        flash('Booking already assigned', 'warning')
    return redirect(url_for('driver_dashboard'))


@app.route('/driver/decline_booking/<int:booking_id>', methods=['POST'])
@login_required(role='driver')
def driver_decline_booking(booking_id):
    booking = Booking.query.get_or_404(booking_id)
    # for demo, mark as declined so it won't be shown
    booking.status = 'declined'
    db.session.commit()
    flash('Booking declined', 'info')
    return redirect(url_for('driver_dashboard'))


@app.route('/driver/arrive/<int:booking_id>', methods=['POST'])
@login_required(role='driver')
def driver_arrive(booking_id):
    user = User.query.get(session['user_id'])
    booking = Booking.query.get_or_404(booking_id)
    if booking.driver_id != user.id:
        flash('Unauthorized', 'danger')
        return redirect(url_for('driver_dashboard'))
    booking.status = 'arrived'
    db.session.commit()
    flash('Marked as arrived — passenger notified (UI).', 'success')
    return redirect(url_for('driver_dashboard'))


if __name__ == '__main__':
    init_db()
    app.run(debug=True)
