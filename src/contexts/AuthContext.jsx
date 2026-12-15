import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
          const profile = snap.exists() ? snap.data() : null;
          setUser(profile?.ativo !== false ? firebaseUser : null);
          setUserProfile(profile?.ativo !== false ? profile : null);
        } else {
          setUser(null); setUserProfile(null);
        }
      } catch {
        setUser(null); setUserProfile(null);
      } finally {
        setLoading(false);
      }
    });
  }, []);

  return (
    <AuthContext.Provider value={{
      user, userProfile, loading,
      login: (e, p) => signInWithEmailAndPassword(auth, e, p),
      logout: () => signOut(auth),
      isCoordenacao: userProfile?.role === 'coordenacao'
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
