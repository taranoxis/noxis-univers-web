let backend;
let loading;
const ensureBackend=()=>loading??=(import('./noxis-guestbook-service.mjs').then(m=>backend=m.default).catch(err=>{loading=undefined;throw err;}));

const book=document.getElementById('book');
const $=id=>document.getElementById(id);
const account=$('account'), show=$('showAccount'), authForm=$('guestAuth');
let trigger, signInMode=false, opened=false;

function label(text) { $('acctStatus').textContent=text; }
function msg(text) { $('msgStatus').textContent=text; }
function status(text){const p=document.createElement('p');p.className='subtle';p.textContent=text;return p;}
function render(target,entries,empty,action) {
  target.replaceChildren();
  if (!entries.length) target.append(status(empty));
  for (const entry of entries) {
    const row=document.createElement('article'), alias=document.createElement('strong');
    alias.textContent=entry.alias;const body=document.createElement('p');body.textContent=entry.message;
    row.append(alias,body);
    if (action) action(row,entry);
    target.append(row);
  }
}
async function publicMessages(){
  try {render($('guestPublic'),await backend.publicMessages(),'No approved notes yet.');}
  catch {$('guestPublic').replaceChildren(status('Messages could not load. Please try again later.'));}
}
async function refreshAccount(){
  const user=await backend.current(), registered=!!user&&!user.isAnonymous;
  authForm.hidden=registered;$('guestProfile').hidden=!registered;
  $('guestModerator').hidden=true;$('guestOwn').replaceChildren();$('guestQueue').replaceChildren();
  if (!registered) return;
  if (!user.emailVerified){$('guestOwn').append(status('Check your email to confirm your account, then sign in again.'));return;}
  render($('guestOwn'),await backend.myMessages(),'You have not sent a message yet.',(row,e)=>row.append(status('Status: '+e.status)));
  if (!await backend.isModerator()) return;
  $('guestModerator').hidden=false;
  render($('guestQueue'),await backend.reviewQueue(),'No messages waiting.',(row,entry)=>{
    for (const approve of [true,false]){
      const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=approve?'Approve':'Reject';
      button.addEventListener('click',async()=>{if(button.disabled)return;row.querySelectorAll('button').forEach(b=>b.disabled=true);
        try {await backend.moderate(entry,approve);await Promise.all([refreshAccount(),publicMessages()]);label(approve?'Message approved.':'Message rejected.');}
        catch {label('Could not update that message. Reopen Guestbook and try again.');}});
      row.append(button);
    }
  });
}
const passwordField=$('guestPassword'), passwordToggle=$('guestPasswordToggle');
function setPasswordVisible(visible){
  passwordField.type=visible?'text':'password';
  passwordToggle.textContent=visible?'Hide':'Show';
  passwordToggle.setAttribute('aria-label',visible?'Hide password':'Show password');
}
passwordToggle.addEventListener('click',()=>setPasswordVisible(passwordField.type==='password'));
function authMode(signIn){
  setPasswordVisible(false);
  signInMode=signIn;
  $('account-title').textContent=signIn?'Sign in':'Create an account';
  $('guestAuthSubmit').textContent=signIn?'Sign in':'Create account';
  $('guestAuthSwitch').textContent=signIn?'Create an account':'Already registered? Sign in';
  $('guestPassword').minLength=signIn?1:12;
  $('guestPassword').autocomplete=signIn?'current-password':'new-password';
}
async function openBook(){
  if(opened)return;
  opened=true;trigger=document.activeElement;book.showModal();$('alias').focus();
  try {await ensureBackend();await publicMessages();}
  catch {msg('Guestbook could not load. Close it and try again.');}
}
$('learnButton').addEventListener('click',openBook);
book.querySelector('[data-close]').addEventListener('click',()=>book.close());
book.addEventListener('close',()=>{opened=false;setPasswordVisible(false);passwordField.value='';trigger?.focus();});
show.addEventListener('click',async()=>{
  account.hidden=!account.hidden;show.setAttribute('aria-expanded',String(!account.hidden));
  if (account.hidden){setPasswordVisible(false);return;}
  $('account-title').tabIndex=-1;$('account-title').focus();
  try{await ensureBackend();await refreshAccount();}catch{label('Account information could not load.');}
});
$('guestAuthSwitch').addEventListener('click',()=>authMode(!signInMode));
$('guestSignout').addEventListener('click',async()=>{try{await ensureBackend();await backend.signOut();await refreshAccount();label('Signed out.');}catch{label('Sign-out failed. Try again.');}});
$('guestReset').addEventListener('click',async()=>{const email=$('guestEmail');if(!email.reportValidity())return;
  try {await ensureBackend();await backend.resetPassword(email.value.trim());label('If that address has an account, check its inbox.');}
  catch {label('Could not request a reset right now.');}
});
authForm.addEventListener('submit',async e=>{e.preventDefault();const controls=$('guestAuthSubmit');if(controls.disabled)return;controls.disabled=true;
  const email=$('guestEmail').value.trim(),password=passwordField.value;setPasswordVisible(false);passwordField.value='';
  try{
    await ensureBackend();
    if(signInMode){await backend.signIn(email,password);label('Signed in.');}
    else {await backend.register(email,password);label('Check your email to confirm your account.');}
    await refreshAccount();
  } catch {label(signInMode?'Could not sign in. Check your credentials.':'Could not create the account. Try signing in if you already registered.');}
  finally{controls.disabled=false;}
});
$('messageForm').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('button[type="submit"]');
  const alias=$('alias').value.trim(),note=$('note').value.trim();if(!alias||note.length<3){msg('Enter a nickname and a short message.');return;}
  if(btn.disabled)return;btn.disabled=true;
  try{await ensureBackend();await backend.submit(alias,note);$('note').value='';msg('Sent for approval. Thank you.');}
  catch(err){msg(err?.message==='Confirm your email first'?'Confirm your email before sending a message.':'Your note could not be sent. Please wait a moment and try again.');}
  finally{btn.disabled=false;}
});
