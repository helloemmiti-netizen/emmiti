import {randomBytes,scryptSync} from 'node:crypto';
if(!process.stdin.isTTY) {console.error('Run this interactively to create a production password hash.');process.exit(1);}
process.stdout.write('New studio password (hidden; at least 12 characters): ');
process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');process.stdin.resume();
let password='';
process.stdin.on('data',chunk=>{
 for(const ch of chunk){
  if(ch==='\u0003'){process.stdin.setRawMode(false);process.stdout.write('\nCancelled.\n');process.exit(1);}
  if(ch==='\r'||ch==='\n'){
   process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');
   if(password.length<12){console.error('Use at least 12 characters. Nothing was saved.');process.exit(1);}
   const salt=randomBytes(24).toString('hex'),hash=scryptSync(password,salt,64).toString('hex');
   process.stdout.write('Store this as the ADMIN_PASSWORD_HASH hosting secret:\n'+salt+':'+hash+'\n');password='';process.exit(0);
  }
  if(ch==='\u007f'||ch==='\b')password=password.slice(0,-1);else if(ch>=' ')password+=ch;
 }
});
