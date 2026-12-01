'use strict';
/* Local-first: IndexedDB ist die Quelle, Firebase gleicht ab */
const Store={items:new Map(),db:null,onchange:()=>{},
  async open(){
    this.db=await new Promise((ok,no)=>{const r=indexedDB.open('avdija-zeit',1);r.onupgradeneeded=()=>r.result.createObjectStore('items',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    const all=await new Promise((ok,no)=>{const r=this.db.transaction('items').objectStore('items').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    all.forEach(i=>this.items.set(i.id,i));
  },
  write(i){return new Promise((ok,no)=>{const t=this.db.transaction('items','readwrite');t.objectStore('items').put(i);t.oncomplete=()=>{this.items.set(i.id,i);ok()};t.onerror=t.onabort=()=>no(t.error)})},
  get(id){return this.items.get(id)?.data},
  all(kind){return [...this.items.values()].filter(i=>i.kind===kind).map(i=>i.data)},
  async put(kind,id,data){const old=this.items.get(id);await this.write({id,kind,data,updatedAt:Math.max(Date.now(),(old?.updatedAt||0)+1),dirty:true});Sync.push()},
  /* Eingehende Daten: neuere gewinnen, unterschriebene Protokolle werden nie überschrieben */
  async merge(r){
    const l=this.items.get(r.id);
    if(l&&(l.kind==='protocol'||l.updatedAt>=r.updatedAt))return false;
    await this.write({id:r.id,kind:r.kind,data:r.data,updatedAt:r.updatedAt,dirty:!!r.dirty});return true;
  }
};
const Sync={fb:null,user:null,state:'Lokal (Firebase nicht eingerichtet)',busy:false,conflict:null,again:false,unsub:null,
  set(s){this.state=s;const e=document.getElementById('syncState');if(e)e.textContent=s},
  async init(){
    if(!window.FIREBASE_CONFIG)return this.set(this.state);
    try{
      const base='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
      const [a,au,fs]=await Promise.all(['app','auth','firestore'].map(n=>import(base+n+'.js')));
      const app=a.initializeApp(window.FIREBASE_CONFIG);
      this.fb={au,fs,auth:au.getAuth(app),db:fs.getFirestore(app)};
      await new Promise(done=>au.onAuthStateChanged(this.fb.auth,u=>{this.user=u;this.listen();done()}));
    }catch(e){console.warn(e);this.set('Offline – Daten werden lokal gespeichert')}
  },
  listen(){
    this.unsub?.();this.unsub=null;
    if(!this.user)return this.set('Nicht angemeldet – nur lokal');
    const {fs,db}=this.fb;
    this.unsub=fs.onSnapshot(fs.collection(db,'users',this.user.uid,'items'),{includeMetadataChanges:true},async snap=>{
      let changed=false;for(const c of snap.docChanges()){if(c.type==='removed'||c.doc.metadata.hasPendingWrites)continue;const d=c.doc.data();changed=await Store.merge({id:c.doc.id,kind:d.kind,updatedAt:d.updatedAt,data:JSON.parse(d.json)})||changed}
      if(!snap.metadata.fromCache){this.set('Synchronisiert');this.push()}
      if(changed)Store.onchange();
    },e=>this.set('Sync-Fehler: '+e.code));
  },
  async push(){
    if(!this.user)return;if(this.busy){this.again=true;return}this.busy=true;
    const {fs,db}=this.fb;let failed=0;
    for(const i of [...Store.items.values()].filter(i=>i.dirty)){
      try{
        const ref=fs.doc(db,'users',this.user.uid,'items',i.id);
        const remote=await fs.runTransaction(db,async t=>{const s=await t.get(ref);
          if(s.exists()&&(i.kind==='protocol'||s.data().updatedAt>=i.updatedAt))return s.data();
          t.set(ref,{kind:i.kind,updatedAt:i.updatedAt,json:JSON.stringify(i.data)});return null});
        if(Store.items.get(i.id)!==i)continue;
        /* Gleiche Protokollnummer mit anderem Inhalt: lokal behalten und melden */
        if(remote&&i.kind==='protocol'&&JSON.parse(remote.json).hash!==i.data.hash){failed++;this.conflict=i.id;continue}
        if(remote){await Store.write({id:i.id,kind:remote.kind,updatedAt:remote.updatedAt,data:JSON.parse(remote.json),dirty:false});Store.onchange()}
        else await Store.write({...i,dirty:false});
      }catch(e){console.warn(e);failed++}
    }
    this.busy=false;
    this.set(this.conflict?'Konflikt: Protokollnummer '+this.conflict+' doppelt (Gerätekürzel prüfen)':failed?failed+' Eintrag/Einträge noch nicht synchronisiert':'Synchronisiert');
    if(this.again){this.again=false;this.push()}
  },
  async login(mail,pw){if(!this.fb)throw new Error('Firebase ist nicht eingerichtet oder du bist offline.');await this.fb.au.signInWithEmailAndPassword(this.fb.auth,mail,pw)},
  logout(){return this.fb.au.signOut(this.fb.auth)}
};
addEventListener('online',()=>Sync.push());setInterval(()=>Sync.push(),60000);
