(()=>{
  if(window.AN) return;
  const config=window.AN_SUPABASE;
  if(!config||!window.supabase){
    console.error('Aponar Nihon auth: Supabase config is unavailable.');
    return;
  }

  const sb=window.supabase.createClient(config.url,config.key,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
  });

  const PROD_ORIGIN='https://app.aponar-nihon.workers.dev';
  const CALLBACK_PATH='/auth-callback.html';
  const RESET_PATH='/reset-password.html';
  const OTP_TYPES=new Set(['signup','invite','magiclink','recovery','email_change','email']);
  const clean=v=>typeof v==='string'?v.trim():v;

  const appOrigin=()=>{
    const host=(location.hostname||'').toLowerCase();
    if(location.protocol==='file:') return PROD_ORIGIN;
    if(host==='localhost'||host==='127.0.0.1'||host==='0.0.0.0'||host==='[::1]') return location.origin;
    return location.origin||PROD_ORIGIN;
  };

  const safeNext=(value,fallback='/profile.html')=>{
    try{
      const raw=clean(value||'');
      if(!raw||raw.startsWith('//')) return fallback;
      const url=new URL(raw,appOrigin());
      if(url.origin!==appOrigin()) return fallback;
      return `${url.pathname}${url.search}${url.hash}`;
    }catch(_){return fallback;}
  };

  // Auth emails/OAuth always return to the canonical production origin.
  // Supabase Auth > URL Configuration must allow this callback URL.
  const callbackUrl=()=>new URL(CALLBACK_PATH,PROD_ORIGIN).toString();
  const resetUrl=()=>new URL(RESET_PATH,PROD_ORIGIN).toString();

  const storage={
    set(key,value){try{localStorage.setItem(key,value)}catch(_){ }},
    get(key){try{return localStorage.getItem(key)||''}catch(_){return ''}},
    remove(key){try{localStorage.removeItem(key)}catch(_){ }}
  };

  const T=(s)=>window.AponarAppT?window.AponarAppT(s):s;
  async function getSession(){
    const {data,error}=await sb.auth.getSession();
    if(error) throw error;
    return data.session||null;
  }

  async function getProfile(){
    const s=await getSession();
    if(!s) return null;
    const {data,error}=await sb.from('profiles').select('*').eq('id',s.user.id).maybeSingle();
    if(error) throw error;
    return data||null;
  }

  async function ensureProfile(){
    const s=await getSession();
    if(!s) return null;
    const existing=await getProfile();
    if(existing) return existing;
    const meta=s.user.user_metadata||{};
    const row={
      id:s.user.id,
      email:s.user.email||null,
      full_name:clean(meta.full_name||meta.name||''),
      avatar_url:clean(meta.avatar_url||meta.picture||''),
      jlpt_target:clean(meta.jlpt_target||'N5'),
      last_active_at:new Date().toISOString(),
      updated_at:new Date().toISOString()
    };
    const {data,error}=await sb.from('profiles').upsert(row,{onConflict:'id'}).select('*').single();
    if(error) throw error;
    return data;
  }

  function homeAfterAuth(profile){
    if (!profile || profile.onboarding_completed === false ||
        (profile.onboarding_completed === true && !profile.active_mode)) {
      return '/onboarding.html';
    }
    const language = window.AponarI18n?.normalizeLanguage(profile.preferred_language);
    if (language && !storage.get('aponarNihonLanguage')) storage.set('aponarNihonLanguage', language);
    return '/';
  }

  async function updateProfile(values={}){
    const s=await getSession();
    if(!s) throw new Error('Login required');
    const allowed=['full_name','school','nationality','jlpt_target','study_goal','avatar_url','phone','city','preferred_language','daily_study_minutes','bio'];
    const row={};
    for(const key of allowed){
      if(Object.prototype.hasOwnProperty.call(values,key)){
        row[key]=typeof values[key]==='string'?values[key].trim():values[key];
      }
    }
    row.updated_at=new Date().toISOString();
    row.last_active_at=new Date().toISOString();
    const {data,error}=await sb.from('profiles').update(row).eq('id',s.user.id).select('*').single();
    if(error) throw error;
    window.dispatchEvent(new CustomEvent('an-profile-updated',{detail:data}));
    return data;
  }

  async function signInGoogle(){
    const {data,error}=await sb.auth.signInWithOAuth({
      provider:'google',
      options:{redirectTo:callbackUrl()}
    });
    if(error) throw error;
    return data;
  }

  async function signInPassword(email,password){
    const {data,error}=await sb.auth.signInWithPassword({email:clean(email),password});
    if(error) throw error;
    return data;
  }

  async function signUpEmail({email,password,full_name,jlpt_target='N5'}){
    const normalizedEmail=clean(email);
    const {data,error}=await sb.auth.signUp({
      email:normalizedEmail,
      password,
      options:{
        emailRedirectTo:callbackUrl(),
        data:{full_name:clean(full_name||''),jlpt_target:clean(jlpt_target||'N5')}
      }
    });
    if(error) throw error;
    if(!data.session) storage.set('an_pending_verify_email',normalizedEmail);
    return data;
  }

  async function resendSignupEmail(email){
    const normalizedEmail=clean(email||storage.get('an_pending_verify_email'));
    if(!normalizedEmail) throw new Error(T('Verification email address পাওয়া যায়নি।'));
    const {data,error}=await sb.auth.resend({
      type:'signup',
      email:normalizedEmail,
      options:{emailRedirectTo:callbackUrl()}
    });
    if(error) throw error;
    storage.set('an_pending_verify_email',normalizedEmail);
    return data;
  }

  async function requestPasswordReset(email){
    const normalizedEmail=clean(email);
    if(!normalizedEmail) throw new Error(T('Email দিন।'));
    const {data,error}=await sb.auth.resetPasswordForEmail(normalizedEmail,{
      redirectTo:resetUrl()
    });
    if(error) throw error;
    return data;
  }

  async function updatePassword(password){
    const {data,error}=await sb.auth.updateUser({password});
    if(error) throw error;
    return data;
  }

  function safeDecode(value){
    try{return decodeURIComponent(String(value||'').replace(/\+/g,' '));}
    catch(_){return String(value||'Authentication failed');}
  }

  function authUrlError(){
    const query=new URLSearchParams(location.search);
    const hash=new URLSearchParams((location.hash||'').replace(/^#/,''));
    const code=query.get('error_code')||hash.get('error_code')||query.get('error')||hash.get('error');
    const description=query.get('error_description')||hash.get('error_description');
    if(!code&&!description) return null;
    const err=new Error(safeDecode(description||code||'Authentication failed'));
    err.code=code||'auth_redirect_error';
    return err;
  }

  async function waitForSession(timeoutMs=4500){
    const existing=await getSession();
    if(existing) return existing;
    return await new Promise(resolve=>{
      let done=false;
      let timer=null;
      let subscription=null;
      const finish=session=>{
        if(done) return;
        done=true;
        if(timer) clearTimeout(timer);
        subscription?.unsubscribe?.();
        resolve(session||null);
      };
      const authChange=sb.auth.onAuthStateChange((_event,session)=>{if(session) finish(session);});
      subscription=authChange?.data?.subscription||null;
      timer=setTimeout(async()=>{
        try{finish(await getSession());}catch(_){finish(null);}
      },timeoutMs);
    });
  }

  function cleanAuthUrl(){
    try{
      const url=new URL(location.href);
      ['code','token_hash','type','error','error_code','error_description'].forEach(key=>url.searchParams.delete(key));
      url.hash='';
      const next=`${url.pathname}${url.search}`;
      history.replaceState(null,'',next||CALLBACK_PATH);
    }catch(_){ }
  }

  async function completeAuthRedirect(){
    const redirectError=authUrlError();
    if(redirectError) throw redirectError;

    const url=new URL(location.href);
    const query=url.searchParams;
    const hash=new URLSearchParams((url.hash||'').replace(/^#/,''));
    let session=await getSession();

    // Supports custom Supabase confirmation templates that send TokenHash directly.
    const tokenHash=query.get('token_hash');
    const rawType=(query.get('type')||'email').toLowerCase();
    if(!session&&tokenHash){
      const type=OTP_TYPES.has(rawType)?rawType:'email';
      const {data,error}=await sb.auth.verifyOtp({token_hash:tokenHash,type});
      if(error) throw error;
      session=data.session||null;
    }

    // Supports PKCE callbacks. detectSessionInUrl may already consume the code,
    // so only exchange it when a session has not appeared yet.
    const code=query.get('code');
    if(!session&&code){
      const {data,error}=await sb.auth.exchangeCodeForSession(code);
      if(error){
        session=await waitForSession(1800);
        if(!session) throw error;
      }else{
        session=data.session||null;
      }
    }

    // Supports the classic implicit-flow confirmation URL.
    if(!session){
      const access_token=hash.get('access_token');
      const refresh_token=hash.get('refresh_token');
      if(access_token&&refresh_token){
        const {data,error}=await sb.auth.setSession({access_token,refresh_token});
        if(error) throw error;
        session=data.session||null;
      }
    }

    if(!session) session=await waitForSession(4500);
    if(!session) throw new Error(T('Verification linkটি invalid বা expire হয়ে গেছে। নতুন verification email পাঠান।'));

    // Email verification itself must not be reported as failed just because
    // profile initialization is temporarily unavailable.
    let profile;
    try{profile=await ensureProfile();}
    catch(error){console.warn('Aponar Nihon profile initialization deferred:',error);}

    storage.remove('an_pending_verify_email');
    cleanAuthUrl();
    return {session,next:homeAfterAuth(profile)};
  }

  async function logout(){
    const {error}=await sb.auth.signOut();
    if(error) throw error;
    location.replace('/');
  }

  async function log(event,meta={}){
    const s=await getSession();
    if(!s) return;
    try{
      const module=meta.module||location.pathname.replace(/^\//,'').replace(/\.html$/,'')||'home';
      const item_key=meta.item_key||location.hash.replace(/^#/,'')||'';
      const {error}=await sb.from('activity_events').insert({
        user_id:s.user.id,
        event_type:event,
        page:location.pathname,
        metadata:{...meta,module,item_key,url:location.pathname+location.search+location.hash}
      });
      if(error) throw error;
      await sb.rpc('touch_profile_activity');
    }catch(e){console.warn('activity log',e);}
  }

  async function progress(module,item_key,progressValue=0,score=null,metadata={},options={}){
    const s=await getSession();
    if(!s) return;
    try{
      const {error}=await sb.from('student_progress').upsert({
        user_id:s.user.id,module,item_key,progress:progressValue,score,metadata,updated_at:new Date().toISOString()
      },{onConflict:'user_id,module,item_key'});
      if(error) throw error;
      if(!options.silent) await log('progress_update',{module,item_key,progress:progressValue,score});
    }catch(e){console.warn('progress',e);}
  }

  window.AN={
    sb,
    session:getSession,
    user:async()=>{const s=await getSession();return s?.user||null;},
    profile:getProfile,
    ensureProfile,
    homeAfterAuth,
    updateProfile,
    signInGoogle,
    signInPassword,
    signUpEmail,
    resendSignupEmail,
    requestPasswordReset,
    updatePassword,
    completeAuthRedirect,
    pendingVerificationEmail:()=>storage.get('an_pending_verify_email'),
    logout,
    log,
    progress
  };

  sb.auth.onAuthStateChange((event,session)=>{
    window.dispatchEvent(new CustomEvent('an-auth-changed',{detail:{event,session}}));
  });
})();
