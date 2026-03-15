import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { 
  UserCheck, 
  Search, 
  LayoutDashboard, 
  Info, 
  CheckCircle2, 
  UserMinus, 
  Download, 
  Trash2, 
  Users, 
  Calendar,
  LogOut,
  ChevronRight,
  Loader2,
  RefreshCw,
  Sparkles,
  Cloud
} from 'lucide-react';

/**
 * GOOGLE SCRIPT INTEGRATION & CLOUD SYNC
 * Roster API: Google Sheets Web App
 * Real-time Sync: Cloud Database integration
 */
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxYp3d4n0y6iUpy-t1GLEbSWoazhIKrzvbshKMSSJGxih8grwTu3zQp9kqBm7wVek6B/exec';

// FIREBASE SETUP (Runs outside component to prevent re-initialization)
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

const App = () => {
  const [user, setUser] = useState(null);
  const [view, setView] = useState('student'); // 'student' | 'admin'
  const [studentsData, setStudentsData] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [status, setStatus] = useState({ type: 'info', message: 'Connecting to Cloud...' });

  // 1. Initialize Authentication
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth Error:", err);
      }
    };
    initAuth();
    
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  // 2. Fetch Roster from Google Sheets
  const fetchStudents = async () => {
    setLoading(true);
    setStatus({ type: 'info', message: 'Syncing roster from Google Sheets...' });
    try {
      const response = await fetch(GOOGLE_SCRIPT_URL);
      let rawData = await response.json();
      let data = Array.isArray(rawData) ? rawData : (rawData.data || rawData.records || []);
      const uniqueMap = new Map();

      if (!Array.isArray(data)) throw new Error("Invalid data format");

      data.forEach((item, index) => {
        let roll = item.roll_number || item.rollNumber || "N/A";
        let name = item.name || item.Name || "Unknown Student";
        let email = item.email || item.Email || "N/A";
        let branch = item.branch || item.Branch || "N/A";
        let college = item.college || item.College || "N/A";
        let year = item.year || item.Year || "N/A";
        let regId = item.registration_id || item.id || `STU-${index}`;

        regId = String(regId).trim();
        roll = String(roll).trim();
        name = name ? String(name).trim() : "Unknown Student";

        if (regId.toLowerCase() === 'registration_id' || name.toLowerCase() === 'name') return;

        const student = {
          id: regId,
          name,
          rollNumber: roll,
          branch,
          college,
          year,
          email
        };

        if (roll && roll !== "" && roll !== "N/A") {
          uniqueMap.set(roll, student);
        }
      });

      const mapped = Array.from(uniqueMap.values());
      setStudentsData(mapped);
      
      if (mapped.length > 0) {
        setStatus({ type: 'info', message: `Roster loaded. Real-time sync is active.` });
      }
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', message: 'Failed to fetch roster from Sheets.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  // 3. Listen to Live Attendance Data across all devices
  useEffect(() => {
    if (!user) return;

    const attendanceRef = collection(db, 'artifacts', appId, 'public', 'data', 'attendance');
    const unsubscribe = onSnapshot(attendanceRef, (snapshot) => {
      const liveRecords = [];
      snapshot.forEach((doc) => {
        liveRecords.push(doc.data());
      });
      setAttendanceRecords(liveRecords);
    }, (error) => {
      console.error("Cloud Sync error:", error);
    });

    return () => unsubscribe();
  }, [user]);

  // Search Filter
  const filteredStudents = useMemo(() => {
    if (!searchQuery) return [];
    return studentsData.filter(s => 
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
      s.rollNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.id.toLowerCase().includes(searchQuery.toLowerCase())
    ).slice(0, 5);
  }, [searchQuery, studentsData]);

  // Handle Mark Present / Absent globally
  const toggleAttendance = async (student) => {
    if (!user) {
      setStatus({ type: 'error', message: 'Not connected to cloud yet. Please wait.'});
      return;
    }

    const isPresent = attendanceRecords.some(r => r.rollNumber === student.rollNumber);
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'attendance', student.rollNumber);
    
    try {
      if (isPresent) {
        await deleteDoc(docRef); // Removes from everywhere
        setStatus({ type: 'error', message: `Cloud: ${student.name} marked absent.` });
      } else {
        const record = { ...student, timestamp: new Date().toISOString(), markedBy: user.uid };
        await setDoc(docRef, record); // Pushes to everywhere
        setStatus({ type: 'success', message: `Cloud: ${student.name} marked present.` });
      }
    } catch (err) {
      console.error(err);
      setStatus({ type: 'error', message: 'Failed to sync with cloud database.' });
    }
    
    setSearchQuery('');
    setTimeout(() => setStatus({ type: 'info', message: 'Live Cloud Sync Active' }), 3000);
  };

  const exportCSV = () => {
    const headers = "Registration ID,Name,Roll Number,Branch,College,Year,Log Time";
    const rows = attendanceRecords.map(r => 
      `"${r.id}","${r.name}","${r.rollNumber}","${r.branch}","${r.college}","${r.year}","${new Date(r.timestamp || Date.now()).toLocaleTimeString()}"`
    );
    const blob = new Blob([headers + "\n" + rows.join("\n")], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Live_Attendance_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  return (
    <div className="app-container">
      <style>{`
        :root {
          --bg-main: #0a0a0c;
          --bg-card: #141417;
          --bg-hover: #1c1c21;
          --text-primary: #ffffff;
          --text-secondary: #94a3b8;
          --primary-blue: #8b5cf6; 
          --success-green: #10b981;
          --error-red: #f43f5e;
          --border-color: rgba(255, 255, 255, 0.05);
          --font-sans: 'Inter', -apple-system, sans-serif;
        }

        .app-container { min-height: 100vh; background-color: var(--bg-main); color: var(--text-secondary); font-family: var(--font-sans); padding-top: 80px; padding-bottom: 40px; }
        .navbar { position: fixed; top: 0; left: 0; right: 0; height: 72px; background-color: rgba(10, 10, 12, 0.8); backdrop-filter: blur(12px); border-bottom: 1px solid var(--border-color); display: flex; align-items: center; justify-content: space-between; padding: 0 24px; z-index: 1000; }
        .logo-section { display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 1.25rem; color: var(--text-primary); }
        .logo-icon { width: 36px; height: 36px; background: linear-gradient(135deg, #8b5cf6, #3b82f6); border-radius: 10px; display: flex; align-items: center; justify-content: center; }
        .view-switcher { background-color: rgba(255, 255, 255, 0.05); padding: 4px; border-radius: 12px; display: flex; gap: 4px; }
        .nav-btn { padding: 8px 16px; border: none; background: transparent; color: var(--text-secondary); font-weight: 600; font-size: 0.875rem; cursor: pointer; border-radius: 8px; transition: all 0.2s ease; display: flex; align-items: center; gap: 8px; }
        .nav-btn.active { background-color: var(--primary-blue); color: white; }
        .main-wrapper { max-width: 1200px; margin: 0 auto; padding: 32px 16px; }
        .student-portal { max-width: 600px; margin: 0 auto; animation: slideIn 0.5s ease; }
        .header-section { text-align: center; margin-bottom: 32px; }
        .header-section h1 { font-size: 2.5rem; font-weight: 900; color: var(--text-primary); margin-bottom: 8px; }
        .status-bar { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-radius: 16px; border: 1px solid transparent; margin-bottom: 32px; font-size: 0.875rem; font-weight: 700; }
        .status-info { background: rgba(139, 92, 246, 0.1); border-color: rgba(139, 92, 246, 0.2); color: #a78bfa; }
        .status-success { background: rgba(16, 185, 129, 0.1); border-color: rgba(16, 185, 129, 0.2); color: var(--success-green); }
        .status-error { background: rgba(244, 63, 94, 0.1); border-color: rgba(244, 63, 94, 0.2); color: var(--error-red); }
        .search-container { background-color: var(--bg-card); border: 1px solid var(--border-color); border-radius: 24px; padding: 8px; position: relative; margin-bottom: 24px; }
        .search-input-group { display: flex; align-items: center; padding: 0 16px; }
        .search-icon { color: #64748b; margin-right: 12px; }
        .search-input { width: 100%; background: transparent; border: none; padding: 18px 0; font-size: 1.125rem; color: white; outline: none; }
        .loading-line { position: absolute; bottom: 0; left: 0; height: 2px; width: 100%; background: rgba(139, 92, 246, 0.2); }
        .loading-line-inner { height: 100%; background: var(--primary-blue); width: 33%; animation: loading 1.5s infinite linear; }
        .results-list { display: flex; flex-direction: column; gap: 12px; }
        .student-item { width: 100%; display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; background-color: var(--bg-card); border: 1px solid var(--border-color); border-radius: 16px; cursor: pointer; transition: all 0.2s ease; }
        .student-item:hover { border-color: rgba(139, 92, 246, 0.3); background-color: var(--bg-hover); }
        .student-item.present { background-color: rgba(16, 185, 129, 0.05); border-color: rgba(16, 185, 129, 0.1); }
        .student-avatar { width: 52px; height: 52px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-weight: 900; }
        .avatar-blue { background: rgba(139, 92, 246, 0.2); color: #a78bfa; }
        .avatar-green { background: rgba(16, 185, 129, 0.2); color: var(--success-green); }
        .student-meta h4 { color: white; margin: 0; display: flex; align-items: center; gap: 8px; }
        .present-tag { font-size: 10px; padding: 2px 8px; background: rgba(16, 185, 129, 0.1); color: var(--success-green); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 100px; text-transform: uppercase; }
        .admin-dashboard { animation: fadeIn 0.7s ease; }
        .bento-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; margin-bottom: 40px; }
        .stat-card { padding: 40px; border-radius: 24px; position: relative; overflow: hidden; }
        .primary-stat { background: linear-gradient(135deg, #8b5cf6, #3b82f6); color: white; }
        .secondary-stat { background-color: var(--bg-card); border: 1px solid var(--border-color); }
        .stat-icon-bg { position: absolute; right: -20px; top: -20px; width: 160px; height: 160px; opacity: 0.1; transform: rotate(15deg); }
        .stat-value { font-size: 4.5rem; font-weight: 900; line-height: 1; margin: 12px 0; }
        .btn-refresh { background: rgba(255,255,255,0.1); border: none; color: white; padding: 8px; border-radius: 8px; cursor: pointer; display: flex; align-items: center; gap: 4px; font-size: 0.75rem; font-weight: 700; transition: all 0.2s; }
        .btn-refresh:hover { background: rgba(255,255,255,0.2); }
        .action-card { background-color: var(--bg-card); border: 1px solid var(--border-color); padding: 32px; display: flex; flex-direction: column; gap: 12px; }
        .btn-action { width: 100%; padding: 16px; border-radius: 16px; border: 1px solid var(--border-color); background: rgba(255, 255, 255, 0.05); color: white; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 12px; }
        .table-section { background-color: var(--bg-card); border: 1px solid var(--border-color); border-radius: 32px; overflow: hidden; }
        .table-header { padding: 32px 40px; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; }
        table { width: 100%; border-collapse: collapse; text-align: left; }
        th { padding: 24px 40px; font-size: 0.75rem; text-transform: uppercase; color: var(--text-secondary); background: rgba(255, 255, 255, 0.02); }
        td { padding: 24px 40px; border-bottom: 1px solid var(--border-color); color: var(--text-primary); }
        .roll-badge { background: rgba(139, 92, 246, 0.1); color: #a78bfa; padding: 4px 10px; border-radius: 8px; font-family: monospace; font-weight: 700; }
        .sync-badge { background: rgba(16, 185, 129, 0.1); color: var(--success-green); padding: 4px 12px; border-radius: 6px; font-size: 10px; font-weight: 900; text-transform: uppercase; border: 1px solid rgba(16, 185, 129, 0.2); display: flex; align-items: center; gap: 4px;}

        @keyframes loading { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      <nav className="navbar">
        <div className="logo-section">
          <div className="logo-icon"><Sparkles size={20} color="white" /></div>
          UniTrack
        </div>
        <div className="view-switcher">
          <button onClick={() => setView('student')} className={`nav-btn ${view === 'student' ? 'active' : ''}`}><Search size={16} /> <span>Inspect</span></button>
          <button onClick={() => setView('admin')} className={`nav-btn ${view === 'admin' ? 'active' : ''}`}><LayoutDashboard size={16} /> <span>Analytics</span></button>
        </div>
      </nav>

      <main className="main-wrapper">
        {view === 'student' ? (
          <div className="student-portal">
            <div className="header-section">
              <div style={{display:'flex', justifyContent:'center', alignItems: 'center', gap: '12px', marginBottom: '10px'}}>
                <button onClick={fetchStudents} className="btn-refresh" disabled={loading}>
                  <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh Roster
                </button>
                <span className="sync-badge"><Cloud size={12}/> Live Cloud Sync</span>
              </div>
              <h1>Get Creative with AI</h1>
              <p>Collaborative Attendance Tracker</p>
            </div>

            <div className={`status-bar status-${status.type}`}>
              {status.type === 'success' ? <CheckCircle2 size={20} /> : <Info size={20} />}
              <p>{status.message}</p>
            </div>

            <div className="search-container">
              <div className="search-input-group">
                <Search className="search-icon" size={24} />
                <input type="text" placeholder="Search by name, roll number, or reg ID..." className="search-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} autoFocus />
              </div>
              {loading && <div className="loading-line"><div className="loading-line-inner"></div></div>}
            </div>

            <div className="results-list">
              {filteredStudents.map(student => {
                const isPresent = attendanceRecords.some(r => r.rollNumber === student.rollNumber);
                return (
                  <div key={student.rollNumber} className={`student-item ${isPresent ? 'present' : ''}`} onClick={() => toggleAttendance(student)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                      <div className={`student-avatar ${isPresent ? 'avatar-green' : 'avatar-blue'}`}>{student.name.charAt(0)}</div>
                      <div className="student-meta">
                        <h4>{student.name} {isPresent && <span className="present-tag">Present</span>}</h4>
                        <div style={{ fontSize: '13px', fontWeight: 500 }}>{student.rollNumber} • {student.branch} • {student.college} • {student.year}</div>
                        <div style={{ fontSize: '11px', opacity: 0.6, marginTop: '2px' }}>ID: {student.id}</div>
                      </div>
                    </div>
                    <div style={{ padding: '12px', borderRadius: '16px', color: isPresent ? '#10b981' : '#8b5cf6', background: isPresent ? 'rgba(16, 185, 129, 0.1)' : 'rgba(139, 92, 246, 0.1)' }}>
                      {isPresent ? <CheckCircle2 size={22} /> : <UserCheck size={22} />}
                    </div>
                  </div>
                );
              })}
              {searchQuery && filteredStudents.length === 0 && !loading && (
                <div style={{ textAlign: 'center', padding: '48px 0', fontWeight: 600 }}>No record found for "{searchQuery}".</div>
              )}
            </div>
          </div>
        ) : (
          <div className="admin-dashboard">
            <div className="bento-grid">
              <div className="stat-card primary-stat">
                <Users className="stat-icon-bg" />
                <p style={{ fontWeight: 800, textTransform: 'uppercase', fontSize: '12px' }}>Present Today</p>
                <h3 className="stat-value">{attendanceRecords.length}</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', opacity: 0.8 }}><Cloud size={16} /> Shared across all devices</div>
              </div>
              <div className="stat-card secondary-stat">
                <p style={{ fontWeight: 800, textTransform: 'uppercase', fontSize: '12px' }}>Registered Students</p>
                <h3 className="stat-value" style={{ color: 'white' }}>{studentsData.length}</h3>
                <p style={{ fontSize: '14px', color: '#475569' }}>Total records fetched from API</p>
              </div>
              <div className="stat-card action-card">
                <button onClick={exportCSV} className="btn-action"><Download size={20} /> Download Log</button>
              </div>
            </div>

            <div className="table-section">
              <div className="table-header">
                <div>
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'white' }}>Live Feed</h2>
                  <p style={{ fontSize: '14px', fontWeight: 600 }}>Real-time collaborative updates</p>
                </div>
                <div style={{ background: 'rgba(139,92,246,0.1)', color: '#a78bfa', padding: '10px 20px', borderRadius: '12px', fontWeight: 700 }}>
                  <Calendar size={18} style={{ marginRight: '8px', verticalAlign: 'middle' }} /> {new Date().toDateString()}
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Profile</th>
                      <th>Roll Number</th>
                      <th>Department</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentsData.length > 0 ? studentsData.slice().map(record => {
                      const isPresent = attendanceRecords.some(r => r.rollNumber === record.rollNumber);
                      return (
                        <tr key={record.rollNumber}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                              <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.1)', color: '#a78bfa', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{record.name.charAt(0)}</div>
                              <div>
                                <div style={{ fontWeight: 800, color: 'white' }}>{record.name}</div>
                                <div style={{ fontSize: '10px', fontWeight: 700, opacity: 0.5 }}>{record.college}</div>
                              </div>
                            </div>
                          </td>
                          <td><span className="roll-badge">{record.rollNumber}</span></td>
                          <td>
                            <div style={{ fontWeight: 700 }}>{record.branch}</div>
                            <div style={{ fontSize: '12px', opacity: 0.5 }}>{record.year}</div>
                          </td>
                          <td>
                            {isPresent ? 
                              <span style={{ color: '#10b981', fontWeight: 800, textTransform: 'uppercase', fontSize: '10px', display: 'flex', alignItems:'center', gap: '4px' }}><CheckCircle2 size={12}/> Present</span> : 
                              <span style={{ color: '#475569', fontWeight: 800, textTransform: 'uppercase', fontSize: '10px' }}>Not Marked</span>
                            }
                          </td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan="4" style={{ padding: '100px 0', textAlign: 'center', fontWeight: 800 }}>{loading ? <Loader2 size={32} className="animate-spin mx-auto opacity-20" /> : "The database appears to be empty."}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
