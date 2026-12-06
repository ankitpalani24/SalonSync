import React, { useState } from 'react';
import { Mail, Lock, Phone, User, Home, MapPin, Building, Key, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const AuthPages = ({ defaultView = 'login', onAuthSuccess, onBackToLanding }) => {
  const { login, signup, addToast } = useApp();
  const [view, setView] = useState(defaultView); // 'login', 'signup', 'forgot', 'otp', 'reset'
  const [signupRole, setSignupRole] = useState('SALON_OWNER'); // 'SALON_OWNER', 'CLIENT'

  // Input states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [salonName, setSalonName] = useState('');
  const [salonAddress, setSalonAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [businessType, setBusinessType] = useState('Premium Unisex Salon');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    
    const result = await login(email, password);
    setLoading(false);
    if (result.success) {
      addToast('Welcome back to SalonSync!', 'success');
      onAuthSuccess();
    } else {
      setErrorMsg(result.message);
      addToast(result.message || 'Login failed', 'error');
    }
  };

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    const payload = {
      ownerName, email, phone, password,
      role: signupRole,
      salonName: signupRole === 'CLIENT' ? '' : salonName,
      salonAddress: signupRole === 'CLIENT' ? '' : salonAddress,
      city: signupRole === 'CLIENT' ? '' : city,
      state: signupRole === 'CLIENT' ? '' : state,
      gstNumber: signupRole === 'CLIENT' ? '' : gstNumber,
      businessType: signupRole === 'CLIENT' ? '' : businessType
    };

    const result = await signup(payload);
    setLoading(false);
    if (result.success) {
      setSuccessMsg('Account registered successfully! Loading workspace...');
      addToast('Account registered successfully!', 'success');
      setTimeout(() => {
        onAuthSuccess();
      }, 1200);
    } else {
      setErrorMsg(result.message);
      addToast(result.message || 'Registration failed', 'error');
    }
  };

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`${API_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSuccessMsg(data.message || 'Verification instructions sent to your email.');
        setView('otp');
      } else {
        setErrorMsg(
          data.message
            ? `${data.message}. Please sign in and use Change Password inside your Profile, or ask your administrator.`
            : 'Self-service email/OTP reset is not yet configured on this server.'
        );
      }
    } catch {
      setErrorMsg('Unable to reach authentication server. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_URL}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSuccessMsg('OTP Code verified. Please choose a new password.');
        setView('reset');
      } else {
        setErrorMsg(data.message || 'OTP verification is not yet enabled.');
      }
    } catch {
      setErrorMsg('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setView('login');
        setSuccessMsg('Password has been reset successfully. You can now login.');
      } else {
        setErrorMsg(data.message || 'Password reset is not yet enabled.');
      }
    } catch {
      setErrorMsg('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(circle at center, #181818 0%, #0a0a0a 100%)',
      padding: '2rem'
    }}>
      <div className="glass-card gold-border" style={{
        position: 'relative',
        width: '100%',
        maxWidth: (view === 'signup' && signupRole === 'SALON_OWNER') ? '800px' : '450px',
        padding: '2.5rem',
        borderRadius: '12px'
      }}>
        {/* Close Button / Cross Icon */}
        <button
          onClick={onBackToLanding}
          style={{
            position: 'absolute',
            top: '15px',
            right: '15px',
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: '0.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'color 0.2s'
          }}
          aria-label="Close"
        >
          <X size={20} />
        </button>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div 
            onClick={onBackToLanding}
            style={{
              display: 'flex',
              justifyContent: 'center',
              cursor: 'pointer',
              marginBottom: '0.85rem'
            }}
            title="Return to Home"
          >
            <img
              src="/SalonSync_Full_Transparent.png"
              alt="SalonSync - Beauty Meets Business"
              style={{
                width: '100%',
                maxWidth: '250px',
                height: 'auto',
                objectFit: 'contain',
                display: 'block'
              }}
            />
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            {view === 'login' && 'Sign in to access your salon desk'}
            {view === 'signup' && 'Register your beauty enterprise'}
            {view === 'forgot' && 'Reset your password account credentials'}
            {view === 'otp' && 'Input the verification code'}
            {view === 'reset' && 'Create your new master passcode'}
          </p>

        </div>

        {/* Notices */}
        {errorMsg && (
          <div style={{
            background: 'var(--accent-red-bg)',
            color: 'var(--accent-red)',
            border: '1px solid rgba(231,76,60,0.2)',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            fontSize: '0.8rem',
            marginBottom: '1.5rem',
            textAlign: 'center'
          }}>
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div style={{
            background: 'var(--accent-green-bg)',
            color: 'var(--accent-green)',
            border: '1px solid rgba(46,204,113,0.2)',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            fontSize: '0.8rem',
            marginBottom: '1.5rem',
            textAlign: 'center'
          }}>
            {successMsg}
          </div>
        )}

        {/* 1. LOGIN VIEW */}
        {view === 'login' && (
          <form onSubmit={handleLoginSubmit}>
            <div className="form-group">
              <label>Email Address or Mobile Number</label>
              <div style={{ position: 'relative' }}>
                <User size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  required
                  placeholder="Email or Mobile (e.g., 9876500001)"
                  className="form-control"
                  style={{ paddingLeft: '2.5rem' }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '0.5rem' }}>
              <label>Password</label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  className="form-control"
                  style={{ paddingLeft: '2.5rem' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', marginTop: '0.5rem' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Demo Password: <code style={{ color: 'var(--gold-primary)', background: 'rgba(212,175,55,0.1)', padding: '2px 6px', borderRadius: '4px' }}>password123</code>
              </span>
              <button 
                type="button" 
                onClick={() => { setView('forgot'); setErrorMsg(''); setSuccessMsg(''); }}
                style={{ background: 'transparent', border: 'none', color: 'var(--gold-primary)', fontSize: '0.75rem', cursor: 'pointer' }}
              >
                Forgot Password?
              </button>
            </div>

            <button type="submit" disabled={loading} className="gold-btn" style={{ width: '100%', justifyContent: 'center' }}>
              {loading ? (
                <>
                  <span className="btn-spinner"></span> Authenticating...
                </>
              ) : (
                'Sign In'
              )}
            </button>

            {/* Quick Demo 1-Click Login Selectors */}
            <div style={{ marginTop: '1.5rem', padding: '1rem', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px dashed rgba(212,175,55,0.25)' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--gold-primary)', marginBottom: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center' }}>
                ⚡ 1-Click Demo Accounts
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => { setEmail('alex@luxegold.com'); setPassword('password123'); setErrorMsg(''); }}
                  style={{
                    background: email === 'alex@luxegold.com' ? 'var(--gold-primary)' : 'rgba(212,175,55,0.08)',
                    color: email === 'alex@luxegold.com' ? '#000' : 'var(--text-primary)',
                    border: '1px solid rgba(212,175,55,0.3)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.25rem',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  title="Franchise & Salon Owner: alex@luxegold.com"
                >
                  👑 Owner
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('victoria@luxegold.com'); setPassword('password123'); setErrorMsg(''); }}
                  style={{
                    background: email === 'victoria@luxegold.com' ? 'var(--gold-primary)' : 'rgba(212,175,55,0.08)',
                    color: email === 'victoria@luxegold.com' ? '#000' : 'var(--text-primary)',
                    border: '1px solid rgba(212,175,55,0.3)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.25rem',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  title="Salon Manager: victoria@luxegold.com"
                >
                  💼 Manager
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('9876500001'); setPassword('password123'); setErrorMsg(''); }}
                  style={{
                    background: email === '9876500001' ? 'var(--gold-primary)' : 'rgba(212,175,55,0.08)',
                    color: email === '9876500001' ? '#000' : 'var(--text-primary)',
                    border: '1px solid rgba(212,175,55,0.3)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.25rem',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  title="Staff Stylist (Emma): 9876500001"
                >
                  ✂️ Staff
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('priyanka@chopra.com'); setPassword('password123'); setErrorMsg(''); }}
                  style={{
                    background: email === 'priyanka@chopra.com' ? 'var(--gold-primary)' : 'rgba(212,175,55,0.08)',
                    color: email === 'priyanka@chopra.com' ? '#000' : 'var(--text-primary)',
                    border: '1px solid rgba(212,175,55,0.3)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.25rem',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  title="Client Portal (Priyanka): priyanka@chopra.com"
                >
                  👤 Client
                </button>
                <button
                  type="button"
                  onClick={() => { setEmail('admin@salonsync.com'); setPassword('password123'); setErrorMsg(''); }}
                  style={{
                    background: email === 'admin@salonsync.com' ? 'var(--gold-primary)' : 'rgba(212,175,55,0.08)',
                    color: email === 'admin@salonsync.com' ? '#000' : 'var(--text-primary)',
                    border: '1px solid rgba(212,175,55,0.3)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.25rem',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    gridColumn: 'span 2'
                  }}
                  title="Super Admin: admin@salonsync.com"
                >
                  ⚡ Super Admin
                </button>
              </div>
            </div>

            <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Don't have an account?{' '}
              <button 
                type="button" 
                onClick={() => { setView('signup'); setErrorMsg(''); setSuccessMsg(''); }}
                style={{ background: 'transparent', border: 'none', color: 'var(--gold-primary)', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Sign Up
              </button>
            </div>
          </form>
        )}

        {/* 2. SIGNUP VIEW */}
        {view === 'signup' && (
          <form onSubmit={handleSignupSubmit}>
            {/* Role Tab Toggle Selector */}
            <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', padding: '0.25rem', marginBottom: '1.5rem', border: '1px solid var(--border-light)' }}>
              <button
                type="button"
                onClick={() => setSignupRole('SALON_OWNER')}
                style={{
                  flex: 1,
                  background: signupRole === 'SALON_OWNER' ? 'var(--gold-primary)' : 'transparent',
                  color: signupRole === 'SALON_OWNER' ? '#000000' : 'var(--text-secondary)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.6rem',
                  fontSize: '0.85rem',
                  fontWeight: '600',
                  transition: 'var(--transition-smooth)'
                }}
              >
                Salon Enterprise
              </button>
              <button
                type="button"
                onClick={() => setSignupRole('CLIENT')}
                style={{
                  flex: 1,
                  background: signupRole === 'CLIENT' ? 'var(--gold-primary)' : 'transparent',
                  color: signupRole === 'CLIENT' ? '#000000' : 'var(--text-secondary)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.6rem',
                  fontSize: '0.85rem',
                  fontWeight: '600',
                  transition: 'var(--transition-smooth)'
                }}
              >
                Join as Client
              </button>
            </div>

            <div className={signupRole === 'SALON_OWNER' ? 'grid-2-cols-split' : ''} style={{ maxWidth: signupRole === 'CLIENT' ? '450px' : 'none', margin: '0 auto' }}>
              
              {/* Owner/Client Info Column */}
              <div>
                <h4 style={{ fontSize: '0.9rem', color: 'var(--gold-primary)', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.25rem', marginBottom: '1rem' }}>
                  {signupRole === 'CLIENT' ? 'Client Profile' : 'Owner Profile'}
                </h4>
                <div className="form-group">
                  <label>{signupRole === 'CLIENT' ? 'Client Full Name' : 'Owner Full Name'}</label>
                  <div style={{ position: 'relative' }}>
                    <User size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                    <input type="text" required placeholder={signupRole === 'CLIENT' ? 'Priyanka Chopra' : 'Alexander Wright'} className="form-control" style={{ paddingLeft: '2.5rem' }} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
                  </div>
                </div>

                <div className="form-group">
                  <label>Email Address</label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                    <input type="email" required placeholder="alex@luxegold.com" className="form-control" style={{ paddingLeft: '2.5rem' }} value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                </div>

                <div className="form-group">
                  <label>Phone Number</label>
                  <div style={{ position: 'relative' }}>
                    <Phone size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                    <input type="text" required placeholder="+91 98765 43210" className="form-control" style={{ paddingLeft: '2.5rem' }} value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                </div>

                <div className="form-group">
                  <label>Password</label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                    <input type="password" required placeholder="••••••••" className="form-control" style={{ paddingLeft: '2.5rem' }} value={password} onChange={(e) => setPassword(e.target.value)} />
                  </div>
                </div>
              </div>

              {/* Salon Info Column */}
              {signupRole === 'SALON_OWNER' && (
                <div>
                  <h4 style={{ fontSize: '0.9rem', color: 'var(--gold-primary)', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.25rem', marginBottom: '1rem' }}>
                    Salon Enterprise
                  </h4>
                  <div className="form-group">
                    <label>Salon / Parlor Name</label>
                    <div style={{ position: 'relative' }}>
                      <Building size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                      <input type="text" required placeholder="Luxe & Gold Salon" className="form-control" style={{ paddingLeft: '2.5rem' }} value={salonName} onChange={(e) => setSalonName(e.target.value)} />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Salon Address</label>
                    <div style={{ position: 'relative' }}>
                      <Home size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                      <input type="text" required placeholder="Signature Towers, 7th Ave" className="form-control" style={{ paddingLeft: '2.5rem' }} value={salonAddress} onChange={(e) => setSalonAddress(e.target.value)} />
                    </div>
                  </div>

                  <div className="grid-2-cols">
                    <div className="form-group">
                      <label>City</label>
                      <input type="text" required placeholder="Mumbai" className="form-control" value={city} onChange={(e) => setCity(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label>State</label>
                      <input type="text" required placeholder="Maharashtra" className="form-control" value={state} onChange={(e) => setState(e.target.value)} />
                    </div>
                  </div>

                  <div className="grid-2-cols">
                    <div className="form-group">
                      <label>GST Number</label>
                      <input type="text" placeholder="27AAAAA1111A1Z1" className="form-control" value={gstNumber} onChange={(e) => setGstNumber(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label>Business Type</label>
                      <select className="form-control" value={businessType} onChange={(e) => setBusinessType(e.target.value)}>
                        <option>Premium Unisex Salon</option>
                        <option>Hair Salon / Barber Shop</option>
                        <option>Beauty Parlor & Bridal Studio</option>
                        <option>Luxury Wellness Spa</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

            </div>

            <button type="submit" disabled={loading} className="gold-btn" style={{ width: '100%', justifyContent: 'center', marginTop: '1rem' }}>
              {loading ? 'Creating Account Workspace...' : (signupRole === 'CLIENT' ? 'Register Client Portal Account' : 'Register Enterprise & Start Free Trial')}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Already registered?{' '}
              <button 
                type="button" 
                onClick={() => { setView('login'); setErrorMsg(''); setSuccessMsg(''); }}
                style={{ background: 'transparent', border: 'none', color: 'var(--gold-primary)', fontWeight: 'bold' }}
              >
                Sign In
              </button>
            </div>
          </form>
        )}

        {/* 3. FORGOT PASSWORD VIEW */}
        {view === 'forgot' && (
          <form onSubmit={handleForgotSubmit}>
            <div className="form-group">
              <label>Enter Registered Email</label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="email"
                  required
                  placeholder="alex@luxegold.com"
                  className="form-control"
                  style={{ paddingLeft: '2.5rem' }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            
            <button type="submit" disabled={loading} className="gold-btn" style={{ width: '100%', justifyContent: 'center' }}>
              {loading ? 'Checking availability...' : 'Request Password Reset'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
              <button type="button" onClick={() => setView('login')} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                Back to Login
              </button>
            </div>
          </form>
        )}

        {/* 4. OTP VIEW */}
        {view === 'otp' && (
          <form onSubmit={handleOtpSubmit}>
            <div className="form-group">
              <label>Enter 6-Digit OTP Code</label>
              <div style={{ position: 'relative' }}>
                <Key size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  required
                  maxLength="6"
                  placeholder="123456"
                  className="form-control"
                  style={{ paddingLeft: '2.5rem', letterSpacing: '8px', textAlign: 'center', fontWeight: 'bold', fontSize: '1.25rem' }}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
              </div>
              <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.5rem', textAlign: 'center' }}>
                A code was sent to your email. Enter 123456 to test immediately.
              </p>
            </div>

            <button type="submit" className="gold-btn" style={{ width: '100%', justifyContent: 'center' }}>
              Verify OTP
            </button>
          </form>
        )}

        {/* 5. RESET VIEW */}
        {view === 'reset' && (
          <form onSubmit={handleResetSubmit}>
            <div className="form-group">
              <label>Enter New Password</label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  className="form-control"
                  style={{ paddingLeft: '2.5rem' }}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="gold-btn" style={{ width: '100%', justifyContent: 'center' }}>
              Reset Password
            </button>
          </form>
        )}

      </div>
    </div>
  );
};

export default AuthPages;
