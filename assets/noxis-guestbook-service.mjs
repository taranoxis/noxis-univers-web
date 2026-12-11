import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {initializeAppCheck, ReCaptchaEnterpriseProvider} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app-check.js';
import {
  createUserWithEmailAndPassword, EmailAuthProvider, getAuth, linkWithCredential,
  sendEmailVerification, sendPasswordResetEmail, signInAnonymously, signInWithEmailAndPassword, signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  collection, doc, getDoc, getDocs, getFirestore, limit, orderBy, query,
  serverTimestamp, where, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
export function connectGuestbook(firebaseConfig, publicAppCheckSiteKey) {
  if (!firebaseConfig?.projectId || !publicAppCheckSiteKey) throw new Error('Production configuration is missing');
  const app = initializeApp(firebaseConfig, 'noxis-guestbook');
  initializeAppCheck(app, {provider:new ReCaptchaEnterpriseProvider(publicAppCheckSiteKey),isTokenAutoRefreshEnabled:true});
  const auth = getAuth(app), db = getFirestore(app);
  const documents = async q => (await getDocs(q)).docs.map(d=>({...d.data(),id:d.id}));
  const queue = collection(db,'guestbookQueue'), publicEntries = collection(db,'guestbookPublic');
  async function current() { await auth.authStateReady(); return auth.currentUser; }
  async function refreshVerified(user) {
    await user.reload();
    await user.getIdToken(true);
    return user.emailVerified;
  }
  return {
    current,
    async register(email,password) {
      const guest=await current();
      const cred=guest?.isAnonymous
        ? await linkWithCredential(guest,EmailAuthProvider.credential(email,password))
        : await createUserWithEmailAndPassword(auth,email,password);
      await sendEmailVerification(cred.user);
    },
    signIn:(email,password)=>signInWithEmailAndPassword(auth,email,password),
    signOut:()=>signOut(auth),
    resetPassword:email=>sendPasswordResetEmail(auth,email),
    async submit(alias,message) {
      alias=alias.trim(); message=message.trim();
      if (!alias || alias.length>40 || message.length<3 || message.length>600) throw new Error('Invalid message');
      const user=(await current()) ?? (await signInAnonymously(auth)).user;
      if (!user.isAnonymous && !await refreshVerified(user)) throw new Error('Confirm your email first');
      const ref=doc(queue), batch=writeBatch(db);
      batch.set(ref,{alias,message,authorUid:user.uid,submittedAt:serverTimestamp(),status:'pending'});
      batch.set(doc(db,'guestbookLimits',user.uid),{lastAt:serverTimestamp(),lastId:ref.id});
      await batch.commit();
    },
    publicMessages:()=>documents(query(publicEntries,orderBy('publishedAt','desc'),limit(30))),
    async myMessages() {
      const user=await current();
      if (!user || user.isAnonymous || !await refreshVerified(user)) return [];
      return documents(query(queue,where('authorUid','==',user.uid),limit(30)));
    },
    async isModerator() {
      const user=await current();
      return !!user && !user.isAnonymous && await refreshVerified(user) && (await getDoc(doc(db,'guestbookModerators',user.uid))).exists();
    },
    reviewQueue:()=>documents(query(queue,where('status','==','pending'),limit(30))),
    async moderate(entry,approve) {
      const batch=writeBatch(db);
      batch.update(doc(queue,entry.id),{status:approve?'approved':'rejected'});
      if (approve) batch.set(doc(publicEntries,entry.id),{alias:entry.alias,message:entry.message,publishedAt:serverTimestamp()});
      await batch.commit();
    },
  };
}

export default connectGuestbook({
  apiKey:'AIzaSyA5zwmEMpJ3X_GyQR9-n2yL_v5GXeaXQDM',
  authDomain:'noxis-guestbook.firebaseapp.com',
  projectId:'noxis-guestbook',
  appId:'1:1012559858228:web:3b3f796a91c061c10a1861'
}, '6LcyFEUuAAAAACg7Fvm8mzhbh_QBBLtTNMPvYjHu');
