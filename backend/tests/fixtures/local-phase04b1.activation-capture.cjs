// Local orchestration only. All credentials stay out of source and command lines.
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { parseEnv } = require('node:util');
const root = path.resolve(__dirname, '../..');
const site = path.resolve(root, '..');
const local = path.join(root,'scratch/local-private');
const address = 'http://localhost:5000/api/integrations/partnership/applications';

function environment(target, enabled = false, build = false) {
  const s = JSON.parse(fs.readFileSync(path.join(local,'settings.json'), 'utf8'));
  const env = {};
  for (const [key,value] of Object.entries(process.env)) {
    if (/^(path|systemroot|windir|comspec|pathext|temp|tmp|userprofile|localappdata|appdata|homedrive|homepath|number_of_processors)$/i.test(key)) env[key]=value;
  }
  Object.assign(env, { NODE_ENV:build?'production':'development', NEXT_TELEMETRY_DISABLED:'1',
    PARTNERSHIP_CRM_INTEGRATION_ENABLED:String(enabled && !build) });
  if (target === 'website') {
    // Explicit process values take precedence over Next's dotenv files. Reject unknown configuration.
    for (const name of fs.readdirSync(site).filter(n=>/^\.env($|\.)/.test(n))) {
      const keys = Object.keys(parseEnv(fs.readFileSync(path.join(site,name),'utf8')));
      for(const key of keys) env[key]='';
    }
    Object.assign(env, {
      MONGODB_URI:'mongodb://website:'+s.site+'@127.0.0.1:27141/techsolutionor_website_dev',
      MONGODB_DB:'techsolutionor_website_dev', ADMIN_EMAIL:'local-admin@example.test', ADMIN_USERNAME:'Local',
      ADMIN_PASSWORD:s.cms, JWT_SECRET:s.jwt, SMTP_HOST:'127.0.0.1', SMTP_PORT:'2526', SMTP_SECURE:'false',
      SMTP_USER:'local@example.test', SMTP_PASS:s.mail, HR_EMAIL:'local@example.test', SMTP_FROM_NAME:'Development',
      IMAP_HOST:'127.0.0.1', IMAP_PORT:'1', NEXT_PUBLIC_API_URL:'', NEXT_PUBLIC_APP_URL:'http://localhost:3000',
      NODE_ENV:build?'production':'development', PARTNERSHIP_CRM_INTEGRATION_ENABLED:String(enabled && !build),
    });
    if (enabled && !build) Object.assign(env,{PARTNERSHIP_CRM_API_URL:address,PARTNERSHIP_SITE_STORAGE_KEY:s.web});
  } else if (target === 'crm') {
   const values = parseEnv(fs.readFileSync(path.join(root,'frontend','.env.local'),'utf8'));
    if (values.PARTNERSHIP_DB_NAME !== 'techsolutionor_partnership_dev' ||
        new URL(values.MONGODB_URI).pathname !== '/techsolutionor_partnership_dev') throw Error('CRM dev database required');
    for (const k of ['PARTNERSHIP_DB_NAME','MONGODB_URI','PARTNERSHIP_CSRF_SECRET','PARTNERSHIP_ADMIN_SESSION_SECRET']) env[k]=values[k];
    env.NEXT_PUBLIC_APP_URL='http://localhost:3010';
    env.PARTNERSHIP_CRM_STORAGE_KEY=s.crm;
  } else throw Error('Unknown target');
  if(enabled && !build) env.PARTNERSHIP_CRM_INTEGRATION_SECRET=s.key;
  return env;
}

function start(target, args, enabled, build=false) {
  const cwd = target==='website'?site:root;
  const child = spawn(process.execPath,args,{cwd,env:environment(target,enabled,build),windowsHide:true,stdio:'inherit'});
  child.on('error',()=>{console.error('Local process failed to start');process.exitCode=1});
  return child;
}

function main(mode) {
  if (mode==='mail') {
    const { SMTPServer }=require(path.join(root, 'scratch', 'mail', 'node_modules', 'smtp-server'));
    const { simpleParser }=require(path.join(site,'node_modules/mailparser'));
    const s=JSON.parse(fs.readFileSync(path.join(local,'settings.json'),'utf8'));
    const server = new SMTPServer({disabledCommands:['STARTTLS'],allowInsecureAuth:true,logger:false,size:2000000,
      onAuth(auth,session,done) {
        if(auth.username!=='local@example.test'||auth.password!==s.mail) return done(Error('Local credentials required'));
        done(null,{user:'local'});
      },
      async onData(stream,session,done) {
        try {
          const message=await simpleParser(stream);
          const to=session.envelope.rcptTo[0].address.toLowerCase();
          const code=message.text?.match(/verification code is (\d{6})/i)?.[1];
          const activationMatch=(message.text||'').match(/http:\/\/localhost:3010\/activate\?token=[a-f0-9]{64}/i);
          if(activationMatch && /^[\w.+-]{1,80}@[\w.-]+\.test$/.test(to)){ const activationLink=activationMatch[0]; const activationFile=path.join(local,to+'.activation'); fs.writeFileSync(activationFile,activationLink); setTimeout(()=>{if (fs.existsSync(activationFile) && fs.readFileSync(activationFile,'utf8')===activationLink) fs.unlinkSync(activationFile)},600000).unref(); }
          if(code && /^[\w.+-]{1,80}@[\w.-]+\.test$/.test(to)){
            const file=path.join(local,to+'.otp');
            fs.writeFileSync(file,code);
            setTimeout(()=>{if (fs.existsSync(file) && fs.readFileSync(file,'utf8')===code) fs.unlinkSync(file)},600000).unref();
          }
          fs.appendFileSync(path.join(local,'mail-counts.txt'),code?'verification\n':'notification\n');
          done();
        } catch {done(Error('Local capture failed'))}
      }});
   server.on('error', (err) => {
  console.error('SMTP startup error:', err.code || err.name);
});

server.listen(2526, '127.0.0.1', () => {
  console.log('Local SMTP running on 127.0.0.1:2526');
});
    return;
  }
  if (mode==='check') {
    for (const target of ['website','crm']) for (const enabled of [true,false]) {
      const e=environment(target,enabled);
      if (e.PARTNERSHIP_CRM_INTEGRATION_ENABLED!==String(enabled) ||
          enabled!==Boolean(e.PARTNERSHIP_CRM_INTEGRATION_SECRET) ||
          (target==='website' && (!e.MONGODB_URI.includes('@127.0.0.1:27141/') || e.SMTP_HOST!=='127.0.0.1' || e.IMAP_USER || e.CLOUDINARY_API_KEY))) throw Error('Isolation check failed');
    }
    console.log('Local launch configuration validated. No connections made.');
    return;
  }
  if(mode==='retry'||mode==='worker') {
    const args=mode==='retry'?['--retry',process.argv[3]]:[];
    start('website',['scripts/partner-outbox.mjs',...args],true).on('exit',code=>process.exitCode=code??1);
    return;
  }
  const [target,action]=mode.split('-');
  if(!['website','crm'].includes(target)||!['dev','disabled','build','types'].includes(action)) throw Error('Specify website-dev, website-disabled, crm-dev, mail, retry, check or a build/typecheck');
  const build=action==='build';
  const args=action==='types'?['node_modules/typescript/bin/tsc','--noEmit']:
    ['node_modules/next/dist/bin/next',...(build?['build']:['dev','-p',target==='website'?'3000':'3010','-H','localhost'])];
  const child=start(target,args,action==='dev',build);
  let worker,stopping=false;
  function supervise() {
    if(stopping)return;
    worker=start('website',['scripts/partner-outbox.mjs'],true);
    worker.once('exit',()=>{if(!stopping)setTimeout(supervise,3000)});
  }
  if(mode==='website-dev') supervise();
  child.on('exit',code=>{stopping=true;worker?.kill();process.exitCode=code??1});
}
module.exports={environment,local,site,root};
if(require.main===module) main(process.argv[2]||'check');
