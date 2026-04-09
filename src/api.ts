import { GoogleGenAI, Type } from "@google/genai";
import { MaintenanceTask, MaintenanceHistory, UserProfile } from './types';
import { 
  auth, 
  db, 
  storage,
  googleProvider, 
  signInWithPopup, 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  ref,
  uploadBytes,
  getDownloadURL
} from './firebase';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
  UPLOAD = 'upload',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(errInfo.error);
}

export const api = {
  auth: {
    loginWithGoogle: async (role: 'admin' | 'worker'): Promise<UserProfile> => {
      const path = 'users';
      try {
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;
        
        // Check if profile exists, if not create it
        let userDoc;
        try {
          userDoc = await getDoc(doc(db, 'users', user.uid));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
          throw error;
        }

        if (!userDoc.exists()) {
          const profile: UserProfile = {
            uid: user.uid,
            email: user.email!,
            displayName: user.displayName || undefined,
            photoURL: user.photoURL || undefined,
            role,
            createdAt: new Date().toISOString(),
          };
          try {
            await setDoc(doc(db, 'users', user.uid), profile);
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
          }
          return profile;
        }
        return userDoc.data() as UserProfile;
      } catch (error) {
        if (error instanceof Error && error.message.includes('permission')) {
          // Already handled or needs re-throwing
          throw error;
        }
        throw error;
      }
    },

    loginWithEmail: async (email: string, password: string): Promise<UserProfile> => {
      try {
        const result = await signInWithEmailAndPassword(auth, email, password);
        const user = result.user;
        let userDoc;
        try {
          userDoc = await getDoc(doc(db, 'users', user.uid));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
          throw error;
        }

        if (!userDoc.exists()) {
          throw new Error('User profile not found');
        }
        return userDoc.data() as UserProfile;
      } catch (error) {
        throw error;
      }
    },

    registerWithEmail: async (email: string, password: string, displayName: string, role: 'admin' | 'worker'): Promise<UserProfile> => {
      try {
        const result = await createUserWithEmailAndPassword(auth, email, password);
        const user = result.user;
        
        await updateProfile(user, { displayName });
        
        const profile: UserProfile = {
          uid: user.uid,
          email: user.email!,
          displayName,
          role,
          createdAt: new Date().toISOString(),
        };
        
        try {
          await setDoc(doc(db, 'users', user.uid), profile);
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
        }
        return profile;
      } catch (error) {
        throw error;
      }
    },

    logout: (): Promise<void> => auth.signOut(),

    me: (): Promise<UserProfile | null> => {
      return new Promise((resolve, reject) => {
        const unsubscribe = auth.onAuthStateChanged(async (user) => {
          unsubscribe();
          if (user) {
            try {
              const userDoc = await getDoc(doc(db, 'users', user.uid));
              if (userDoc.exists()) {
                resolve(userDoc.data() as UserProfile);
              } else {
                resolve(null);
              }
            } catch (error) {
              reject(error);
            }
          } else {
            resolve(null);
          }
        });
      });
    },

    updateProfile: async (uid: string, profile: Partial<UserProfile>): Promise<void> => {
      const path = `users/${uid}`;
      try {
        await updateDoc(doc(db, 'users', uid), profile);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
  },

  storage: {
    uploadFile: async (file: File, path: string): Promise<string> => {
      try {
        const storageRef = ref(storage, path);
        await uploadBytes(storageRef, file);
        const downloadURL = await getDownloadURL(storageRef);
        return downloadURL;
      } catch (error) {
        console.error('Error uploading file:', error);
        throw error;
      }
    },
  },

  ai: {
    verifyCertificate: async (base64Data: string, mimeType: string, type: 'degree' | 'experience'): Promise<{
      isValid: boolean;
      confidence: number;
      reason: string;
      extractedInfo: {
        name?: string;
        institution?: string;
        date?: string;
      };
    }> => {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        
        const prompt = `
          You are a professional document verification expert. 
          Analyze this ${type} certificate and determine if it appears authentic or potentially fake/tampered.
          
          Check for:
          1. Consistency in fonts and formatting.
          2. Presence of official seals, logos, or signatures.
          3. Logical consistency of dates and names.
          4. Any obvious signs of digital manipulation or "photoshopping".
          
          Extract the following information if visible:
          - Full Name of the recipient
          - Issuing Institution or Company
          - Date of issue
          
          Provide your analysis in a structured JSON format.
        `;

        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: {
            parts: [
              { inlineData: { data: base64Data, mimeType } },
              { text: prompt }
            ]
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isValid: { type: Type.BOOLEAN, description: "True if the document appears authentic." },
                confidence: { type: Type.NUMBER, description: "Confidence score from 0 to 1." },
                reason: { type: Type.STRING, description: "Detailed reason for the verdict." },
                extractedInfo: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    institution: { type: Type.STRING },
                    date: { type: Type.STRING }
                  }
                }
              },
              required: ["isValid", "confidence", "reason", "extractedInfo"]
            }
          }
        });

        const result = JSON.parse(response.text || '{}');
        return result;
      } catch (error) {
        console.error('AI Verification Error:', error);
        throw new Error('Failed to verify certificate using AI');
      }
    }
  },

  tasks: {
    list: (onUpdate: (tasks: MaintenanceTask[]) => void) => {
      const path = 'tasks';
      try {
        const q = query(collection(db, path));
        return onSnapshot(q, (snapshot) => {
          const tasks = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as MaintenanceTask));
          onUpdate(tasks);
        }, (error) => {
          handleFirestoreError(error, OperationType.LIST, path);
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },

    create: async (task: Omit<MaintenanceTask, 'id' | 'uid' | 'createdAt'>): Promise<{ id: string }> => {
      const path = 'tasks';
      try {
        if (!auth.currentUser) throw new Error('Not authenticated');
        const newTask = {
          ...task,
          uid: auth.currentUser.uid,
          createdAt: new Date().toISOString(),
        };
        const docRef = await addDoc(collection(db, path), newTask);
        return { id: docRef.id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
        throw error; // Ensure we throw if handleFirestoreError doesn't
      }
    },

    update: async (id: string, task: Partial<MaintenanceTask>): Promise<void> => {
      const path = `tasks/${id}`;
      try {
        await updateDoc(doc(db, 'tasks', id), task);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },

    delete: async (id: string): Promise<void> => {
      const path = `tasks/${id}`;
      try {
        await deleteDoc(doc(db, 'tasks', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
  },

  history: {
    list: (onUpdate: (history: MaintenanceHistory[]) => void) => {
      const path = 'history';
      try {
        const q = query(collection(db, path));
        return onSnapshot(q, (snapshot) => {
          const history = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as MaintenanceHistory));
          onUpdate(history);
        }, (error) => {
          handleFirestoreError(error, OperationType.LIST, path);
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },

    create: async (item: Omit<MaintenanceHistory, 'id' | 'uid' | 'completedBy'>): Promise<{ id: string }> => {
      const path = 'history';
      try {
        if (!auth.currentUser) throw new Error('Not authenticated');
        
        // Fetch current user profile to get display name and verification status
        const userDoc = await getDoc(doc(db, 'users', auth.currentUser.uid));
        const profile = userDoc.data() as UserProfile;

        if (profile.role === 'worker' && profile.verificationStatus !== 'verified') {
          throw new Error('Only verified workers can complete tasks.');
        }

        const newHistory = {
          ...item,
          uid: auth.currentUser.uid,
          completedBy: profile.displayName || profile.email,
          workerUid: auth.currentUser.uid,
          isVerifiedWorker: profile.verificationStatus === 'verified'
        };
        const docRef = await addDoc(collection(db, path), newHistory);
        return { id: docRef.id };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
        throw error;
      }
    },
  },
};
