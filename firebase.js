import { initializeApp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDCOlWzKJ4i0tG7CW3zHLO7goYhhiCKJNU",
  authDomain: "idol-x-panel.firebaseapp.com",
  projectId: "idol-x-panel",
  storageBucket: "idol-x-panel.firebasestorage.app",
  messagingSenderId: "954325718299",
  appId: "1:954325718299:web:36fdd99793f703fafc6fbe",
  measurementId: "G-MDSBV1TXQD"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
// Single login system (21 Dec 2026, user order): session stays saved on
// this device (browserLocalPersistence) so one login works everywhere,
// bar bar login na. Google login also asks YouTube read-only scope in the
// SAME popup, so subscribe verify can finish inside that one login.
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch(e => console.warn("Auth persistence", e));
export const googleProvider = new GoogleAuthProvider(); // plain; login page adds YouTube scope for single-login verify

// This UID must match the admin UID in your Firestore and Storage rules.
export const ADMIN_UIDS = ["Ist1X9iNhra5kvkjTW9wm3pydOo2", "ayEntxEXAIdDOdNgkMQELc29TZk2"];
